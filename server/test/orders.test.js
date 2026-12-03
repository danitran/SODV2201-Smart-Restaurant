import { describe, expect, it } from 'vitest'
import { asAdmin, asCustomer, contact, guest, withFreshDatabase } from './helpers.js'

withFreshDatabase()

const pickup = (items, extra = {}) => ({ type: 'pickup', customer: contact, items, ...extra })

describe('placing an order', () => {
  it('rejects an empty order and reports every invalid field', async () => {
    expect((await guest().post('/api/orders').send(pickup([]))).status).toBe(400)
    const res = await guest().post('/api/orders').send({ type: 'delivery', customer: { name: 'Z' }, items: [{ itemId: 'lemonade', quantity: 1 }] })
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['address', 'email', 'name', 'phone', 'type'])
  })

  it('takes prices from the database, not from the request', async () => {
    const res = await guest().post('/api/orders').send(pickup([{ itemId: 'chicken-alfredo', quantity: 2, price: 0.01 }, { itemId: 'lemonade', quantity: 1 }])).expect(201)
    expect(res.body.order).toMatchObject({ status: 'pending', subtotal: 42.47, deliveryFee: 0, tax: 2.12, total: 44.59 })
    expect(res.body.order.id).toMatch(/^ORD-\d+$/)
  })

  it('refuses sold-out dishes, unknown dishes and impossible quantities', async () => {
    const admin = await asAdmin()
    await admin.patch('/api/menu/lava-cake/availability').send({ available: false })
    expect((await guest().post('/api/orders').send(pickup([{ itemId: 'lava-cake', quantity: 1 }]))).status).toBe(409)
    await admin.patch('/api/menu/lava-cake/availability').send({ available: true })

    expect((await guest().post('/api/orders').send(pickup([{ itemId: 'pizza-hawaii', quantity: 1 }]))).status).toBe(400)
    expect((await guest().post('/api/orders').send(pickup([{ itemId: 'lemonade', quantity: 21 }]))).body.error.message).toMatch(/between 1 and 20/)
    expect((await guest().post('/api/orders').send(pickup([{ itemId: 'lemonade', quantity: 1.5 }]))).status).toBe(400)
  })
})

describe('who can see an order', () => {
  it('a guest sees their own order, other guests get 404', async () => {
    const owner = guest()
    const { body } = await owner.post('/api/orders').send(pickup([{ itemId: 'tiramisu', quantity: 1 }])).expect(201)
    expect((await owner.get(`/api/orders/${body.order.id}`)).body.order.id).toBe(body.order.id)
    expect((await guest().get(`/api/orders/${body.order.id}`)).status).toBe(404)
    expect((await guest().get('/api/orders')).body.orders).toEqual([])
  })

  it('customers list only their own orders; admins list all of them', async () => {
    const customer = await asCustomer()
    const mine = (await customer.get('/api/orders')).body.orders
    expect(mine.length).toBe(3)
    expect(mine.every((order) => order.customer.email === 'customer@demo.com')).toBe(true)

    const admin = await asAdmin()
    expect((await admin.get('/api/orders')).body.orders.length).toBeGreaterThan(100)
    const active = (await admin.get('/api/orders?status=active')).body.orders
    expect(active.every((order) => ['pending', 'preparing', 'ready'].includes(order.status))).toBe(true)
  })

  it('orders placed as a guest move into the account created afterwards', async () => {
    const agent = guest()
    const { body } = await agent.post('/api/orders').send(pickup([{ itemId: 'cappuccino', quantity: 1 }])).expect(201)
    const user = (await agent.post('/api/auth/register').send({ ...contact, email: 'claim.me@example.com', password: 'secret1', confirmPassword: 'secret1' })).body.user
    const order = (await agent.get(`/api/orders/${body.order.id}`)).body.order
    expect(order.userId).toBe(user.id)
  })
})

