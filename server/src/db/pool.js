import mysql from 'mysql2/promise'
import { config } from '../config.js'

const isLocalDatabase = ['127.0.0.1', 'localhost', '::1'].includes(config.db.host)

export const pool = mysql.createPool({
  ...config.db,
  // MySQL 8 sends its public key for password login; on this machine nobody can intercept it.
  allowPublicKeyRetrieval: isLocalDatabase,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  timezone: 'Z',
  dateStrings: ['DATE'],
  decimalNumbers: true,
})

// Store every timestamp in UTC so NOW() and column defaults match the values sent from Node.
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'")
})

export async function query(sql, params = [], db = pool) {
  const [rows] = await db.query(sql, params)
  return rows
}

export async function queryOne(sql, params = [], db = pool) {
  const rows = await query(sql, params, db)
  return rows[0] ?? null
}

export async function transaction(work) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}
