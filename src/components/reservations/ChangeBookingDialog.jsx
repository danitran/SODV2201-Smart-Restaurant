import { useState } from 'react'
import { useNow } from '../../hooks/useNow.js'
import { getErrorMessage } from '../../services/apiError.js'
import { addDays, formatTime, toDateInputValue } from '@shared/format.js'
import { getTimeSlots, isSlotInPast } from '@shared/reservations.js'
import { RESERVATION_RULES } from '@shared/restaurantInfo.js'
import { hasErrors, validateReservation } from '@shared/validation.js'
import { SelectField, TextAreaField, TextField } from '../common/FormFields.jsx'
import { Modal } from '../common/Modal.jsx'

export function ChangeBookingDialog({ booking, onClose, onSave }) {
  const isEvent = booking.type === 'event'
  const limits = isEvent ? RESERVATION_RULES.event : RESERVATION_RULES.table
  const [form, setForm] = useState({
    date: booking.date,
    time: booking.time,
    partySize: booking.partySize,
    specialRequests: booking.specialRequests ?? '',
  })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const now = useNow()

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: name === 'partySize' ? Number(value) : value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const save = async () => {
    setMessage('')
    const found = validateReservation({ ...booking, ...form, type: booking.type })
    if (hasErrors(found)) {
      setErrors(found)
      return
    }
    setSaving(true)
    try {
      await onSave(booking, form)
      onClose()
    } catch (error) {
      setErrors(error.fieldErrors ?? {})
      setMessage(getErrorMessage(error))
      setSaving(false)
    }
  }

  const timeOptions = getTimeSlots(isEvent ? limits.lastStart : undefined).map((slot) => ({
    value: slot,
    label: formatTime(slot),
    disabled: isSlotInPast(form.date, slot, now),
  }))

  return (
    <Modal
      open
      title={`Change ${booking.id}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button button--secondary" onClick={onClose} disabled={saving}>
            Keep as is
          </button>
          <button type="button" className="button" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      {message && (
        <p className="form-banner" role="alert">
          {message}
        </p>
      )}
      {isEvent && booking.status === 'confirmed' && (
        <p className="muted small">An approved event goes back to our team for approval after a change.</p>
      )}
      <div className="field-pair">
        <TextField
          label="Date"
          name="date"
          type="date"
          min={toDateInputValue(addDays(now, isEvent ? limits.minDaysAhead : 0))}
          max={toDateInputValue(addDays(now, RESERVATION_RULES.maxDaysAhead))}
          value={form.date}
          onChange={handleChange}
          error={errors.date}
        />
        <SelectField label="Time" name="time" options={timeOptions} value={form.time} onChange={handleChange} error={errors.time} />
      </div>
      <TextField
        label="Number of guests"
        name="partySize"
        type="number"
        min={limits.min}
        max={limits.max}
        value={form.partySize}
        onChange={handleChange}
        error={errors.partySize}
        hint={`${limits.min} to ${limits.max} guests`}
      />
      <TextAreaField
        label={isEvent ? 'Additional requirements' : 'Special requests'}
        name="specialRequests"
        maxLength={500}
        value={form.specialRequests}
        onChange={handleChange}
        error={errors.specialRequests}
      />
    </Modal>
  )
}
