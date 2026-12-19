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
    label: 'Manage',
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
    <aside className="fixed left-0 top-0 h-full w-60 bg-card border-r border-border/60 hidden md:flex flex-col z-30">
      <div className="px-5 pt-5 pb-3 flex items-center gap-2.5">
        <img src="/favicon.svg" alt="" className="w-8 h-8 rounded-xl shadow-sm shadow-primary/30" />
        <span className="text-lg font-bold tracking-tight">track.it</span>
      </div>

      {/* Desktop Quick Actions: Quick Add + ⌘K Search */}
      <div className="px-3 pb-3 space-y-2">
        <button
          type="button"
          onClick={onQuickAdd}
          className="w-full flex items-center justify-center gap-2 h-9 rounded-xl bg-primary text-primary-foreground text-sm font-medium shadow-sm shadow-primary/25 hover:opacity-95 active:scale-[0.98] transition-all"
        >
          <Plus className="w-4 h-4" /> Quick Add
        </button>
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between gap-2 h-9 px-3 rounded-xl border border-border/70 bg-muted/40 hover:bg-accent text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5" /> Search…
          </span>
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-border/70">⌘K</kbd>
        </button>
      </div>

      <nav className="flex-1 px-3 pb-4 overflow-y-auto space-y-4">
        {groups.map(group => (
          <div key={group.label}>
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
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
                      'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                    )
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="p-3 border-t border-border/60">
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 w-full px-3 py-2 rounded-xl text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    </aside>
  )
}
