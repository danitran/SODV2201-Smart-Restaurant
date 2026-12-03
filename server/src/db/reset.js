import { pool } from './pool.js'
import { seedDatabase } from './seed.js'
import { TABLES } from './setup.js'

export async function resetDemoData(now = new Date()) {
  const connection = await pool.getConnection()
  try {
    await connection.query('SET FOREIGN_KEY_CHECKS = 0')
    for (const table of TABLES.filter((name) => name !== 'sessions')) {
      await connection.query(`TRUNCATE TABLE ${table}`)
    }
    await connection.query('SET FOREIGN_KEY_CHECKS = 1')
    return await seedDatabase(connection, now)
  } finally {
    await connection.query('SET FOREIGN_KEY_CHECKS = 1')
    connection.release()
  }
}
