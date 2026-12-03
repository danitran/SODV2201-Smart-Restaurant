import { rateLimit } from 'express-rate-limit'
import { config } from '../config.js'

const limiter = ({ windowMinutes, limit, message, skipSuccessfulRequests = false }) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests,
    skip: () => !config.rateLimits,
    message: { error: { message } },
  })

export const signInLimiter = limiter({
  windowMinutes: 15,
  limit: 10,
  skipSuccessfulRequests: true,
  message: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
})

export const signUpLimiter = limiter({
  windowMinutes: 60,
  limit: 10,
  message: 'Too many new accounts from this device. Please try again later.',
})

export const assistantLimiter = limiter({
  windowMinutes: 1,
  limit: 20,
  message: 'The assistant needs a short break. Please ask again in a minute.',
})
