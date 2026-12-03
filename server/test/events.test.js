import { describe, expect, it } from 'vitest'
import { asAdmin, contact, guest, openDate, withFreshDatabase } from './helpers.js'

withFreshDatabase()

const day = openDate(25)
const request = (agent, event) =>
  agent.post('/api/events').send({ ...contact, eventType: 'birthday', date: day, time: '18:00', guestCount: 20, requirements: 'Cake at 8 pm', ...event })

describe('requesting an event', () => {
  it('checks the notice period, start time, size and type', async () => {
    const res = await request(guest(), { date: openDate(1), time: '20:00', guestCount: 5, eventType: 'wedding' })
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['date', 'eventType', 'guestCount', 'time'])
  })

  it('creates a pending request and tells the customer', async () => {
    const agent = guest()
    const res = await request(agent).expect(201)
    expect(res.body.event).toMatchObject({ status: 'pending', eventLabel: 'Birthday party', guestCount: 20, requirements: 'Cake at 8 pm' })
    expect(res.body.event.id).toMatch(/^EVT-\d+$/)
    expect((await agent.get('/api/notifications')).body.notifications[0].title).toBe('Event request received')
  })

  it('never lets two events overlap in the private room', async () => {
    expect((await request(guest(), { time: '16:00', eventType: 'corporate' })).status).toBe(409)
    expect((await request(guest(), { time: '19:00' })).status).toBe(409)
    expect((await request(guest(), { time: '14:30', eventType: 'corporate' })).status).toBe(201)
    const { body } = await guest().get(`/api/events/availability?date=${day}`)
    expect(body.slots.filter((slot) => slot.available).map((slot) => slot.time)).toEqual(['11:00', '11:30'])
  })
})

describe('approving and changing events', () => {
  it('only admins approve, and a customer change goes back for approval', async () => {
    const agent = guest()
    const { body } = await request(agent, { date: openDate(26), time: '12:00' })
    const id = body.event.id
    expect((await agent.patch(`/api/events/${id}/status`).send({ status: 'confirmed' })).status).toBe(401)

    const admin = await asAdmin()
    const approved = await admin.patch(`/api/events/${id}/status`).send({ status: 'confirmed' })
    expect(approved.body.event.status).toBe('confirmed')
    expect((await agent.get('/api/notifications')).body.notifications[0]).toMatchObject({ title: 'Event approved', source: 'restaurant' })

    const moved = await agent.patch(`/api/events/${id}`).send({ time: '13:00', guestCount: 24 })
    expect(moved.body.event).toMatchObject({ time: '13:00', guestCount: 24, status: 'pending' })
  })

  it('cancelling frees the room', async () => {
    const agent = guest()
    const date = openDate(27)
    const { body } = await request(agent, { date, time: '17:00' })
    expect((await request(guest(), { date, time: '18:00' })).status).toBe(409)
    await agent.post(`/api/events/${body.event.id}/cancel`).expect(200)
    expect((await agent.post(`/api/events/${body.event.id}/cancel`)).status).toBe(409)
    expect((await request(guest(), { date, time: '18:00' })).status).toBe(201)
  })

  it('admins see every request and can filter them', async () => {
    const admin = await asAdmin()
    const pending = (await admin.get('/api/events?status=pending')).body.events
    expect(pending.length).toBeGreaterThanOrEqual(4)
    expect(pending.every((event) => event.status === 'pending')).toBe(true)
    expect((await guest().get('/api/events')).body.events).toEqual([])
  })
})
