import { Suspense, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getDashboardSummary, settleUp } from '@/api/dashboard'
import { getSettings } from '@/api/settings'
import { usePeriod } from '@/contexts/PeriodContext'
import { lazyWithRetry } from '@/lib/lazyWithRetry'
import { PageHeader } from '@/components/shared/PageHeader'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/shared/Card'
import { Badge } from '@/components/shared/Badge'
import { Button } from '@/components/shared/Button'
import { Modal } from '@/components/shared/Modal'
import { PullToRefresh } from '@/components/shared/PullToRefresh'
import { LoadingState, PageSkeleton } from '@/components/shared/Loading'
import { useMonthSwipe } from '@/hooks/useMonthSwipe'
import { formatCurrency, cn } from '@/lib/utils'
import {
  TrendingUp, TrendingDown, Wallet, AlertCircle, ChevronDown, ChevronUp,
  ImageDown, Download, HandCoins, Clock, ArrowRight, RefreshCw,
} from 'lucide-react'

// Recharts bundles (~400 KB) stay completely off the initial Overview load!
const OverviewCharts = lazyWithRetry(() => import('@/components/overview/OverviewCharts'))
const PayoffTimeline = lazyWithRetry(() => import('@/components/overview/PayoffTimeline'))

const SOURCE_LABELS = { loan: 'Loan', bill: 'Bill', installment: 'Installment', expense: 'Expense', income: 'Income' }

const VIEW_TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'balances', label: 'Balances' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'payoff', label: 'Payoff' },
]

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 1, label: '1st–15th' },
  { value: 2, label: '16th–end' },
]

function deductionRow(s) {
  if (!s.deducted || s.base_share == null) return null
  const dedAmt = s.base_share - s.amount
  if (dedAmt <= 0.005) return null
  return { dedAmt, text: s.equal_split ? `${formatCurrency(s.deducted)} ÷ ${s.share_count}` : '' }
}

function splitDesc(s) {
  if (s.type !== 'income' || !s.share_count || s.share_count <= 1 || s.orig_amount == null) return null
  return `(${formatCurrency(s.orig_amount)} ÷ ${s.share_count})`
}

function deductionTag(s) {
  return s.type === 'income' && s.direction === 'i_owe' ? '(Deduction)' : null
}

// ── Render selected balances to a PNG canvas (for clipboard/export) ──────────
const IMG_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text
  let t = text
  while (t.length && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1)
  return t + '…'
}

function sourceDesc(s) {
  const type = SOURCE_LABELS[s.type] || s.type
  if (s.type === 'installment' && s.total_terms != null) {
    return `${type} ( ${s.term} / ${s.total_terms} ) · ${s.label}`
  }
  const name = s.label && s.label !== type ? ` · ${s.label}` : ''
  const split = splitDesc(s)
  const tag = deductionTag(s)
  return `${type}${name}${split ? ` ${split}` : ''}${tag ? ` ${tag}` : ''}`
}

