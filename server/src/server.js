import { config } from './config.js'
import { createApp } from './app.js'
import { pool } from './db/pool.js'

try {
  await pool.query('SELECT 1')
} catch (error) {
  const { host, port, user, database } = config.db
  console.error(`Could not connect to MySQL at ${host}:${port} (database "${database}", user "${user}"): ${error.message}`)
  console.error('Check that MySQL is running and that server/.env is filled in, then run "npm run db:setup" once.')
  process.exit(1)
}

const app = createApp()
const server = app.listen(config.port, () => {
  console.log(`Basil & Brick API running on http://localhost:${config.port}/api`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close()
    pool.end().finally(() => process.exit(0))
  })
}
