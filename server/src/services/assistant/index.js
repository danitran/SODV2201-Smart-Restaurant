import { config } from '../../config.js'
import { query } from '../../db/pool.js'
import { badRequest } from '../../utils/httpError.js'
import { toCode } from '../../utils/params.js'
import { listClosures } from '../closureService.js'
import { getPopularItems, listMenu } from '../menuService.js'
import { SUGGESTED_QUESTIONS } from './dataset.js'
import { askGemini } from './gemini.js'
import { getLocalReply } from './localAssistant.js'

export { SUGGESTED_QUESTIONS }

export const assistantEngine = () => (config.gemini.apiKey ? 'gemini' : 'local')

async function loadMyOrders(req) {
  const owner = req.user ? ['user_id = ?', req.user.id] : req.session.guestToken ? ['guest_token = ?', req.session.guestToken] : null
  if (!owner) return []
  const rows = await query(
    `SELECT id, type, status, created_at FROM orders WHERE ${owner[0]} AND status <> 'cancelled' ORDER BY created_at DESC, id DESC LIMIT 20`,
    [owner[1]],
  )
  if (rows.length === 0) return []
  const lines = await query('SELECT order_id, menu_item_id, name, quantity FROM order_items WHERE order_id IN (?) ORDER BY id', [rows.map((row) => row.id)])
  return rows.map((row) => ({
    id: toCode('ORD', row.id),
    type: row.type,
    status: row.status,
    createdAt: row.created_at,
    items: lines.filter((line) => line.order_id === row.id).map((line) => ({ itemId: line.menu_item_id, name: line.name, quantity: line.quantity })),
  }))
}

export async function buildContext(req) {
  const [menu, popular, closures, myOrders] = await Promise.all([
    listMenu(),
    getPopularItems({ days: 365, limit: 22 }),
    listClosures(),
    loadMyOrders(req),
  ])
  return { menu, popular, closures, myOrders, user: req.user }
}

function dishesMentioned(text, menu) {
  const lower = text.toLowerCase()
  return menu
    .map((item) => ({ id: item.id, at: lower.indexOf(item.name.toLowerCase()) }))
    .filter((match) => match.at >= 0)
    .sort((a, b) => a.at - b.at)
    .slice(0, 4)
    .map((match) => match.id)
}

const reportedErrors = new Set()

export async function getAssistantReply(req, message) {
  const text = String(message ?? '')
  if (text.length > 500) throw badRequest('Please keep your question under 500 characters.')
  const context = await buildContext(req)
  const local = getLocalReply(text, context)
  if (assistantEngine() === 'local' || local.intent === 'empty') return { ...local, source: 'local' }

  try {
    const answer = await askGemini(text, context)
    return { ...local, text: answer, itemIds: dishesMentioned(answer, context.menu), showSuggestions: false, source: 'gemini' }
  } catch (error) {
    const reason = error.name === 'AbortError' ? 'Gemini took too long to answer.' : error.message
    if (!reportedErrors.has(reason)) {
      reportedErrors.add(reason)
      console.warn(`AI assistant: using the built-in answers because ${reason}`)
    }
    return { ...local, source: 'local' }
  }
}
