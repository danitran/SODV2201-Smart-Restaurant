import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import helmet from 'helmet'
import { apiNotFound, errorHandler } from './middleware/errors.js'
import { healthRouter } from './routes/health.js'

const distDir = fileURLToPath(new URL('../../dist', import.meta.url))

export function createApp() {
  const app = express()
  app.set('trust proxy', 1)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:', 'https://images.unsplash.com'],
          'upgrade-insecure-requests': null,
        },
      },
    }),
  )
  app.use(express.json({ limit: '100kb' }))

  const api = express.Router()
  api.use(healthRouter)
  app.use('/api', api)
  app.use('/api', apiNotFound)

  if (existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get('/{*page}', (req, res) => res.sendFile('index.html', { root: distDir }))
  }

  app.use(errorHandler)
  return app
}
