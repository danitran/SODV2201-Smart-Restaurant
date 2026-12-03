import { pool, query, queryOne, transaction } from '../db/pool.js'
import { getOwner, ownerFilter, ownsRecord } from '../middleware/auth.js'
import { badRequest, conflict, forbidden, invalidFields, notFound } from '../utils/httpError.js'
import { parseCode, toCode } from '../utils/params.js'
import {
  calculateTotals,
  EDITABLE_ORDER_STATUS,
  getStatusLabel,
  hasErrors,
  NEXT_ORDER_STATUS,
  PRICING,
  RESTAURANT,
  validateCheckout,
  validateFeedback,
} from '../shared.js'
import { publish } from './live.js'
import { notify } from './notificationService.js'

const orderCode = (id) => toCode('ORD', id)
const ACTIVE_STATUSES = ['pending', 'preparing', 'ready']

const STATUS_MESSAGES = {
  preparing: (code) => `The kitchen is preparing order ${code}.`,
  ready: (code, type) =>
    type === 'pickup' ? `Order ${code} is ready for pickup at ${RESTAURANT.address}.` : `Order ${code} is ready and on its way to you.`,
  delivered: (code, type) =>
    type === 'pickup' ? `Order ${code} was picked up. Enjoy your meal!` : `Order ${code} was delivered. Enjoy your meal!`,
  cancelled: (code) => `Order ${code} was cancelled by the restaurant. Call ${RESTAURANT.phone} if you have questions.`,
}

function toOrder(row, items, history, feedback) {
  return {
    id: orderCode(row.id),
    userId: row.user_id,
    customer: {
      name: row.customer_name,
      phone: row.customer_phone,
      email: row.customer_email,
      address: row.delivery_address,
    },
    type: row.type,
    items: items.map((line) => ({
      itemId: line.menu_item_id,
      name: line.name,
      price: Number(line.price),
      quantity: line.quantity,
    })),
    subtotal: Number(row.subtotal),
    deliveryFee: Number(row.delivery_fee),
    tax: Number(row.tax),
    total: Number(row.total),
    notes: row.notes,
    status: row.status,
    statusHistory: history.map((step) => ({ status: step.status, at: step.changed_at })),
    feedback: feedback ? { rating: feedback.rating, comment: feedback.comment, createdAt: feedback.created_at } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function loadOrders(where, params, { db = pool, limit = 500 } = {}) {
  const rows = await query(`SELECT * FROM orders WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`, [...params, limit], db)
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const items = await query('SELECT * FROM order_items WHERE order_id IN (?) ORDER BY id', [ids], db)
  const history = await query('SELECT * FROM order_status_history WHERE order_id IN (?) ORDER BY changed_at, id', [ids], db)
  const feedback = await query('SELECT * FROM feedback WHERE order_id IN (?)', [ids], db)
  return rows.map((row) =>
    toOrder(
      row,
      items.filter((line) => line.order_id === row.id),
      history.filter((step) => step.order_id === row.id),
      feedback.find((entry) => entry.order_id === row.id),
    ),
  )
}

async function loadOrder(id, db) {
  return (await loadOrders('id = ?', [id], { db }))[0]
}

async function findOwnedOrder(req, code, db = pool, { lock = false } = {}) {
  const id = parseCode(code, 'ORD', 'Order')
  const row = await queryOne(`SELECT * FROM orders WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id], db)
  if (!row || !ownsRecord(req, row)) throw notFound(`Order ${orderCode(id)} was not found.`)
  return row
}

export async function listOrders(req, { status, type, search, limit } = {}) {
  const owner = ownerFilter(req)
  const conditions = [owner.sql]
  const params = [...owner.params]
  if (status === 'active') {
    conditions.push('status IN (?)')
    params.push(ACTIVE_STATUSES)
  } else if (Object.hasOwn(NEXT_ORDER_STATUS, status ?? '')) {
    conditions.push('status = ?')
    params.push(status)
  }
  if (type === 'delivery' || type === 'pickup') {
    conditions.push('type = ?')
    params.push(type)
  }
  if (typeof search === 'string' && search.trim()) {
    const term = `%${search.trim()}%`
    conditions.push("(CONCAT('ORD-', id) LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR customer_email LIKE ?)")
    params.push(term, term, term, term)
  }
  const max = Math.min(Math.max(Number(limit) || 300, 1), 500)
  return loadOrders(conditions.join(' AND '), params, { limit: max })
}

export async function getOrder(req, code) {
  const row = await findOwnedOrder(req, code)
  return loadOrder(row.id)
}

function readRequestedLines(items) {
  if (!Array.isArray(items) || items.length === 0) throw badRequest('Your order is empty. Add something from the menu first.')
  if (items.length > 30) throw badRequest('An order can have up to 30 different dishes.')
  const wanted = new Map()
  for (const entry of items) {
    const itemId = typeof entry?.itemId === 'string' ? entry.itemId : ''
    const quantity = Number(entry?.quantity)
    if (!itemId) throw badRequest('Every line in the order needs a dish.')
    if (!Number.isInteger(quantity) || quantity < 1) throw badRequest('Quantities must be whole numbers of 1 or more.')
    wanted.set(itemId, (wanted.get(itemId) ?? 0) + quantity)
  }
  return wanted
}

function checkQuantity(name, quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > PRICING.maxQuantityPerItem) {
    throw badRequest(`Quantity for ${name} must be between 1 and ${PRICING.maxQuantityPerItem}.`)
  }
}

export async function placeOrder(req, body = {}) {
  const wanted = readRequestedLines(body.items)
  const order = await transaction(async (db) => {
    const menu = await query('SELECT * FROM menu_items WHERE id IN (?)', [[...wanted.keys()]], db)
    // Prices come from the database, never from the browser.
    const lines = [...wanted].map(([itemId, quantity]) => {
      const item = menu.find((dish) => dish.id === itemId)
      if (!item) throw badRequest('An item in your order is no longer on the menu. Remove it and try again.')
      if (!item.available) throw conflict(`${item.name} just sold out. Remove it from your order to continue.`)
      checkQuantity(item.name, quantity)
      return { itemId, name: item.name, price: Number(item.price), quantity }
    })

    const customer = body.customer ?? {}
    const form = {
      name: String(customer.name ?? ''),
      phone: String(customer.phone ?? ''),
      email: String(customer.email ?? ''),
      address: String(customer.address ?? ''),
      type: body.type,
      notes: String(body.notes ?? ''),
    }
    const totals = calculateTotals(lines, form.type)
    const errors = validateCheckout(form, { subtotal: totals.subtotal })
    if (hasErrors(errors)) throw invalidFields(errors)

    const owner = getOwner(req, { create: true })
    const result = await query(
      `INSERT INTO orders (user_id, guest_token, type, customer_name, customer_phone, customer_email, delivery_address,
         notes, subtotal, delivery_fee, tax, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        owner.userId,
        owner.guestToken,
        form.type,
        form.name.trim(),
        form.phone.trim(),
        form.email.trim(),
        form.type === 'delivery' ? form.address.trim() : '',
        form.notes.trim(),
        totals.subtotal,
        totals.deliveryFee,
        totals.tax,
        totals.total,
      ],
      db,
    )
    const id = result.insertId
    await query('INSERT INTO order_items (order_id, menu_item_id, name, price, quantity) VALUES ?', [lines.map((line) => [id, line.itemId, line.name, line.price, line.quantity])], db)
    await query("INSERT INTO order_status_history (order_id, status) VALUES (?, 'pending')", [id], db)
    await notify(db, {
      ...owner,
      title: 'Order confirmed',
      message: `We received order ${orderCode(id)}. We will update you as it moves through the kitchen.`,
      link: `/orders/${orderCode(id)}`,
    })
    return loadOrder(id, db)
  })
  publish('orders', 'notifications')
  return order
}

