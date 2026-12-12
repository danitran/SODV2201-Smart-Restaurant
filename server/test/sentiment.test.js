import { afterEach, describe, expect, it, vi } from 'vitest'
import { config } from '../src/config.js'
import { classifyReview, clearSentimentCache, scoreText } from '../src/services/sentiment.js'
import { asAdmin, asCustomer, guest, withFreshDatabase } from './helpers.js'

withFreshDatabase()

const sentimentOf = async (agent, period = 'month') => (await agent.get(`/api/admin/feedback/sentiment?period=${period}`).expect(200)).body

describe('built-in review analysis', () => {
  it('reads liked and disliked words, including simple negation', () => {
    expect(scoreText('Delicious pasta and friendly staff')).toBe(2)
    expect(scoreText('The pizza was cold and late')).toBe(-2)
    expect(scoreText('The bread was not fresh')).toBe(-1)
    expect(scoreText('Not bad at all, really tasty')).toBe(2)
  })

  it('lets the star rating decide unless the words clearly disagree', () => {
    expect(classifyReview({ rating: 5, comment: 'Amazing Alfredo' })).toBe('positive')
    expect(classifyReview({ rating: 3, comment: 'Food was good but delivery was slow.' })).toBe('neutral')
    expect(classifyReview({ rating: 3, comment: 'Cold, bland and late.' })).toBe('negative')
    expect(classifyReview({ rating: 2, comment: 'Order was missing the garlic bread.' })).toBe('negative')
    expect(classifyReview({ rating: 4, comment: 'Slow, cold and the wrong dish.' })).toBe('neutral')
    expect(classifyReview({ rating: 1 })).toBe('negative')
  })
})

describe('GET /api/admin/feedback/sentiment', () => {
  afterEach(() => {
    config.gemini.apiKey = ''
    clearSentimentCache()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is only for admins', async () => {
    expect((await guest().get('/api/admin/feedback/sentiment')).status).toBe(401)
    expect((await (await asCustomer()).get('/api/admin/feedback/sentiment')).status).toBe(403)
  })

  it('labels every review and finds what customers like and dislike without an AI key', async () => {
    const result = await sentimentOf(await asAdmin())
    expect(result).toMatchObject({ engine: 'local', period: { id: 'month', label: 'Last 4 weeks' }, total: 22 })
    expect(result.counts.positive + result.counts.neutral + result.counts.negative).toBe(22)
    expect(result.counts.positive).toBeGreaterThan(result.counts.negative)
    expect(result.likes[0]).toMatch(/^Food quality/)
    expect(result.improvements[0]).toMatch(/^Delivery and wait times/)
    expect(result.summary).toMatch(/^22 reviews: \d+ positive/)
    expect(result.reviews).toHaveLength(6)
    expect(result.reviews.every((review) => ['positive', 'neutral', 'negative'].includes(review.sentiment))).toBe(true)
  })

  it('asks Gemini for a JSON analysis and keeps it until a new review arrives', async () => {
    config.gemini.apiKey = 'test-key'
    const fetchMock = vi.fn(async (url, options) => {
      const ids = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text).map((review) => review.id)
      const answer = {
        reviews: ids.map((id) => ({ id, sentiment: 'negative' })),
        likes: ['Creamy pasta'],
        improvements: ['Faster delivery'],
        summary: 'Customers love the pasta but want faster delivery.',
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] })
    })
    vi.stubGlobal('fetch', fetchMock)

    const admin = await asAdmin()
    const result = await sentimentOf(admin)
    expect(result).toMatchObject({
      engine: 'gemini',
      total: 22,
      counts: { positive: 0, neutral: 0, negative: 22 },
      likes: ['Creamy pasta'],
      improvements: ['Faster delivery'],
      summary: 'Customers love the pasta but want faster delivery.',
    })

    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(body.system_instruction.parts[0].text).toContain('positive, neutral or negative')

    await sentimentOf(admin)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to the built-in analysis when Gemini answers with something unusable', async () => {
    config.gemini.apiKey = 'test-key'
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text: 'Sorry, I cannot help.' }] } }] })))
    const result = await sentimentOf(await asAdmin(), 'week')
    expect(result.engine).toBe('local')
    expect(result.period.id).toBe('week')
  })
})
