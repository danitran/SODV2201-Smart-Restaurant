import { pool, query, queryOne, transaction } from '../db/pool.js'
import { getOwner, ownerFilter, ownsRecord } from '../middleware/auth.js'
import { badRequest, conflict, invalidFields, notFound } from '../utils/httpError.js'
import { parseCode, toCode } from '../utils/params.js'
import {
  addDays,
  EVENT_TYPES,
  formatDate,
  formatTime,
  getOccupiedSlots,
  getTimeSlots,
  hasErrors,
  isSlotInPast,
  parseDateInput,
  RESERVATION_RULES,
  RESTAURANT,
  toDateInputValue,
  validateReservation,
} from '../shared.js'
import { assertOpen } from './closureService.js'
import { publish } from './live.js'
import { notify } from './notificationService.js'

const RULES = RESERVATION_RULES.event
const code = (id) => toCode('EVT', id)
const eventLabel = (type) => EVENT_TYPES.find((entry) => entry.id === type)?.label ?? 'Special event'
const describe = (row) =>
  `${eventLabel(row.event_type).toLowerCase()} for ${row.guest_count} guests on ${formatDate(row.event_date)} at ${formatTime(row.start_time.slice(0, 5))}`

function toEvent(row) {
  return {
    id: code(row.id),
    type: 'event',
    userId: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    eventType: row.event_type,
    eventLabel: eventLabel(row.event_type),
    date: row.event_date,
    time: row.start_time.slice(0, 5),
    guestCount: row.guest_count,
    requirements: row.requirements,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function loadEvent(id, db = pool) {
  return toEvent(await queryOne('SELECT * FROM events WHERE id = ?', [id], db))
}

async function findOwnedEvent(req, eventCode, db = pool, { lock = false } = {}) {
  const id = parseCode(eventCode, 'EVT', 'Event')
  const row = await queryOne(`SELECT * FROM events WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id], db)
  if (!row || !ownsRecord(req, row)) throw notFound(`Event ${code(id)} was not found.`)
  return row
}

function readForm(body = {}, current = {}) {
  const pick = (key) => (body[key] === undefined ? current[key] : body[key])
  return {
    name: String(pick('name') ?? ''),
    email: String(pick('email') ?? ''),
    phone: String(pick('phone') ?? ''),
    eventType: String(pick('eventType') ?? ''),
    date: String(pick('date') ?? ''),
    time: String(pick('time') ?? ''),
    guestCount: Number(pick('guestCount')),
    requirements: String(pick('requirements') ?? ''),
  }
}

async function validateForm(form, db) {
  const { partySize, specialRequests, ...errors } = validateReservation({
    ...form,
    type: 'event',
    partySize: form.guestCount,
    specialRequests: form.requirements,
  })
  if (partySize) errors.guestCount = partySize
  if (specialRequests) errors.requirements = specialRequests
  if (form.eventType && !EVENT_TYPES.some((entry) => entry.id === form.eventType)) errors.eventType = 'Choose the kind of event.'
  if (hasErrors(errors)) throw invalidFields(errors)
  await assertOpen(form.date, db)
}

// The private dining room fits one event at a time; event_slots' primary key enforces it.
async function bookRoom(db, eventId, { date, time }) {
  try {
    await query('INSERT INTO event_slots (slot_date, slot_time, event_id) VALUES ?', [
      getOccupiedSlots(time, RULES.durationMinutes).map((slot) => [date, slot, eventId]),
    ], db)
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error
    throw conflict(`The private dining room is already booked around ${formatTime(time)} on ${formatDate(date)}. Please choose another time or day.`, {
      time: 'The event room is taken at this time.',
    })
  }
}

export async function getEventAvailability({ date } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || Number.isNaN(parseDateInput(date).getTime())) {
    throw badRequest('Send a date as YYYY-MM-DD.')
  }
  const closure = await queryOne('SELECT reason FROM closures WHERE closed_date = ?', [date])
  if (closure) return { date, closed: true, reason: closure.reason, slots: [] }

  const tooSoon = date < toDateInputValue(addDays(new Date(), RULES.minDaysAhead))
  const taken = await query("SELECT TIME_FORMAT(slot_time, '%H:%i') AS time FROM event_slots WHERE slot_date = ?", [date])
  const busy = new Set(taken.map((slot) => slot.time))
  const now = new Date()
  const slots = getTimeSlots(RULES.lastStart).map((time) => {
    if (tooSoon || isSlotInPast(date, time, now)) return { time, available: false, reason: 'notice' }
    const free = getOccupiedSlots(time, RULES.durationMinutes).every((slot) => !busy.has(slot))
    return { time, available: free, reason: free ? null : 'full' }
  })
  return { date, closed: false, reason: null, slots }
}

export async function listEvents(req, { status, date } = {}) {
  const owner = ownerFilter(req)
  const conditions = [owner.sql]
  const params = [...owner.params]
  if (['pending', 'confirmed', 'cancelled'].includes(status)) {
    conditions.push('status = ?')
    params.push(status)
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
    conditions.push('event_date = ?')
    params.push(date)
  }
  const rows = await query(`SELECT * FROM events WHERE ${conditions.join(' AND ')} ORDER BY event_date, start_time, id`, params)
  return rows.map(toEvent)
}

export async function getEvent(req, eventCode) {
  const row = await findOwnedEvent(req, eventCode)
  return toEvent(row)
}

export async function requestEvent(req, body) {
  const form = readForm(body)
  await validateForm(form)
  const owner = getOwner(req, { create: true })
  const event = await transaction(async (db) => {
    const result = await query(
      `INSERT INTO events (user_id, guest_token, name, email, phone, event_type, event_date, start_time, guest_count, requirements)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [owner.userId, owner.guestToken, form.name.trim(), form.email.trim(), form.phone.trim(), form.eventType, form.date, form.time, form.guestCount, form.requirements.trim()],
      db,
    )
    await bookRoom(db, result.insertId, form)
    const row = await queryOne('SELECT * FROM events WHERE id = ?', [result.insertId], db)
    await notify(db, {
      ...owner,
      title: 'Event request received',
      message: `Your ${describe(row)} is waiting for approval. Code ${code(row.id)}.`,
      link: '/reservations',
    })
    return toEvent(row)
  })
  publish('events', 'notifications')
  return event
}

