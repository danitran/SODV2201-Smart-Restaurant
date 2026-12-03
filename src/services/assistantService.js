import { api } from './api.js'

export const fetchAssistantInfo = () => api.get('/assistant')
export const askAssistant = async (message) => (await api.post('/assistant', { message })).reply