function renderBalancesImage(rows, monthLabel) {
  const scale = Math.max(2, window.devicePixelRatio || 1)
  const fmt = (v) => formatCurrency(v)
  const signed = (amt, positive) => `${positive ? '' : '−'}${fmt(Math.abs(amt))}`
  const padX = 24, titleH = 56, personH = 32, itemH = 24, dedLineH = 20, totalRowH = 30, gap = 12, botPad = 18
  const contentW = 520
  const W = padX * 2 + contentW
  const amountX = W - padX
  const itemX = padX + 16
  const descMaxW = amountX - itemX - 100

  let bodyH = 0
  rows.forEach(r => {
    bodyH += personH + totalRowH + gap
    ;(r.sources || []).forEach(s => { bodyH += itemH + (deductionRow(s) ? dedLineH : 0) })
  })
  const H = titleH + bodyH + botPad

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#0f172a'; ctx.textAlign = 'left'; ctx.font = `700 22px ${IMG_FONT}`
  ctx.fillText(`Balances · ${monthLabel}`, padX, titleH / 2 + 2)
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(padX, titleH); ctx.lineTo(W - padX, titleH); ctx.stroke()

  let y = titleH
  rows.forEach((r, idx) => {
    ctx.textAlign = 'left'; ctx.font = `600 16px ${IMG_FONT}`; ctx.fillStyle = '#0f172a'
    ctx.fillText(fitText(ctx, r.nickname || r.name, contentW - 40), padX, y + personH / 2)
    y += personH

    ;(r.sources || []).forEach(s => {
      const iy = y + itemH / 2
      const owed = s.direction === 'owed_to_me'
      const ded = deductionRow(s)
      ctx.textAlign = 'left'; ctx.font = `400 12px ${IMG_FONT}`; ctx.fillStyle = '#64748b'
      ctx.fillText(fitText(ctx, sourceDesc(s), descMaxW), itemX, iy)
      ctx.textAlign = 'right'; ctx.font = `400 12px ${IMG_FONT}`; ctx.fillStyle = owed ? '#16a34a' : '#dc2626'
      ctx.fillText(signed(ded ? s.base_share : s.amount, owed), amountX, iy)
      y += itemH
      if (ded) {
        const dy = y + dedLineH / 2 - 2
        ctx.textAlign = 'left'; ctx.font = `400 11px ${IMG_FONT}`; ctx.fillStyle = '#b45309'
        ctx.fillText(fitText(ctx, `Deduction${ded.text ? ` · ${ded.text}` : ''}`, descMaxW - 8), itemX + 8, dy)
        ctx.textAlign = 'right'; ctx.font = `400 11px ${IMG_FONT}`
        ctx.fillText(`${owed ? '−' : '+'}${fmt(ded.dedAmt)}`, amountX, dy)
        y += dedLineH
      }
    })

    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(itemX, y); ctx.lineTo(W - padX, y); ctx.stroke()
    const ty = y + totalRowH / 2
    ctx.textAlign = 'left'; ctx.font = `700 12px ${IMG_FONT}`; ctx.fillStyle = '#475569'
    ctx.fillText('TOTAL', itemX, ty)
    ctx.textAlign = 'right'; ctx.font = `700 17px ${IMG_FONT}`; ctx.fillStyle = r.net >= 0 ? '#16a34a' : '#dc2626'
    ctx.fillText(signed(r.net, r.net >= 0), amountX, ty)
    y += totalRowH

    if (idx < rows.length - 1) {
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(padX, y + gap / 2); ctx.lineTo(W - padX, y + gap / 2); ctx.stroke()
    }
    y += gap
  })

  return canvas
}

function PersonAvatar({ person }) {
  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0"
      style={{ backgroundColor: person.color || '#64748b' }}
    >
      {person.emoji || (person.nickname || person.name).charAt(0).toUpperCase()}
    </div>
  )
}

