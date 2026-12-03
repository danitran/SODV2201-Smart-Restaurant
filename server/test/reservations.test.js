import { describe, expect, it } from 'vitest'
import { asAdmin, asCustomer, contact, guest, openDate, withFreshDatabase } from './helpers.js'

withFreshDatabase()

const day = openDate(21)
const book = (agent, booking) => agent.post('/api/reservations').send({ ...contact, date: day, time: '19:00', partySize: 2, ...booking })

describe('booking a table', () => {
  it('validates the date, time and party size', async () => {
    const res = await book(guest(), { date: '2020-01-01', time: '23:00', partySize: 40 })
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['date', 'partySize', 'time'])
  })

  it('confirms the booking and picks the smallest table that fits', async () => {
    const res = await book(guest(), { partySize: 3, time: '12:00' }).expect(201)
    expect(res.body.reservation).toMatchObject({ status: 'confirmed', table: 'T5', partySize: 3 })
    expect(res.body.reservation.id).toMatch(/^RES-\d+$/)
  })

  it('never books the same table twice, even when requests arrive at the same time', async () => {
    const results = await Promise.all([1, 2, 3].map(() => book(guest(), { partySize: 12, time: '18:00' })))
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409])
    expect((await book(guest(), { partySize: 11, time: '19:00' })).status).toBe(409)
    expect((await book(guest(), { partySize: 11, time: '19:30' })).status).toBe(201)
  })

  it('shows which times still have a table', async () => {
    const { body } = await guest().get(`/api/reservations/availability?date=${day}&partySize=12`).expect(200)
    const full = body.slots.filter((slot) => !slot.available).map((slot) => slot.time)
    expect(full).toEqual(['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'])
    expect((await guest().get('/api/reservations/availability?date=tomorrow')).status).toBe(400)
  })
})

describe('closed days', () => {
  it('refuses bookings when the restaurant is closed', async () => {
    const admin = await asAdmin()
    const closedDay = openDate(30)
    await admin.post('/api/closures').send({ date: closedDay, reason: 'Staff training' }).expect(201)
    const res = await book(guest(), { date: closedDay })
    expect(res.body.error.fields.date).toMatch(/closed.*Staff training/)
    expect((await guest().get(`/api/reservations/availability?date=${closedDay}&partySize=2`)).body).toMatchObject({ closed: true, slots: [] })

    expect((await (await asCustomer()).post('/api/closures').send({ date: closedDay, reason: 'Nope' })).status).toBe(403)
    expect((await admin.post('/api/closures').send({ date: closedDay, reason: 'Twice' })).status).toBe(409)
    await admin.delete(`/api/closures/${closedDay}`).expect(204)
    expect((await book(guest(), { date: closedDay })).status).toBe(201)
  })
})

describe('changing and cancelling', () => {
  it('moves a booking only if the new time is free, otherwise keeps the old one', async () => {
    const agent = guest()
    const { body } = await book(agent, { partySize: 12, time: '13:00' }).expect(201)
    const id = body.reservation.id
    const blocked = await agent.patch(`/api/reservations/${id}`).send({ time: '18:30' })
    expect(blocked.status).toBe(409)
    expect((await agent.get(`/api/reservations/${id}`)).body.reservation.time).toBe('13:00')

    const moved = await agent.patch(`/api/reservations/${id}`).send({ time: '14:00', partySize: 6 })
    expect(moved.body.reservation).toMatchObject({ time: '14:00', partySize: 6, table: 'T9' })
  })

  it('cancelling frees the table and cannot be undone by cancelling again', async () => {
    const agent = guest()
    const { body } = await book(agent, { partySize: 12, time: '15:00' }).expect(201)
    expect((await book(guest(), { partySize: 12, time: '15:00' })).status).toBe(409)
    await agent.post(`/api/reservations/${body.reservation.id}/cancel`).expect(200)
    expect((await agent.post(`/api/reservations/${body.reservation.id}/cancel`)).status).toBe(409)
    expect((await book(guest(), { partySize: 12, time: '15:00' })).status).toBe(201)
  })

  it('other people cannot see or change a booking; admins can', async () => {
    const agent = guest()
    const { body } = await book(agent, { partySize: 2, time: '11:00' })
    const id = body.reservation.id
    expect((await guest().get(`/api/reservations/${id}`)).status).toBe(404)
    expect((await (await asCustomer()).post(`/api/reservations/${id}/cancel`)).status).toBe(404)

    const admin = await asAdmin()
    const all = (await admin.get(`/api/reservations?date=${day}`)).body.reservations
    expect(all.some((reservation) => reservation.id === id)).toBe(true)
    await admin.post(`/api/reservations/${id}/cancel`).expect(200)
    const note = (await agent.get('/api/notifications')).body.notifications[0]
    expect(note).toMatchObject({ title: 'Booking cancelled', source: 'restaurant' })
  })
})
