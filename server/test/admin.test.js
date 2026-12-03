import { describe, expect, it } from 'vitest'
import { asAdmin, asCustomer, contact, guest, withFreshDatabase } from './helpers.js'

withFreshDatabase()

describe('admin dashboard', () => {
  it('summarises today, the kitchen and bookings from the database', async () => {
    const { body } = await (await asAdmin()).get('/api/admin/dashboard').expect(200)
    expect(body.today.activeOrders).toBe(5)
    expect(body.waitingEvents).toBe(2)
    expect(body.customers).toBe(4)
    expect(body.ratings.count).toBe(22)
    expect(body.period).toMatchObject({ id: 'week', label: 'Last 7 days' })
    expect(body.period.series).toHaveLength(7)
    expect(body.period.topDishes[0].name).toBe('Chicken Alfredo')
    expect(body.period.reviews.summary).toMatch(/^Customers rate us/)
  })

  it('switches to weekly totals for the last four weeks', async () => {
    const { body } = await (await asAdmin()).get('/api/admin/dashboard?period=month')
    expect(body.period.series.map((week) => week.label)).toEqual(['3 wk ago', '2 wk ago', '1 wk ago', 'This week'])
  })

  it('counts a new order straight away', async () => {
    const admin = await asAdmin()
    const before = (await admin.get('/api/admin/dashboard')).body.today.activeOrders
    await guest().post('/api/orders').send({ type: 'pickup', customer: contact, items: [{ itemId: 'lemonade', quantity: 1 }] })
    expect((await admin.get('/api/admin/dashboard')).body.today.activeOrders).toBe(before + 1)
  })

  it('is for admins only', async () => {
    expect((await guest().get('/api/admin/dashboard')).status).toBe(401)
    expect((await (await asCustomer()).post('/api/admin/reset-demo')).status).toBe(403)
  })

  it('restores the demo data', async () => {
    const admin = await asAdmin()
    const { body } = await admin.post('/api/admin/reset-demo').expect(200)
    expect(body.counts).toMatchObject({ dishes: 22, users: 5 })
    expect((await admin.get('/api/admin/dashboard')).body.today.activeOrders).toBe(5)
  })
})

describe('health and errors', () => {
  it('reports the database status', async () => {
    expect((await guest().get('/api/health')).body).toEqual({ status: 'ok', database: 'up' })
  })

  it('answers unknown routes and bad JSON with JSON errors', async () => {
    expect((await guest().get('/api/nothing-here')).status).toBe(404)
    const res = await guest().post('/api/orders').set('Content-Type', 'application/json').send('{bad json')
    expect(res.status).toBe(400)
    expect(res.body.error.message).toBe('The request body is not valid JSON.')
  })
})
