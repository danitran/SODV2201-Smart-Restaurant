import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useRestaurant } from '../../context/RestaurantContext.js'
import { useToast } from '../../context/ToastContext.js'
import { useNow } from '../../hooks/useNow.js'
import { fetchDashboard } from '../../services/adminService.js'
import { getErrorMessage } from '../../services/apiError.js'
import { formatDateTime, formatPrice, pluralize } from '@shared/format.js'
import { Stars } from '../../components/common/Badges.jsx'
import { EmptyState, Spinner } from '../../components/common/Feedback.jsx'
import { Icon } from '../../components/common/Icon.jsx'
import { ConfirmDialog } from '../../components/common/Modal.jsx'
import { BarList, ColumnChart } from '../../components/admin/Charts.jsx'
import { FeedbackInsights } from '../../components/admin/FeedbackInsights.jsx'

const PERIODS = {
  week: { label: 'Last 7 days' },
  month: { label: 'Last 4 weeks' },
}

// The basic summary from the dashboard data, shown if the sentiment analysis cannot load.
function FeedbackSummary({ reviews }) {
  return (
    <div>
      <h3>Summary</h3>
      <p>{reviews.summary}</p>
      {reviews.praise.length > 0 && (
        <>
          <h3>Praised for</h3>
          <ul className="theme-list">
            {reviews.praise.map((theme) => (
              <li key={theme.id} className="badge badge--diet">
                {theme.label} ({theme.count})
              </li>
            ))}
          </ul>
        </>
      )}
      {reviews.complaints.length > 0 && (
        <>
          <h3>Complaints about</h3>
          <ul className="theme-list">
            {reviews.complaints.map((theme) => (
              <li key={theme.id} className="badge badge--spicy">
                {theme.label} ({theme.count})
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Latest comments</h3>
      <ul className="quote-list">
        {reviews.recent.map((entry) => (
          <li key={entry.id}>
            <Stars value={entry.rating} /> “{entry.comment || 'No comment'}”
            <br />
            <span className="muted small">
              {entry.name}, order {entry.orderId}, {formatDateTime(entry.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function AdminDashboard() {
  const { liveTick, resetDemoData } = useRestaurant()
  const { showToast } = useToast()
  const now = useNow()
  const [period, setPeriod] = useState('week')
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [dashboard, setDashboard] = useState({ period: null, data: null, error: '' })

  useEffect(() => {
    let active = true
    fetchDashboard(period)
      .then((data) => active && setDashboard({ period, data, error: '' }))
      .catch((error) => active && setDashboard((current) => ({ ...current, error: getErrorMessage(error) })))
    return () => {
      active = false
    }
  }, [period, liveTick.orders, liveTick.feedback, liveTick.events, liveTick.reservations, liveTick.users, liveTick.menu])

  const { data } = dashboard
  if (!data) {
    return dashboard.error ? (
      <EmptyState icon="lock" title="The dashboard could not load">
        {dashboard.error}
      </EmptyState>
    ) : (
      <Spinner label="Loading the dashboard…" />
    )
  }

  const { today, waitingEvents, bookingsToday, ratings: allFeedback } = data
  const { label: periodLabel, orderCount, sales: periodSales, series, topDishes, reviews } = data.period

  const handleReset = async () => {
    setResetting(true)
    try {
      await resetDemoData()
      showToast('The original demo data is back.')
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
    } finally {
      setResetting(false)
      setConfirmReset(false)
    }
  }

  return (
    <div className="admin-page">
      <header className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p>{now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
        </div>
        <button type="button" className="button button--secondary" onClick={() => setConfirmReset(true)}>
          <Icon name="refresh" size={16} /> Reset demo data
        </button>
      </header>

      <section className="stat-row" aria-label="Today">
        <div className="stat">
          <span className="stat__label">Orders today</span>
          <span className="stat__value">{today.ordersToday}</span>
          <span className="stat__note">{today.deliveryShare}% delivery</span>
        </div>
        <div className="stat">
          <span className="stat__label">Sales today</span>
          <span className="stat__value">{formatPrice(today.revenueToday)}</span>
          <span className="stat__note">Including GST and delivery</span>
        </div>
        <div className="stat">
          <span className="stat__label">Orders in the kitchen</span>
          <span className="stat__value">{today.activeOrders}</span>
          <Link to="/admin/orders">Open the kitchen board</Link>
        </div>
        <div className="stat">
          <span className="stat__label">Event requests waiting</span>
          <span className="stat__value">{waitingEvents}</span>
          <span className="stat__note">
            {pluralize(bookingsToday, 'table')} booked today · <Link to="/admin/reservations">Review</Link>
          </span>
        </div>
        <div className="stat">
          <span className="stat__label">Average rating</span>
          <span className="stat__value">{allFeedback.count ? allFeedback.average.toFixed(1) : 'None yet'}</span>
          <span className="stat__note">{allFeedback.count} reviews in total</span>
        </div>
      </section>

      <div className="filter-row">
        <h2>Sales and feedback</h2>
        <div className="segmented" role="group" aria-label="Period">
          {Object.entries(PERIODS).map(([key, option]) => (
            <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}>
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="dash-grid">
        <section className="panel" aria-labelledby="orders-chart-title">
          <h2 id="orders-chart-title">{data.period.id === 'week' ? 'Orders per day' : 'Orders per week'}</h2>
          <p className="chart-caption">
            {orderCount} orders and {formatPrice(periodSales)} in sales, {periodLabel.toLowerCase()}. Cancelled
            orders are not counted.
          </p>
          <ColumnChart data={series} caption={`${data.period.id === 'week' ? 'Orders per day' : 'Orders per week'}, ${periodLabel}`} />
        </section>

        <section className="panel" aria-labelledby="top-dishes-title">
          <h2 id="top-dishes-title">Most ordered dishes</h2>
          <p className="chart-caption">Portions sold, {periodLabel.toLowerCase()}.</p>
          {topDishes.length ? (
            <BarList
              label="Most ordered dishes"
              items={topDishes.map((dish) => ({ id: dish.id, label: dish.name, value: dish.quantity }))}
            />
          ) : (
            <p className="muted small">No orders in this period yet.</p>
          )}
        </section>
      </div>

      <section className="panel feedback-panel" aria-labelledby="feedback-title">
        <div className="panel__title">
          <h2 id="feedback-title">Customer feedback</h2>
          <span className="muted small">{periodLabel}</span>
        </div>
        {reviews.count === 0 ? (
          <p className="muted">No reviews in this period yet. Customers can rate an order once it is delivered.</p>
        ) : (
          <div className="feedback-grid">
            <div>
              <p className="rating-big">{reviews.average.toFixed(1)}</p>
              <p>
                <Stars value={reviews.average} /> <span className="muted small">{reviews.count} reviews</span>
              </p>
              <BarList
                label="Reviews per star rating"
                variant="rating"
                items={[5, 4, 3, 2, 1].map((stars) => ({ id: String(stars), label: `${stars} star${stars > 1 ? 's' : ''}`, value: reviews.distribution[stars] }))}
              />
            </div>
            <FeedbackInsights period={period} refreshKey={liveTick.feedback ?? 0} fallback={<FeedbackSummary reviews={reviews} />} />
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset all demo data?"
        message="Menu changes, new orders, bookings and accounts created during testing will be replaced by the original sample data."
        confirmLabel="Reset data"
        busy={resetting}
        onConfirm={handleReset}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  )
}
