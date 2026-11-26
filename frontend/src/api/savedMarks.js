import api from './client'

export const getSavedMarks = (month, year) => api.get('/saved-marks', { params: { month, year } })

export const markSaved = (itemType, itemId, month, year, period = null) =>
  api.post(`/saved-marks/${itemType}/${itemId}/${month}/${year}`, null, { params: period != null ? { period } : {} })

export const unmarkSaved = (itemType, itemId, month, year, period = null) =>
  api.delete(`/saved-marks/${itemType}/${itemId}/${month}/${year}`, { params: period != null ? { period } : {} })
