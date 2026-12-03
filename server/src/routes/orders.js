import { Router } from 'express'
import { requireAdmin } from '../middleware/auth.js'
import {
  addOrderItem,
  cancelOrder,
  getOrder,
  listOrders,
  placeOrder,
  removeOrderItem,
  submitFeedback,
  updateOrderItem,
  updateOrderStatus,
} from '../services/orderService.js'

export const ordersRouter = Router()

ordersRouter.get('/orders', async (req, res) => {
  res.json({ orders: await listOrders(req, req.query) })
})

ordersRouter.post('/orders', async (req, res) => {
  res.status(201).json({ order: await placeOrder(req, req.body) })
})

ordersRouter.get('/orders/:code', async (req, res) => {
  res.json({ order: await getOrder(req, req.params.code) })
})

ordersRouter.post('/orders/:code/items', async (req, res) => {
  res.json({ order: await addOrderItem(req, req.params.code, req.body) })
})

ordersRouter.patch('/orders/:code/items/:itemId', async (req, res) => {
  res.json({ order: await updateOrderItem(req, req.params.code, req.params.itemId, req.body) })
})

ordersRouter.delete('/orders/:code/items/:itemId', async (req, res) => {
  res.json({ order: await removeOrderItem(req, req.params.code, req.params.itemId) })
})

ordersRouter.post('/orders/:code/cancel', async (req, res) => {
  res.json({ order: await cancelOrder(req, req.params.code) })
})

ordersRouter.patch('/orders/:code/status', requireAdmin, async (req, res) => {
  res.json({ order: await updateOrderStatus(req.params.code, req.body?.status) })
})

ordersRouter.post('/orders/:code/feedback', async (req, res) => {
  res.status(201).json({ order: await submitFeedback(req, req.params.code, req.body) })
})
