import request from 'supertest'
import { afterAll, beforeAll } from 'vitest'
import { createApp } from '../src/app.js'
import { pool } from '../src/db/pool.js'
import { resetDemoData } from '../src/db/reset.js'
import { addDays, DEMO_ACCOUNTS, toDateInputValue } from '../src/shared.js'

export const app = createApp()
export const guest = () => request.agent(app)

export async function signIn(email, password) {
  const agent = request.agent(app)
  await agent.post('/api/auth/login').send({ email, password }).expect(200)
  return agent
}

export const asAdmin = () => signIn(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password)
export const asCustomer = () => signIn(DEMO_ACCOUNTS.customer.email, DEMO_ACCOUNTS.customer.password)

// A date this many days ahead that is not one of the seeded closed days.
export function openDate(days) {
  let date = addDays(new Date(), days)
  while (['12-25', '01-01'].includes(toDateInputValue(date).slice(5))) date = addDays(date, 1)
  return toDateInputValue(date)
}

export const contact = { name: 'Kim Ho', email: 'kim.ho@example.com', phone: '403-555-0170' }

export function withFreshDatabase() {
  beforeAll(() => resetDemoData())
  afterAll(() => pool.end())
}
