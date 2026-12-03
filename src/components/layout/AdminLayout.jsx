import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/AuthContext.js'
import { useRestaurant } from '../../context/RestaurantContext.js'
import { useToast } from '../../context/ToastContext.js'
import { describeBooking } from '../../services/reservationService.js'
import { formatDate, formatPrice, formatTime, pluralize } from '@shared/format.js'
import { getErrorMessage } from '../../services/apiError.js'
import { ErrorBoundary } from '../common/ErrorBoundary.jsx'
import { Spinner } from '../common/Feedback.jsx'
import { Icon, LogoMark } from '../common/Icon.jsx'

// Announces orders and bookings that arrive while the dashboard is open (not the ones already there).
function NewActivityWatcher() {
  const { orders, reservations, loading } = useRestaurant()
  const { showToast } = useToast()
  const seen = useRef(null)

  useEffect(() => {
    if (loading) {
      seen.current = null
      return
    }
    if (!seen.current) {
      seen.current = new Set([...orders, ...reservations].map((record) => record.id))
      return
    }
    for (const order of orders) {
      if (seen.current.has(order.id)) continue
      seen.current.add(order.id)
      const dishes = pluralize(order.items.reduce((sum, line) => sum + line.quantity, 0), 'dish', 'dishes')
      showToast(`${order.id}: ${dishes}, ${formatPrice(order.total)}, ${order.type}.`, {
        type: 'info',
        title: 'New order',
      })
    }
    for (const reservation of reservations) {
      if (seen.current.has(reservation.id)) continue
      seen.current.add(reservation.id)
      showToast(`${describeBooking(reservation)} on ${formatDate(reservation.date)} at ${formatTime(reservation.time)}.`, {
        type: 'info',
        title: reservation.type === 'event' ? 'New event request' : 'New table booking',
      })
    }
  }, [orders, reservations, loading, showToast])

  return null
}

export function AdminLayout() {
  const { user, logout } = useAuth()
  const { orders, reservations, loading } = useRestaurant()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const newOrders = orders.filter((order) => order.status === 'pending').length
  const waitingEvents = reservations.filter((reservation) => reservation.status === 'pending').length

  const handleLogout = async () => {
    try {
      await logout()
      navigate('/')
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not sign out. Check your connection and try again.'), { type: 'error' })
    }
  }

  return (
    <div className="admin-shell">
      <NewActivityWatcher />
      <aside className="admin-sidebar">
        <Link to="/admin" className="brand">
          <LogoMark />
          <span className="brand__name">Basil &amp; Brick</span>
        </Link>
        <p className="admin-sidebar__label">Staff dashboard</p>

        <nav className="admin-nav" aria-label="Admin">
          <NavLink to="/admin" end>
            <span>Dashboard</span>
          </NavLink>
          <NavLink to="/admin/orders">
            <span>Orders</span>
            {newOrders > 0 && (
              <span className="admin-nav__count" aria-label={`${newOrders} new`}>
                {newOrders}
              </span>
            )}
          </NavLink>
          <NavLink to="/admin/reservations">
            <span>Reservations</span>
            {waitingEvents > 0 && (
              <span className="admin-nav__count" aria-label={`${waitingEvents} waiting for approval`}>
                {waitingEvents}
              </span>
            )}
          </NavLink>
          <NavLink to="/admin/menu">
            <span>Menu</span>
          </NavLink>
          <NavLink to="/admin/users">
            <span>Users</span>
          </NavLink>
        </nav>

        <div className="admin-sidebar__footer">
          <Link to="/">View the restaurant site</Link>
          <span className="admin-sidebar__label">Signed in as {user.name}</span>
          <button type="button" className="link-button" onClick={handleLogout}>
            <Icon name="logout" size={16} /> Sign out
          </button>
        </div>
      </aside>

      <main className="admin-main" id="main">
        <ErrorBoundary key={pathname}>{loading ? <Spinner label="Loading…" /> : <Outlet />}</ErrorBoundary>
      </main>
    </div>
  )
}
