import { getFeedbackInLastDays } from './analytics.js'
import { loadFeedback, PERIODS } from './dashboardService.js'
import { generateContent, geminiIsConfigured } from './gemini.js'

export const SENTIMENTS = ['positive', 'neutral', 'negative']

// Words that show what a review is about, and whether the customer liked it or not.
const THEMES = [
  {
    label: 'Food quality',
    like: ['delicious', 'tasty', 'fresh', 'perfect', 'perfectly', 'amazing', 'creamy', 'best', 'loved', 'excellent', 'gooey', 'crispy', 'rich', 'flavourful', 'flavorful', 'seasoned'],
    dislike: ['salty', 'bland', 'soggy', 'burnt', 'overcooked', 'undercooked', 'dry', 'greasy', 'stale'],
  },
  { label: 'Delivery and wait times', like: ['fast', 'quick', 'hot'], dislike: ['slow', 'late', 'cold', 'lukewarm', 'longer', 'wait'] },
  { label: 'Staff and service', like: ['friendly', 'helpful', 'polite'], dislike: ['rude', 'unfriendly'] },
  { label: 'Value and portions', like: ['generous', 'worth', 'value', 'portions'], dislike: ['expensive', 'pricey', 'small'] },
  { label: 'Order accuracy', like: [], dislike: ['missing', 'wrong', 'forgot'] },
  { label: 'Online ordering', like: ['easy', 'online'], dislike: ['confusing'] },
]

const POSITIVE = new Set([...THEMES.flatMap((theme) => theme.like), 'good', 'great', 'love', 'nice', 'awesome', 'wonderful', 'fantastic', 'recommend', 'yummy'])
const NEGATIVE = new Set([...THEMES.flatMap((theme) => theme.dislike), 'bad', 'terrible', 'awful', 'worst', 'poor', 'mediocre', 'disappointed', 'disappointing'])
const NEGATORS = new Set(['not', 'no', 'never', 'hardly', "wasn't", "isn't", "didn't", "don't", "weren't", "aren't"])

// Each opinion word with its polarity: +1 liked, -1 disliked. "not fresh" counts as disliked.
function opinionWords(comment = '') {
  const words = comment.toLowerCase().replace(/’/g, "'").match(/[a-z']+/g) ?? []
  return words.flatMap((word, index) => {
    const polarity = POSITIVE.has(word) ? 1 : NEGATIVE.has(word) ? -1 : 0
    if (!polarity) return []
    const negated = words.slice(Math.max(0, index - 2), index).some((before) => NEGATORS.has(before))
    return [{ word, polarity: negated ? -polarity : polarity }]
  })
}

export const scoreText = (comment) => opinionWords(comment).reduce((sum, { polarity }) => sum + polarity, 0)

// The built-in analysis: the star rating decides, unless the words clearly say otherwise.
export function classifyReview({ rating, comment = '' }) {
  const text = scoreText(comment)
  if (rating >= 4) return text <= -2 ? 'neutral' : 'positive'
  if (rating <= 2) return text >= 2 ? 'neutral' : 'negative'
  if (text >= 2) return 'positive'
  if (text <= -2) return 'negative'
  return 'neutral'
}

function countThemes(reviews, polarity) {
  const counts = new Map()
  for (const review of reviews) {
    const found = new Set()
    for (const opinion of opinionWords(review.comment)) {
      if (opinion.polarity !== polarity) continue
      for (const theme of THEMES) {
        if ([...theme.like, ...theme.dislike].includes(opinion.word)) found.add(theme.label)
      }
    }
    found.forEach((label) => counts.set(label, (counts.get(label) ?? 0) + 1))
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, count]) => `${label} (${count} ${count === 1 ? 'mention' : 'mentions'})`)
}

const countSentiments = (reviews) =>
  Object.fromEntries(SENTIMENTS.map((sentiment) => [sentiment, reviews.filter((review) => review.sentiment === sentiment).length]))

const lower = (text) => text.replace(/\s*\(.*\)$/, '').toLowerCase()