async function changeOrderItems(req, code, change) {
  const order = await transaction(async (db) => {
    const row = await findOwnedOrder(req, code, db, { lock: true })
    if (row.status !== EDITABLE_ORDER_STATUS) {
      throw conflict(
        `Order ${orderCode(row.id)} is already "${getStatusLabel(row.status, row.type)}", so it can no longer be changed online. Call us at ${RESTAURANT.phone} if you need help.`,
      )
    }
    const lines = await query('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [row.id], db)
    await change({ db, row, lines })

    const updated = await query('SELECT price, quantity FROM order_items WHERE order_id = ?', [row.id], db)
    const totals = calculateTotals(updated.map((line) => ({ price: Number(line.price), quantity: line.quantity })), row.type)
    if (row.type === 'delivery' && totals.subtotal < PRICING.minDeliverySubtotal) {
      throw conflict(`Delivery orders need a subtotal of at least $${PRICING.minDeliverySubtotal}. Keep this dish or add another one.`)
    }
    await query('UPDATE orders SET subtotal = ?, delivery_fee = ?, tax = ?, total = ? WHERE id = ?', [
      totals.subtotal,
      totals.deliveryFee,
      totals.tax,
      totals.total,
      row.id,
    ], db)
    return loadOrder(row.id, db)
  })
  publish('orders')
  return order
}

export function addOrderItem(req, code, body = {}) {
  return changeOrderItems(req, code, async ({ db, row, lines }) => {
    const item = await queryOne('SELECT * FROM menu_items WHERE id = ?', [String(body.itemId ?? '')], db)
    if (!item) throw notFound('This dish is not on the menu.')
    if (!item.available) throw conflict(`${item.name} is sold out right now.`)
    const added = body.quantity === undefined ? 1 : Number(body.quantity)
    checkQuantity(item.name, added)
    const line = lines.find((entry) => entry.menu_item_id === item.id)
    if (line) {
      checkQuantity(item.name, line.quantity + added)
      await query('UPDATE order_items SET quantity = ? WHERE id = ?', [line.quantity + added, line.id], db)
    } else {
      await query('INSERT INTO order_items (order_id, menu_item_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)', [row.id, item.id, item.name, item.price, added], db)
    }
  })
}

export function updateOrderItem(req, code, itemId, body = {}) {
  return changeOrderItems(req, code, async ({ db, lines }) => {
    const line = lines.find((entry) => entry.menu_item_id === itemId)
    if (!line) throw notFound('This dish is not in the order.')
    const quantity = Number(body.quantity)
    checkQuantity(line.name, quantity)
    await query('UPDATE order_items SET quantity = ? WHERE id = ?', [quantity, line.id], db)
  })
}

export function removeOrderItem(req, code, itemId) {
  return changeOrderItems(req, code, async ({ db, lines }) => {
    const line = lines.find((entry) => entry.menu_item_id === itemId)
    if (!line) throw notFound('This dish is not in the order.')
    if (lines.length === 1) throw badRequest('An order needs at least one dish. Cancel the order instead.')
    await query('DELETE FROM order_items WHERE id = ?', [line.id], db)
  })
}

async function setStatus(db, row, status, { byRestaurant }) {
  const code = orderCode(row.id)
  await query('UPDATE orders SET status = ? WHERE id = ?', [status, row.id], db)
  await query('INSERT INTO order_status_history (order_id, status) VALUES (?, ?)', [row.id, status], db)
  await notify(db, {
    userId: row.user_id,
    guestToken: row.guest_token,
    title: byRestaurant ? getStatusLabel(status, row.type) : 'Order cancelled',
    message: byRestaurant ? STATUS_MESSAGES[status](code, row.type) : `You cancelled order ${code}. Nothing will be charged.`,
    link: `/orders/${code}`,
    source: byRestaurant ? 'restaurant' : 'customer',
  })
}

export async function updateOrderStatus(code, status) {
  if (!['preparing', 'ready', 'delivered', 'cancelled'].includes(status)) {
    throw invalidFields({ status: 'Choose preparing, ready, delivered or cancelled.' })
  }
  const order = await transaction(async (db) => {
    const id = parseCode(code, 'ORD', 'Order')
    const row = await queryOne('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id], db)
    if (!row) throw notFound(`Order ${orderCode(id)} was not found.`)
    if (!NEXT_ORDER_STATUS[row.status].includes(status)) {
      throw conflict(
        `Order ${orderCode(id)} is already "${getStatusLabel(row.status, row.type)}", so it cannot change to "${getStatusLabel(status, row.type)}". Another admin may have updated it.`,
      )
    }
    await setStatus(db, row, status, { byRestaurant: true })
    return loadOrder(id, db)
  })
  publish('orders', 'notifications')
  return order
}

export async function cancelOrder(req, code) {
  const byRestaurant = req.user?.role === 'admin'
  const order = await transaction(async (db) => {
    const row = await findOwnedOrder(req, code, db, { lock: true })
    const allowed = byRestaurant ? NEXT_ORDER_STATUS[row.status].includes('cancelled') : row.status === EDITABLE_ORDER_STATUS
    if (!allowed) {
      throw conflict(
        byRestaurant
          ? `Order ${orderCode(row.id)} is already "${getStatusLabel(row.status, row.type)}", so it cannot be cancelled.`
          : `The kitchen has already started order ${orderCode(row.id)}, so it cannot be cancelled online. Call us at ${RESTAURANT.phone}.`,
      )
    }
    await setStatus(db, row, 'cancelled', { byRestaurant })
    return loadOrder(row.id, db)
  })
  publish('orders', 'notifications')
  return order
}

export async function submitFeedback(req, code, body = {}) {
  if (req.user?.role === 'admin') throw forbidden('Only the customer who placed the order can rate it.')
  const order = await transaction(async (db) => {
    const row = await findOwnedOrder(req, code, db, { lock: true })
    if (row.status !== 'delivered') throw conflict('You can rate an order after it has been delivered or picked up.')
    if (await queryOne('SELECT id FROM feedback WHERE order_id = ?', [row.id], db)) {
      throw conflict('You already rated this order. Thank you!')
    }
    const rating = Number(body.rating)
    const comment = String(body.comment ?? '')
    const errors = validateFeedback({ rating, comment })
    if (hasErrors(errors)) throw invalidFields(errors)
    await query('INSERT INTO feedback (order_id, user_id, name, rating, comment) VALUES (?, ?, ?, ?, ?)', [
      row.id,
      row.user_id,
      row.customer_name,
      rating,
      comment.trim(),
    ], db)
    return loadOrder(row.id, db)
  })
  publish('feedback')
  return order
}
