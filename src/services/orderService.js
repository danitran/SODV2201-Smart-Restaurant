import { api } from './api.js'

export { getStatusLabel } from '@shared/orders.js'

const path = (id) => `/orders/${encodeURIComponent(id)}`
const item = (id, itemId) => `${path(id)}/items/${encodeURIComponent(itemId)}`

export const fetchOrders = async () => (await api.get('/orders')).orders
export const fetchOrder = async (id) => (await api.get(path(id))).order
export const placeOrder = async (input) => (await api.post('/orders', input)).order
export const addOrderItem = async (id, itemId, quantity = 1) => (await api.post(`${path(id)}/items`, { itemId, quantity })).order
export const updateOrderItem = async (id, itemId, quantity) => (await api.patch(item(id, itemId), { quantity })).order
export const removeOrderItem = async (id, itemId) => (await api.delete(item(id, itemId))).order
export const cancelOrder = async (id) => (await api.post(`${path(id)}/cancel`)).order
export const updateOrderStatus = async (id, status) => (await api.patch(`${path(id)}/status`, { status })).order
export const submitFeedback = async (id, feedback) => (await api.post(`${path(id)}/feedback`, feedback)).order