describe('changing an order while it is new', () => {
  it('adds dishes, changes quantities and removes dishes, recalculating the bill', async () => {
    const agent = guest()
    const { body } = await agent.post('/api/orders').send(pickup([{ itemId: 'chicken-alfredo', quantity: 2 }, { itemId: 'lemonade', quantity: 1 }]))
    const id = body.order.id

    const added = await agent.post(`/api/orders/${id}/items`).send({ itemId: 'tiramisu', quantity: 2 })
    expect(added.body.order.items.map((line) => [line.itemId, line.quantity])).toEqual([['chicken-alfredo', 2], ['lemonade', 1], ['tiramisu', 2]])
    expect(added.body.order.subtotal).toBe(59.45)

    const fewer = await agent.patch(`/api/orders/${id}/items/chicken-alfredo`).send({ quantity: 1 })
    expect(fewer.body.order.subtotal).toBe(40.46)

    const removed = await agent.delete(`/api/orders/${id}/items/lemonade`)
    expect(removed.body.order).toMatchObject({ subtotal: 35.97, tax: 1.8, total: 37.77 })
    expect((await agent.patch(`/api/orders/${id}/items/tiramisu`).send({ quantity: 25 })).status).toBe(400)
    expect((await agent.patch(`/api/orders/${id}/items/lemonade`).send({ quantity: 1 })).status).toBe(404)
  })

  it('keeps at least one dish and the delivery minimum', async () => {
    const agent = guest()
    const delivery = { type: 'delivery', customer: { ...contact, address: '14 Elbow Dr SW, Calgary' } }
    const { body } = await agent.post('/api/orders').send({ ...delivery, items: [{ itemId: 'ribeye-steak', quantity: 1 }, { itemId: 'lemonade', quantity: 1 }] }).expect(201)
    expect((await agent.delete(`/api/orders/${body.order.id}/items/ribeye-steak`)).status).toBe(409)
    await agent.delete(`/api/orders/${body.order.id}/items/lemonade`).expect(200)
    expect((await agent.delete(`/api/orders/${body.order.id}/items/ribeye-steak`)).body.error.message).toMatch(/at least one dish/)
  })

  it('cannot be changed or cancelled by the customer once the kitchen starts', async () => {
    const agent = guest()
    const { body } = await agent.post('/api/orders').send(pickup([{ itemId: 'margherita-pizza', quantity: 1 }]))
    const admin = await asAdmin()
    await admin.patch(`/api/orders/${body.order.id}/status`).send({ status: 'preparing' }).expect(200)
    expect((await agent.post(`/api/orders/${body.order.id}/items`).send({ itemId: 'lemonade' })).status).toBe(409)
    expect((await agent.post(`/api/orders/${body.order.id}/cancel`)).status).toBe(409)
  })
})

describe('kitchen workflow', () => {
  it('moves through the steps, notifies the customer and refuses skipped steps', async () => {
    const agent = guest()
    const { body } = await agent.post('/api/orders').send(pickup([{ itemId: 'grilled-salmon', quantity: 1 }]))
    const id = body.order.id
    const admin = await asAdmin()

    expect((await admin.patch(`/api/orders/${id}/status`).send({ status: 'delivered' })).status).toBe(409)
    expect((await admin.patch(`/api/orders/${id}/status`).send({ status: 'teleported' })).status).toBe(400)
    expect((await agent.patch(`/api/orders/${id}/status`).send({ status: 'preparing' })).status).toBe(401)
    for (const status of ['preparing', 'ready', 'delivered']) {
      await admin.patch(`/api/orders/${id}/status`).send({ status }).expect(200)
    }
    const order = (await agent.get(`/api/orders/${id}`)).body.order
    expect(order.statusHistory.map((step) => step.status)).toEqual(['pending', 'preparing', 'ready', 'delivered'])

    const titles = (await agent.get('/api/notifications')).body.notifications.map((entry) => entry.title)
    expect(titles).toEqual(['Picked up', 'Ready for pickup', 'Preparing', 'Order confirmed'])
    await agent.post('/api/notifications/read-all').expect(204)
    expect((await agent.get('/api/notifications')).body.notifications.every((entry) => entry.read)).toBe(true)
  })

  it('lets a customer cancel a new order', async () => {
    const agent = guest()
    const { body } = await agent.post('/api/orders').send(pickup([{ itemId: 'bruschetta', quantity: 1 }]))
    const cancelled = await agent.post(`/api/orders/${body.order.id}/cancel`).expect(200)
    expect(cancelled.body.order.status).toBe('cancelled')
  })
})

describe('feedback', () => {
  it('can be left once, by the customer, after delivery', async () => {
    const agent = guest()
    const { body } = await agent.post('/api/orders').send(pickup([{ itemId: 'calamari', quantity: 1 }]))
    const id = body.order.id
    expect((await agent.post(`/api/orders/${id}/feedback`).send({ rating: 5 })).status).toBe(409)

    const admin = await asAdmin()
    for (const status of ['preparing', 'ready', 'delivered']) await admin.patch(`/api/orders/${id}/status`).send({ status })
    expect((await admin.post(`/api/orders/${id}/feedback`).send({ rating: 5 })).status).toBe(403)
    expect((await agent.post(`/api/orders/${id}/feedback`).send({ rating: 9 })).status).toBe(400)

    const rated = await agent.post(`/api/orders/${id}/feedback`).send({ rating: 4, comment: 'Crispy and hot.' }).expect(201)
    expect(rated.body.order.feedback).toMatchObject({ rating: 4, comment: 'Crispy and hot.' })
    expect((await agent.post(`/api/orders/${id}/feedback`).send({ rating: 5 })).status).toBe(409)
  })
})
