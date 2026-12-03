export function getStatusLabel(status, type = 'delivery') {
  const labels = {
    pending: 'Order received',
    preparing: 'Preparing',
    ready: type === 'pickup' ? 'Ready for pickup' : 'On the way',
    delivered: type === 'pickup' ? 'Picked up' : 'Delivered',
    cancelled: 'Cancelled',
  }
  return labels[status] ?? status
}

export const EDITABLE_ORDER_STATUS = 'pending'
