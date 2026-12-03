import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import mysql from 'mysql2/promise'
import { config } from '../config.js'
import { DEMO_ACCOUNTS } from '../shared.js'
import { seedDatabase } from './seed.js'

export const TABLES = [
  'sessions', 'notifications', 'event_slots', 'events', 'reservation_slots', 'reservations', 'feedback',
  'order_status_history', 'order_items', 'orders', 'closures', 'restaurant_tables', 'menu_items', 'users',
]

export async function setupDatabase(database = config.db.database, now = new Date()) {
  if (!/^\w+$/.test(database)) throw new Error(`"${database}" is not a valid database name. Use letters, numbers and underscores.`)
  const { host, port, user, password } = config.db
  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(host),
    multipleStatements: true,
    timezone: 'Z',
    dateStrings: ['DATE'],
  })
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`)
    await connection.query(`USE \`${database}\``)
    await connection.query("SET time_zone = '+00:00'")
    await connection.query(`SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS ${TABLES.join(', ')}; SET FOREIGN_KEY_CHECKS = 1`)
    await connection.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
    return await seedDatabase(connection, now)
  } finally {
    await connection.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const counts = await setupDatabase()
    console.log(
      `Database "${config.db.database}" is ready: ${counts.dishes} dishes, ${counts.users} users, ${counts.orders} orders, ${counts.reservations} table bookings and ${counts.events} events.`,
    )
    console.log(`Admin: ${DEMO_ACCOUNTS.admin.email} / ${DEMO_ACCOUNTS.admin.password}   Customer: ${DEMO_ACCOUNTS.customer.email} / ${DEMO_ACCOUNTS.customer.password}`)
  } catch (error) {
    console.error(`Database setup failed: ${error.message}`)
    console.error('Check that MySQL is running and that DB_USER and DB_PASSWORD in server/.env are correct.')
    process.exitCode = 1
  }
}
