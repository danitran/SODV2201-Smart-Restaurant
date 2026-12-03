import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import session from 'express-session'
import mysqlSessionStore from 'express-mysql-session'
import helmet from 'helmet'
import { config } from './config.js'
import { pool } from './db/pool.js'
import { loadUser } from './middleware/auth.js'
import { apiNotFound, errorHandler } from './middleware/errors.js'
import { adminRouter } from './routes/admin.js'
import { assistantRouter } from './routes/assistant.js'
import { authRouter } from './routes/auth.js'
import { eventsRouter } from './routes/events.js'
import { healthRouter } from './routes/health.js'
import { menuRouter } from './routes/menu.js'
import { notificationsRouter } from './routes/notifications.js'
import { ordersRouter } from './routes/orders.js'
import { reservationsRouter } from './routes/reservations.js'
import { streamRouter } from './routes/stream.js'
import { usersRouter } from './routes/users.js'

const distDir = fileURLToPath(new URL('../../dist', import.meta.url))
const MySQLStore = mysqlSessionStore(session)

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
  api.use(streamRouter)
  api.use(
    session({
      name: 'bb.sid',
      secret: config.session.secret,
      store: new MySQLStore(
        { expiration: config.session.maxAgeMs, clearExpired: !config.isTest, endConnectionOnClose: false },
        pool,
      ),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: config.session.maxAgeMs },
    }),
  )
  api.use(loadUser)
  api.use(authRouter)
  api.use(usersRouter)
  api.use(menuRouter)
  api.use(ordersRouter)
  api.use(reservationsRouter)
  api.use(eventsRouter)
  api.use(notificationsRouter)
  api.use(assistantRouter)
  api.use(adminRouter)
  app.use('/api', api)
  app.use('/api', apiNotFound)

  if (existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get('/{*page}', (req, res) => res.sendFile('index.html', { root: distDir }))
  }

  app.use(errorHandler)
  return app
}
