import { useEffect, useState } from 'react'
import { fetchFeedbackSentiment } from '../../services/adminService.js'
import { getErrorMessage } from '../../services/apiError.js'
import { formatDateTime } from '@shared/format.js'
import { Stars } from '../common/Badges.jsx'
import { Spinner } from '../common/Feedback.jsx'

const SENTIMENTS = [
  { id: 'positive', label: 'Positive' },
  { id: 'neutral', label: 'Neutral' },
  { id: 'negative', label: 'Negative' },
]

// Sentiment analysis of the reviews, loaded on its own so the rest of the dashboard never waits for the AI.
export function FeedbackInsights({ period, refreshKey, fallback }) {
  const [result, setResult] = useState({ period: null, data: null, error: '' })

  useEffect(() => {
    let active = true
    fetchFeedbackSentiment(period)
      .then((data) => active && setResult({ period, data, error: '' }))
      .catch((error) => active && setResult({ period, data: null, error: getErrorMessage(error) }))
    return () => {
      active = false
    }
  }, [period, refreshKey])

  if (result.period !== period) return <Spinner label="Analysing the reviews…" />

  if (!result.data) {
    return (
      <>
        <p className="muted small" role="status">
          The sentiment analysis is not available right now ({result.error}). Showing the basic summary instead.
        </p>
        {fallback}
      </>
    )
  }

  const { engine, total, counts, summary, likes, improvements, reviews } = result.data
  return (
    <div className="insights">
      <div className="insights__head">
        <h3>Sentiment analysis</h3>
        <span className={`engine-badge ${engine === 'gemini' ? 'is-ai' : ''}`}>
          {engine === 'gemini' ? 'AI analysis by Google Gemini' : 'Built-in analysis (no AI key)'}
        </span>
      </div>

      {total === 0 ? (
        <p className="muted">No reviews in this period yet.</p>
      ) : (
        <>
          <div className="sentiment-bar" role="img" aria-label={SENTIMENTS.map(({ id }) => `${counts[id]} ${id}`).join(', ')}>
            {SENTIMENTS.filter(({ id }) => counts[id] > 0).map(({ id }) => (
              <span key={id} className={`sentiment-bar__part is-${id}`} style={{ flexGrow: counts[id] }} />
            ))}
          </div>
          <ul className="sentiment-legend">
            {SENTIMENTS.map(({ id, label }) => (
              <li key={id}>
                <span className={`sentiment-dot is-${id}`} aria-hidden="true" />
                {counts[id]} {label.toLowerCase()}
              </li>
            ))}
          </ul>
          <p>{summary}</p>

          <div className="insights__lists">
            {likes.length > 0 && (
              <div>
                <h3>What customers like</h3>
                <ul className="theme-list">
                  {likes.map((item) => (
                    <li key={item} className="badge badge--diet">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {improvements.length > 0 && (
              <div>
                <h3>What to improve</h3>
                <ul className="theme-list">
                  {improvements.map((item) => (
                    <li key={item} className="badge badge--spicy">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <h3>Latest comments</h3>
          <ul className="quote-list">
            {reviews.map((entry) => (
              <li key={entry.id}>
                <Stars value={entry.rating} />{' '}
                <span className={`sentiment-tag is-${entry.sentiment}`}>{SENTIMENTS.find(({ id }) => id === entry.sentiment)?.label}</span>{' '}
                “{entry.comment || 'No comment'}”
                <br />
                <span className="muted small">
                  {entry.name}, order {entry.orderId}, {formatDateTime(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
