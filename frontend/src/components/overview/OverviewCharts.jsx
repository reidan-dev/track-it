import { useQuery } from '@tanstack/react-query'
import { getDashboardTrends } from '@/api/dashboard'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/shared/Card'
import { LoadingState } from '@/components/shared/Loading'
import { formatCurrency } from '@/lib/utils'
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from 'recharts'

const CATEGORY_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#6b7280']

const fmtAxis = (v) => {
  const n = Math.abs(v)
  if (n >= 1000) return `${(v / 1000).toFixed(0)}k`
  return String(v)
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
      {label && <p className="font-semibold mb-1">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color || p.payload?.fill }} />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="font-semibold tabular-nums ml-auto pl-2">{formatCurrency(p.value)}</span>
        </p>
      ))}
    </div>
  )
}

function EmptyChart({ children }) {
  return <div className="flex items-center justify-center h-[220px] text-sm text-muted-foreground">{children}</div>
}

export default function OverviewCharts({ summary }) {
  const { data: trends, isLoading: loadingTrends } = useQuery({
    queryKey: ['dashboard-trends', 6],
    queryFn: () => getDashboardTrends(6).then((r) => r.data),
    staleTime: 5 * 60_000,
  })

  const series = trends?.series || []
  const categories = summary?.expenses_by_category || []
  const billsPaid = summary?.bills_paid_amount || 0
  const billsUnpaid = summary?.bills_unpaid_amount || 0
  const billsData = [
    { name: 'Paid', value: billsPaid, fill: '#10b981' },
    { name: 'Unpaid', value: billsUnpaid, fill: '#ef4444' },
  ].filter((d) => d.value > 0)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      {/* Income vs Expenses trend */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Income vs Expenses · 6 months</CardTitle></CardHeader>
        <CardContent>
          {loadingTrends ? <LoadingState text="Loading trends…" /> : series.length === 0 ? <EmptyChart>No data yet.</EmptyChart> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={series} barGap={3}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtAxis} width={38} />
                <Tooltip content={<ChartTip />} cursor={{ fill: 'hsl(var(--muted) / 0.4)' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Net cash trend */}
      <Card>
        <CardHeader><CardTitle className="text-sm">My Net Cash Trend · 6 months</CardTitle></CardHeader>
        <CardContent>
          {loadingTrends ? <LoadingState text="Loading trends…" /> : series.length === 0 ? <EmptyChart>No data yet.</EmptyChart> : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={series}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtAxis} width={38} />
                <Tooltip content={<ChartTip />} />
                <Line type="monotone" dataKey="net_cash_mine" name="Net cash" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Spend by category */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Spend by Category</CardTitle></CardHeader>
        <CardContent>
          {categories.length === 0 ? <EmptyChart>No expenses this month.</EmptyChart> : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={categories} dataKey="total" nameKey="category" cx="50%" cy="50%" innerRadius={52} outerRadius={84} paddingAngle={2}>
                  {categories.map((_, i) => <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />)}
                </Pie>
                <Tooltip content={<ChartTip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Bills paid vs unpaid */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Bills · Paid vs Unpaid</CardTitle></CardHeader>
        <CardContent>
          {billsData.length === 0 ? <EmptyChart>No active bills.</EmptyChart> : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={billsData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={84} paddingAngle={2}>
                  {billsData.map((d, i) => <Cell key={i} fill={d.fill} />)}
                </Pie>
                <Tooltip content={<ChartTip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
