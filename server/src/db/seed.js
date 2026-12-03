import bcrypt from 'bcryptjs'
import { MENU_ITEMS } from './menuItems.js'
import {
  addDays,
  calculateTotals,
  DEMO_ACCOUNTS,
  getOccupiedSlots,
  RESERVATION_RULES,
  toDateInputValue,
} from '../shared.js'

export const RESTAURANT_TABLES = [
  [1, 'T1', 2], [2, 'T2', 2], [3, 'T3', 2], [4, 'T4', 2],
  [5, 'T5', 4], [6, 'T6', 4], [7, 'T7', 4], [8, 'T8', 4],
  [9, 'T9', 6], [10, 'T10', 6], [11, 'T11', 8], [12, 'T12', 12],
]

const USERS = [
  { name: 'Jordan Lee', email: DEMO_ACCOUNTS.admin.email, password: DEMO_ACCOUNTS.admin.password, role: 'admin', phone: '403-555-0100', address: '', daysAgo: 120 },
  { name: 'Alex Morgan', email: DEMO_ACCOUNTS.customer.email, password: DEMO_ACCOUNTS.customer.password, role: 'customer', phone: '403-555-0123', address: '45 Maple Crescent SW, Calgary', daysAgo: 60 },
  { name: 'Priya Shah', email: 'priya.shah@example.com', password: 'demo123', role: 'customer', phone: '403-555-0131', address: '14 Elbow Dr SW, Calgary', daysAgo: 41 },
  { name: 'Marcus Lee', email: 'marcus.lee@example.com', password: 'demo123', role: 'customer', phone: '403-555-0142', address: '302 Kensington Rd NW, Calgary', daysAgo: 33 },
  { name: 'Sofia Rossi', email: 'sofia.rossi@example.com', password: 'demo123', role: 'customer', phone: '403-555-0157', address: '88 Riverstone Pl SE, Calgary', daysAgo: 19 },
]
const ADMIN_ID = 1
const DEMO_CUSTOMER_ID = 2
const userIdByName = new Map(USERS.map((user, index) => [user.name, index + 1]))

// Seeded random numbers, so every reset creates the same demo data.
function mulberry32(seed) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function weightedPick(random, entries) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = random() * total
  for (const [value, weight] of entries) {
    roll -= weight
    if (roll < 0) return value
  }
  return entries.at(-1)[0]
}

const WEIGHTS = {
  starters: [['garden-salad', 25], ['garlic-bread', 25], ['caesar-salad', 20], ['bruschetta', 15], ['calamari', 10], ['tomato-soup', 10]],
  mains: [['chicken-alfredo', 30], ['margherita-pizza', 18], ['vegetable-pasta', 12], ['diavola-pizza', 12], ['grilled-salmon', 10], ['gf-penne-bolognese', 8], ['ribeye-steak', 8]],
  desserts: [['lava-cake', 45], ['tiramisu', 25], ['strawberry-cheesecake', 18], ['mango-sorbet', 12]],
  beverages: [['lemonade', 30], ['cappuccino', 25], ['peach-iced-tea', 20], ['blood-orange-soda', 15], ['sparkling-water', 10]],
}

const GUESTS = [
  'Priya Shah', 'Marcus Lee', 'Sofia Rossi', 'Daniel Okafor', 'Emma Wilson', 'Noah Tremblay',
  'Ava Nguyen', 'Liam Fraser', 'Chloe Martin', 'Ethan Brown', 'Mia Johnson', 'Lucas Garcia',
  'Zoe Campbell', 'Owen Patel', 'Grace Kim', 'Hannah Dubois',
]

const ADDRESSES = [
  '14 Elbow Dr SW, Calgary', '302 Kensington Rd NW, Calgary', '88 Riverstone Pl SE, Calgary',
  '1520 17 Ave SW, Calgary', '9 Aspen Ridge Way SW, Calgary', '411 Bridgeland Ave NE, Calgary',
  '27 Mission Rd SW, Calgary', '650 Inglewood Ln SE, Calgary',
]

