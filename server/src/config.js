import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

// Dates and booking times follow the restaurant's clock, wherever the server runs.
process.env.TZ ||= 'America/Edmonton'

const env = process.env
const isProduction = env.NODE_ENV === 'production'
const isTest = env.NODE_ENV === 'test'

if (isProduction && !env.SESSION_SECRET) {
  throw new Error('Set SESSION_SECRET in server/.env before starting in production mode.')
}

export const config = {
  isProduction,
  isTest,
  port: Number(env.PORT) || 4000,
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT) || 3306,
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD ?? '',
    database: env.DB_NAME || 'smart_restaurant',
  },
  session: {
    secret: env.SESSION_SECRET || 'dev-only-secret-change-me',
    maxAgeMs: 7 * 24 * 60 * 60 * 1000,
  },
  gemini: {
    apiKey: env.GEMINI_API_KEY || '',
    model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    timeoutMs: Number(env.GEMINI_TIMEOUT_MS) || 8000,
  },
  allowDemoReset: env.ALLOW_DEMO_RESET !== 'false',
  rateLimits: !isTest,
}
