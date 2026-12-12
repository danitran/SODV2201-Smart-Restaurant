import { query, queryOne } from '../db/pool.js'
import { addDays, roundMoney, toDateInputValue } from '../shared.js'
import { toCode } from '../utils/params.js'
import {
  getFeedbackInLastDays,
  getOrdersInLastDays,
  getOrdersPerDay,
  getOrdersPerWeek,
  getPopularItems,
  getTodayStats,
  summarizeFeedback,
} from './analytics.js'
import { listMenu } from './menuService.js'

export const PERIODS = {
  week: { label: 'Last 7 days', days: 7 },
  month: { label: 'Last 4 weeks', days: 28 },
}

async function loadRecentOrders(now) {
  const firstDay = addDays(now, -28)
  firstDay.setHours(0, 0, 0, 0)
  const rows = await query('SELECT id, status, type, total, created_at FROM orders WHERE created_at >= ?', [firstDay])
  if (rows.length === 0) return []
  const lines = await query('SELECT order_id, menu_item_id, quantity FROM order_items WHERE order_id IN (?)', [rows.map((row) => row.id)])
  return rows.map((row) => ({
    id: toCode('ORD', row.id),
    status: row.status,
    type: row.type,
    total: Number(row.total),
    createdAt: row.created_at.toISOString(),
    items: lines.filter((line) => line.order_id === row.id).map((line) => ({ itemId: line.menu_item_id, quantity: line.quantity })),
  }))
}

export async function loadFeedback() {
  const rows = await query('SELECT * FROM feedback ORDER BY created_at')
  return rows.map((row) => ({
    id: row.id,
    orderId: toCode('ORD', row.order_id),
    name: row.name,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at.toISOString(),
  }))
}

export async function getDashboard(periodId = 'week', now = new Date()) {
  const period = PERIODS[periodId] ? periodId : 'week'
  const { label, days } = PERIODS[period]
  const [orders, feedback, menu] = await Promise.all([loadRecentOrders(now), loadFeedback(), listMenu()])
  const counts = await queryOne(
    `SELECT
       (SELECT COUNT(*) FROM orders WHERE status IN ('pending', 'preparing', 'ready')) AS active_orders,
       (SELECT COUNT(*) FROM events WHERE status = 'pending' AND event_date >= ?) AS waiting_events,
       (SELECT COUNT(*) FROM reservations WHERE status = 'confirmed' AND booking_date = ?) AS bookings_today,
       (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers`,
    [toDateInputValue(now), toDateInputValue(now)],
  )

  const periodOrders = getOrdersInLastDays(orders, days, now).filter((order) => order.status !== 'cancelled')
  const allReviews = summarizeFeedback(feedback)

  return {
    generatedAt: now.toISOString(),
    today: { ...getTodayStats(orders, now), activeOrders: Number(counts.active_orders) },
    waitingEvents: Number(counts.waiting_events),
    bookingsToday: Number(counts.bookings_today),
    customers: Number(counts.customers),
    ratings: { count: allReviews.count, average: allReviews.average },
    period: {
      id: period,
      label,
      orderCount: periodOrders.length,
      sales: roundMoney(periodOrders.reduce((sum, order) => sum + order.total, 0)),
      series: period === 'week' ? getOrdersPerDay(orders, 7, now) : getOrdersPerWeek(orders, 4, now),
      topDishes: getPopularItems(periodOrders, menu, { limit: 5 }).map(({ id, name, quantity }) => ({ id, name, quantity })),
      reviews: summarizeFeedback(getFeedbackInLastDays(feedback, days, now)),
    },
  }
}
