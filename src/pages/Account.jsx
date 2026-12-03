import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../context/AuthContext.js'
import { useCart } from '../context/CartContext.js'
import { useRestaurant } from '../context/RestaurantContext.js'
import { useToast } from '../context/ToastContext.js'
import { DIETARY_TAGS } from '@shared/restaurantInfo.js'
import { getErrorMessage } from '../services/apiError.js'
import { changePassword } from '../services/authService.js'
import { formatDateTime, formatPrice, pluralize } from '@shared/format.js'
import { focusFirstError } from '../utils/dom.js'
import { hasErrors, validateProfile } from '@shared/validation.js'
import { StatusBadge } from '../components/common/Badges.jsx'
import { EmptyState } from '../components/common/Feedback.jsx'
import { TextField } from '../components/common/FormFields.jsx'
import { Modal } from '../components/common/Modal.jsx'
import { ReservationList } from '../components/reservations/ReservationList.jsx'

const NO_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' }

function ChangePassword() {
  const { showToast } = useToast()
  const [form, setForm] = useState(NO_PASSWORDS)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const found = {}
    if (!form.currentPassword) found.currentPassword = 'Enter your current password.'
    if (form.newPassword.length < 6) found.newPassword = 'Use at least 6 characters.'
    else if (form.newPassword === form.currentPassword) found.newPassword = 'Choose a different password from the one you use now.'
    if (!found.newPassword && form.confirmPassword !== form.newPassword) found.confirmPassword = 'The passwords do not match.'
    if (hasErrors(found)) {
      setErrors(found)
      focusFirstError(found)
      return
    }

    setSaving(true)
    try {
      await changePassword(form.currentPassword, form.newPassword)
      setForm(NO_PASSWORDS)
      showToast('Your password was changed.')
    } catch (error) {
      setErrors(error.fieldErrors ?? {})
      if (error.fieldErrors) focusFirstError(error.fieldErrors)
      else showToast(getErrorMessage(error), { type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <TextField
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        value={form.currentPassword}
        onChange={handleChange}
        error={errors.currentPassword}
      />
      <TextField
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        value={form.newPassword}
        onChange={handleChange}
        error={errors.newPassword}
        hint="At least 6 characters."
      />
      <TextField
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        value={form.confirmPassword}
        onChange={handleChange}
        error={errors.confirmPassword}
      />
      <button type="submit" className="button button--secondary" disabled={saving}>
        {saving ? 'Saving…' : 'Change password'}
      </button>
    </form>
  )
}

function DeleteAccount({ onDelete }) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => {
    setOpen(false)
    setPassword('')
    setError('')
  }

  const confirm = async () => {
    setBusy(true)
    setError('')
    try {
      await onDelete(password)
    } catch (deleteError) {
      setError(deleteError.fieldErrors?.password ?? getErrorMessage(deleteError))
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted small">Deleting your account removes your profile. Past orders stay with the restaurant for its records.</p>
      <button type="button" className="button button--danger button--small" onClick={() => setOpen(true)}>
        Delete my account
      </button>
      <Modal
        open={open}
        title="Delete your account?"
        onClose={close}
        footer={
          <>
            <button type="button" className="button button--secondary" onClick={close} disabled={busy}>
              Keep my account
            </button>
            <button type="button" className="button" onClick={confirm} disabled={busy || !password}>
              {busy ? 'Deleting…' : 'Delete account'}
            </button>
          </>
        }
      >
        <p>This cannot be undone. Enter your password to confirm.</p>
        <TextField label="Password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} error={error} />
      </Modal>
    </>
  )
}

function ProfileForm({ user, onSave }) {
  const [form, setForm] = useState({
    name: user.name,
    phone: user.phone ?? '',
    address: user.address ?? '',
    dietary: user.preferences?.dietary ?? [],
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const toggleDiet = (dietId) =>
    setForm((current) => ({
      ...current,
      dietary: current.dietary.includes(dietId)
        ? current.dietary.filter((diet) => diet !== dietId)
        : [...current.dietary, dietId],
    }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    const found = validateProfile(form)
    setErrors(found)
    if (hasErrors(found)) {
      focusFirstError(found)
      return
    }
    setSaving(true)
    try {
      await onSave({ name: form.name, phone: form.phone, address: form.address, preferences: { dietary: form.dietary } })
    } catch (error) {
      setErrors(error.fieldErrors ?? {})
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <TextField label="Full name" name="name" value={form.name} onChange={handleChange} error={errors.name} />
      <div className="field-pair">
        <TextField label="Phone" name="phone" type="tel" value={form.phone} onChange={handleChange} error={errors.phone} />
        <TextField label="Email" name="email" type="email" value={user.email} disabled hint="Email cannot be changed." />
      </div>
      <TextField label="Delivery address" name="address" value={form.address} onChange={handleChange} hint="Filled in for you at checkout." />
      <fieldset className="field">
        <legend>Dietary preferences</legend>
        <p className="field__hint">Used by the menu filters and the AI assistant&apos;s recommendations.</p>
        <div className="choice-row">
          {DIETARY_TAGS.map((tag) => (
            <label key={tag.id} className="choice">
              <input type="checkbox" checked={form.dietary.includes(tag.id)} onChange={() => toggleDiet(tag.id)} />
              {tag.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" className="button" disabled={saving}>
        {saving ? 'Saving…' : 'Save profile'}
      </button>
    </form>
  )
}

export default function Account() {
  const { user, saveProfile, deleteAccount } = useAuth()
  const { orders, reservations, updateReservation, cancelReservation } = useRestaurant()
  const { addItem } = useCart()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const myOrders = orders.filter((order) => order.userId === user.id)
  const myBookings = reservations.filter((reservation) => reservation.userId === user.id)

  const handleSave = async (changes) => {
    try {
      await saveProfile(changes)
      showToast('Your profile was saved.')
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
      throw error
    }
  }

  const orderAgain = (order) => {
    order.items.forEach((line) => addItem(line.itemId, line.quantity))
    showToast(`Dishes from ${order.id} were added to your order.`)
    navigate('/cart')
  }

  const cancelBooking = async (reservation) => {
    try {
      await cancelReservation(reservation)
      showToast(`Booking ${reservation.id} was cancelled.`, { type: 'info' })
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
    }
  }

  const changeBooking = async (reservation, changes) => {
    const updated = await updateReservation(reservation, changes)
    showToast(`${updated.id} was changed.`)
  }

  const handleDelete = async (password) => {
    await deleteAccount(password)
    showToast('Your account was deleted.', { type: 'info' })
    navigate('/')
  }

  return (
    <div className="container page">
      <header className="page-header">
        <div>
          <h1>Hi, {user.name.split(' ')[0]}</h1>
          <p>Your profile, past orders and bookings in one place.</p>
        </div>
      </header>

      <div className="two-column">
        <div>
          <section className="panel" aria-labelledby="history-title">
            <div className="panel__title">
              <h2 id="history-title">Order history</h2>
              <span className="muted small">{pluralize(myOrders.length, 'order', 'orders')}</span>
            </div>
            {myOrders.length === 0 ? (
              <EmptyState icon="ticket" title="No orders yet" actions={<Link className="button" to="/menu">Browse the menu</Link>}>
                Orders you place while signed in will be listed here.
              </EmptyState>
            ) : (
              <ul className="history-list">
                {myOrders.map((order) => (
                  <li key={order.id} className="history-item">
                    <div className="history-item__main">
                      <Link to={`/orders/${order.id}`} className="history-item__id">
                        {order.id}
                      </Link>
                      <span className="muted small">
                        {formatDateTime(order.createdAt)}, {order.type}
                      </span>
                      <span className="history-item__dishes">
                        {order.items.map((line) => `${line.quantity} × ${line.name}`).join(', ')}
                      </span>
                    </div>
                    <div className="history-item__side">
                      <StatusBadge kind="order" status={order.status} type={order.type} />
                      <strong>{formatPrice(order.total)}</strong>
                      <button type="button" className="button button--secondary button--small" onClick={() => orderAgain(order)}>
                        Order again
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel" aria-labelledby="account-bookings-title">
            <div className="panel__title">
              <h2 id="account-bookings-title">Bookings</h2>
              <Link to="/reservations" className="small">
                Book a table
              </Link>
            </div>
            <ReservationList reservations={myBookings} onCancel={cancelBooking} onChange={changeBooking} emptyText="You have no bookings yet." />
          </section>
        </div>

        <div>
          <section className="panel" aria-labelledby="profile-title">
            <h2 id="profile-title">Profile and preferences</h2>
            <ProfileForm user={user} onSave={handleSave} />
          </section>
          <section className="panel" aria-labelledby="password-title">
            <h2 id="password-title">Password</h2>
            <ChangePassword />
          </section>
          <section className="panel" aria-labelledby="delete-title">
            <h2 id="delete-title">Delete account</h2>
            <DeleteAccount onDelete={handleDelete} />
          </section>
        </div>
      </div>
    </div>
  )
}
