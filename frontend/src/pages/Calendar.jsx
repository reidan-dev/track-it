import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { usePeriod } from '@/contexts/PeriodContext'
import { getCalendarEvents } from '@/api/dashboard'
import { Card, CardContent } from '@/components/shared/Card'
import { Badge } from '@/components/shared/Badge'
import { PageHeader } from '@/components/shared/PageHeader'
import { formatCurrency, parseLocalDate, cn } from '@/lib/utils'
import { PullToRefresh } from '@/components/shared/PullToRefresh'
import { useMonthSwipe } from '@/hooks/useMonthSwipe'
import { LoadingState } from '@/components/shared/Loading'

const TYPE_COLORS = {
  bill: 'text-blue-500',
  installment: 'text-orange-500',
  loan: 'text-red-500',
  income: 'text-green-500',
  expense: 'text-violet-500',
}

const TYPE_CHIP_ACTIVE = {
  bill: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-transparent',
  installment: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 border-transparent',
  expense: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 border-transparent',
  loan: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-transparent',
  income: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border-transparent',
}

const TYPE_BADGE = {
  bill: 'default',
  installment: 'warning',
  loan: 'danger',
  income: 'success',
  expense: 'muted',
}

const TYPES = ['bill', 'installment', 'expense', 'loan', 'income']

function getDaysInMonth(month, year) {
  return new Date(year, month, 0).getDate()
}

function getFirstDayOfMonth(month, year) {
  return new Date(year, month - 1, 1).getDay()
}

