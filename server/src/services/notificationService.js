import { query } from '../db/pool.js'
import { ownerFilter } from '../middleware/auth.js'

export async function notify(db, { userId = null, guestToken = null, title, message, link = '', source = 'customer' }) {
  if (!userId && !guestToken) return
  await query(
    'INSERT INTO notifications (user_id, guest_token, title, message, link, source) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, guestToken, title, message.slice(0, 300), link, source],
    db,
  )
}

export async function listNotifications(req) {
  if (req.user?.role === 'admin') return []
  const owner = ownerFilter(req)
  const rows = await query(
    `SELECT * FROM notifications WHERE ${owner.sql} ORDER BY created_at DESC, id DESC LIMIT 30`,
    owner.params,
  )
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    message: row.message,
    link: row.link,
    source: row.source,
    read: Boolean(row.is_read),
    createdAt: row.created_at,
  }))
}

export async function markAllRead(req) {
  if (req.user?.role === 'admin') return
  const owner = ownerFilter(req)
  await query(`UPDATE notifications SET is_read = TRUE WHERE ${owner.sql} AND is_read = FALSE`, owner.params)
}
