import { api, withQuery } from './api.js'

export const fetchDashboard = (period) => api.get(withQuery('/admin/dashboard', { period }))
export const fetchFeedbackSentiment = (period) => api.get(withQuery('/admin/feedback/sentiment', { period }))
export const resetDemoData = () => api.post('/admin/reset-demo')
export const fetchUsers = async (filters = {}) => (await api.get(withQuery('/users', filters))).users
export const createUser = async (form) => (await api.post('/users', form)).user
export const updateUser = async (id, changes) => (await api.patch(`/users/${id}`, changes)).user
export const deleteUser = (id) => api.delete(`/users/${id}`)