export default function CalendarPage() {
  const { month, year } = usePeriod()
  const now = new Date()
  const [selectedDay, setSelectedDay] = useState(null)
  const [visibleTypes, setVisibleTypes] = useState(() => new Set(TYPES))

  useEffect(() => { setSelectedDay(null) }, [month, year])

  const { data, refetch, isLoading, isFetching } = useQuery({
    queryKey: ['calendar', month, year],
    queryFn: () => getCalendarEvents(month, year).then(r => r.data),
    placeholderData: keepPreviousData,
  })
  const swipe = useMonthSwipe()

  const events = data?.events || []

  const eventsByDay = {}
  events.forEach(e => {
    if (!visibleTypes.has(e.type)) return
    const day = parseLocalDate(e.date).getDate()
    if (!eventsByDay[day]) eventsByDay[day] = []
    eventsByDay[day].push(e)
  })

  const daysInMonth = getDaysInMonth(month, year)
  const firstDay = getFirstDayOfMonth(month, year)
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  const blanks = Array.from({ length: firstDay }, (_, i) => i)

  const toggleType = (t) => {
    setVisibleTypes(prev => {
      const s = new Set(prev)
      s.has(t) ? s.delete(t) : s.add(t)
      return s
    })
  }

  const selectedEvents = selectedDay ? (eventsByDay[selectedDay] || []) : []

  return (
    <PullToRefresh onRefresh={refetch}>
      <div {...swipe()} style={{ touchAction: 'pan-y' }} className="space-y-6">
        <PageHeader
          title="Calendar"
          help="A month view of when bills, installments, expenses, loans, and income fall due — with a marker for what others owe you."
          subtitle={isFetching && !isLoading ? 'Updating…' : undefined}
        />

        {/* Type toggles */}
        <div className="flex gap-2 flex-wrap">
          {TYPES.map(t => {
            const active = visibleTypes.has(t)
            return (
              <button
                key={t}
                type="button"
                onClick={() => toggleType(t)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium border capitalize transition-colors',
                  active
                    ? TYPE_CHIP_ACTIVE[t]
                    : 'border-border bg-transparent text-muted-foreground opacity-50 hover:opacity-80'
                )}
              >
                {t}
              </button>
            )
          })}
        </div>

        {/* Agenda list — mobile only */}
        <div className="md:hidden space-y-3">
          {isLoading ? (
            <LoadingState text="Loading schedule…" />
          ) : days.filter(d => (eventsByDay[d] || []).length > 0).length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nothing scheduled this month.</p>
          ) : (
            days.filter(d => (eventsByDay[d] || []).length > 0).map(day => {
              const dayEvents = eventsByDay[day]
              const isToday = day === now.getDate() && month === now.getMonth() + 1 && year === now.getFullYear()
              return (
                <div key={day}>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`text-sm font-semibold ${isToday ? 'text-primary' : ''}`}>
                      {new Date(year, month - 1, day).toLocaleDateString('default', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    {isToday && <Badge variant="default">Today</Badge>}
                  </div>
                  <Card>
                    <CardContent className="py-1 divide-y divide-border">
                      {dayEvents.map((e, i) => (
                        <div key={i} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <Badge variant={TYPE_BADGE[e.type]}>{e.type}</Badge>
                            <span className="truncate">{e.name || e.direction}</span>
                            {e.paid && <span className="text-green-500 text-xs">paid</span>}
                            {e.owed_to_me > 0 && (
                              <span className="text-xs text-green-600 dark:text-green-400 shrink-0">· {formatCurrency(e.owed_to_me)} owed</span>
                            )}
                          </div>
                          <span className="font-medium tabular-nums shrink-0">{formatCurrency(e.amount)}</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              )
            })
          )}
        </div>

        {/* Calendar grid — desktop */}
        <div className="hidden md:block">
          {isLoading ? (
            <LoadingState text="Loading schedule…" />
          ) : (
            <div className={cn('grid grid-cols-7 gap-1.5 transition-opacity', isFetching && 'opacity-70')}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                <div key={d} className="text-center text-xs text-muted-foreground py-1 font-medium">{d}</div>
              ))}
              {blanks.map(b => <div key={`b${b}`} />)}
              {days.map(day => {
                const dayEvents = eventsByDay[day] || []
                const isToday = day === now.getDate() && month === now.getMonth() + 1 && year === now.getFullYear()
                const isSelected = day === selectedDay
                return (
                  <div
                    key={day}
                    onClick={() => setSelectedDay(day === selectedDay ? null : day)}
                    className={cn(
                      'min-h-[76px] p-2 rounded-xl border cursor-pointer transition-colors bg-card',
                      isSelected ? 'border-primary ring-1 ring-primary/30 bg-primary/5' : 'border-border/70 hover:border-primary/40',
                      isToday && !isSelected && 'bg-primary/[0.06] border-primary/40'
                    )}
                  >
                    <span className={cn('text-xs font-semibold tabular-nums', isToday ? 'text-primary' : 'text-muted-foreground')}>
                      {day}
                    </span>
                    <div className="mt-1 space-y-0.5">
                      {dayEvents.slice(0, 3).map((e, i) => (
                        <div key={i} className={`text-[10px] truncate ${TYPE_COLORS[e.type]}`}>
                          {e.owed_to_me > 0 && <span className="text-green-500" title="Someone owes you">●</span>} {e.name || e.direction} {e.paid && '✓'}
                        </div>
                      ))}
                      {dayEvents.length > 3 && <div className="text-[10px] text-muted-foreground">+{dayEvents.length - 3}</div>}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Selected day detail */}
        {selectedDay && (
          <Card>
            <CardContent className="py-4">
              <p className="font-semibold text-sm mb-3">
                {new Date(year, month - 1, selectedDay).toLocaleDateString('default', { weekday: 'long', month: 'long', day: 'numeric' })}
              </p>
              {selectedEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
              ) : (
                <ul className="space-y-2">
                  {selectedEvents.map((e, i) => (
                    <li key={i} className="flex items-center justify-between text-sm gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <Badge variant={TYPE_BADGE[e.type]}>{e.type}</Badge>
                        <span className="truncate">{e.name || e.direction}</span>
                        {e.paid && <span className="text-green-500 text-xs">paid</span>}
                        {e.owed_to_me > 0 && (
                          <span className="text-xs text-green-600 dark:text-green-400 shrink-0">· {formatCurrency(e.owed_to_me)} owed to you</span>
                        )}
                      </div>
                      <span className="font-medium tabular-nums shrink-0">{formatCurrency(e.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </PullToRefresh>
  )
}
