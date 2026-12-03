import { RESERVATION_RULES } from './restaurantInfo.js'
import { toDateInputValue } from './format.js'

const toMinutes = (time) => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

const toTime = (totalMinutes) =>
  `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`

export function getTimeSlots(lastSlot = RESERVATION_RULES.lastSlot) {
  const slots = []
  const last = toMinutes(lastSlot)
  for (let m = toMinutes(RESERVATION_RULES.firstSlot); m <= last; m += RESERVATION_RULES.slotMinutes) {
    slots.push(toTime(m))
  }
  return slots
}

export function getOccupiedSlots(start, durationMinutes) {
  const slots = []
  for (let m = toMinutes(start); m < toMinutes(start) + durationMinutes; m += RESERVATION_RULES.slotMinutes) {
    slots.push(toTime(m))
  }
  return slots
}

export function isSlotInPast(date, time, now = new Date()) {
  if (date !== toDateInputValue(now)) return date < toDateInputValue(now)
  return toMinutes(time) <= now.getHours() * 60 + now.getMinutes()
}

export function sortByDateTime(reservations) {
  return [...reservations].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

export function isUpcoming(reservation, now = new Date()) {
  return !isSlotInPast(reservation.date, reservation.time, now)
}
