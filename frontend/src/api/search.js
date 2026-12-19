import api from './client'

export const globalSearch = (q, limit = 6) =>
  api.get('/search', { params: { q, limit } })
