import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Calendar, Receipt, FileText, CreditCard,
  Landmark, TrendingUp, Settings, LogOut, Share2, Plus, Search,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'
import { usePeriod } from '@/contexts/PeriodContext'
import { prefetchRoute } from '@/lib/routes'

const groups = [
  {
    label: 'Overview',
    links: [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
      { to: '/calendar', icon: Calendar, label: 'Calendar' },
    ],
  },
  {
    label: 'Money',
    links: [
      { to: '/expenses', icon: Receipt, label: 'Expenses' },
      { to: '/bills', icon: FileText, label: 'Bills' },
      { to: '/installments', icon: CreditCard, label: 'Installments' },
      { to: '/loans', icon: Landmark, label: 'Loans' },
      { to: '/income', icon: TrendingUp, label: 'Income' },
      { to: '/shared-tracker', icon: Share2, label: 'Shared Tracker' },
    ],
  },
  {
    label: 'System',
    links: [
      { to: '/settings', icon: Settings, label: 'Settings' },
    ],
  },
]

export default function Sidebar({ onQuickAdd, onOpenSearch }) {
  const { logout } = useAuth()
  const { month, year } = usePeriod()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <aside className="fixed left-0 top-0 h-full w-64 bg-card/90 backdrop-blur-xl border-r border-border/60 hidden md:flex flex-col z-30">
      {/* Brand header */}
      <div className="px-5 pt-5 pb-4 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/12 ring-1 ring-primary/25 flex items-center justify-center shadow-sm shadow-primary/20">
          <img src="/favicon.svg" alt="" className="w-6 h-6 rounded-lg" />
        </div>
        <div className="min-w-0">
          <span className="text-base font-extrabold tracking-tight block leading-none">track.it</span>
          <span className="text-[11px] text-muted-foreground font-medium">Personal Finance</span>
        </div>
      </div>

      {/* Desktop Quick Actions */}
      <div className="px-3.5 pb-4 space-y-2">
        <button
          type="button"
          onClick={onQuickAdd}
          className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-primary text-primary-foreground text-sm font-semibold shadow-md shadow-primary/25 hover:brightness-105 active:scale-[0.98] transition-all"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" /> Quick Add
        </button>
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between gap-2 h-9 px-3 rounded-xl border border-border/70 bg-background/70 hover:bg-accent/80 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5" /> Search anything…
          </span>
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-card border border-border/70 shadow-2xs">⌘K</kbd>
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex-1 px-3 pb-4 overflow-y-auto space-y-5">
        {groups.map(group => (
          <div key={group.label}>
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/65">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.links.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onMouseEnter={() => prefetchRoute(to, { month, year })}
                  onFocus={() => prefetchRoute(to, { month, year })}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                      isActive
                        ? 'bg-primary/12 text-primary font-semibold shadow-2xs ring-1 ring-inset ring-primary/15'
                        : 'text-muted-foreground hover:text-foreground hover:bg-accent/70'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          aria-hidden
                          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary"
                        />
                      )}
                      <Icon className={cn('w-4 h-4 shrink-0', isActive ? 'text-primary' : 'opacity-75')} />
                      {label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-border/60">
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Log out
        </button>
      </div>
    </aside>
  )
}
