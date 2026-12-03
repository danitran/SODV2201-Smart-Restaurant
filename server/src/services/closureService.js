import { query, queryOne } from '../db/pool.js'
import { conflict, invalidFields, notFound } from '../utils/httpError.js'
import { formatDate, parseDateInput, toDateInputValue } from '../shared.js'
import { publish } from './live.js'

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(parseDateInput(value).getTime())

export async function listClosures() {
  const rows = await query('SELECT * FROM closures WHERE closed_date >= ? ORDER BY closed_date', [toDateInputValue(new Date())])
  return rows.map((row) => ({ date: row.closed_date, reason: row.reason }))
}

export async function assertOpen(date, db) {
  const closure = await queryOne('SELECT reason FROM closures WHERE closed_date = ?', [date], db)
  if (closure) {
    throw invalidFields({ date: `We are closed on ${formatDate(date)} (${closure.reason}). Please choose another day.` })
  }
}

export async function addClosure({ date, reason } = {}) {
  const errors = {}
  if (!isDate(date)) errors.date = 'Choose a date.'
  else if (date < toDateInputValue(new Date())) errors.date = 'Choose today or a later date.'
  const text = String(reason ?? '').trim()
  if (text.length < 3 || text.length > 100) errors.reason = 'Give a short reason (3 to 100 characters).'
  if (Object.keys(errors).length) throw invalidFields(errors)

  try {
    await query('INSERT INTO closures (closed_date, reason) VALUES (?, ?)', [date, text])
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw conflict(`${formatDate(date)} is already marked as closed.`)
    throw error
  }
  const { bookings } = await queryOne(
    `SELECT (SELECT COUNT(*) FROM reservations WHERE booking_date = ? AND status = 'confirmed')
          + (SELECT COUNT(*) FROM events WHERE event_date = ? AND status <> 'cancelled') AS bookings`,
    [date, date],
  )
  publish('closures')
  return { closure: { date, reason: text }, existingBookings: Number(bookings) }
}

export async function removeClosure(date) {
  const result = await query('DELETE FROM closures WHERE closed_date = ?', [isDate(date) ? date : ''])
  if (result.affectedRows === 0) throw notFound('That date is not marked as closed.')
  publish('closures')
}