const FEEDBACK_SAMPLES = [
  { rating: 5, comment: 'The Chicken Alfredo was rich and creamy. Delicious!' },
  { rating: 5, comment: 'Pizza crust was perfect, you can taste the wood fire.' },
  { rating: 4, comment: 'Fast delivery and the food was still hot.' },
  { rating: 5, comment: 'Lava cake was amazing, gooey in the middle.' },
  { rating: 3, comment: 'Food was good but delivery was slow.' },
  { rating: 5, comment: 'Friendly staff at pickup and everything was fresh.' },
  { rating: 4, comment: 'Great portions for the price.' },
  { rating: 2, comment: 'Delivery arrived late and the pizza was cold.' },
  { rating: 5, comment: 'Best tiramisu in Calgary. Will order again.' },
  { rating: 4, comment: 'Loved the vegetable pasta, very fresh.' },
  { rating: 5, comment: 'Ordering online was quick and easy.' },
  { rating: 3, comment: 'Pasta was a bit salty this time.' },
  { rating: 4, comment: 'Excellent salmon, cooked perfectly.' },
  { rating: 5, comment: 'Delicious food and friendly service as always.' },
  { rating: 2, comment: 'Order was missing the garlic bread.' },
  { rating: 4, comment: 'Tasty Margherita, would like a bit more basil.' },
  { rating: 5, comment: 'Amazing Alfredo, my go-to comfort food.' },
  { rating: 3, comment: 'Tasty, but the wait for pickup was longer than quoted.' },
  { rating: 5, comment: 'Fresh ingredients and fast delivery.' },
  { rating: 4, comment: 'Good value and the staff were helpful on the phone.' },
  { rating: 5, comment: 'The calamari was crispy and perfectly seasoned.' },
]

const TABLE_BOOKINGS = [
  { days: 3, time: '19:00', partySize: 2, status: 'confirmed', name: 'Alex Morgan' },
  { days: 1, time: '18:30', partySize: 4, status: 'confirmed', name: 'Priya Shah' },
  { days: 0, time: '21:00', partySize: 6, status: 'confirmed', name: 'Daniel Okafor' },
  { days: 2, time: '20:00', partySize: 3, status: 'cancelled', name: 'Emma Wilson' },
  { days: 1, time: '19:00', partySize: 8, status: 'confirmed', name: 'Chloe Martin', specialRequests: 'High chair for a toddler, please.' },
  { days: -3, time: '19:00', partySize: 4, status: 'confirmed', name: 'Ava Nguyen' },
]

const EVENT_BOOKINGS = [
  { days: 6, time: '18:00', guestCount: 16, eventType: 'birthday', status: 'pending', name: 'Marcus Lee', requirements: 'Birthday cake at 7 pm, please. One guest is vegan.' },
  { days: 9, time: '12:00', guestCount: 30, eventType: 'corporate', status: 'pending', name: 'Sofia Rossi', requirements: 'Team lunch for Northwind Consulting. A projector would help.' },
  { days: 14, time: '19:00', guestCount: 12, eventType: 'anniversary', status: 'confirmed', name: 'Noah Tremblay', requirements: '25th anniversary dinner. Quiet corner if possible.' },
]

function buildHistory(createdAt, finalStatus) {
  const start = createdAt.getTime()
  const minutesAfter = { pending: 0, preparing: 3, ready: 19, delivered: 42, cancelled: 6 }
  const path = finalStatus === 'cancelled' ? ['pending', 'cancelled'] : ['pending', 'preparing', 'ready', 'delivered']
  return path.slice(0, path.indexOf(finalStatus) + 1).map((status) => ({
    status,
    at: new Date(start + minutesAfter[status] * 60_000),
  }))
}

function nextYearly(now, month, day) {
  const thisYear = new Date(now.getFullYear(), month - 1, day)
  return toDateInputValue(thisYear) >= toDateInputValue(now) ? thisYear : new Date(now.getFullYear() + 1, month - 1, day)
}

