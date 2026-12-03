import { describe, expect, it } from 'vitest'
import { MENU_ITEMS } from '../src/db/menuItems.js'
import { asAdmin, asCustomer, guest, withFreshDatabase } from './helpers.js'
import { CATEGORIES } from '../src/shared.js'

withFreshDatabase()

const dish = {
  name: 'Truffle Fries',
  category: 'starters',
  price: '8.499',
  description: 'Crispy fries with truffle oil and parmesan.',
  ingredients: 'Potatoes, Truffle oil, Parmesan',
  dietary: ['vegetarian'],
}

describe('menu data', () => {
  it('has 22 dishes with unique ids, known categories and their own photos', () => {
    expect(new Set(MENU_ITEMS.map((item) => item.id)).size).toBe(22)
    for (const item of MENU_ITEMS) expect(CATEGORIES.map((category) => category.id)).toContain(item.category)
    const photos = MENU_ITEMS.map((item) => item.image)
    for (const url of photos) expect(url).toMatch(/^https:\/\/images\.unsplash\.com\/photo-[\w-]+\?auto=format&fit=crop&w=800&q=75$/)
    expect(new Set(photos).size).toBe(22)
  })
})

describe('reading the menu', () => {
  it('lists every dish with the special first', async () => {
    const { body } = await guest().get('/api/menu').expect(200)
    expect(body.items).toHaveLength(22)
    expect(body.items[0]).toMatchObject({ name: 'Chicken Alfredo', isSpecial: true, price: 18.99 })
  })

  it('uses the same filters as the menu page', async () => {
    const { body } = await guest().get('/api/menu?category=mains&diet=gluten-free,dairy-free')
    expect(body.items.map((item) => item.name).sort()).toEqual(['Gluten-Free Penne Bolognese', 'Grilled Salmon'])
    const cheap = await guest().get('/api/menu?category=mains&max=17&sort=price-asc')
    expect(cheap.body.items.map((item) => item.name)).toEqual(['Margherita Pizza', 'Vegetable Pasta'])
  })

  it('returns the most ordered dishes', async () => {
    const { body } = await guest().get('/api/menu/popular?category=desserts&limit=1')
    expect(body.items[0].name).toBe('Chocolate Lava Cake')
    expect(body.items[0].quantity).toBeGreaterThan(0)
  })

  it('returns 404 for an unknown dish', async () => {
    expect((await guest().get('/api/menu/no-such-dish')).status).toBe(404)
  })
})

describe('managing the menu', () => {
  it('only admins can change the menu', async () => {
    expect((await guest().post('/api/menu').send(dish)).status).toBe(401)
    expect((await (await asCustomer()).post('/api/menu').send(dish)).status).toBe(403)
  })

  it('validates a new dish', async () => {
    const admin = await asAdmin()
    const res = await admin.post('/api/menu').send({ name: 'Classic Tiramisu', category: 'pizza', price: -1, description: 'short', dietary: ['keto'], image: 'javascript:alert(1)' })
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['category', 'description', 'dietary', 'image', 'name', 'price'])
  })

  it('creates, updates and deletes a dish', async () => {
    const admin = await asAdmin()
    const created = await admin.post('/api/menu').send(dish).expect(201)
    expect(created.body.item).toMatchObject({ id: 'truffle-fries', price: 8.5, ingredients: ['Potatoes', 'Truffle oil', 'Parmesan'] })

    const updated = await admin.put('/api/menu/truffle-fries').send({ ...dish, price: 9, dietary: [] })
    expect(updated.body.item).toMatchObject({ price: 9, dietary: [] })

    await admin.delete('/api/menu/truffle-fries').expect(204)
    expect((await guest().get('/api/menu/truffle-fries')).status).toBe(404)
  })

  it('marks dishes sold out and moves the special', async () => {
    const admin = await asAdmin()
    const soldOut = await admin.patch('/api/menu/tiramisu/availability').send({ available: false })
    expect(soldOut.body.item.available).toBe(false)
    expect((await admin.put('/api/menu/tiramisu/special')).status).toBe(409)
    expect((await admin.patch('/api/menu/tiramisu/availability').send({ available: 'no' })).status).toBe(400)
    await admin.patch('/api/menu/tiramisu/availability').send({ available: true })

    await admin.put('/api/menu/grilled-salmon/special').expect(200)
    const specials = (await guest().get('/api/menu')).body.items.filter((item) => item.isSpecial)
    expect(specials.map((item) => item.id)).toEqual(['grilled-salmon'])
  })
})
