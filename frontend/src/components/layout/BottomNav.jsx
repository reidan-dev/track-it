import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Receipt, Calendar, MoreHorizontal, Plus,
  FileText, CreditCard, Landmark, TrendingUp, Settings, LogOut, X, Share2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'
import { usePeriod } from '@/contexts/PeriodContext'
import { prefetchRoute } from '@/lib/routes'

const tabs = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Home' },
  { to: '/expenses', icon: Receipt, label: 'Expenses' },
  { to: '/calendar', icon: Calendar, label: 'Calendar' },
]

const moreLinks = [
  { to: '/bills', icon: FileText, label: 'Bills' },
  { to: '/installments', icon: CreditCard, label: 'Installments' },
  { to: '/loans', icon: Landmark, label: 'Loans' },
  { to: '/income', icon: TrendingUp, label: 'Income' },
  { to: '/shared-tracker', icon: Share2, label: 'Shared' },
  { to: '/settings', icon: Settings, label: 'Settings' },
]

function Tab({ to, icon: Icon, label, month, year }) {
  return (
    <NavLink
      to={to}
      onTouchStart={() => prefetchRoute(to, { month, year })}
      className={({ isActive }) =>
        cn(
          'flex flex-col items-center justify-center gap-1 flex-1 h-full min-w-0 transition-colors',
          isActive ? 'text-primary' : 'text-muted-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={cn('flex items-center justify-center rounded-full px-3.5 py-1 transition-all', isActive && 'bg-primary/14 ring-1 ring-primary/20')}>
            <Icon className="w-5 h-5 shrink-0" />
          </span>
          <span className="text-[10px] font-semibold leading-none">{label}</span>
        </>
      )}
    </NavLink>
  )
}

export function BottomNav({ onQuickAdd }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const { logout } = useAuth()
  const { month, year } = usePeriod()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  const isMoreActive = moreLinks.some(l => pathname.startsWith(l.to))

  const handleLogout = async () => {
    setMoreOpen(false)
    await logout()
    navigate('/login')
  }

  return (
    <>
      <nav className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-40 rounded-2xl border border-border/70 bg-card/85 backdrop-blur-2xl shadow-xl shadow-black/10 dark:shadow-black/50">
        <div className="relative flex items-stretch h-16">
          <Tab {...tabs[0]} month={month} year={year} />
          <Tab {...tabs[1]} month={month} year={year} />

          {/* Center glowing FAB slot */}
          <div className="flex-1 flex items-start justify-center">
            <button
              onClick={onQuickAdd}
              aria-label="Quick add"
              className="-translate-y-4 w-14 h-14 rounded-2xl bg-primary text-primary-foreground ring-4 ring-background shadow-lg shadow-primary/35 flex items-center justify-center active:scale-95 transition-transform"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          <Tab {...tabs[2]} month={month} year={year} />
          <button
            onClick={() => setMoreOpen(true)}
            className={cn(
              'flex flex-col items-center justify-center gap-1 flex-1 h-full transition-colors',
              isMoreActive ? 'text-primary' : 'text-muted-foreground'
            )}
          >
            <span className={cn('flex items-center justify-center rounded-full px-3.5 py-1 transition-all', isMoreActive && 'bg-primary/14 ring-1 ring-primary/20')}>
              <MoreHorizontal className="w-5 h-5" />
            </span>
            <span className="text-[10px] font-semibold leading-none">More</span>
          </button>
        </div>
      </nav>

      {/* More sheet */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in" onClick={() => setMoreOpen(false)} />
          <div className="relative w-full bg-card rounded-t-3xl border-t border-border/80 animate-sheet-up pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex justify-center pt-3 pb-1">
              <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
            </div>
            <div className="flex items-center justify-between px-5 py-2">
              <h2 className="text-base font-bold">More</h2>
              <button onClick={() => setMoreOpen(false)} aria-label="Close"
                className="text-muted-foreground hover:text-foreground rounded-xl p-2 -mr-2 hover:bg-accent">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 px-4 pt-2 pb-3">
              {moreLinks.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onTouchStart={() => prefetchRoute(to, { month, year })}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center justify-center gap-2 rounded-2xl py-4 text-xs font-semibold transition-all',
                      isActive
                        ? 'bg-primary/14 text-primary ring-1 ring-primary/25'
                        : 'bg-muted/50 text-foreground hover:bg-accent'
                    )
                  }
                >
                  <Icon className="w-5 h-5" />
                  {label}
                </NavLink>
              ))}
            </div>
            <div className="px-4 pt-1">
              <button
                onClick={handleLogout}
                className="flex items-center justify-center gap-2 w-full rounded-xl py-3 text-sm font-semibold text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
              >
                <LogOut className="w-4 h-4" /> Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