export function buildSeedData(now = new Date()) {
  const random = mulberry32(2201)
  const pick = (list) => list[Math.floor(random() * list.length)]
  const menuById = new Map(MENU_ITEMS.map((item) => [item.id, item]))
  const atTime = (date, minutesFromMidnight) => {
    const copy = new Date(date)
    copy.setHours(0, 0, 0, 0)
    copy.setMinutes(minutesFromMidnight)
    return copy
  }

  const closures = [
    { date: toDateInputValue(nextYearly(now, 12, 25)), reason: 'Christmas Day' },
    { date: toDateInputValue(nextYearly(now, 1, 1)), reason: "New Year's Day" },
  ]
  const closedDates = new Set(closures.map((closure) => closure.date))
  const openDateIn = (days) => {
    let date = addDays(now, days)
    while (closedDates.has(toDateInputValue(date))) date = addDays(date, 1)
    return toDateInputValue(date)
  }

  const drafts = []
  const makeDraft = ({ createdAt, lines, type, status, customer, userId = null }) => {
    const items = lines.map(([itemId, quantity]) => {
      const item = menuById.get(itemId)
      return { itemId, name: item.name, price: item.price, quantity }
    })
    drafts.push({
      userId,
      customer: { ...customer, address: type === 'delivery' ? customer.address : '' },
      type,
      items,
      totals: calculateTotals(items, type),
      status,
      history: buildHistory(createdAt, status),
      createdAt,
    })
  }

  const randomGuest = () => {
    const name = pick(GUESTS)
    const [first, last] = name.toLowerCase().split(' ')
    return {
      name,
      phone: `403-555-01${String(Math.floor(random() * 90) + 10)}`,
      email: `${first}.${last}@example.com`,
      address: pick(ADDRESSES),
    }
  }

  const randomLines = () => {
    const lines = new Map()
    const add = (category, quantity = 1) => {
      const id = weightedPick(random, WEIGHTS[category])
      lines.set(id, (lines.get(id) ?? 0) + quantity)
    }
    add('mains', random() < 0.85 ? 1 : 2)
    if (random() < 0.3) add('mains')
    if (random() < 0.5) add('starters')
    if (random() < 0.45) add('desserts')
    const drinks = random() < 0.4 ? 0 : random() < 0.66 ? 1 : 2
    for (let i = 0; i < drinks; i += 1) add('beverages')
    return [...lines.entries()]
  }

  for (let daysAgo = 27; daysAgo >= 1; daysAgo -= 1) {
    const day = addDays(now, -daysAgo)
    const weekend = [0, 5, 6].includes(day.getDay())
    const count = 3 + Math.floor(random() * 3) + (weekend ? 2 : 0)
    for (let i = 0; i < count; i += 1) {
      makeDraft({
        createdAt: atTime(day, 690 + Math.floor(random() * 600)),
        lines: randomLines(),
        type: random() < 0.6 ? 'delivery' : 'pickup',
        status: random() < 0.05 ? 'cancelled' : 'delivered',
        customer: randomGuest(),
      })
    }
  }

  const earliestToday = atTime(now, 690).getTime()
  const latestFinished = now.getTime() - 2 * 3_600_000
  if (latestFinished > earliestToday) {
    for (let i = 0; i < 3; i += 1) {
      makeDraft({
        createdAt: new Date(earliestToday + random() * (latestFinished - earliestToday)),
        lines: randomLines(),
        type: random() < 0.6 ? 'delivery' : 'pickup',
        status: 'delivered',
        customer: randomGuest(),
      })
    }
  }

  const inKitchen = [
    { minutesAgo: 75, status: 'ready', type: 'pickup' },
    { minutesAgo: 41, status: 'preparing', type: 'delivery' },
    { minutesAgo: 22, status: 'preparing', type: 'pickup' },
    { minutesAgo: 8, status: 'pending', type: 'delivery' },
    { minutesAgo: 3, status: 'pending', type: 'pickup' },
  ]
  for (const entry of inKitchen) {
    makeDraft({
      createdAt: new Date(now.getTime() - entry.minutesAgo * 60_000),
      lines: randomLines(),
      type: entry.type,
      status: entry.status,
      customer: randomGuest(),
    })
  }

  const demo = USERS[DEMO_CUSTOMER_ID - 1]
  const demoContact = { name: demo.name, phone: demo.phone, email: demo.email, address: demo.address }
  const demoOrders = [
    { daysAgo: 9, minutes: 1120, lines: [['margherita-pizza', 1], ['lemonade', 1]], type: 'pickup' },
    { daysAgo: 5, minutes: 1150, lines: [['grilled-salmon', 1], ['tiramisu', 1]], type: 'delivery' },
    { daysAgo: 2, minutes: 1100, lines: [['chicken-alfredo', 1], ['lava-cake', 1]], type: 'delivery' },
  ]
  for (const order of demoOrders) {
    makeDraft({
      createdAt: atTime(addDays(now, -order.daysAgo), order.minutes),
      lines: order.lines,
      type: order.type,
      status: 'delivered',
      customer: demoContact,
      userId: DEMO_CUSTOMER_ID,
    })
  }

  drafts.sort((a, b) => a.createdAt - b.createdAt)
  const orders = drafts.map((draft, index) => ({ id: 1001 + index, ...draft, feedback: null }))

  const addFeedback = (order, { rating, comment }) => {
    order.feedback = { rating, comment, createdAt: new Date(order.history.at(-1).at.getTime() + 3_600_000) }
  }
  const guestDelivered = orders.filter((order) => order.status === 'delivered' && !order.userId)
  FEEDBACK_SAMPLES.forEach((sample, index) => {
    const order = guestDelivered[(index * 5 + 2) % guestDelivered.length]
    if (order && !order.feedback) addFeedback(order, sample)
  })
  const salmonOrder = orders.find((order) => order.userId === DEMO_CUSTOMER_ID && order.items[0].itemId === 'grilled-salmon')
  addFeedback(salmonOrder, { rating: 5, comment: 'The salmon was perfectly cooked and delivery was quick.' })

  const contactFor = (name) => {
    const user = USERS.find((candidate) => candidate.name === name)
    if (user) return { userId: userIdByName.get(name), name, email: user.email, phone: user.phone }
    const [first, last] = name.toLowerCase().split(' ')
    return { userId: null, name, email: `${first}.${last}@example.com`, phone: `403-555-02${String(name.length + 10)}` }
  }

  const takenTableSlots = new Set()
  const reservations = TABLE_BOOKINGS.map((booking, index) => {
    const date = openDateIn(booking.days)
    const slots = getOccupiedSlots(booking.time, RESERVATION_RULES.table.durationMinutes)
    let tableId = null
    if (booking.status === 'confirmed') {
      const table = RESTAURANT_TABLES.filter(([, , seats]) => seats >= booking.partySize)
        .sort((a, b) => a[2] - b[2])
        .find(([id]) => slots.every((slot) => !takenTableSlots.has(`${id}|${date}|${slot}`)))
      tableId = table[0]
      slots.forEach((slot) => takenTableSlots.add(`${tableId}|${date}|${slot}`))
    }
    return {
      id: 2001 + index,
      ...contactFor(booking.name),
      date,
      time: booking.time,
      partySize: booking.partySize,
      tableId,
      slots: tableId ? slots : [],
      specialRequests: booking.specialRequests ?? '',
      status: booking.status,
      createdAt: addDays(now, Math.min(booking.days, 0) - 4),
    }
  })

  const events = EVENT_BOOKINGS.map((booking, index) => ({
    id: 3001 + index,
    ...contactFor(booking.name),
    eventType: booking.eventType,
    date: openDateIn(booking.days),
    time: booking.time,
    guestCount: booking.guestCount,
    requirements: booking.requirements,
    status: booking.status,
    slots: getOccupiedSlots(booking.time, RESERVATION_RULES.event.durationMinutes),
    createdAt: addDays(now, -4),
  }))

  return { orders, reservations, events, closures }
}

