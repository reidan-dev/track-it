import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const CURRENCY_SYMBOLS = {
  PHP: '₱',
  USD: '$',
  EUR: '€',
  JPY: '¥',
  SGD: 'S$',
}

let globalCurrency = localStorage.getItem('trackit-currency') || 'PHP'
const currencyListeners = new Set()

export function getGlobalCurrency() {
  return globalCurrency
}

export function setGlobalCurrency(currency) {
  const next = currency || 'PHP'
  if (next === globalCurrency) return
  globalCurrency = next
  try { localStorage.setItem('trackit-currency', next) } catch {}
  currencyListeners.forEach((fn) => fn(next))
}

export function subscribeCurrency(fn) {
  currencyListeners.add(fn)
  return () => currencyListeners.delete(fn)
}

export function formatCurrency(amount, currency = globalCurrency) {
  const symbol = CURRENCY_SYMBOLS[currency] || currency
  const num = Number(amount)
  if (!Number.isFinite(num)) return `${symbol}0.00`
  const neg = num < 0
  const formatted = Math.abs(num).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${neg ? '−' : ''}${symbol}${formatted}`
}

/** Local YYYY-MM-DD (avoids UTC day shift near midnight). */
export function todayISO(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Parse "YYYY-MM-DD" as a local Date (avoids UTC midnight shift in negative offsets). */
export function parseLocalDate(isoStr) {
  if (!isoStr) return new Date()
  const parts = String(isoStr).slice(0, 10).split('-').map(Number)
  if (parts.length === 3 && parts.every(Number.isFinite)) {
    return new Date(parts[0], parts[1] - 1, parts[2])
  }
  return new Date(isoStr)
}

export function getBillingPeriod(day) {
  return day <= 15 ? 1 : 2
}

export const EXPENSE_CATEGORIES = [
  'Food', 'Transport', 'Utilities', 'Entertainment', 'Health', 'Shopping', 'Other',
]

export const INCOME_TYPES = ['Salary', 'Freelance', 'Other']

export const RELATIONSHIP_TYPES = ['Partner', 'Family', 'Friend', 'Colleague', 'Acquaintance', 'Other']

export const PAYMENT_METHODS = [
  { value: 'Cash',          icon: '💵' },
  { value: 'GCash',         icon: '📱' },
  { value: 'Maya',          icon: '💜' },
  { value: 'Credit Card',   icon: '💳' },
  { value: 'Debit Card',    icon: '🏧' },
  { value: 'Bank Transfer', icon: '🏦' },
  { value: 'Other',         icon: '🔄' },
]

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
