import { HttpError } from '../utils/httpError.js'

const DATABASE_DOWN = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR'])

export function apiNotFound(req, res) {
  res.status(404).json({ error: { message: `No API route for ${req.method} ${req.originalUrl}.` } })
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)

  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: { message: error.message, fields: error.fields } })
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'The request body is not valid JSON.' } })
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: { message: 'The request body is too large.' } })
  }
  if (DATABASE_DOWN.has(error.code)) {
    console.error(`Database error (${error.code}): ${error.message}`)
    return res.status(503).json({ error: { message: 'The database is not available right now. Please try again in a moment.' } })
  }

  console.error(error)
  res.status(500).json({ error: { message: 'Something went wrong on the server. Please try again.' } })
}
