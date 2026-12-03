import { useEffect, useState } from 'react'
import { useRestaurant } from '../../context/RestaurantContext.js'
import { useToast } from '../../context/ToastContext.js'
import { useNow } from '../../hooks/useNow.js'
import { getErrorMessage } from '../../services/apiError.js'
import { addClosure, describeBooking, fetchClosures, getEventLabel, removeClosure } from '../../services/reservationService.js'
import { formatDate, formatDateTime, formatTime, toDateInputValue } from '@shared/format.js'
import { isUpcoming, sortByDateTime } from '@shared/reservations.js'
import { StatusBadge } from '../../components/common/Badges.jsx'
import { EmptyState } from '../../components/common/Feedback.jsx'
import { TextField } from '../../components/common/FormFields.jsx'
import { ConfirmDialog } from '../../components/common/Modal.jsx'

function ClosedDays() {
  const now = useNow()
  const { liveTick } = useRestaurant()
  const { showToast } = useToast()
  const [closures, setClosures] = useState([])
  const [form, setForm] = useState({ date: '', reason: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetchClosures()
      .then(setClosures)
      .catch(() => {})
  }, [liveTick.closures])

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const add = async (event) => {
    event.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const { existingBookings } = await addClosure(form.date, form.reason)
      setForm({ date: '', reason: '' })
      setClosures(await fetchClosures())
      showToast(
        existingBookings
          ? `Closed day added. ${existingBookings} booking${existingBookings === 1 ? ' is' : 's are'} already on that day, so please call ${existingBookings === 1 ? 'that guest' : 'those guests'}.`
          : 'Closed day added. Customers can no longer book it.',
      )
    } catch (error) {
      const fields = error.fieldErrors ?? {}
      setErrors(fields)
      if (Object.keys(fields).length === 0) showToast(getErrorMessage(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const remove = async (date) => {
    try {
      await removeClosure(date)
      setClosures(await fetchClosures())
      showToast(`${formatDate(date)} is open for bookings again.`)
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
    }
  }

  return (
    <section className="panel closures" aria-labelledby="closures-title">
      <h2 id="closures-title">Closed days</h2>
      <p className="muted small">Customers cannot book tables or events on these days.</p>
      {closures.length > 0 && (
        <ul className="closure-list">
          {closures.map((closure) => (
            <li key={closure.date}>
              <strong>{formatDate(closure.date)}</strong>
              <span className="muted">{closure.reason}</span>
              <button type="button" className="link-button" onClick={() => remove(closure.date)} aria-label={`Open again on ${formatDate(closure.date)}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="closure-form" onSubmit={add} noValidate>
        <TextField label="Date" name="date" type="date" min={toDateInputValue(now)} value={form.date} onChange={handleChange} error={errors.date} />
        <TextField label="Reason" name="reason" placeholder="Staff training" value={form.reason} onChange={handleChange} error={errors.reason} />
        <button type="submit" className="button button--secondary" disabled={busy}>
          Close this day
        </button>
      </form>
    </section>
  )
}

const STATUS_FILTERS = [
  { value: 'pending', label: 'Waiting for approval' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All statuses' },
]

export default function AdminReservations() {
  const { reservations, setEventStatus, cancelReservation } = useRestaurant()
  const { showToast } = useToast()
  const now = useNow()

  const [status, setStatus] = useState('all')
  const [type, setType] = useState('all')
  const [when, setWhen] = useState('upcoming')
  const [busyId, setBusyId] = useState(null)
  const [toCancel, setToCancel] = useState(null)

  const filtered = sortByDateTime(
    reservations.filter(
      (reservation) =>
        (status === 'all' || reservation.status === status) &&
        (type === 'all' || reservation.type === type) &&
        (when === 'upcoming' ? isUpcoming(reservation, now) : !isUpcoming(reservation, now)),
    ),
  )
  if (when === 'past') filtered.reverse()

  const byDate = {}
  for (const reservation of filtered) {
    byDate[reservation.date] = [...(byDate[reservation.date] ?? []), reservation]
  }

  const pendingCount = reservations.filter((reservation) => reservation.status === 'pending').length

  const change = async (reservation, nextStatus) => {
    setBusyId(reservation.id)
    try {
      if (reservation.type === 'event') await setEventStatus(reservation, nextStatus)
      else await cancelReservation(reservation)
      showToast(
        nextStatus === 'confirmed'
          ? `${reservation.id} approved. ${reservation.name} was notified.`
          : `${reservation.id} cancelled. ${reservation.name} was notified.`,
      )
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-page">
      <header className="page-header">
        <div>
          <h1>Reservations</h1>
          <p>
            {pendingCount > 0
              ? `${pendingCount} event request${pendingCount === 1 ? '' : 's'} waiting for approval.`
              : 'No requests are waiting for approval.'}
          </p>
        </div>
      </header>

      <div className="admin-toolbar">
        <label htmlFor="res-status" className="sr-only">
          Status
        </label>
        <select id="res-status" value={status} onChange={(event) => setStatus(event.target.value)}>
          {STATUS_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label htmlFor="res-type" className="sr-only">
          Booking type
        </label>
        <select id="res-type" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="all">Tables and events</option>
          <option value="table">Tables only</option>
          <option value="event">Special events only</option>
        </select>
        <div className="segmented" role="group" aria-label="Time">
          <button type="button" aria-pressed={when === 'upcoming'} onClick={() => setWhen('upcoming')}>
            Upcoming
          </button>
          <button type="button" aria-pressed={when === 'past'} onClick={() => setWhen('past')}>
            Past
          </button>
        </div>
      </div>

      <ClosedDays />

      {filtered.length === 0 ? (
        <EmptyState icon="calendar" title="No bookings match these filters">
          Try another status or switch between upcoming and past.
        </EmptyState>
      ) : (
        Object.entries(byDate).map(([date, list]) => (
          <section key={date} className="day-group" aria-labelledby={`day-${date}`}>
            <h2 id={`day-${date}`}>
              {formatDate(date)} <span className="muted small">({list.length})</span>
            </h2>
            {list.map((reservation) => {
              const upcoming = isUpcoming(reservation, now)
              const busy = busyId === reservation.id
              return (
                <article key={reservation.id} className={`res-card ${reservation.type === 'event' ? 'is-event' : ''}`}>
                  <div className="res-card__time">{formatTime(reservation.time)}</div>
                  <div className="res-card__body">
                    <span className="res-card__title">
                      {reservation.name}, {describeBooking(reservation)}
                    </span>
                    <span className="muted">
                      {reservation.type === 'event' ? `${getEventLabel(reservation.eventType)}, private room` : `Table ${reservation.table ?? 'not assigned'}`}, code{' '}
                      {reservation.id}, booked {formatDateTime(reservation.createdAt)}
                    </span>
                    <span>
                      {reservation.email}, {reservation.phone}
                    </span>
                    {reservation.specialRequests && <p className="res-card__request">“{reservation.specialRequests}”</p>}
                  </div>
                  <div className="res-card__actions">
                    <StatusBadge kind="reservation" status={reservation.status} />
                    {upcoming && reservation.status === 'pending' && (
                      <button type="button" className="button button--basil button--small" disabled={busy} onClick={() => change(reservation, 'confirmed')}>
                        Approve
                      </button>
                    )}
                    {upcoming && reservation.status !== 'cancelled' && (
                      <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => setToCancel(reservation)}>
                        {reservation.status === 'pending' ? 'Decline' : 'Cancel'}
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </section>
        ))
      )}

      <ConfirmDialog
        open={Boolean(toCancel)}
        title={`Cancel ${toCancel?.id ?? ''}?`}
        message={
          toCancel
            ? `${toCancel.name}'s ${describeBooking(toCancel)} on ${formatDate(toCancel.date)} at ${formatTime(toCancel.time)} will be cancelled and they will be notified.`
            : ''
        }
        confirmLabel="Cancel booking"
        busy={Boolean(busyId)}
        onConfirm={async () => {
          await change(toCancel, 'cancelled')
          setToCancel(null)
        }}
        onCancel={() => setToCancel(null)}
      />
    </div>
  )
}
