import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext.js'
import { useRestaurant } from '../../context/RestaurantContext.js'
import { useToast } from '../../context/ToastContext.js'
import { createUser, deleteUser, fetchUsers, updateUser } from '../../services/adminService.js'
import { getErrorMessage } from '../../services/apiError.js'
import { formatDateTime } from '@shared/format.js'
import { EmptyState, Spinner } from '../../components/common/Feedback.jsx'
import { SelectField, TextField } from '../../components/common/FormFields.jsx'
import { Icon } from '../../components/common/Icon.jsx'
import { ConfirmDialog, Modal } from '../../components/common/Modal.jsx'

const ROLE_OPTIONS = [
  { value: 'customer', label: 'Customer' },
  { value: 'admin', label: 'Admin' },
]

function UserDialog({ user, onSave, onClose }) {
  const isNew = !user
  const [form, setForm] = useState(
    isNew ? { name: '', email: '', phone: '', password: '', role: 'customer' } : { name: user.name, phone: user.phone, address: user.address, role: user.role },
  )
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const save = async () => {
    setSaving(true)
    setMessage('')
    try {
      await onSave(form)
      onClose()
    } catch (error) {
      setErrors(error.fieldErrors ?? {})
      setMessage(getErrorMessage(error))
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={isNew ? 'Add a user' : `Edit ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button button--secondary" onClick={onClose} disabled={saving}>
            Close
          </button>
          <button type="button" className="button" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : isNew ? 'Create user' : 'Save changes'}
          </button>
        </>
      }
    >
      {message && (
        <p className="form-banner" role="alert">
          {message}
        </p>
      )}
      <TextField label="Full name" name="name" value={form.name} onChange={handleChange} error={errors.name} />
      {isNew ? (
        <div className="field-pair">
          <TextField label="Email" name="email" type="email" value={form.email} onChange={handleChange} error={errors.email} />
          <TextField label="Temporary password" name="password" type="text" value={form.password} onChange={handleChange} error={errors.password} hint="At least 6 characters." />
        </div>
      ) : (
        <TextField label="Email" name="email" type="email" value={user.email} disabled hint="Email cannot be changed." />
      )}
      <div className="field-pair">
        <TextField label="Phone" name="phone" type="tel" value={form.phone} onChange={handleChange} error={errors.phone} />
        <SelectField label="Role" name="role" options={ROLE_OPTIONS} value={form.role} onChange={handleChange} error={errors.role} />
      </div>
      {!isNew && <TextField label="Address" name="address" value={form.address} onChange={handleChange} error={errors.address} />}
    </Modal>
  )
}

export default function AdminUsers() {
  const { user: me } = useAuth()
  const { liveTick } = useRestaurant()
  const { showToast } = useToast()
  const [filters, setFilters] = useState({ search: '', role: '' })
  const [result, setResult] = useState({ users: null, error: '' })
  const [editing, setEditing] = useState(null)
  const [toDelete, setToDelete] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      fetchUsers(filters)
        .then((users) => active && setResult({ users, error: '' }))
        .catch((error) => active && setResult((current) => ({ ...current, error: getErrorMessage(error) })))
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [filters, liveTick.users])

  const reload = async () => setResult({ users: await fetchUsers(filters), error: '' })

  const saveUser = async (form) => {
    if (editing === 'new') {
      const created = await createUser(form)
      showToast(`${created.name} can now sign in as ${created.role === 'admin' ? 'an admin' : 'a customer'}.`)
    } else {
      const updated = await updateUser(editing.id, form)
      showToast(`${updated.name} was updated.`)
    }
    await reload()
  }

  const confirmDelete = async () => {
    setBusy(true)
    try {
      await deleteUser(toDelete.id)
      showToast(`${toDelete.name}'s account was deleted.`, { type: 'info' })
      setToDelete(null)
      await reload()
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const { users } = result
  const admins = users?.filter((user) => user.role === 'admin').length ?? 0

  return (
    <div className="admin-page">
      <header className="page-header">
        <div>
          <h1>Users</h1>
          <p>{users ? `${users.length} accounts shown, ${admins} with admin access.` : 'Customer and staff accounts.'}</p>
        </div>
        <button type="button" className="button" onClick={() => setEditing('new')}>
          <Icon name="plus" size={16} /> Add user
        </button>
      </header>

      <div className="admin-toolbar">
        <div className="search-input">
          <Icon name="search" size={16} />
          <label htmlFor="admin-user-search" className="sr-only">
            Search users
          </label>
          <input
            id="admin-user-search"
            type="search"
            placeholder="Search by name, email or phone"
            value={filters.search}
            onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
          />
        </div>
        <label htmlFor="admin-user-role" className="sr-only">
          Role
        </label>
        <select id="admin-user-role" value={filters.role} onChange={(event) => setFilters((current) => ({ ...current, role: event.target.value }))}>
          <option value="">All roles</option>
          <option value="customer">Customers</option>
          <option value="admin">Admins</option>
        </select>
      </div>

      {result.error && (
        <p className="form-banner" role="alert">
          {result.error}
        </p>
      )}

      {!users ? (
        <Spinner label="Loading users…" />
      ) : users.length === 0 ? (
        <EmptyState icon="user" title="No users match">
          Try another name or role.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Phone</th>
                <th scope="col">Role</th>
                <th scope="col" className="num">
                  Orders
                </th>
                <th scope="col">Joined</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.name}</strong>
                    {user.id === me.id && <span className="muted small"> (you)</span>}
                    <br />
                    <span className="muted small">{user.email}</span>
                  </td>
                  <td>{user.phone || '—'}</td>
                  <td>
                    <span className={`badge ${user.role === 'admin' ? 'badge--special' : 'badge--diet'}`}>{user.role === 'admin' ? 'Admin' : 'Customer'}</span>
                  </td>
                  <td className="num">
                    {user.orderCount}
                    {user.lastOrderAt && (
                      <>
                        <br />
                        <span className="muted small">last {formatDateTime(user.lastOrderAt)}</span>
                      </>
                    )}
                  </td>
                  <td>{formatDateTime(user.createdAt)}</td>
                  <td className="row-actions">
                    <button type="button" className="icon-button" onClick={() => setEditing(user)} aria-label={`Edit ${user.name}`}>
                      <Icon name="edit" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setToDelete(user)}
                      disabled={user.id === me.id}
                      aria-label={`Delete ${user.name}`}
                      title={user.id === me.id ? 'You cannot delete your own account here' : undefined}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && <UserDialog user={editing === 'new' ? null : editing} onSave={saveUser} onClose={() => setEditing(null)} />}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title={`Delete ${toDelete?.name ?? ''}?`}
        message="Their profile is removed. Their past orders and bookings stay in the records without a linked account."
        confirmLabel="Delete account"
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
