import { pool, query, queryOne, transaction } from '../db/pool.js'
import { badRequest, conflict, invalidFields, notFound } from '../utils/httpError.js'
import { addDays, filterMenu, hasErrors, readFilters, roundMoney, validateMenuItem } from '../shared.js'
import { publish } from './live.js'

export function toMenuItem(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    ingredients: row.ingredients,
    price: Number(row.price),
    dietary: row.dietary,
    image: row.image,
    available: Boolean(row.available),
    isSpecial: Boolean(row.is_special),
    spicy: Boolean(row.spicy),
  }
}

export async function listMenu(db = pool) {
  return (await query('SELECT * FROM menu_items ORDER BY position, name', [], db)).map(toMenuItem)
}

export async function searchMenu(params) {
  return filterMenu(await listMenu(), readFilters(params))
}

export async function getMenuItem(id, db = pool) {
  const row = await queryOne('SELECT * FROM menu_items WHERE id = ?', [id], db)
  if (!row) throw notFound('This dish is not on the menu. It may have been removed.')
  return toMenuItem(row)
}

export async function getPopularItems({ days = 30, limit = 5, category = '' } = {}) {
  const since = addDays(new Date(), -Math.min(Math.max(Number(days) || 30, 1), 365))
  const rows = await query(
    `SELECT m.*, SUM(oi.quantity) AS quantity
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN menu_items m ON m.id = oi.menu_item_id
     WHERE o.status <> 'cancelled' AND o.created_at >= ? AND (? = '' OR m.category = ?)
     GROUP BY m.id
     ORDER BY quantity DESC, m.name
     LIMIT ?`,
    [since, category, category, Math.min(Math.max(Number(limit) || 5, 1), 22)],
  )
  return rows.map((row) => ({ ...toMenuItem(row), quantity: Number(row.quantity) }))
}

const slugify = (text) =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

function normalize(input) {
  const ingredients = Array.isArray(input.ingredients) ? input.ingredients : String(input.ingredients ?? '').split(',')
  return {
    name: String(input.name).trim(),
    category: input.category,
    description: String(input.description).trim(),
    ingredients: ingredients.map((part) => String(part).trim()).filter(Boolean),
    price: roundMoney(input.price),
    dietary: [...new Set(input.dietary ?? [])],
    image: String(input.image ?? '').trim(),
    available: input.available !== false,
    spicy: Boolean(input.spicy),
  }
}

async function validate(input, id = null) {
  if (!input || typeof input !== 'object') throw badRequest('Send the dish details as JSON.')
  const existing = await listMenu()
  const errors = validateMenuItem({ ...input, id }, existing)
  if (String(input.description ?? '').trim().length > 300) errors.description = 'Keep the description under 300 characters.'
  const ingredients = normalize({ ...input, name: '', description: '' }).ingredients
  if (ingredients.length > 20 || ingredients.some((part) => part.length > 40)) {
    errors.ingredients = 'List up to 20 ingredients, each under 40 characters.'
  }
  if (input.dietary !== undefined && !Array.isArray(input.dietary)) errors.dietary = 'Choose dietary tags from the list.'
  if (hasErrors(errors)) throw invalidFields(errors)
  return { item: normalize(input), existing }
}

export async function createMenuItem(input) {
  const { item, existing } = await validate(input)
  const base = slugify(item.name) || 'dish'
  let id = base
  for (let n = 2; existing.some((dish) => dish.id === id); n += 1) id = `${base}-${n}`

  await query(
    `INSERT INTO menu_items (id, name, category, description, ingredients, dietary, price, image, available, spicy, position)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(position), 0) + 1 FROM menu_items`,
    [id, item.name, item.category, item.description, JSON.stringify(item.ingredients), JSON.stringify(item.dietary), item.price, item.image, item.available, item.spicy],
  )
  publish('menu')
  return getMenuItem(id)
}

export async function updateMenuItem(id, input) {
  await getMenuItem(id)
  const { item } = await validate(input, id)
  await query(
    `UPDATE menu_items SET name = ?, category = ?, description = ?, ingredients = ?, dietary = ?, price = ?, image = ?,
       available = ?, spicy = ? WHERE id = ?`,
    [item.name, item.category, item.description, JSON.stringify(item.ingredients), JSON.stringify(item.dietary), item.price, item.image, item.available, item.spicy, id],
  )
  publish('menu')
  return getMenuItem(id)
}

export async function setAvailability(id, available) {
  if (typeof available !== 'boolean') throw invalidFields({ available: 'Send true or false.' })
  await getMenuItem(id)
  await query('UPDATE menu_items SET available = ? WHERE id = ?', [available, id])
  publish('menu')
  return getMenuItem(id)
}

export async function setTodaysSpecial(id) {
  const item = await transaction(async (db) => {
    const dish = await getMenuItem(id, db)
    if (!dish.available) throw conflict(`${dish.name} is sold out, so it cannot be today's special.`)
    await query('UPDATE menu_items SET is_special = (id = ?)', [id], db)
    return getMenuItem(id, db)
  })
  publish('menu')
  return item
}

export async function deleteMenuItem(id) {
  const item = await getMenuItem(id)
  await query('DELETE FROM menu_items WHERE id = ?', [id])
  publish('menu')
  return item
}
