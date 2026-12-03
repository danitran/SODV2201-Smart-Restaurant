import { config } from '../../config.js'
import {
  DIETARY_TAGS,
  formatDate,
  formatPrice,
  getStatusLabel,
  PRICING,
  RESERVATION_RULES,
  RESTAURANT,
} from '../../shared.js'
import { BRIEF_DATASET } from './dataset.js'

const dietNames = (ids) => ids.map((id) => DIETARY_TAGS.find((tag) => tag.id === id)?.label ?? id).join(', ') || 'none'

export function buildInstructions(context) {
  const special = context.menu.find((item) => item.isSpecial)
  const menuLines = context.menu.map(
    (item) =>
      `- ${item.name} | ${item.category} | ${formatPrice(item.price)} | dietary: ${dietNames(item.dietary)} | ${item.available ? 'available' : 'SOLD OUT today'} | ingredients: ${item.ingredients.join(', ')}`,
  )
  const popular = context.popular.slice(0, 6).map((item) => `${item.name} (${item.quantity} sold)`)
  const topDessert = context.popular.find((item) => item.category === 'desserts')
  const [lastOrder] = context.myOrders
  const active = context.myOrders.filter((order) => ['pending', 'preparing', 'ready'].includes(order.status))
  const customer = context.user
    ? `The customer is signed in as ${context.user.name.split(' ')[0]}. Dietary preferences: ${dietNames(context.user.preferences?.dietary ?? [])}.`
    : 'The customer is a guest who is not signed in.'

  return [
    `You are the online assistant of ${RESTAURANT.name} (${RESTAURANT.tagline}) at ${RESTAURANT.address}, phone ${RESTAURANT.phone}. ${RESTAURANT.hoursLabel}.`,
    'Reply in at most three short sentences of plain text, without markdown or lists, in the language the customer used.',
    'Use only the facts below. Never invent dishes, prices, times or policies. If the facts do not answer the question, say so and suggest calling the restaurant.',
    'Only help with this restaurant: its menu, orders, delivery and bookings. Politely decline anything else.',
    'For allergies, always say that the customer should call before ordering so the kitchen can check.',
    '',
    `Today's special: ${special ? `${special.name} for ${formatPrice(special.price)}${special.available ? '' : ' (sold out today)'}` : 'none today'}.`,
    'Menu (name | category | price | dietary | availability | ingredients):',
    ...menuLines,
    `Most ordered dishes: ${popular.join(', ') || 'no orders yet'}.`,
    `Most popular dessert: ${topDessert?.name ?? 'not known yet'}.`,
    `Delivery costs ${formatPrice(PRICING.deliveryFee)}, free over ${formatPrice(PRICING.freeDeliveryOver)}, minimum order ${formatPrice(PRICING.minDeliverySubtotal)}. Pickup is usually ready in about 20 minutes.`,
    `Tables for ${RESERVATION_RULES.table.min} to ${RESERVATION_RULES.table.max} guests are booked online and confirmed right away, from 11:00 AM to 9:00 PM. Events for ${RESERVATION_RULES.event.min} to ${RESERVATION_RULES.event.max} guests (birthdays, corporate gatherings, anniversaries) need ${RESERVATION_RULES.event.minDaysAhead} days' notice, start by 7:00 PM and are approved by the team.`,
    `Closed days: ${context.closures.map((closure) => `${formatDate(closure.date)} (${closure.reason})`).join(', ') || 'none coming up'}.`,
    customer,
    lastOrder
      ? `Their last order was ${lastOrder.id}: ${lastOrder.items.map((line) => `${line.quantity} x ${line.name}`).join(', ')}.`
      : 'They have no previous orders.',
    active.length
      ? `Orders in progress: ${active.map((order) => `${order.id} is "${getStatusLabel(order.status, order.type)}"`).join('; ')}.`
      : 'They have no orders in progress.',
    '',
    'Examples of the tone to use (always trust the facts above over these examples):',
    ...BRIEF_DATASET.map((entry) => `Q: ${entry.question} A: ${entry.response}`),
  ].join('\n')
}

export async function askGemini(message, context) {
  const { apiKey, model, timeoutMs } = config.gemini
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: buildInstructions(context) }] },
        contents: [{ role: 'user', parts: [{ text: message }] }],
        generationConfig: { maxOutputTokens: 1024 },
      }),
      signal: controller.signal,
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300)
      throw new Error(`Gemini returned HTTP ${response.status}: ${detail}`)
    }
    const data = await response.json()
    const candidate = data.candidates?.[0]
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => part.text && !part.thought)
      .map((part) => part.text)
      .join('')
      .trim()
    if (!text) throw new Error(`Gemini returned no text (finish reason: ${candidate?.finishReason ?? 'unknown'}).`)
    return text
  } finally {
    clearTimeout(timer)
  }
}
