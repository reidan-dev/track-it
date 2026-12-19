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
    <div className="flex items-center gap-0.5 rounded-full bg-muted/80 p-0.5 border border-border/50">
      <button
        onClick={prev}
        onMouseEnter={() => warm(-1)}
        onFocus={() => warm(-1)}
        aria-label="Previous month"
        className="p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-card hover:shadow-sm transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button
        onClick={reset}
        title={isCurrent ? 'Current month' : 'Jump to current month'}
        className={cn(
          'min-w-[144px] text-center text-sm font-semibold tabular-nums px-2.5 py-1 rounded-full hover:bg-card hover:shadow-sm transition-colors',
          !isCurrent && 'text-primary'
        )}
      >
        {MONTH_NAMES[month - 1]} {year}
      </button>
      <button
        onClick={next}
        onMouseEnter={() => warm(1)}
        onFocus={() => warm(1)}
        aria-label="Next month"
        className="p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-card hover:shadow-sm transition-colors"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  )
}
