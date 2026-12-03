import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '../context/AuthContext.js'
import { useCart } from '../context/CartContext.js'
import { useRestaurant } from '../context/RestaurantContext.js'
import { useToast } from '../context/ToastContext.js'
import { getErrorMessage } from '../services/apiError.js'
import { fetchOrder } from '../services/orderService.js'
import { formatDateTime, formatPrice } from '@shared/format.js'
import { EDITABLE_ORDER_STATUS } from '@shared/orders.js'
import { RESTAURANT } from '@shared/restaurantInfo.js'
import { StatusBadge, Stars } from '../components/common/Badges.jsx'
import { EmptyState, Spinner } from '../components/common/Feedback.jsx'
import { SelectField } from '../components/common/FormFields.jsx'
import { Icon } from '../components/common/Icon.jsx'
import { ConfirmDialog } from '../components/common/Modal.jsx'
import { QuantityStepper } from '../components/common/QuantityStepper.jsx'
import { FeedbackForm } from '../components/orders/FeedbackForm.jsx'
import { GuestCheck } from '../components/orders/GuestCheck.jsx'
import { OrderTracker } from '../components/orders/OrderTracker.jsx'

function OrderEditor({ order }) {
  const { menu, addOrderItem, updateOrderItem, removeOrderItem, cancelOrder } = useRestaurant()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const [dishToAdd, setDishToAdd] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)

  const run = async (action, message) => {
    setBusy(true)
    try {
      await action()
      if (message) showToast(message)
    } catch (error) {
      showToast(getErrorMessage(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = (event) => {
    event.preventDefault()
    const dish = menu.find((item) => item.id === dishToAdd)
    if (!dish) return
    run(async () => {
      await addOrderItem(order.id, dish.id, 1)
      setDishToAdd('')
    }, `${dish.name} was added to order ${order.id}.`)
  }

  return (
    <section className="panel order-editor" aria-labelledby="edit-title">
      <h2 id="edit-title">Change your order</h2>
      <p className="muted small">You can add, remove or change dishes until the kitchen starts cooking.</p>
      <ul className="order-editor__lines">
        {order.items
          .filter((line) => line.itemId)
          .map((line) => (
            <li key={line.itemId}>
              <span className="order-editor__name">
                {line.name}
                <span className="muted small">{formatPrice(line.price)} each</span>
              </span>
              <QuantityStepper
                value={line.quantity}
                label={line.name}
                onChange={(quantity) => run(() => updateOrderItem(order.id, line.itemId, quantity))}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${line.name}`}
                disabled={busy || order.items.length === 1}
                onClick={() => run(() => removeOrderItem(order.id, line.itemId), `${line.name} was removed.`)}
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
      </ul>
      <form className="order-editor__add" onSubmit={handleAdd}>
        <SelectField
          label="Add a dish"
          name="dish"
          placeholder="Choose a dish"
          options={menu.filter((item) => item.available).map((item) => ({ value: item.id, label: `${item.name} (${formatPrice(item.price)})` }))}
          value={dishToAdd}
          onChange={(event) => setDishToAdd(event.target.value)}
        />
        <button type="submit" className="button button--secondary" disabled={busy || !dishToAdd}>
          Add
        </button>
      </form>
      <div className="order-editor__footer">
        <span className="muted small">Changed your mind?</span>
        <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => setConfirmCancel(true)}>
          Cancel this order
        </button>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title={`Cancel order ${order.id}?`}
        message="The kitchen has not started yet, so nothing will be charged."
        confirmLabel="Cancel order"
        busy={busy}
        onConfirm={() => run(() => cancelOrder(order.id), `Order ${order.id} was cancelled.`).then(() => setConfirmCancel(false))}
        onCancel={() => setConfirmCancel(false)}
      />
    </section>
  )
}

export default function OrderStatus() {
  const { orderId } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const { orders, liveTick, submitFeedback } = useRestaurant()
  const { addItem } = useCart()
  const { showToast } = useToast()

  const listed = orders.find((candidate) => candidate.id === orderId)
  const [fetched, setFetched] = useState({ id: null, order: null, error: '' })

  useEffect(() => {
    if (listed) return
    let active = true
    fetchOrder(orderId)
      .then((order) => active && setFetched({ id: orderId, order, error: '' }))
      .catch((error) => active && setFetched({ id: orderId, order: null, error: getErrorMessage(error) }))
    return () => {
      active = false
    }
  }, [orderId, listed, liveTick.orders])

  const order = listed ?? (fetched.id === orderId ? fetched.order : null)

  if (!order) {
    if (fetched.id !== orderId) return <Spinner label={`Loading order ${orderId}…`} />
    return (
      <div className="container page">
        <EmptyState
          icon="ticket"
          title={`We could not find order ${orderId}`}
          actions={
            <Link className="button" to="/menu">
              Start a new order
            </Link>
          }
        >
          Check the order number in your notifications, or sign in with the account that placed it.
        </EmptyState>
      </div>
    )
  }

  const isActive = ['pending', 'preparing', 'ready'].includes(order.status)
  const canEdit = order.status === EDITABLE_ORDER_STATUS && !isAdmin

  const handleFeedback = async (values) => {
    await submitFeedback(order.id, values)
    showToast('Thanks for your feedback!')
  }

  const orderAgain = () => {
    order.items.filter((line) => line.itemId).forEach((line) => addItem(line.itemId, line.quantity))
    showToast('The same dishes were added to your order.')
    navigate('/cart')
  }

  return (
    <div className="container page">
      {state?.justPlaced && (
        <p className="form-banner form-banner--info" role="status">
          Thank you! Your order is confirmed. Keep this page open to follow it live.
        </p>
      )}

      <header className="page-header">
        <div>
          <h1>Order {order.id}</h1>
          <p>
            Placed {formatDateTime(order.createdAt)} for {order.type === 'pickup' ? 'pickup' : 'delivery'}.
          </p>
        </div>
        <div className="order-head-status">
          <StatusBadge kind="order" status={order.status} type={order.type} />
          {isActive && <span className="live-dot">Live updates</span>}
        </div>
      </header>

      <div className="two-column">
        <div>
          <section className="panel" aria-labelledby="progress-title">
            <h2 id="progress-title">Progress</h2>
            <OrderTracker order={order} />
          </section>

          {canEdit && <OrderEditor order={order} />}

          <section className="panel" aria-labelledby="details-title">
            <h2 id="details-title">Details</h2>
            <dl className="details-list">
              <div>
                <dt>Name</dt>
                <dd>{order.customer.name}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{order.customer.phone}</dd>
              </div>
              <div>
                <dt>{order.type === 'pickup' ? 'Pickup from' : 'Deliver to'}</dt>
                <dd>{order.type === 'pickup' ? `${RESTAURANT.name}, ${RESTAURANT.address}` : order.customer.address}</dd>
              </div>
              {order.notes && (
                <div>
                  <dt>Notes</dt>
                  <dd>{order.notes}</dd>
                </div>
              )}
            </dl>
          </section>

          {order.status === 'delivered' && (
            <section className="panel" aria-labelledby="feedback-title">
              <h2 id="feedback-title">Your feedback</h2>
              {order.feedback ? (
                <p>
                  You rated this order <Stars value={order.feedback.rating} />
                  {order.feedback.comment && <> and said: “{order.feedback.comment}”</>}
                </p>
              ) : isAdmin ? (
                <p className="muted">The customer has not rated this order yet.</p>
              ) : (
                <FeedbackForm onSubmit={handleFeedback} />
              )}
            </section>
          )}
        </div>

        <GuestCheck title={`Order ${order.id}`} lines={order.items} totals={order} type={order.type}>
          <button type="button" className="button button--secondary button--block" onClick={orderAgain}>
            Order the same again
          </button>
        </GuestCheck>
      </div>
    </div>
  )
}