function localAnalysis(reviews) {
  const labelled = reviews.map((review) => ({ ...review, sentiment: classifyReview(review) }))
  const likes = countThemes(labelled.filter((review) => review.sentiment !== 'negative'), 1)
  const improvements = countThemes(labelled.filter((review) => review.sentiment !== 'positive'), -1)
  const counts = countSentiments(labelled)
  const parts = [`${labelled.length} reviews: ${counts.positive} positive, ${counts.neutral} neutral and ${counts.negative} negative.`]
  if (likes[0]) parts.push(`Customers like ${lower(likes[0])} most.`)
  if (improvements[0]) parts.push(`The main thing to improve is ${lower(improvements[0])}.`)
  return { engine: 'local', labelled, likes, improvements, summary: parts.join(' ') }
}

const SYSTEM = [
  'You analyse customer reviews for Basil & Brick, an Italian restaurant in Calgary.',
  "For each review, decide the customer's overall sentiment from the star rating and the words: positive, neutral or negative. A review that is clearly mixed is neutral.",
  'Then list up to 4 things customers like and up to 4 things the restaurant should improve, each under 8 words, using only what the reviews say.',
  'Finish with a summary for the manager of at most two sentences.',
  'Reply with JSON only, in this shape: {"reviews":[{"id":1,"sentiment":"positive"}],"likes":["..."],"improvements":["..."],"summary":"..."}',
].join('\n')

const MAX_AI_REVIEWS = 60

function readGeminiAnswer(text, ids) {
  const data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''))
  const sentiments = new Map()
  for (const entry of Array.isArray(data.reviews) ? data.reviews : []) {
    const id = Number(entry?.id)
    if (ids.has(id) && SENTIMENTS.includes(entry.sentiment)) sentiments.set(id, entry.sentiment)
  }
  if (sentiments.size === 0) throw new Error('Gemini did not label any review.')
  const list = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim().slice(0, 80)).slice(0, 4) : [])
  const summary = typeof data.summary === 'string' ? data.summary.trim().slice(0, 400) : ''
  if (!summary) throw new Error('Gemini returned no summary.')
  return { sentiments, likes: list(data.likes), improvements: list(data.improvements), summary }
}

async function geminiAnalysis(reviews) {
  const recent = reviews.slice(-MAX_AI_REVIEWS)
  const prompt = JSON.stringify(recent.map(({ id, rating, comment }) => ({ id, rating, comment: comment.slice(0, 300) })))
  const answer = readGeminiAnswer(await generateContent({ system: SYSTEM, prompt, json: true, maxOutputTokens: 4096 }), new Set(recent.map((review) => review.id)))
  const local = localAnalysis(reviews)
  // Gemini labels the reviews it saw; anything older keeps the built-in label.
  const labelled = local.labelled.map((review) => ({ ...review, sentiment: answer.sentiments.get(review.id) ?? review.sentiment }))
  return { engine: 'gemini', labelled, likes: answer.likes, improvements: answer.improvements, summary: answer.summary }
}

// Results are kept until a review is added, so Gemini is asked again only when there is something new.
const cache = new Map()
let geminiFailedAt = 0
const reportedErrors = new Set()

export function clearSentimentCache() {
  cache.clear()
  geminiFailedAt = 0
}

async function analyse(reviews) {
  if (reviews.length === 0 || !geminiIsConfigured() || Date.now() - geminiFailedAt < 60_000) return localAnalysis(reviews)
  try {
    return await geminiAnalysis(reviews)
  } catch (error) {
    geminiFailedAt = Date.now()
    const reason = error.name === 'AbortError' ? 'Gemini took too long to answer.' : error.message
    if (!reportedErrors.has(reason)) {
      reportedErrors.add(reason)
      console.warn(`Review analysis: using the built-in analysis because ${reason}`)
    }
    return localAnalysis(reviews)
  }
}

export async function getFeedbackSentiment(periodId = 'week', now = new Date()) {
  const period = PERIODS[periodId] ? periodId : 'week'
  const reviews = getFeedbackInLastDays(await loadFeedback(), PERIODS[period].days, now)
  const key = `${period}|${geminiIsConfigured()}|${reviews.map((review) => review.id).join(',')}`
  let result = cache.get(key)
  if (!result) {
    result = await analyse(reviews)
    if (result.engine === 'gemini') cache.set(key, result)
  }
  const latest = [...result.labelled].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)
  return {
    engine: result.engine,
    period: { id: period, label: PERIODS[period].label },
    total: result.labelled.length,
    counts: countSentiments(result.labelled),
    likes: result.likes,
    improvements: result.improvements,
    summary: result.labelled.length ? result.summary : 'No reviews in this period yet.',
    reviews: latest,
  }
}
