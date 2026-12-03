import { randomBytes } from 'node:crypto'
import { claimGuestRecords, findUserById } from '../services/userService.js'
import { forbidden, unauthorized } from '../utils/httpError.js'

export async function loadUser(req, res, next) {
  req.user = null
  const userId = req.session?.userId
  if (userId) {
    req.user = await findUserById(userId)
    if (!req.user) delete req.session.userId
  }
  next()
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized())
  next()
}

export function requireAdmin(req, res, next) {
  if (!req.user) return next(unauthorized())
  if (req.user.role !== 'admin') return next(forbidden('Only restaurant staff can do that.'))
  next()
}

// Guests get a random token in their session, so they can see only the orders and bookings they made.
export function getOwner(req, { create = false } = {}) {
  if (req.user) return { userId: req.user.id, guestToken: null }
  if (create) req.session.guestToken ??= randomBytes(16).toString('hex')
  return { userId: null, guestToken: req.session.guestToken ?? null }
}

export function ownsRecord(req, row) {
  if (req.user?.role === 'admin') return true
  if (req.user) return row.user_id === req.user.id
  return Boolean(row.guest_token) && row.guest_token === req.session.guestToken
}

export function ownerFilter(req, alias) {
  const column = (name) => (alias ? `${alias}.${name}` : name)
  if (req.user?.role === 'admin') return { sql: 'TRUE', params: [] }
  if (req.user) return { sql: `${column('user_id')} = ?`, params: [req.user.id] }
  if (req.session.guestToken) return { sql: `${column('guest_token')} = ?`, params: [req.session.guestToken] }
  return { sql: 'FALSE', params: [] }
}

const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((error) => (error ? reject(error) : resolve())))

export async function signIn(req, user) {
  const guestToken = req.session.guestToken
  await regenerate(req)
  req.session.userId = user.id
  if (guestToken) await claimGuestRecords(guestToken, user.id)
}

export function signOut(req) {
  return new Promise((resolve, reject) => req.session.destroy((error) => (error ? reject(error) : resolve())))
}
