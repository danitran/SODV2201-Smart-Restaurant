import { Router } from 'express'
import { requireAdmin } from '../middleware/auth.js'
import {
  cancelEvent,
  getEvent,
  getEventAvailability,
  listEvents,
  requestEvent,
  setEventStatus,
  updateEvent,
} from '../services/eventService.js'

export const eventsRouter = Router()

eventsRouter.get('/events/availability', async (req, res) => {
  res.json(await getEventAvailability(req.query))
})

eventsRouter.get('/events', async (req, res) => {
  res.json({ events: await listEvents(req, req.query) })
})

eventsRouter.post('/events', async (req, res) => {
  res.status(201).json({ event: await requestEvent(req, req.body) })
})

eventsRouter.get('/events/:code', async (req, res) => {
  res.json({ event: await getEvent(req, req.params.code) })
})

eventsRouter.patch('/events/:code', async (req, res) => {
  res.json({ event: await updateEvent(req, req.params.code, req.body) })
})

eventsRouter.post('/events/:code/cancel', async (req, res) => {
  res.json({ event: await cancelEvent(req, req.params.code) })
})

eventsRouter.patch('/events/:code/status', requireAdmin, async (req, res) => {
  res.json({ event: await setEventStatus(req, req.params.code, req.body?.status) })
})
