import { EVENT_TYPES } from '@shared/restaurantInfo.js'
import { api, withQuery } from './api.js'
import { ApiError } from './apiError.js'

export const getEventLabel = (eventType) => EVENT_TYPES.find((type) => type.id === eventType)?.label ?? 'Special event'

export function describeBooking(booking) {
  return booking.type === 'event'
    ? `${getEventLabel(booking.eventType).toLowerCase()} for ${booking.partySize} guests`
    : `table for ${booking.partySize}`
}

// Events use guestCount and requirements in the API; the pages use the same names as tables.
const fromEvent = (event) => ({ ...event, partySize: event.guestCount, specialRequests: event.requirements })

function eventBody(changes) {
  const { partySize, specialRequests, type: _type, ...rest } = changes
  return {
    ...rest,
    ...(partySize !== undefined && { guestCount: Number(partySize) }),
    ...(specialRequests !== undefined && { requirements: specialRequests }),
  }
}

async function forEvents(call) {
  try {
    return fromEvent((await call()).event)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const { guestCount, requirements, ...fields } = error.fieldErrors
    throw new ApiError(error.message, { ...fields, partySize: guestCount, specialRequests: requirements }, error.status)
  }
}

const path = (booking) => (booking.type === 'event' ? `/events/${booking.id}` : `/reservations/${booking.id}`)

export async function fetchBookings() {
  const [{ reservations }, { events }] = await Promise.all([api.get('/reservations'), api.get('/events')])
  return [...reservations, ...events.map(fromEvent)]
}

export async function createBooking(form) {
  const { type, eventType, ...details } = form
  if (type === 'event') return forEvents(() => api.post('/events', eventBody({ ...details, eventType })))
  return (await api.post('/reservations', { ...details, partySize: Number(details.partySize) })).reservation
}

export async function updateBooking(booking, changes) {
  if (booking.type === 'event') return forEvents(() => api.patch(path(booking), eventBody(changes)))
  return (await api.patch(path(booking), { ...changes, partySize: Number(changes.partySize ?? booking.partySize) })).reservation
}

export async function cancelBooking(booking) {
  if (booking.type === 'event') return forEvents(() => api.post(`${path(booking)}/cancel`))
  return (await api.post(`${path(booking)}/cancel`)).reservation
}

export const setEventStatus = (booking, status) => forEvents(() => api.patch(`${path(booking)}/status`, { status }))

export function fetchAvailability({ type, date, partySize }) {
  return type === 'event'
    ? api.get(withQuery('/events/availability', { date }))
    : api.get(withQuery('/reservations/availability', { date, partySize }))
}

export const fetchClosures = async () => (await api.get('/closures')).closures
export const addClosure = (date, reason) => api.post('/closures', { date, reason })
export const removeClosure = (date) => api.delete(`/closures/${date}`)
