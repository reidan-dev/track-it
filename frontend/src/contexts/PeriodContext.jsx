import { createContext, useContext, useMemo, useState } from 'react'

const PeriodContext = createContext(null)

function currentYM() {
  const d = new Date()
  return { month: d.getMonth() + 1, year: d.getFullYear() }
}

/**
 * App-wide "viewed month" shared by month-based pages (Overview, Bills,
 * Installments, Expenses, Income, Calendar, Shared Tracker) so a single
 * < Month Year > navigator drives all of them. Lives above the routes.
 */
export function PeriodProvider({ children }) {
  const initial = currentYM()
  const [month, setMonth] = useState(initial.month)
  const [year, setYear] = useState(initial.year)

  const shift = (delta) => {
    const idx = year * 12 + (month - 1) + delta
    setYear(Math.floor(idx / 12))
    setMonth((idx % 12) + 1)
  }

  const cur = currentYM()
  const value = useMemo(() => ({
    month,
    year,
    setMonth,
    setYear,
    prev: () => shift(-1),
    next: () => shift(1),
    reset: () => {
      const now = currentYM()
      setMonth(now.month)
      setYear(now.year)
    },
    isCurrent: month === cur.month && year === cur.year,
  }), [month, year, cur.month, cur.year])

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
}

export function usePeriod() {
  const ctx = useContext(PeriodContext)
  if (!ctx) throw new Error('usePeriod must be used within PeriodProvider')
  return ctx
}
