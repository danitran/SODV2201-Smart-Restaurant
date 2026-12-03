import { testEnv } from '../vitest.config.js'

export default async function setup() {
  Object.assign(process.env, testEnv)
  const { config } = await import('../src/config.js')
  const { setupDatabase } = await import('../src/db/setup.js')
  await setupDatabase(config.db.database)
}
