import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/AuthContext.js'
import { useToast } from '../../context/ToastContext.js'
import { getErrorMessage } from '../../services/apiError.js'
import { EmptyState, Spinner } from './Feedback.jsx'

export function ProtectedRoute({ role, children }) {
  const { user, ready, logout } = useAuth()
  const { showToast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()

  if (!ready) return <Spinner label="Checking your sign-in…" />

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (role && user.role !== role) {
    const switchAccount = async () => {
      try {
        await logout()
        navigate('/login', { state: { from: location.pathname } })
      } catch (error) {
        showToast(getErrorMessage(error), { type: 'error' })
      }
    }

    return (
      <div className="container page">
        <EmptyState
          icon="lock"
          title="This area is for restaurant staff"
          actions={
            <>
              <button type="button" className="button" onClick={switchAccount}>
                Sign in as admin
              </button>
              <Link className="button button--secondary" to="/">
                Back to the restaurant
              </Link>
            </>
          }
        >
          You are signed in as {user.name}. Sign in with the admin account to manage the restaurant.
        </EmptyState>
      </div>
    )
  }

  return children
}
