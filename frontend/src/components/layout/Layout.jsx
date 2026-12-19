import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Search } from 'lucide-react'
import Sidebar from './Sidebar'
import { BottomNav } from './BottomNav'
import { MonthNavigator } from './MonthNavigator'
import { QuickAddSheet } from '@/components/shared/QuickAddSheet'
import { CommandPalette } from '@/components/shared/CommandPalette'

// Pages whose data is scoped to the viewed month.
const MONTH_AWARE = ['/dashboard', '/expenses', '/bills', '/installments', '/income', '/calendar', '/shared-tracker']

export default function Layout({ children }) {
  const { pathname } = useLocation()
  const showNav = MONTH_AWARE.includes(pathname)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  // Global keyboard shortcuts: ⌘K / Ctrl+K for search, N for quick add (when not typing in a field)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
        return
      }
      if (
        e.key.toLowerCase() === 'n' &&
        !e.metaKey && !e.ctrlKey && !e.altKey &&
        !quickAddOpen && !searchOpen
      ) {
        const tag = document.activeElement?.tagName
        const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable
        if (!isEditable) {
          e.preventDefault()
          setQuickAddOpen(true)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [quickAddOpen, searchOpen])

  return (
    <div className="min-h-screen-safe bg-background flex">
      <Sidebar onQuickAdd={() => setQuickAddOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
      {/* Note: no overflow-y-auto here so sticky MonthNavigator actually sticks to the viewport! */}
      <main className="flex-1 min-w-0 md:ml-60">
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border/60 bg-background/85 backdrop-blur-md px-4 sm:px-6 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          {/* Mobile brand mark on left */}
          <div className="flex items-center gap-2 md:hidden shrink-0">
            <img src="/favicon.svg" alt="" className="w-7 h-7 rounded-lg" />
          </div>

          <div className="flex-1 flex justify-center">
            {showNav ? <MonthNavigator /> : <span className="md:hidden text-sm font-semibold">track.it</span>}
          </div>

          {/* Mobile search trigger (desktop already has it in Sidebar) */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="md:hidden p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        {/* Centered max-width reading container with generous bottom clearance for mobile floating nav */}
        <div className="max-w-5xl mx-auto p-4 sm:p-6 pb-[calc(6.25rem+env(safe-area-inset-bottom))] md:pb-8">
          {children}
        </div>
      </main>
      <BottomNav onQuickAdd={() => setQuickAddOpen(true)} />
      <QuickAddSheet open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onQuickAdd={() => setQuickAddOpen(true)}
      />
    </div>
  )
}