export async function seedDatabase(db, now = new Date()) {
  const users = await Promise.all(
    USERS.map(async (user, index) => [
      index + 1,
      user.name,
      user.email,
      user.phone,
      user.address,
      user.role,
      await bcrypt.hash(user.password, 10),
      JSON.stringify([]),
      addDays(now, -user.daysAgo),
    ]),
  )
  await db.query(
    'INSERT INTO users (id, name, email, phone, address, role, password_hash, dietary_preferences, created_at) VALUES ?',
    [users],
  )

  await db.query(
    'INSERT INTO menu_items (id, name, category, description, ingredients, dietary, price, image, available, is_special, spicy, position) VALUES ?',
    [
      MENU_ITEMS.map((item, index) => [
        item.id,
        item.name,
        item.category,
        item.description,
        JSON.stringify(item.ingredients),
        JSON.stringify(item.dietary),
        item.price,
        item.image ?? '',
        true,
        Boolean(item.isSpecial),
        Boolean(item.spicy),
        index + 1,
      ]),
    ],
  )

  await db.query('INSERT INTO restaurant_tables (id, label, seats) VALUES ?', [RESTAURANT_TABLES])

  const { orders, reservations, events, closures } = buildSeedData(now)

  await db.query('INSERT INTO closures (closed_date, reason) VALUES ?', [closures.map((closure) => [closure.date, closure.reason])])

  await db.query(
    `INSERT INTO orders (id, user_id, type, status, customer_name, customer_phone, customer_email, delivery_address,
      subtotal, delivery_fee, tax, total, created_at, updated_at) VALUES ?`,
    [
      orders.map((order) => [
        order.id,
        order.userId,
        order.type,
        order.status,
        order.customer.name,
        order.customer.phone,
        order.customer.email,
        order.customer.address,
        order.totals.subtotal,
        order.totals.deliveryFee,
        order.totals.tax,
        order.totals.total,
        order.createdAt,
        order.history.at(-1).at,
      ]),
    ],
  )
  await db.query('INSERT INTO order_items (order_id, menu_item_id, name, price, quantity) VALUES ?', [
    orders.flatMap((order) => order.items.map((line) => [order.id, line.itemId, line.name, line.price, line.quantity])),
  ])
  await db.query('INSERT INTO order_status_history (order_id, status, changed_at) VALUES ?', [
    orders.flatMap((order) => order.history.map((step) => [order.id, step.status, step.at])),
  ])
  await db.query('INSERT INTO feedback (order_id, user_id, name, rating, comment, created_at) VALUES ?', [
    orders
      .filter((order) => order.feedback)
      .map((order) => [order.id, order.userId, order.customer.name, order.feedback.rating, order.feedback.comment, order.feedback.createdAt]),
  ])

  await db.query(
    `INSERT INTO reservations (id, user_id, name, email, phone, booking_date, booking_time, party_size, table_id,
      special_requests, status, created_at) VALUES ?`,
    [
      reservations.map((booking) => [
        booking.id,
        booking.userId,
        booking.name,
        booking.email,
        booking.phone,
        booking.date,
        booking.time,
        booking.partySize,
        booking.tableId,
        booking.specialRequests,
        booking.status,
        booking.createdAt,
      ]),
    ],
  )
  await db.query('INSERT INTO reservation_slots (table_id, slot_date, slot_time, reservation_id) VALUES ?', [
    reservations.flatMap((booking) => booking.slots.map((slot) => [booking.tableId, booking.date, slot, booking.id])),
  ])

  await db.query(
    `INSERT INTO events (id, user_id, name, email, phone, event_type, event_date, start_time, guest_count,
      requirements, status, created_at) VALUES ?`,
    [
      events.map((event) => [
        event.id,
        event.userId,
        event.name,
        event.email,
        event.phone,
        event.eventType,
        event.date,
        event.time,
        event.guestCount,
        event.requirements,
        event.status,
        event.createdAt,
      ]),
    ],
  )
  await db.query('INSERT INTO event_slots (slot_date, slot_time, event_id) VALUES ?', [
    events.flatMap((event) => event.slots.map((slot) => [event.date, slot, event.id])),
  ])

  return { users: users.length, dishes: MENU_ITEMS.length, orders: orders.length, reservations: reservations.length, events: events.length }
}

export { ADMIN_ID, DEMO_CUSTOMER_ID }
