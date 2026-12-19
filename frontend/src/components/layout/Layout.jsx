import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Search } from 'lucide-react'
import Sidebar from './Sidebar'
import { BottomNav } from './BottomNav'
import { MonthNavigator } from './MonthNavigator'
import { QuickAddSheet } from '@/components/shared/QuickAddSheet'
import { CommandPalette } from '@/components/shared/CommandPalette'

const MONTH_AWARE = ['/dashboard', '/expenses', '/bills', '/installments', '/income', '/calendar', '/shared-tracker']

export default function Layout({ children }) {
  const { pathname } = useLocation()
  const showNav = MONTH_AWARE.includes(pathname)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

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
    <div className="min-h-screen-safe bg-background fintech-ambient flex">
      <Sidebar onQuickAdd={() => setQuickAddOpen(true)} onOpenSearch={() => setSearchOpen(true)} />

      <main className="flex-1 min-w-0 md:ml-64">
        {/* Frosted glass sticky header */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border/50 bg-background/75 backdrop-blur-xl px-4 sm:px-6 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          {/* Mobile brand mark on left */}
          <div className="flex items-center gap-2 md:hidden shrink-0">
            <div className="w-8 h-8 rounded-xl bg-primary/12 ring-1 ring-primary/20 flex items-center justify-center">
              <img src="/favicon.svg" alt="" className="w-5 h-5 rounded-md" />
            </div>
          </div>

          <div className="flex-1 flex justify-center">
            {showNav ? (
              <MonthNavigator />
            ) : (
              <span className="md:hidden text-sm font-bold tracking-tight">track.it</span>
            )}
          </div>

          {/* Mobile search trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="md:hidden w-8 h-8 rounded-xl bg-card/90 border border-border/70 text-muted-foreground hover:text-foreground hover:bg-accent flex items-center justify-center shadow-xs transition-colors shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>
        </header>

        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-7 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-10">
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
