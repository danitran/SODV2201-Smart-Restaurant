import { Router } from 'express'
import { signIn, signOut } from '../middleware/auth.js'
import { signInLimiter, signUpLimiter } from '../middleware/rateLimits.js'
import { registerCustomer, verifyCredentials } from '../services/userService.js'

export const authRouter = Router()

authRouter.get('/auth/me', (req, res) => {
  res.json({ user: req.user })
})

authRouter.post('/auth/register', signUpLimiter, async (req, res) => {
  const user = await registerCustomer(req.body)
  await signIn(req, user)
  res.status(201).json({ user })
})

authRouter.post('/auth/login', signInLimiter, async (req, res) => {
  const user = await verifyCredentials(req.body?.email, req.body?.password)
  await signIn(req, user)
  res.json({ user })
})

authRouter.post('/auth/logout', async (req, res) => {
  await signOut(req)
  res.clearCookie('bb.sid')
  res.status(204).end()
})
