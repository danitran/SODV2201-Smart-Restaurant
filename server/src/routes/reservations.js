import { Router } from 'express'
import { requireAdmin } from '../middleware/auth.js'
import { addClosure, listClosures, removeClosure } from '../services/closureService.js'
import {
  cancelReservation,
  createReservation,
  getReservation,
  getTableAvailability,
  listReservations,
  updateReservation,
} from '../services/reservationService.js'

export const reservationsRouter = Router()

reservationsRouter.get('/reservations/availability', async (req, res) => {
  res.json(await getTableAvailability(req.query))
})

reservationsRouter.get('/reservations', async (req, res) => {
  res.json({ reservations: await listReservations(req, req.query) })
})

reservationsRouter.post('/reservations', async (req, res) => {
  res.status(201).json({ reservation: await createReservation(req, req.body) })
})

reservationsRouter.get('/reservations/:code', async (req, res) => {
  res.json({ reservation: await getReservation(req, req.params.code) })
})

reservationsRouter.patch('/reservations/:code', async (req, res) => {
  res.json({ reservation: await updateReservation(req, req.params.code, req.body) })
})

reservationsRouter.post('/reservations/:code/cancel', async (req, res) => {
  res.json({ reservation: await cancelReservation(req, req.params.code) })
})

reservationsRouter.get('/closures', async (req, res) => {
  res.json({ closures: await listClosures() })
})

reservationsRouter.post('/closures', requireAdmin, async (req, res) => {
  res.status(201).json(await addClosure(req.body))
})

reservationsRouter.delete('/closures/:date', requireAdmin, async (req, res) => {
  await removeClosure(req.params.date)
  res.status(204).end()
})
