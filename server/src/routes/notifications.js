import { Router } from 'express'
import { listNotifications, markAllRead } from '../services/notificationService.js'

export const notificationsRouter = Router()

notificationsRouter.get('/notifications', async (req, res) => {
  res.json({ notifications: await listNotifications(req) })
})

notificationsRouter.post('/notifications/read-all', async (req, res) => {
  await markAllRead(req)
  res.status(204).end()
})
