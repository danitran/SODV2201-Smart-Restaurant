import { describe, expect, it } from 'vitest'
import { asAdmin, asCustomer, guest, signIn, withFreshDatabase } from './helpers.js'

withFreshDatabase()

const newCustomer = { name: 'Tai Tran', email: 'Tai.Tran@Example.com', phone: '403-555-0199', password: 'secret1', confirmPassword: 'secret1' }

describe('register and sign in', () => {
  it('reports every invalid field at once', async () => {
    const res = await guest().post('/api/auth/register').send({ name: 'A', email: 'nope', phone: '12', password: '1', confirmPassword: '2' })
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['confirmPassword', 'email', 'name', 'password', 'phone'])
  })

  it('creates a customer, signs them in and never returns the password hash', async () => {
    const agent = guest()
    const res = await agent.post('/api/auth/register').send(newCustomer).expect(201)
    expect(res.body.user).toMatchObject({ name: 'Tai Tran', email: 'tai.tran@example.com', role: 'customer' })
    expect(JSON.stringify(res.body)).not.toMatch(/password/i)
    expect(res.headers['set-cookie'][0]).toMatch(/^bb\.sid=.*HttpOnly.*SameSite=Lax/)
    expect((await agent.get('/api/auth/me')).body.user.email).toBe('tai.tran@example.com')
  })

  it('refuses a second account with the same email', async () => {
    const res = await guest().post('/api/auth/register').send({ ...newCustomer, email: 'TAI.TRAN@example.com' })
    expect(res.status).toBe(409)
    expect(res.body.error.fields.email).toMatch(/already exists/)
  })

  it('rejects a wrong password with a generic message', async () => {
    const res = await guest().post('/api/auth/login').send({ email: 'admin@demo.com', password: 'wrong' })
    expect(res.status).toBe(401)
    expect(res.body.error.message).toBe('Email or password is incorrect.')
  })

  it('keeps the user signed in across requests until they sign out', async () => {
    const agent = await asCustomer()
    expect((await agent.get('/api/users/me')).body.user.name).toBe('Alex Morgan')
    await agent.post('/api/auth/logout').expect(204)
    expect((await agent.get('/api/auth/me')).body.user).toBeNull()
    expect((await agent.get('/api/users/me')).status).toBe(401)
  })
})

describe('own account', () => {
  it('updates the profile and validates dietary preferences', async () => {
    const agent = await signIn('tai.tran@example.com', 'secret1')
    const bad = await agent.patch('/api/users/me').send({ name: 'Tai Tran', preferences: { dietary: ['keto'] } })
    expect(bad.status).toBe(400)
    const res = await agent.patch('/api/users/me').send({ name: 'Tai Tran', phone: '4035550199', address: '1 Main St', preferences: { dietary: ['vegan'] } })
    expect(res.body.user.preferences.dietary).toEqual(['vegan'])
  })

  it('changes the password only with the current one', async () => {
    const agent = await signIn('tai.tran@example.com', 'secret1')
    expect((await agent.put('/api/users/me/password').send({ currentPassword: 'nope', newPassword: 'secret2' })).status).toBe(400)
    await agent.put('/api/users/me/password').send({ currentPassword: 'secret1', newPassword: 'secret2' }).expect(204)
    await signIn('tai.tran@example.com', 'secret2')
  })

  it('deletes the account after confirming the password', async () => {
    const agent = await signIn('tai.tran@example.com', 'secret2')
    expect((await agent.delete('/api/users/me').send({ password: 'wrong' })).status).toBe(400)
    await agent.delete('/api/users/me').send({ password: 'secret2' }).expect(204)
    expect((await guest().post('/api/auth/login').send({ email: 'tai.tran@example.com', password: 'secret2' })).status).toBe(401)
  })
})

describe('authorization', () => {
  it('guests must sign in and customers cannot use admin routes', async () => {
    expect((await guest().get('/api/users')).status).toBe(401)
    const customer = await asCustomer()
    for (const path of ['/api/users', '/api/admin/dashboard']) {
      expect((await customer.get(path)).status).toBe(403)
    }
    expect((await customer.get('/api/users/1')).status).toBe(403)
    expect((await customer.get('/api/users/2')).body.user.name).toBe('Alex Morgan')
  })

  it('admins manage users, but the last admin is protected', async () => {
    const admin = await asAdmin()
    const list = await admin.get('/api/users?role=customer').expect(200)
    expect(list.body.users.every((user) => user.role === 'customer')).toBe(true)
    expect(list.body.users.find((user) => user.email === 'customer@demo.com').orderCount).toBe(3)

    expect((await admin.patch('/api/users/1').send({ name: 'Jordan Lee', role: 'customer' })).status).toBe(409)
    expect((await admin.delete('/api/users/1')).status).toBe(403)

    const created = await admin.post('/api/users').send({ name: 'Kim Staff', email: 'kim@demo.com', phone: '403-555-0177', password: 'staff123', role: 'admin' }).expect(201)
    const promoted = await admin.patch(`/api/users/${created.body.user.id}`).send({ name: 'Kim Staff', phone: '403-555-0177', role: 'customer' })
    expect(promoted.body.user.role).toBe('customer')
    await admin.delete(`/api/users/${created.body.user.id}`).expect(204)
    expect((await admin.get(`/api/users/${created.body.user.id}`)).status).toBe(404)
  })
})
