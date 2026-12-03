import { afterEach, describe, expect, it, vi } from 'vitest'
import { config } from '../src/config.js'
import { BRIEF_DATASET } from '../src/services/assistant/dataset.js'
import { detectIntent, normalize } from '../src/services/assistant/localAssistant.js'
import { asAdmin, asCustomer, guest, withFreshDatabase } from './helpers.js'

withFreshDatabase()

const ask = async (agent, message) => (await agent.post('/api/assistant').send({ message }).expect(200)).body.reply

describe('the six sample questions from the brief', () => {
  it.each(BRIEF_DATASET.map((entry) => [entry.question, entry.response, entry.id]))('"%s" → "%s"', async (question, response, id) => {
    const agent = id === 'last-order' ? await asCustomer() : guest()
    const reply = await ask(agent, question)
    expect(reply.text.startsWith(response)).toBe(true)
    expect(reply.source).toBe('local')
  })
})

describe('understanding different wording', () => {
  it.each([
    ['any specials tonight?', 'todays-special'],
    ['Do you have veggie options', 'vegetarian'],
    ['is anything GLUTEN FREE??', 'gluten-free'],
    ['which dessert do you recommend', 'popular-dessert'],
    ['what should I get?', 'recommend'],
    ['what was my previous order', 'last-order'],
    ['can I book a table for 6', 'reservation'],
    ['what time do you close', 'hours'],
    ['do you have vegan food', 'vegan'],
    ['where is my order', 'order-status'],
    ['I have a nut allergy', 'allergy'],
  ])('"%s" → %s', (message, intent) => {
    expect(detectIntent(message)?.id).toBe(intent)
  })

  it('normalises punctuation and case', () => {
    expect(normalize("  What's GLUTEN-free?! ")).toBe('what s gluten free')
  })
})

describe('answers built from live data', () => {
  it('a guest without orders is asked to sign in, and unknown questions get suggestions', async () => {
    expect((await ask(guest(), 'What did I order last time?')).link.to).toBe('/login')
    expect((await ask(guest(), 'what is the meaning of life')).showSuggestions).toBe(true)
  })

  it('suggests a dish the signed-in customer has not tried', async () => {
    const reply = await ask(await asCustomer(), 'What do you recommend?')
    expect(reply.text).toMatch(/^Based on popular orders, we recommend our Chicken Alfredo\. Since you often order/)
    expect(reply.itemIds).toHaveLength(2)
  })

  it('follows the admin when the special changes or sells out', async () => {
    const admin = await asAdmin()
    await admin.put('/api/menu/grilled-salmon/special').expect(200)
    expect((await ask(guest(), "What are today's specials?")).text).toBe("Today's special is Grilled Salmon for $24.99.")
    await admin.patch('/api/menu/grilled-salmon/availability').send({ available: false })
    expect((await ask(guest(), "What are today's specials?")).text).toMatch(/just sold out/)
    await admin.patch('/api/menu/grilled-salmon/availability').send({ available: true })
    await admin.put('/api/menu/chicken-alfredo/special')
  })

  it('rejects very long questions', async () => {
    expect((await guest().post('/api/assistant').send({ message: 'x'.repeat(501) })).status).toBe(400)
  })
})

describe('Gemini', () => {
  afterEach(() => {
    config.gemini.apiKey = ''
    vi.unstubAllGlobals()
  })

  it('sends the question with the live menu and uses the model answer', async () => {
    config.gemini.apiKey = 'test-key'
    const fetchMock = vi.fn(async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: 'Try our Grilled Salmon or the Classic Tiramisu tonight!' }] } }] }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const reply = await ask(guest(), 'Something light for dinner?')
    expect(reply).toMatchObject({ source: 'gemini', text: 'Try our Grilled Salmon or the Classic Tiramisu tonight!' })
    expect(reply.itemIds).toEqual(['grilled-salmon', 'tiramisu'])

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toContain(`/models/${config.gemini.model}:generateContent`)
    expect(options.headers['x-goog-api-key']).toBe('test-key')
    const body = JSON.parse(options.body)
    expect(body.contents[0].parts[0].text).toBe('Something light for dinner?')
    expect(body.system_instruction.parts[0].text).toContain('Chicken Alfredo | mains | $18.99')
  })

  it('falls back to the built-in answers when Gemini fails', async () => {
    config.gemini.apiKey = 'test-key'
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response('quota exceeded', { status: 429 })))
    const reply = await ask(guest(), 'What do you recommend?')
    expect(reply).toMatchObject({ source: 'local', text: 'Based on popular orders, we recommend our Chicken Alfredo.' })
  })
})
