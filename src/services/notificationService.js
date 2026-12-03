import { api } from './api.js'

export const fetchNotifications = async () => (await api.get('/notifications')).notifications
export const markAllNotificationsRead = () => api.post('/notifications/read-all')
