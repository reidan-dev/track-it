import api from './client'

export const getDashboardSummary = (month, year) =>
  api.get('/dashboard/summary', { params: { month, year } })

export const getDashboardTrends = (months = 6) =>
  api.get('/dashboard/trends', { params: { months } })

export const getPayoffTimeline = (horizon = 24) =>
  api.get('/dashboard/payoff-timeline', { params: { horizon } })

export const getCalendarEvents = (month, year) =>
  api.get('/calendar/events', { params: { month, year } })

// items: [{ type, id, direction, person_id, settle_period, amount? }]
export const settleUp = (month, year, items) =>
  api.post('/dashboard/settle', { month, year, items })
