import { Router } from 'express'
import { config } from '../config.js'
import { resetDemoData } from '../db/reset.js'
import { requireAdmin } from '../middleware/auth.js'
import { getDashboard } from '../services/dashboardService.js'
import { publish } from '../services/live.js'
import { getFeedbackSentiment } from '../services/sentiment.js'
import { forbidden } from '../utils/httpError.js'

export const adminRouter = Router()

adminRouter.use('/admin', requireAdmin)

adminRouter.get('/admin/dashboard', async (req, res) => {
  res.json(await getDashboard(req.query.period))
})

adminRouter.get('/admin/feedback/sentiment', async (req, res) => {
  res.json(await getFeedbackSentiment(req.query.period))
})

adminRouter.post('/admin/reset-demo', async (req, res) => {
  if (!config.allowDemoReset) throw forbidden('Resetting the demo data is turned off on this server.')
  const counts = await resetDemoData()
  publish('menu', 'orders', 'reservations', 'events', 'notifications', 'feedback', 'closures', 'users')
  res.json({ counts })
})
