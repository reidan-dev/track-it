import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getPayoffTimeline } from '@/api/dashboard'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/shared/Card'
import { Badge } from '@/components/shared/Badge'
import { ProgressBar } from '@/components/shared/ProgressBar'
import { LoadingState } from '@/components/shared/Loading'
import { formatCurrency } from '@/lib/utils'
import { CalendarCheck, Sparkles, TrendingDown, CreditCard, Landmark } from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from 'recharts'

const fmtAxis = (v) => {
  const n = Math.abs(v)
  if (n >= 1000) return `${(v / 1000).toFixed(0)}k`
  return String(v)
}

function PayoffTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg space-y-1 max-w-[220px]">
      <p className="font-semibold">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
            {p.name}
          </span>
          <span className="font-semibold tabular-nums">{formatCurrency(p.value)}</span>
        </p>
      ))}
      {row?.freed_vs_now > 0 && (
        <p className="pt-1 border-t border-border text-green-600 dark:text-green-400 font-medium tabular-nums">
          +{formatCurrency(row.freed_vs_now)}/mo freed vs today
        </p>
      )}
      {row?.finishing?.length > 0 && (
        <p className="text-[11px] text-primary font-medium">
          Finishes: {row.finishing.join(', ')}
        </p>
      )}
    </div>
  )
}

export default function PayoffTimeline() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['payoff-timeline', 24],
    queryFn: () => getPayoffTimeline(24).then((r) => r.data),
    staleTime: 5 * 60_000,
  })

  if (isLoading) return <LoadingState text="Building payoff timeline…" />
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Couldn't load the payoff timeline right now.
        </CardContent>
      </Card>
    )
  }

  const { total_remaining_debt, current_monthly_obligation, debt_free_label, next_milestone, items = [], series = [] } = data

  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-2">
          <CalendarCheck className="w-9 h-9 mx-auto text-green-500" />
          <p className="font-semibold">No active installments or borrowed loans!</p>
          <p className="text-sm text-muted-foreground">
            When you add installments or borrowed loans, your payoff dates and freed-up monthly cashflow will appear here.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">My remaining debt</p>
            <p className="text-lg sm:text-xl font-bold tabular-nums mt-1">{formatCurrency(total_remaining_debt)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">Monthly commitment</p>
            <p className="text-lg sm:text-xl font-bold tabular-nums mt-1 text-orange-500">{formatCurrency(current_monthly_obligation)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" /> Next freed cashflow
            </p>
            {next_milestone ? (
              <>
                <p className="text-lg sm:text-xl font-bold tabular-nums mt-1 text-green-600 dark:text-green-400">
                  +{formatCurrency(next_milestone.monthly_freed)}/mo
                </p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {next_milestone.name} · {next_milestone.payoff_label}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground mt-1">Flexible</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">Scheduled debt-free</p>
            <p className="text-lg sm:text-xl font-bold mt-1 text-primary">{debt_free_label || 'Flexible'}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{items.length} active {items.length === 1 ? 'item' : 'items'}</p>
          </CardContent>
        </Card>
      </div>

      {/* Declining monthly obligations chart */}
      {series.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-primary" />
              Projected Monthly Obligations
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtAxis} width={38} />
                <Tooltip content={<PayoffTooltip />} cursor={{ fill: 'hsl(var(--muted) / 0.4)' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="installments" name="Installments" stackId="a" fill="#f97316" radius={[0, 0, 0, 0]} />
                <Bar dataKey="loans" name="Borrowed Loans" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Chronological payoff schedule */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Payoff Schedule · soonest first</CardTitle>
            <div className="flex gap-2 text-xs">
              <Link to="/installments" className="text-primary hover:underline">Installments</Link>
              <span className="text-muted-foreground">·</span>
              <Link to="/loans" className="text-primary hover:underline">Loans</Link>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.map((it) => {
            const Icon = it.type === 'installment' ? CreditCard : Landmark
            return (
              <div key={`${it.type}-${it.id}`} className="rounded-xl border border-border/70 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Icon className="w-3.5 h-3.5 text-muted-foreground" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{it.name}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatCurrency(it.remaining_balance)} left
                        {it.total_terms ? ` · ${it.terms_paid}/${it.total_terms} terms` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {it.monthly_amount > 0 && (
                      <span className="text-xs font-semibold text-green-600 dark:text-green-400 tabular-nums">
                        +{formatCurrency(it.monthly_amount)}/mo freed
                      </span>
                    )}
                    <Badge variant={it.months_left && it.months_left <= 3 ? 'success' : 'muted'}>
                      {it.payoff_label}
                    </Badge>
                  </div>
                </div>
                {it.total_terms > 0 && (
                  <ProgressBar value={it.terms_paid} max={it.total_terms} />
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}
