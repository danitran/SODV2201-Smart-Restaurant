import { Router } from 'express'
import { requireAdmin, requireAuth, signOut } from '../middleware/auth.js'
import {
  changePassword,
  createUser,
  deleteOwnAccount,
  deleteUser,
  getUser,
  listUsers,
  updateProfile,
  updateUserByAdmin,
} from '../services/userService.js'
import { forbidden } from '../utils/httpError.js'
import { parseId } from '../utils/params.js'

export const usersRouter = Router()

usersRouter.get('/users/me', requireAuth, (req, res) => {
  res.json({ user: req.user })
})

usersRouter.patch('/users/me', requireAuth, async (req, res) => {
  res.json({ user: await updateProfile(req.user.id, req.body) })
})

usersRouter.put('/users/me/password', requireAuth, async (req, res) => {
  await changePassword(req.user.id, req.body)
  res.status(204).end()
})

usersRouter.delete('/users/me', requireAuth, async (req, res) => {
  await deleteOwnAccount(req.user.id, req.body?.password)
  await signOut(req)
  res.clearCookie('bb.sid')
  res.status(204).end()
})

usersRouter.get('/users', requireAdmin, async (req, res) => {
  res.json({ users: await listUsers({ search: req.query.search, role: req.query.role }) })
})

usersRouter.post('/users', requireAdmin, async (req, res) => {
  res.status(201).json({ user: await createUser(req.body) })
})

usersRouter.get('/users/:id', requireAuth, async (req, res) => {
  const id = parseId(req.params.id, 'account')
  if (req.user.role !== 'admin' && req.user.id !== id) throw forbidden('You can only view your own account.')
  res.json({ user: await getUser(id) })
})

usersRouter.patch('/users/:id', requireAdmin, async (req, res) => {
  res.json({ user: await updateUserByAdmin(parseId(req.params.id, 'account'), req.body) })
})

usersRouter.delete('/users/:id', requireAdmin, async (req, res) => {
  await deleteUser(parseId(req.params.id, 'account'), { requestedBy: req.user })
  res.status(204).end()
})
