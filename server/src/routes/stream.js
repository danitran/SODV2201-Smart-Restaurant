import { Router } from 'express'
import { streamUpdates } from '../services/live.js'

export const streamRouter = Router()

streamRouter.get('/stream', streamUpdates)
