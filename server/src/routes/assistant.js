import { Router } from 'express'
import { assistantLimiter } from '../middleware/rateLimits.js'
import { assistantEngine, getAssistantReply, SUGGESTED_QUESTIONS } from '../services/assistant/index.js'

export const assistantRouter = Router()

assistantRouter.get('/assistant', (req, res) => {
  res.json({ engine: assistantEngine(), suggestions: SUGGESTED_QUESTIONS })
})

assistantRouter.post('/assistant', assistantLimiter, async (req, res) => {
  res.json({ reply: await getAssistantReply(req, req.body?.message) })
})
