import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useRestaurant } from '../../context/RestaurantContext.js'
import { useToast } from '../../context/ToastContext.js'
import { ChatWidget } from '../chat/ChatWidget.jsx'
import { Cursor3D } from '../common/Cursor3D.jsx'
import { ErrorBoundary } from '../common/ErrorBoundary.jsx'
import { Spinner } from '../common/Feedback.jsx'
import { Footer } from './Footer.jsx'
import { Navbar } from './Navbar.jsx'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

// Pops up messages from the restaurant that arrive while the page is open. The first list after
// loading (or after signing in or out) is only remembered, so old messages do not pop up again.
function UpdateWatcher() {
  const { notifications, loading } = useRestaurant()
  const { showToast } = useToast()
  const seen = useRef(null)

  useEffect(() => {
    if (loading) {
      seen.current = null
      return
    }
    if (!seen.current) {
      seen.current = new Set(notifications.map((notification) => notification.id))
      return
    }
    for (const notification of notifications) {
      if (seen.current.has(notification.id)) continue
      seen.current.add(notification.id)
      if (notification.source === 'restaurant' && !notification.read) {
        showToast(notification.message, { type: 'info', title: notification.title })
      }
    }
  }, [notifications, loading, showToast])

  return null
}

function ServerBanner() {
  const { loadError, refresh } = useRestaurant()
  if (!loadError) return null
  return (
    <div className="container">
      <p className="form-banner server-banner" role="alert">
        {loadError}{' '}
        <button type="button" className="link-button" onClick={refresh}>
          Try again
        </button>
      </p>
    </div>
  )
}

// Pages wait for the first answer from the server, so carts, forms and lists never flash as empty.
function PageContent() {
  const { loading } = useRestaurant()
  if (loading) {
    return (
      <div className="container page page-loading">
        <Spinner label="Loading…" />
      </div>
    )
  }
  return <Outlet />
}

export function CustomerLayout() {
  const { pathname } = useLocation()
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <ScrollToTop />
      <UpdateWatcher />
      <Navbar />
      <ServerBanner />
      <main id="main" className="site-main">
        <ErrorBoundary key={pathname}>
          <PageContent />
        </ErrorBoundary>
      </main>
      <Footer />
      <ChatWidget />
      <Cursor3D />
    </>
  )
}
