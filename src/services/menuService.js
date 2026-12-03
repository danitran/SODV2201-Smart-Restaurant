import { api, withQuery } from './api.js'

const path = (id) => `/menu/${encodeURIComponent(id)}`

export const fetchMenu = async () => (await api.get('/menu')).items
export const fetchPopular = async ({ days = 30, limit = 4 } = {}) => (await api.get(withQuery('/menu/popular', { days, limit }))).items
export const createMenuItem = async (input) => (await api.post('/menu', input)).item
export const updateMenuItem = async (id, input) => (await api.put(path(id), input)).item
export const deleteMenuItem = (id) => api.delete(path(id))
export const setItemAvailability = async (id, available) => (await api.patch(`${path(id)}/availability`, { available })).item
export const setTodaysSpecial = async (id) => (await api.put(`${path(id)}/special`)).item
