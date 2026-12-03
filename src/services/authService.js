import { api } from './api.js'

export const fetchCurrentUser = async () => (await api.get('/auth/me')).user
export const login = async (email, password) => (await api.post('/auth/login', { email, password })).user
export const register = async (form) => (await api.post('/auth/register', form)).user
export const logout = () => api.post('/auth/logout')
export const updateProfile = async (changes) => (await api.patch('/users/me', changes)).user
export const changePassword = (currentPassword, newPassword) => api.put('/users/me/password', { currentPassword, newPassword })
export const deleteAccount = (password) => api.delete('/users/me', { password })
