import api from './client'

export const getExpenseTemplates = () => api.get('/expense-templates')
export const createExpenseTemplate = (data) => api.post('/expense-templates', data)
export const updateExpenseTemplate = (id, data) => api.put(`/expense-templates/${id}`, data)
export const markTemplateUsed = (id) => api.post(`/expense-templates/${id}/use`)
export const deleteExpenseTemplate = (id) => api.delete(`/expense-templates/${id}`)
