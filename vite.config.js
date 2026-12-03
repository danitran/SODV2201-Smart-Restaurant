import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The dev server forwards /api to Express, on the PORT set in server/.env (4000 by default).
const serverEnv = new URL('./server/.env', import.meta.url)
const apiPort = (existsSync(serverEnv) && parseEnv(readFileSync(serverEnv, 'utf8')).PORT) || 4000

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.js', 'shared/**/*.test.js'],
  },
})
