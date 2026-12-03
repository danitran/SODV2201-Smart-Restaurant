import { pool, query, queryOne, transaction } from '../db/pool.js'
import { getOwner, ownerFilter, ownsRecord } from '../middleware/auth.js'
import { badRequest, conflict, invalidFields, notFound } from '../utils/httpError.js'
import { parseCode, toCode } from '../utils/params.js'
import {
  formatDate,
  formatTime,
  getOccupiedSlots,
  getTimeSlots,
  hasErrors,
  isSlotInPast,
  parseDateInput,
  RESERVATION_RULES,
  RESTAURANT,
  validateReservation,
} from '../shared.js'
import { assertOpen } from './closureService.js'
import { publish } from './live.js'
import { notify } from './notificationService.js'

const code = (id) => toCode('RES', id)
const when = (date, time) => `${formatDate(date)} at ${formatTime(time)}`
const tableSlots = (time) => getOccupiedSlots(time, RESERVATION_RULES.table.durationMinutes)

function toReservation(row) {
  return {
    id: code(row.id),
    type: 'table',
    userId: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    date: row.booking_date,
    time: row.booking_time.slice(0, 5),
    partySize: row.party_size,
    table: row.table_label ?? null,
    specialRequests: row.special_requests,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const SELECT_RESERVATIONS = `SELECT r.*, t.label AS table_label FROM reservations r LEFT JOIN restaurant_tables t ON t.id = r.table_id`

async function loadReservation(id, db = pool) {
  return toReservation(await queryOne(`${SELECT_RESERVATIONS} WHERE r.id = ?`, [id], db))
}

async function findOwnedReservation(req, reservationCode, db = pool, { lock = false } = {}) {
  const id = parseCode(reservationCode, 'RES', 'Reservation')
  const row = await queryOne(`SELECT * FROM reservations WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id], db)
  if (!row || !ownsRecord(req, row)) throw notFound(`Reservation ${code(id)} was not found.`)
  return row
}

function readForm(body = {}, current = {}) {
  const pick = (key) => (body[key] === undefined ? current[key] : body[key])
  return {
    type: 'table',
    name: String(pick('name') ?? ''),
    email: String(pick('email') ?? ''),
    phone: String(pick('phone') ?? ''),
    date: String(pick('date') ?? ''),
    time: String(pick('time') ?? ''),
    partySize: Number(pick('partySize')),
    specialRequests: String(pick('specialRequests') ?? ''),
  }
}

async function validateForm(form, db) {
  const errors = validateReservation(form)
  if (hasErrors(errors)) throw invalidFields(errors)
  await assertOpen(form.date, db)
}

// Picks the smallest free table that seats the party. The slot table's primary key stops two bookings taking the same table.
async function assignTable(db, { reservationId, date, time, partySize }) {
  const slots = tableSlots(time)
  const candidates = await query(
    `SELECT t.id, t.label FROM restaurant_tables t
     WHERE t.seats >= ?
       AND NOT EXISTS (SELECT 1 FROM reservation_slots s WHERE s.table_id = t.id AND s.slot_date = ? AND s.slot_time IN (?))
     ORDER BY t.seats, t.id`,
    [partySize, date, slots],
    db,
  )
  for (const table of candidates) {
    try {
      await query('INSERT INTO reservation_slots (table_id, slot_date, slot_time, reservation_id) VALUES ?', [
        slots.map((slot) => [table.id, date, slot, reservationId]),
      ], db)
      return table
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error
    }
  }
  throw conflict(`Sorry, no table for ${partySize} is free at ${formatTime(time)} on ${formatDate(date)}. Please try another time.`, {
    time: 'No table is free at this time.',
  })
}

export async function getTableAvailability({ date, partySize = 2 } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || Number.isNaN(parseDateInput(date).getTime())) {
    throw badRequest('Send a date as YYYY-MM-DD.')
  }
  const size = Number(partySize)
  if (!Number.isInteger(size) || size < RESERVATION_RULES.table.min || size > RESERVATION_RULES.table.max) {
    throw badRequest(`Party size must be ${RESERVATION_RULES.table.min} to ${RESERVATION_RULES.table.max}.`)
  }
  const closure = await queryOne('SELECT reason FROM closures WHERE closed_date = ?', [date])
  if (closure) return { date, partySize: size, closed: true, reason: closure.reason, slots: [] }

  const tables = await query('SELECT id FROM restaurant_tables WHERE seats >= ?', [size])
  const taken = await query("SELECT table_id, TIME_FORMAT(slot_time, '%H:%i') AS time FROM reservation_slots WHERE slot_date = ?", [date])
  const busy = new Set(taken.map((slot) => `${slot.table_id}|${slot.time}`))
  const now = new Date()
  const slots = getTimeSlots().map((time) => {
    if (isSlotInPast(date, time, now)) return { time, available: false, reason: 'past' }
    const free = tables.some((table) => tableSlots(time).every((slot) => !busy.has(`${table.id}|${slot}`)))
    return { time, available: free, reason: free ? null : 'full' }
  })
  return { date, partySize: size, closed: false, reason: null, slots }
}

export async function listReservations(req, { status, date } = {}) {
  const owner = ownerFilter(req, 'r')
  const conditions = [owner.sql]
  const params = [...owner.params]
  if (status === 'confirmed' || status === 'cancelled') {
    conditions.push('r.status = ?')
    params.push(status)
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
    conditions.push('r.booking_date = ?')
    params.push(date)
  }
  const rows = await query(`${SELECT_RESERVATIONS} WHERE ${conditions.join(' AND ')} ORDER BY r.booking_date, r.booking_time, r.id`, params)
  return rows.map(toReservation)
}

export async function getReservation(req, reservationCode) {
  const row = await findOwnedReservation(req, reservationCode)
  return loadReservation(row.id)
}

export async function createReservation(req, body) {
  const form = readForm(body)
  await validateForm(form)
  const owner = getOwner(req, { create: true })
  const reservation = await transaction(async (db) => {
    const result = await query(
      `INSERT INTO reservations (user_id, guest_token, name, email, phone, booking_date, booking_time, party_size, special_requests)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [owner.userId, owner.guestToken, form.name.trim(), form.email.trim(), form.phone.trim(), form.date, form.time, form.partySize, form.specialRequests.trim()],
      db,
    )
    const id = result.insertId
    const table = await assignTable(db, { reservationId: id, ...form })
    await query('UPDATE reservations SET table_id = ? WHERE id = ?', [table.id, id], db)
    await notify(db, {
      ...owner,
      title: 'Reservation confirmed',
      message: `Your table for ${form.partySize} on ${when(form.date, form.time)} is booked. Code ${code(id)}.`,
      link: '/reservations',
    })
    return loadReservation(id, db)
  })
  publish('reservations', 'notifications')
  return reservation
}

