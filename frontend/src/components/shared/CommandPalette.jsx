import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import {
  Search, X, Plus, LayoutDashboard, Receipt, FileText, CreditCard,
  Landmark, TrendingUp, Calendar, Share2, Settings, Users, ArrowRight, Loader2,
} from 'lucide-react'
import { globalSearch } from '@/api/search'
import { usePeriod } from '@/contexts/PeriodContext'
import { formatCurrency, cn } from '@/lib/utils'

const NAV_COMMANDS = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, keywords: 'home summary dashboard' },
  { label: 'Balances & Settle Up', to: '/dashboard?tab=balances', icon: Users, keywords: 'summary owed people settle' },
  { label: 'Analytics & Charts', to: '/dashboard?tab=analytics', icon: TrendingUp, keywords: 'charts trends graph' },
  { label: 'Payoff Timeline', to: '/dashboard?tab=payoff', icon: CreditCard, keywords: 'debt payoff schedule' },
  { label: 'Expenses', to: '/expenses', icon: Receipt, keywords: 'spending food presets' },
  { label: 'Bills', to: '/bills', icon: FileText, keywords: 'recurring utilities rent' },
  { label: 'Installments', to: '/installments', icon: CreditCard, keywords: 'terms monthly' },
  { label: 'Loans', to: '/loans', icon: Landmark, keywords: 'borrowed lent' },
  { label: 'Income', to: '/income', icon: TrendingUp, keywords: 'salary freelance' },
  { label: 'Calendar', to: '/calendar', icon: Calendar, keywords: 'schedule due dates' },
  { label: 'Shared Tracker', to: '/shared-tracker', icon: Share2, keywords: 'viewer share link' },
  { label: 'Settings', to: '/settings', icon: Settings, keywords: 'theme budgets telegram people' },
]

const TYPE_META = {
  expense: { label: 'Expense', icon: Receipt, color: 'text-violet-500' },
  bill: { label: 'Bill', icon: FileText, color: 'text-blue-500' },
  installment: { label: 'Installment', icon: CreditCard, color: 'text-orange-500' },
  loan: { label: 'Loan', icon: Landmark, color: 'text-red-500' },
  income: { label: 'Income', icon: TrendingUp, color: 'text-green-500' },
  person: { label: 'Person', icon: Users, color: 'text-cyan-500' },
  shared: { label: 'Shared', icon: Share2, color: 'text-primary' },
}

export function CommandPalette({ open, onClose, onQuickAdd }) {
  const navigate = useNavigate()
  const { setMonth, setYear } = usePeriod()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setDebounced('')
    const t = setTimeout(() => inputRef.current?.focus(), 40)
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200)
    return () => clearTimeout(t)
  }, [query])

  const { data, isFetching } = useQuery({
    queryKey: ['global-search', debounced],
    queryFn: () => globalSearch(debounced).then((r) => r.data),
    enabled: open && debounced.length >= 1,
    staleTime: 30_000,
  })

  if (!open) return null

  const lower = query.trim().toLowerCase()
  const matchedNav = NAV_COMMANDS.filter((c) =>
    !lower || c.label.toLowerCase().includes(lower) || c.keywords.includes(lower)
  )
  const results = data?.results || []

  const go = (route, month, year) => {
    if (month && year) {
      setMonth(month)
      setYear(year)
    }
    navigate(route)
    onClose()
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      className="fixed inset-0 z-[60] flex items-start justify-center pt-[10vh] px-3 sm:px-4"
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[75vh]">
        {/* Search input */}
        <div className="flex items-center gap-2.5 px-4 h-13 border-b border-border/70">
          <Search className="w-4 h-4 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search expenses, bills, installments, people, or jump to a page…"
            className="flex-1 bg-transparent py-3.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          {isFetching && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto scroll-touch p-2 space-y-3">
          {/* Quick action */}
          {!lower && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Quick Action
              </p>
              <button
                type="button"
                onClick={() => { onClose(); onQuickAdd() }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-accent text-sm font-medium transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <Plus className="w-4 h-4" />
                  </span>
                  Quick Add Expense or Income
                </span>
                <kbd className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground">N</kbd>
              </button>
            </div>
          )}

          {/* Server search matches */}
          {debounced.length >= 1 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Matches {results.length > 0 ? `(${results.length})` : ''}
              </p>
              {results.length === 0 && !isFetching ? (
                <p className="px-2.5 py-3 text-xs text-muted-foreground">No records found for “{debounced}”.</p>
              ) : (
                <div className="space-y-0.5">
                  {results.map((r) => {
                    const meta = TYPE_META[r.type] || TYPE_META.expense
                    const Icon = meta.icon
                    return (
                      <button
                        key={`${r.type}-${r.id}`}
                        type="button"
                        onClick={() => go(r.route, r.month, r.year)}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-accent text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className={cn('w-4 h-4 shrink-0', meta.color)} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{r.title}</p>
                            <p className="text-xs text-muted-foreground truncate">{r.subtitle}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {r.amount != null && (
                            <span className="text-xs font-semibold tabular-nums">{formatCurrency(r.amount)}</span>
                          )}
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Navigation */}
          {matchedNav.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Go to
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                {matchedNav.map(({ label, to, icon: Icon }) => (
                  <button
                    key={to}
                    type="button"
                    onClick={() => go(to)}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-accent text-sm text-foreground/90 hover:text-foreground transition-colors text-left"
                  >
                    <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
