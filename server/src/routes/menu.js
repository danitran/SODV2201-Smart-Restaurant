import { Router } from 'express'
import { requireAdmin } from '../middleware/auth.js'
import {
  createMenuItem,
  deleteMenuItem,
  getMenuItem,
  getPopularItems,
  searchMenu,
  setAvailability,
  setTodaysSpecial,
  updateMenuItem,
} from '../services/menuService.js'

export const menuRouter = Router()

menuRouter.get('/menu', async (req, res) => {
  res.json({ items: await searchMenu(new URLSearchParams(req.query)) })
})

menuRouter.get('/menu/popular', async (req, res) => {
  const { days, limit, category } = req.query
  res.json({ items: await getPopularItems({ days, limit, category: typeof category === 'string' ? category : '' }) })
})

menuRouter.get('/menu/:id', async (req, res) => {
  res.json({ item: await getMenuItem(req.params.id) })
})

menuRouter.post('/menu', requireAdmin, async (req, res) => {
  res.status(201).json({ item: await createMenuItem(req.body) })
})

menuRouter.put('/menu/:id', requireAdmin, async (req, res) => {
  res.json({ item: await updateMenuItem(req.params.id, req.body) })
})

menuRouter.patch('/menu/:id/availability', requireAdmin, async (req, res) => {
  res.json({ item: await setAvailability(req.params.id, req.body?.available) })
})

menuRouter.put('/menu/:id/special', requireAdmin, async (req, res) => {
  res.json({ item: await setTodaysSpecial(req.params.id) })
})

menuRouter.delete('/menu/:id', requireAdmin, async (req, res) => {
  await deleteMenuItem(req.params.id)
  res.status(204).end()
})