function assertChangeable(row) {
  if (row.status === 'cancelled') throw conflict(`Reservation ${code(row.id)} was cancelled. Please make a new booking.`)
  if (isSlotInPast(row.booking_date, row.booking_time.slice(0, 5), new Date())) {
    throw conflict('This booking time has already passed, so it can no longer be changed.')
  }
}

export async function updateReservation(req, reservationCode, body = {}) {
  const byRestaurant = req.user?.role === 'admin'
  const reservation = await transaction(async (db) => {
    const row = await findOwnedReservation(req, reservationCode, db, { lock: true })
    assertChangeable(row)
    const form = readForm(body, {
      name: row.name,
      email: row.email,
      phone: row.phone,
      date: row.booking_date,
      time: row.booking_time.slice(0, 5),
      partySize: row.party_size,
      specialRequests: row.special_requests,
    })
    await validateForm(form, db)

    await query('DELETE FROM reservation_slots WHERE reservation_id = ?', [row.id], db)
    const table = await assignTable(db, { reservationId: row.id, ...form })
    await query(
      `UPDATE reservations SET name = ?, email = ?, phone = ?, booking_date = ?, booking_time = ?, party_size = ?,
         special_requests = ?, table_id = ? WHERE id = ?`,
      [form.name.trim(), form.email.trim(), form.phone.trim(), form.date, form.time, form.partySize, form.specialRequests.trim(), table.id, row.id],
      db,
    )
    await notify(db, {
      userId: row.user_id,
      guestToken: row.guest_token,
      title: 'Reservation updated',
      message: `${byRestaurant ? 'The restaurant moved your booking' : 'Your booking is now'}: table for ${form.partySize} on ${when(form.date, form.time)}. Code ${code(row.id)}.`,
      link: '/reservations',
      source: byRestaurant ? 'restaurant' : 'customer',
    })
    return loadReservation(row.id, db)
  })
  publish('reservations', 'notifications')
  return reservation
}

export async function cancelReservation(req, reservationCode) {
  const byRestaurant = req.user?.role === 'admin'
  const reservation = await transaction(async (db) => {
    const row = await findOwnedReservation(req, reservationCode, db, { lock: true })
    assertChangeable(row)
    await query("UPDATE reservations SET status = 'cancelled' WHERE id = ?", [row.id], db)
    await query('DELETE FROM reservation_slots WHERE reservation_id = ?', [row.id], db)
    const booking = `table for ${row.party_size} on ${when(row.booking_date, row.booking_time.slice(0, 5))}`
    await notify(db, {
      userId: row.user_id,
      guestToken: row.guest_token,
      title: 'Booking cancelled',
      message: byRestaurant
        ? `Your ${booking} was cancelled by the restaurant. Call ${RESTAURANT.phone} to rebook.`
        : `You cancelled your ${booking}.`,
      link: '/reservations',
      source: byRestaurant ? 'restaurant' : 'customer',
    })
    return loadReservation(row.id, db)
  })
  publish('reservations', 'notifications')
  return reservation
}
