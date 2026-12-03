import { defineConfig } from 'vitest/config'

const testEnv = { NODE_ENV: 'test', DB_NAME: 'smart_restaurant_test', TZ: 'America/Edmonton' }

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    globalSetup: ['test/globalSetup.js'],
    env: testEnv,
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
})

export { testEnv }