function PersonBalanceRow({ person, onSettle }) {
  const [open, setOpen] = useState(false)
  const displayName = person.nickname || person.name
  const net = person.net
  const positive = net >= 0

  return (
    <div className="border border-border/70 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between p-3 hover:bg-accent/50 transition-colors text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <PersonAvatar person={person} />
          <div className="min-w-0">
            <span className="font-medium text-sm block truncate">{displayName}</span>
            <span className="text-[11px] text-muted-foreground">
              {positive ? 'owes me' : 'I owe'} · {person.sources?.length || 0} {person.sources?.length === 1 ? 'item' : 'items'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={cn('text-sm font-semibold tabular-nums', positive ? 'text-green-600 dark:text-green-400' : 'text-red-500')}>
            {positive ? '' : '−'}{formatCurrency(Math.abs(net))}
          </span>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && person.sources?.length > 0 && (
        <div className="border-t border-border/70 bg-muted/30 px-3 py-2.5 space-y-2">
          {person.sources.map((s, i) => {
            const owed = s.direction === 'owed_to_me'
            const ded = deductionRow(s)
            const split = splitDesc(s)
            const tag = deductionTag(s)
            return (
              <div key={i}>
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Badge variant="muted" className="text-[10px]">{SOURCE_LABELS[s.type] || s.type}</Badge>
                    {s.type === 'installment' && s.total_terms != null && (
                      <span className="text-[10px] text-muted-foreground shrink-0">( {s.term} / {s.total_terms} )</span>
                    )}
                    <span className="text-muted-foreground truncate">
                      {s.type === 'installment' && s.total_terms != null ? '· ' : ''}{s.label}
                      {split ? ` ${split}` : (s.split ? ' *' : '')}
                    </span>
                    {tag && <span className="text-[10px] text-amber-600 dark:text-amber-400 shrink-0">{tag}</span>}
                    {s.pending && <Badge variant="muted" className="text-[10px] shrink-0">Pending</Badge>}
                  </div>
                  <span className={cn('font-medium tabular-nums shrink-0', owed ? 'text-green-600 dark:text-green-400' : 'text-red-500', s.pending && 'opacity-60')}>
                    {owed ? '' : '−'}{formatCurrency(ded ? s.base_share : s.amount)}
                  </span>
                </div>
                {ded && (
                  <div className="flex items-center justify-between text-xs gap-2 mt-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge variant="muted" className="text-[10px] text-amber-600 dark:text-amber-400">Deduction</Badge>
                      <span className="text-muted-foreground truncate">{ded.text}</span>
                    </div>
                    <span className="font-medium shrink-0 tabular-nums text-amber-600 dark:text-amber-400">
                      {owed ? '−' : '+'}{formatCurrency(ded.dedAmt)}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
          <Button size="sm" variant="outline" className="w-full mt-1" onClick={() => onSettle(person)}>
            <HandCoins className="w-3.5 h-3.5 mr-1.5" />Settle up
          </Button>
        </div>
      )}
    </div>
  )
}

function SettleUpModal({ person, month, year, onClose }) {
  const qc = useQueryClient()
  const [checked, setChecked] = useState(() => new Set(person.sources.map((_, i) => i)))
  const [loanAmounts, setLoanAmounts] = useState({})
  const [errMsg, setErrMsg] = useState('')

  const mutation = useMutation({
    mutationFn: (items) => settleUp(month, year, items),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['dashboard-trends'] })
      qc.invalidateQueries({ queryKey: ['payoff-timeline'] })
      qc.invalidateQueries({ queryKey: ['calendar'] })
      qc.invalidateQueries({ queryKey: ['expenses'] })
      qc.invalidateQueries({ queryKey: ['bills'] })
      qc.invalidateQueries({ queryKey: ['installments'] })
      qc.invalidateQueries({ queryKey: ['loans'] })
      qc.invalidateQueries({ queryKey: ['income'] })
      onClose()
    },
    onError: () => setErrMsg('Failed to record settlement. Please try again.'),
  })

  const toggle = (i) => setChecked(s => {
    const n = new Set(s)
    n.has(i) ? n.delete(i) : n.add(i)
    return n
  })

  const amountFor = (s, i) => {
    if (s.type === 'loan' && loanAmounts[i] !== undefined && loanAmounts[i] !== '') {
      return Math.min(parseFloat(loanAmounts[i]) || 0, s.amount)
    }
    return s.amount
  }

  const total = person.sources.reduce((sum, s, i) => {
    if (!checked.has(i)) return sum
    return sum + (s.direction === 'owed_to_me' ? amountFor(s, i) : -amountFor(s, i))
  }, 0)

  const submit = () => {
    setErrMsg('')
    const items = person.sources
      .map((s, i) => ({ s, i }))
      .filter(({ i }) => checked.has(i))
      .map(({ s, i }) => ({
        type: s.type,
        id: s.id,
        direction: s.direction,
        person_id: person.person_id,
        settle_period: s.settle_period ?? null,
        ...(s.type === 'loan' ? { amount: amountFor(s, i) } : {}),
      }))
    if (items.length) mutation.mutate(items)
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Settle up · ${person.nickname || person.name}`}
      footer={
        <div className="space-y-2 w-full">
          {errMsg && <p className="text-xs text-destructive">{errMsg}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className={cn('text-sm font-semibold tabular-nums', total >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500')}>
              {total >= 0 ? 'They pay you ' : 'You pay '}{formatCurrency(Math.abs(total))}
            </span>
            <div className="flex gap-2 ml-auto">
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={submit} disabled={checked.size === 0 || mutation.isPending}>
                {mutation.isPending ? 'Saving…' : 'Record'}
              </Button>
            </div>
          </div>
        </div>
      }
    >
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Tick what this payment covers. Items are marked settled; loans get a payment recorded.
        </p>
        <div className="space-y-1 max-h-80 overflow-y-auto">
          {person.sources.map((s, i) => {
            const owed = s.direction === 'owed_to_me'
            return (
              <div key={i} className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-accent">
                <input
                  type="checkbox"
                  checked={checked.has(i)}
                  onChange={() => toggle(i)}
                  className="w-4 h-4 rounded border-border shrink-0 cursor-pointer"
                />
                <div className="min-w-0 flex-1 cursor-pointer" onClick={() => toggle(i)}>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="muted" className="text-[10px]">{SOURCE_LABELS[s.type] || s.type}</Badge>
                    <span className="text-sm truncate">{s.label}{splitDesc(s) ? ` ${splitDesc(s)}` : ''}</span>
                    {deductionTag(s) && <span className="text-[10px] text-amber-600 dark:text-amber-400 shrink-0">{deductionTag(s)}</span>}
                    {s.pending && <Badge variant="muted" className="text-[10px] shrink-0">Pending</Badge>}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {owed ? 'they owe you' : 'you owe them'}
                  </span>
                  {deductionRow(s) && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrency(s.base_share)} − {formatCurrency(deductionRow(s).dedAmt)} deduction
                    </p>
                  )}
                </div>
                {s.type === 'loan' && checked.has(i) ? (
                  <input
                    type="number" inputMode="decimal" step="0.01" min="0" max={s.amount}
                    value={loanAmounts[i] ?? ''}
                    placeholder={String(s.amount)}
                    onChange={e => setLoanAmounts(a => ({ ...a, [i]: e.target.value }))}
                    className="w-24 h-8 rounded-md border border-input bg-background px-2 text-sm text-right shrink-0"
                  />
                ) : (
                  <span className={cn('text-sm font-medium tabular-nums shrink-0', owed ? 'text-green-600 dark:text-green-400' : 'text-red-500')}>
                    {owed ? '' : '−'}{formatCurrency(s.amount)}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}

export default function Dashboard() {
  const { month, year } = usePeriod()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const activeTab = VIEW_TABS.some(t => t.value === rawTab) ? rawTab : 'overview'
  const setActiveTab = (val) => {
    setSearchParams(val === 'overview' ? {} : { tab: val }, { replace: true })
  }

  const [period, setPeriod] = useState('all')
  const [showPicker, setShowPicker] = useState(false)
  const [imagePeriod, setImagePeriod] = useState('all')
  const [selected, setSelected] = useState(new Set())
  const [copyMsg, setCopyMsg] = useState('')
  const [settlePerson, setSettlePerson] = useState(null)

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['dashboard', month, year],
    queryFn: () => getDashboardSummary(month, year).then(r => r.data),
    placeholderData: keepPreviousData,
  })
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => getSettings().then(r => r.data),
  })
  const swipe = useMonthSwipe()

  if (isLoading && !data) return <PageSkeleton />
  if (isError && !data) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-3">
          <p className="text-sm text-muted-foreground">Could not load your overview right now.</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  const monthTitle = new Date(year, month - 1).toLocaleString('default', { month: 'long', year: 'numeric' })

  const totalOutflow = (data.total_expenses || 0) + (data.total_bills || 0) + (data.total_installments || 0)
  const incomeAmt = data.total_income || 0
  const spendRatio = incomeAmt > 0 ? Math.min(100, Math.round((totalOutflow / incomeAmt) * 100)) : 0
  const billsTotalAmt = (data.bills_paid_amount || 0) + (data.bills_unpaid_amount || 0)
  const billsPaidPct = billsTotalAmt > 0 ? Math.round(((data.bills_paid_amount || 0) / billsTotalAmt) * 100) : 100
  const expensePctOfIncome = incomeAmt > 0 ? Math.round(((data.total_expenses || 0) / incomeAmt) * 100) : null

  const stats = [
    {
      label: 'Income',
      value: data.total_income,
      sub: incomeAmt > 0 ? `${Math.max(0, 100 - spendRatio)}% retained` : 'Log salary or freelance',
      to: '/income',
      icon: TrendingUp,
      color: 'text-emerald-600 dark:text-emerald-400',
      chip: 'bg-emerald-500/12 ring-1 ring-inset ring-emerald-500/20',
      accent: 'from-emerald-500/70 to-emerald-400/20',
    },
    {
      label: 'Expenses',
      value: data.total_expenses,
      sub: expensePctOfIncome != null ? `${expensePctOfIncome}% of income` : 'This month',
      to: '/expenses',
      icon: TrendingDown,
      color: 'text-rose-500',
      chip: 'bg-rose-500/12 ring-1 ring-inset ring-rose-500/20',
      accent: 'from-rose-500/70 to-rose-400/20',
    },
    {
      label: 'Bills',
      value: data.total_bills,
      sub: data.unpaid_bills_count > 0 ? `${data.unpaid_bills_count} unpaid · ${billsPaidPct}% paid` : 'All paid',
      progress: billsTotalAmt > 0 ? billsPaidPct : null,
      to: '/bills',
      icon: AlertCircle,
      color: 'text-indigo-500 dark:text-indigo-400',
      chip: 'bg-indigo-500/12 ring-1 ring-inset ring-indigo-500/20',
      accent: 'from-indigo-500/70 to-indigo-400/20',
    },
    {
      label: 'Installments',
      value: data.total_installments,
      sub: 'Monthly terms',
      to: '/installments',
      icon: Wallet,
      color: 'text-amber-600 dark:text-amber-400',
      chip: 'bg-amber-500/12 ring-1 ring-inset ring-amber-500/20',
      accent: 'from-amber-500/70 to-amber-400/20',
    },
  ]

  const buildBalances = (periodVal) => (data.people_balances || [])
    .map(p => {
      const sources = (p.sources || []).filter(s =>
        periodVal === 'all' || s.period === periodVal || s.period == null
      )
      const owed = sources.filter(s => s.direction === 'owed_to_me').reduce((sum, s) => sum + s.amount, 0)
      const owe = sources.filter(s => s.direction === 'i_owe').reduce((sum, s) => sum + s.amount, 0)
      sources.sort((a, b) =>
        (a.direction === b.direction) ? b.amount - a.amount : (a.direction === 'owed_to_me' ? -1 : 1)
      )
      return { ...p, sources, net: owed - owe }
    })
    .filter(p => Math.abs(p.net) > 0.005)
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))

  const balances = buildBalances(period)
  const netBalance = balances.reduce((s, p) => s + p.net, 0)

  const awaitingMap = new Map()
  balances.forEach(p => (p.sources || []).forEach(s => {
    if (s.direction !== 'owed_to_me' || !s.awaiting || s.type === 'loan') return
    const key = `${s.type}-${s.id}-${s.period ?? ''}`
    const it = awaitingMap.get(key) || { type: s.type, label: s.label, total: 0, people: [] }
    it.total += s.amount
    it.people.push({ name: p.nickname || p.name, amount: s.amount })
    awaitingMap.set(key, it)
  }))
  const awaitingItems = [...awaitingMap.values()].sort((a, b) => b.total - a.total)
  const awaitingTotal = awaitingItems.reduce((s, it) => s + it.total, 0)

  const categories = data.expenses_by_category || []
  const budgets = settings?.category_budgets || {}
  const spentByCat = Object.fromEntries(categories.map(c => [c.category, c.total]))
  const budgetRows = Object.entries(budgets)
    .filter(([, cap]) => cap > 0)
    .map(([cat, cap]) => ({ cat, cap, spent: spentByCat[cat] || 0, pct: Math.min(100, ((spentByCat[cat] || 0) / cap) * 100) }))
    .sort((a, b) => b.pct - a.pct)

  // Image picker helpers
  const imageBalances = buildBalances(imagePeriod)
  const openPicker = () => {
    setImagePeriod(period)
    setSelected(new Set(buildBalances(period).map(b => b.person_id)))
    setCopyMsg('')
    setShowPicker(true)
  }
  const pickImagePeriod = (val) => {
    setImagePeriod(val)
    setSelected(new Set(buildBalances(val).map(b => b.person_id)))
    setCopyMsg('')
  }
  const toggleOne = (id) => setSelected(s => {
    const n = new Set(s)
    n.has(id) ? n.delete(id) : n.add(id)
    return n
  })
  const allSelected = imageBalances.length > 0 && selected.size === imageBalances.length
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(imageBalances.map(b => b.person_id)))

  const buildCanvas = () => {
    const rows = imageBalances.filter(b => selected.has(b.person_id))
    if (!rows.length) return null
    const periodLabel = imagePeriod === 'all' ? '' : (imagePeriod === 1 ? ' · 1st–15th' : ' · 16th–end')
    return renderBalancesImage(rows, monthTitle + periodLabel)
  }

  const copyImage = async () => {
    const canvas = buildCanvas()
    if (!canvas) return
    const blobPromise = new Promise(res => canvas.toBlob(res, 'image/png'))
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blobPromise })])
      setCopyMsg('✓ Copied table image to clipboard!')
    } catch {
      setCopyMsg('Clipboard blocked here — use Download instead.')
    }
  }

  const downloadImage = async () => {
    const canvas = buildCanvas()
    if (!canvas) return
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'))
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `balances-${year}-${String(month).padStart(2, '0')}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setCopyMsg('✓ Downloaded image.')
  }

  return (
    <PullToRefresh onRefresh={refetch}>
      <div {...swipe()} style={{ touchAction: 'pan-y' }} className={cn('space-y-6 transition-opacity', isFetching && 'opacity-85')}>
        <PageHeader
          title="Overview"
          help="Your monthly command center: net cash position, quick totals, who owes whom, trends, and debt payoff timeline."
          subtitle={isFetching ? `${monthTitle} · updating…` : monthTitle}
        >
          <SegmentedControl options={VIEW_TABS} value={activeTab} onChange={setActiveTab} />
        </PageHeader>

        {/* Top Wallet Card + KPI Strip — always visible on Overview & Balances */}
        {(activeTab === 'overview' || activeTab === 'balances') && (
          <>
            <div className="relative overflow-hidden rounded-3xl text-primary-foreground fintech-hero">
              {/* Subtle ambient rings */}
              <div aria-hidden className="absolute -right-12 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl pointer-events-none" />
              <div aria-hidden className="absolute -left-10 -bottom-14 w-44 h-44 rounded-full bg-black/15 blur-2xl pointer-events-none" />
              <Wallet className="absolute -right-4 -bottom-5 w-36 h-36 opacity-[0.11] rotate-[-10deg] pointer-events-none" />

              <div className="relative p-5 sm:p-7">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-300 shadow-sm shadow-emerald-300/60" />
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] opacity-90">My net cash</p>
                  </div>
                  <span className={cn(
                    'text-[11px] font-bold px-3 py-1 rounded-full backdrop-blur-md ring-1 ring-inset',
                    data.net_cash_mine >= 0
                      ? 'bg-white/15 ring-white/25'
                      : 'bg-rose-950/45 ring-rose-300/30'
                  )}>
                    {data.net_cash_mine >= 0 ? 'Positive cashflow' : 'Over budget'}
                  </span>
                </div>

                <p className="text-4xl sm:text-5xl font-extrabold tabular-nums mt-3 tracking-tight leading-none">
                  {formatCurrency(data.net_cash_mine)}
                </p>
                <p className="text-xs opacity-80 mt-2 max-w-lg">
                  After your share of bills, installments & expenses, plus any income shared out
                </p>

                {/* Inline cashflow utilization bar */}
                {incomeAmt > 0 && (
                  <div className="mt-5 space-y-1.5 max-w-md">
                    <div className="flex items-center justify-between text-[11px] font-semibold opacity-90 tabular-nums">
                      <span>Monthly outflows</span>
                      <span>{spendRatio}% of income</span>
                    </div>
                    <div className="h-2 rounded-full bg-black/20 overflow-hidden backdrop-blur-sm">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-500',
                          spendRatio >= 95 ? 'bg-rose-300' : spendRatio >= 75 ? 'bg-amber-300' : 'bg-emerald-300'
                        )}
                        style={{ width: `${spendRatio}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-5 pt-4 border-t border-white/20 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="opacity-80 text-xs sm:text-sm">If fronting everyone's share:</span>
                    <span className="font-bold tabular-nums">{formatCurrency(data.net_position)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {balances.length > 0 && activeTab !== 'balances' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('balances')}
                        className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md transition-colors"
                      >
                        {balances.length} {balances.length === 1 ? 'balance' : 'balances'} →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('payoff')}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md transition-colors"
                    >
                      Payoff plan →
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {stats.map(({ label, value, sub, progress, to, icon: Icon, color, chip, accent }) => (
                <Link key={label} to={to} className="group block">
                  <Card className="relative overflow-hidden h-full transition-all duration-200 group-hover:border-primary/40 group-hover:-translate-y-0.5">
                    <div className={cn('h-1 w-full bg-gradient-to-r', accent)} />
                    <CardContent className="pt-3.5 pb-4 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0', chip)}>
                            <Icon className={cn('w-4 h-4 shrink-0', color)} />
                          </span>
                          <span className="text-xs text-muted-foreground truncate font-semibold">{label}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                      <p className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight break-words leading-tight">
                        {formatCurrency(value)}
                      </p>
                      {sub && <p className="text-[11px] text-muted-foreground font-medium mt-1.5 truncate">{sub}</p>}
                      {progress != null && (
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden mt-2">
                          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${progress}%` }} />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Compact Top Balances preview */}
            {balances.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm">Balances · net per person</CardTitle>
                    <button
                      type="button"
                      onClick={() => setActiveTab('balances')}
                      className="text-xs font-medium text-primary hover:underline flex items-center gap-1"
                    >
                      Settle / Export <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {balances.slice(0, 4).map(p => (
                    <PersonBalanceRow key={p.person_id} person={p} onSettle={setSettlePerson} />
                  ))}
                  {balances.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('balances')}
                      className="w-full text-center text-xs text-primary hover:underline pt-1"
                    >
                      View all {balances.length} people →
                    </button>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Budgets */}
            {budgetRows.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Budgets · {monthTitle}</CardTitle>
                    <Link to="/settings" className="text-xs text-primary hover:underline">Edit caps</Link>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {budgetRows.map(({ cat, cap, spent, pct }) => {
                    const over = spent > cap
                    const warn = !over && pct >= 80
                    return (
                      <div key={cat}>
                        <div className="flex items-center justify-between text-sm mb-1 gap-2">
                          <span className="font-medium truncate">{cat}</span>
                          <span className={cn('tabular-nums text-xs shrink-0', over ? 'text-red-500 font-semibold' : 'text-muted-foreground')}>
                            {formatCurrency(spent)} / {formatCurrency(cap)}
                            {over && ` · ${formatCurrency(spent - cap)} over`}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className={cn('h-full rounded-full transition-all', over ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-primary')}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </CardContent>
              </Card>
            )}

            {/* Awaiting Reimbursement */}
            {awaitingItems.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-500" />
                      Awaiting reimbursement
                    </CardTitle>
                    <span className="text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrency(awaitingTotal)}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {awaitingItems.map((it, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="muted" className="text-[10px]">{SOURCE_LABELS[it.type] || it.type}</Badge>
                          <span className="truncate font-medium">{it.label}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          from {it.people.map(p => `${p.name} ${formatCurrency(p.amount)}`).join(' · ')}
                        </p>
                      </div>
                      <span className="font-semibold tabular-nums shrink-0 text-amber-600 dark:text-amber-400">
                        {formatCurrency(it.total)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              {/* Upcoming payments */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Upcoming (next 7 days)</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.upcoming_payments?.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing due in the next 7 days.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {data.upcoming_payments?.map((p, i) => (
                        <li key={i} className="flex items-center justify-between text-sm gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Badge variant={p.type === 'bill' ? 'default' : 'warning'}>{p.type}</Badge>
                            <span className="truncate font-medium">{p.name}</span>
                            <span className="text-xs text-muted-foreground shrink-0">{p.due_date.slice(5)}</span>
                          </div>
                          <span className="font-semibold tabular-nums shrink-0">{formatCurrency(p.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              {/* Loans nearing completion */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Debt Payoff Snapshot</CardTitle>
                    <button
                      type="button"
                      onClick={() => setActiveTab('payoff')}
                      className="text-xs font-medium text-primary hover:underline flex items-center gap-1"
                    >
                      Full timeline <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </CardHeader>
                <CardContent>
                  {data.loans_nearing_completion?.length > 0 ? (
                    <ul className="space-y-2">
                      {data.loans_nearing_completion.map((l) => (
                        <li key={l.id} className="flex items-center justify-between text-sm gap-2">
                          <span className="capitalize truncate">{l.direction} — <span className="tabular-nums">{formatCurrency(l.principal)}</span></span>
                          <Badge variant="warning">{l.terms_remaining} terms left</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      See when your installments and loans finish and how much cashflow frees up each month in the{' '}
                      <button type="button" onClick={() => setActiveTab('payoff')} className="text-primary hover:underline font-medium">
                        Payoff tab
                      </button>.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: BALANCES */}
        {activeTab === 'balances' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 items-center">
              <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
              <Button size="sm" variant="outline" className="ml-auto" onClick={openPicker} disabled={balances.length === 0}>
                <ImageDown className="w-4 h-4 mr-1.5" />Summary image
              </Button>
            </div>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">Balances · net per person</CardTitle>
                  <span className={cn('text-sm font-bold tabular-nums', netBalance >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500')}>
                    {netBalance >= 0 ? '' : '−'}{formatCurrency(Math.abs(netBalance))}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {balances.length > 0
                  ? balances.map(p => <PersonBalanceRow key={p.person_id} person={p} onSettle={setSettlePerson} />)
                  : <p className="text-sm text-muted-foreground py-3">All settled for this period.</p>
                }
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 3: ANALYTICS (Lazy-loaded Recharts) */}
        {activeTab === 'analytics' && (
          <Suspense fallback={<LoadingState text="Loading charts…" />}>
            <OverviewCharts summary={data} />
          </Suspense>
        )}

        {/* TAB 4: PAYOFF TIMELINE (Lazy-loaded Recharts + Projection) */}
        {activeTab === 'payoff' && (
          <Suspense fallback={<LoadingState text="Loading payoff timeline…" />}>
            <PayoffTimeline />
          </Suspense>
        )}

        {settlePerson && (
          <SettleUpModal person={settlePerson} month={month} year={year} onClose={() => setSettlePerson(null)} />
        )}

        {/* People picker → table image */}
        <Modal
          open={showPicker}
          onClose={() => setShowPicker(false)}
          title="Summary image"
          footer={
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowPicker(false)}>Cancel</Button>
              <Button variant="secondary" onClick={downloadImage} disabled={selected.size === 0}>
                <Download className="w-4 h-4 mr-1.5" />Download
              </Button>
              <Button onClick={copyImage} disabled={selected.size === 0}>
                <ImageDown className="w-4 h-4 mr-1.5" />Copy
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <div>
              <p className="text-sm text-muted-foreground mb-1.5">Which period to summarize:</p>
              <SegmentedControl options={PERIOD_OPTIONS} value={imagePeriod} onChange={pickImagePeriod} />
            </div>
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">Pick who to include.</p>
              <button onClick={toggleAll} className="text-xs text-primary hover:underline">
                {allSelected ? 'Clear all' : 'Select all'}
              </button>
            </div>
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {imageBalances.length === 0 && <p className="text-sm text-muted-foreground py-2">No balances for this period.</p>}
              {imageBalances.map(b => (
                <label key={b.person_id} className="flex items-center justify-between gap-2 p-2 rounded-md hover:bg-accent cursor-pointer">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input type="checkbox" checked={selected.has(b.person_id)} onChange={() => toggleOne(b.person_id)} className="w-4 h-4 rounded border-border" />
                    <PersonAvatar person={b} />
                    <span className="text-sm truncate">{b.nickname || b.name}</span>
                  </div>
                  <span className={cn('text-sm font-medium tabular-nums shrink-0', b.net >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500')}>
                    {b.net >= 0 ? '' : '−'}{formatCurrency(Math.abs(b.net))}
                  </span>
                </label>
              ))}
            </div>
            {copyMsg && <p className="text-sm text-muted-foreground">{copyMsg}</p>}
          </div>
        </Modal>
      </div>
    </PullToRefresh>
  )
}