function assertChangeable(row) {
  if (row.status === 'cancelled') throw conflict(`Event ${code(row.id)} was cancelled. Please send a new request.`)
  if (isSlotInPast(row.event_date, row.start_time.slice(0, 5), new Date())) {
    throw conflict('This event has already started, so it can no longer be changed.')
  }
}

export async function updateEvent(req, eventCode, body = {}) {
  const byRestaurant = req.user?.role === 'admin'
  const event = await transaction(async (db) => {
    const row = await findOwnedEvent(req, eventCode, db, { lock: true })
    assertChangeable(row)
    const form = readForm(body, {
      name: row.name,
      email: row.email,
      phone: row.phone,
      eventType: row.event_type,
      date: row.event_date,
      time: row.start_time.slice(0, 5),
      guestCount: row.guest_count,
      requirements: row.requirements,
    })
    await validateForm(form, db)
    await query('DELETE FROM event_slots WHERE event_id = ?', [row.id], db)
    await bookRoom(db, row.id, form)
    // A customer's change to an approved event goes back to the team for approval.
    const status = byRestaurant ? row.status : 'pending'
    await query(
      `UPDATE events SET name = ?, email = ?, phone = ?, event_type = ?, event_date = ?, start_time = ?, guest_count = ?,
         requirements = ?, status = ? WHERE id = ?`,
      [form.name.trim(), form.email.trim(), form.phone.trim(), form.eventType, form.date, form.time, form.guestCount, form.requirements.trim(), status, row.id],
      db,
    )
    const updated = await queryOne('SELECT * FROM events WHERE id = ?', [row.id], db)
    await notify(db, {
      userId: row.user_id,
      guestToken: row.guest_token,
      title: 'Event updated',
      message: byRestaurant
        ? `The restaurant updated your ${describe(updated)}.`
        : `Your ${describe(updated)} is waiting for approval again.`,
      link: '/reservations',
      source: byRestaurant ? 'restaurant' : 'customer',
    })
    return toEvent(updated)
  })
  publish('events', 'notifications')
  return event
}

async function changeStatus(req, eventCode, status) {
  const byRestaurant = req.user?.role === 'admin'
  const event = await transaction(async (db) => {
    const row = await findOwnedEvent(req, eventCode, db, { lock: true })
    assertChangeable(row)
    if (row.status === status) throw conflict(`Event ${code(row.id)} is already ${status}.`)
    await query('UPDATE events SET status = ? WHERE id = ?', [status, row.id], db)
    if (status === 'cancelled') await query('DELETE FROM event_slots WHERE event_id = ?', [row.id], db)

    const messages = {
      confirmed: { title: 'Event approved', message: `Your ${describe(row)} is approved. See you then!` },
      cancelled: byRestaurant
        ? { title: 'Event cancelled', message: `Your ${describe(row)} was cancelled by the restaurant. Call ${RESTAURANT.phone} to talk about other dates.` }
        : { title: 'Event cancelled', message: `You cancelled your ${describe(row)}.` },
    }
    await notify(db, {
      userId: row.user_id,
      guestToken: row.guest_token,
      ...messages[status],
      link: '/reservations',
      source: byRestaurant ? 'restaurant' : 'customer',
    })
    return loadEvent(row.id, db)
  })
  publish('events', 'notifications')
  return event
}

export function setEventStatus(req, eventCode, status) {
  if (status !== 'confirmed' && status !== 'cancelled') throw invalidFields({ status: 'Choose confirmed or cancelled.' })
  return changeStatus(req, eventCode, status)
}

export function cancelEvent(req, eventCode) {
  return changeStatus(req, eventCode, 'cancelled')
}
