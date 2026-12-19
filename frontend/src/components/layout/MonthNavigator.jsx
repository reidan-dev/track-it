import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { usePeriod } from '@/contexts/PeriodContext'
import { MONTH_NAMES, cn } from '@/lib/utils'
import { prefetchRoute } from '@/lib/routes'

function shiftYM(month, year, delta) {
  const idx = year * 12 + (month - 1) + delta
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}

export function MonthNavigator() {
  const { month, year, prev, next, reset, isCurrent } = usePeriod()
  const { pathname } = useLocation()

  const warm = (delta) => {
    const target = shiftYM(month, year, delta)
    prefetchRoute(pathname, target)
  }

  return (
    <div className="inline-flex items-center gap-0.5 rounded-full bg-card/90 p-1 border border-border/70 shadow-sm shadow-black/[0.03] dark:shadow-black/30">
      <button
        onClick={prev}
        onMouseEnter={() => warm(-1)}
        onFocus={() => warm(-1)}
        aria-label="Previous month"
        className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button
        onClick={reset}
        title={isCurrent ? 'Current month' : 'Jump to current month'}
        className={cn(
          'min-w-[144px] flex items-center justify-center gap-1.5 text-sm font-bold tabular-nums px-3 py-1 rounded-full hover:bg-accent/70 transition-colors',
          !isCurrent && 'text-primary'
        )}
      >
        {isCurrent && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
        {MONTH_NAMES[month - 1]} {year}
      </button>
      <button
        onClick={next}
        onMouseEnter={() => warm(1)}
        onFocus={() => warm(1)}
        aria-label="Next month"
        className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  )
}
