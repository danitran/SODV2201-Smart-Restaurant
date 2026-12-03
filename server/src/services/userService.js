import bcrypt from 'bcryptjs'
import { query, queryOne } from '../db/pool.js'
import { conflict, forbidden, invalidFields, notFound, unauthorized } from '../utils/httpError.js'
import { DIETARY_TAGS, hasErrors, validateProfile, validateRegistration } from '../shared.js'
import { publish } from './live.js'

const ROLES = ['customer', 'admin']
const KNOWN_DIETS = new Set(DIETARY_TAGS.map((tag) => tag.id))
const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase()

export function toPublicUser(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    role: row.role,
    preferences: { dietary: row.dietary_preferences ?? [] },
    createdAt: row.created_at,
    ...(row.order_count !== undefined && { orderCount: Number(row.order_count), lastOrderAt: row.last_order_at }),
  }
}

export async function findUserById(id) {
  return toPublicUser(await queryOne('SELECT * FROM users WHERE id = ?', [id]))
}

export async function getUser(id) {
  const user = await findUserById(id)
  if (!user) throw notFound('This account was not found.')
  return user
}

export async function verifyCredentials(email, password) {
  const row = await queryOne('SELECT * FROM users WHERE email = ?', [normalizeEmail(email)])
  const matches = row && (await bcrypt.compare(String(password ?? ''), row.password_hash))
  if (!matches) throw unauthorized('Email or password is incorrect.')
  return toPublicUser(row)
}

async function insertUser({ name, email, phone, password, role = 'customer' }) {
  try {
    const result = await query('INSERT INTO users (name, email, phone, role, password_hash) VALUES (?, ?, ?, ?, ?)', [
      name.trim(),
      normalizeEmail(email),
      phone.trim(),
      role,
      await bcrypt.hash(password, 10),
    ])
    publish('users')
    return findUserById(result.insertId)
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw conflict('An account with this email already exists.', { email: 'An account with this email already exists. Sign in instead.' })
    }
    throw error
  }
}

export async function registerCustomer(form = {}) {
  const errors = validateRegistration(form)
  if (hasErrors(errors)) throw invalidFields(errors)
  return insertUser({ ...form, role: 'customer' })
}

export async function createUser(form = {}) {
  const errors = validateRegistration({ ...form, confirmPassword: form.password })
  if (!ROLES.includes(form.role)) errors.role = 'Choose customer or admin.'
  if (hasErrors(errors)) throw invalidFields(errors)
  return insertUser(form)
}

function validateProfileChanges(changes) {
  const errors = validateProfile(changes)
  if ((changes.address ?? '').length > 200) errors.address = 'Keep the address under 200 characters.'
  const dietary = changes.preferences?.dietary ?? []
  if (!Array.isArray(dietary) || dietary.some((diet) => !KNOWN_DIETS.has(diet))) {
    errors.dietary = 'Choose dietary preferences from the list.'
  }
  return errors
}

export async function updateProfile(userId, changes = {}) {
  const errors = validateProfileChanges(changes)
  if (hasErrors(errors)) throw invalidFields(errors)
  await query('UPDATE users SET name = ?, phone = ?, address = ?, dietary_preferences = ? WHERE id = ?', [
    changes.name.trim(),
    (changes.phone ?? '').trim(),
    (changes.address ?? '').trim(),
    JSON.stringify([...new Set(changes.preferences?.dietary ?? [])]),
    userId,
  ])
  return getUser(userId)
}

export async function changePassword(userId, { currentPassword, newPassword } = {}) {
  const row = await queryOne('SELECT password_hash FROM users WHERE id = ?', [userId])
  if (!row) throw notFound('This account was not found.')
  if (!(await bcrypt.compare(String(currentPassword ?? ''), row.password_hash))) {
    throw invalidFields({ currentPassword: 'Your current password is not correct.' })
  }
  if (String(newPassword ?? '').length < 6) throw invalidFields({ newPassword: 'Use at least 6 characters.' })
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(newPassword, 10), userId])
}

async function assertNotLastAdmin(user, message) {
  if (user.role !== 'admin') return
  const { admins } = await queryOne("SELECT COUNT(*) AS admins FROM users WHERE role = 'admin'")
  if (admins <= 1) throw conflict(message)
}

export async function updateUserByAdmin(id, changes = {}) {
  const user = await getUser(id)
  const errors = validateProfileChanges({ ...changes, preferences: changes.preferences ?? user.preferences })
  const role = changes.role ?? user.role
  if (!ROLES.includes(role)) errors.role = 'Choose customer or admin.'
  if (hasErrors(errors)) throw invalidFields(errors)
  if (role !== user.role) await assertNotLastAdmin(user, 'The restaurant needs at least one admin, so this account must stay an admin.')

  await query('UPDATE users SET name = ?, phone = ?, address = ?, role = ? WHERE id = ?', [
    changes.name.trim(),
    (changes.phone ?? '').trim(),
    (changes.address ?? user.address).trim(),
    role,
    id,
  ])
  publish('users')
  return getUser(id)
}

export async function deleteUser(id, { requestedBy }) {
  const user = await getUser(id)
  if (requestedBy.role === 'admin' && requestedBy.id === id) {
    throw forbidden('You cannot delete your own account from the admin page.')
  }
  await assertNotLastAdmin(user, 'The restaurant needs at least one admin, so this account cannot be deleted.')
  await query('DELETE FROM users WHERE id = ?', [id])
  publish('users')
  return user
}

export async function deleteOwnAccount(userId, password) {
  const row = await queryOne('SELECT * FROM users WHERE id = ?', [userId])
  if (!row) throw notFound('This account was not found.')
  if (!(await bcrypt.compare(String(password ?? ''), row.password_hash))) {
    throw invalidFields({ password: 'Your password is not correct.' })
  }
  await assertNotLastAdmin(toPublicUser(row), 'The restaurant needs at least one admin, so this account cannot be deleted.')
  await query('DELETE FROM users WHERE id = ?', [userId])
  publish('users')
}

export async function listUsers({ search = '', role = '' } = {}) {
  const term = `%${String(search).trim()}%`
  const rows = await query(
    `SELECT u.*, COUNT(o.id) AS order_count, MAX(o.created_at) AS last_order_at
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     WHERE (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)
       AND (? = '' OR u.role = ?)
     GROUP BY u.id
     ORDER BY u.role = 'admin' DESC, u.created_at DESC`,
    [term, term, term, ROLES.includes(role) ? role : '', role],
  )
  return rows.map(toPublicUser)
}

// Orders and bookings made before signing in move into the account.
export async function claimGuestRecords(guestToken, userId) {
  for (const table of ['orders', 'reservations', 'events', 'notifications']) {
    await query(`UPDATE ${table} SET user_id = ?, guest_token = NULL WHERE guest_token = ?`, [userId, guestToken])
  }
}
