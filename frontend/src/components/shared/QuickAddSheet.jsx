import { useState, useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Modal } from '@/components/shared/Modal'
import { Button } from '@/components/shared/Button'
import { Input, Label, Select } from '@/components/shared/Input'
import { PaymentMethodSelect } from '@/components/shared/PaymentMethodSelect'
import { ReceiptCapture } from '@/components/shared/ReceiptCapture'
import { PersonSelect } from '@/components/shared/PersonSelect'
import { createExpense } from '@/api/expenses'
import { createIncome } from '@/api/income'
import { getExpenseTemplates, markTemplateUsed } from '@/api/expenseTemplates'
import { getPeople } from '@/api/people'
import { ME_ID } from '@/components/shared/ParticipantsEditor'
import { useCurrency } from '@/hooks/useCurrency'
import {
  EXPENSE_CATEGORIES, INCOME_TYPES, getBillingPeriod, CURRENCY_SYMBOLS,
  todayISO, parseLocalDate, formatCurrency, cn,
} from '@/lib/utils'
import { Zap } from 'lucide-react'

/**
 * Fast amount-first capture sheet (available on both desktop & mobile).
 * Includes 1-tap Expense Presets for instant logging of recurring purchases.
 */
export function QuickAddSheet({ open, onClose, defaultType = 'expense' }) {
  const qc = useQueryClient()
  const currency = useCurrency()
  const symbol = CURRENCY_SYMBOLS[currency] || ''
  const amountRef = useRef(null)

  const [type, setType] = useState(defaultType)
  const [amount, setAmount] = useState('')
  const [name, setName] = useState('')
  const [category, setCategory] = useState('Food')
  const [incomeType, setIncomeType] = useState('Salary')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [date, setDate] = useState(() => todayISO())
  const [receipt, setReceipt] = useState(null)
  const [paidBy, setPaidBy] = useState(null)
  const [splitWith, setSplitWith] = useState([])
  const [errorMsg, setErrorMsg] = useState('')

  // Only fetch when sheet is actually open (avoids extra network calls on every page load)
  const { data: people = [] } = useQuery({
    queryKey: ['people'],
    queryFn: () => getPeople().then(r => r.data),
    enabled: open,
  })
  const { data: templates = [] } = useQuery({
    queryKey: ['expense-templates'],
    queryFn: () => getExpenseTemplates().then(r => r.data),
    enabled: open && type === 'expense',
  })

  const reset = () => {
    setType(defaultType); setAmount(''); setName(''); setCategory('Food')
    setIncomeType('Salary'); setPaymentMethod(''); setDate(todayISO()); setReceipt(null)
    setPaidBy(null); setSplitWith([]); setErrorMsg('')
  }

  useEffect(() => {
    if (open) {
      reset()
      const t = setTimeout(() => amountRef.current?.focus(), 200)
      return () => clearTimeout(t)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const mutation = useMutation({
    mutationFn: (payload) => (type === 'expense' ? createExpense(payload) : createIncome(payload)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] })
      qc.invalidateQueries({ queryKey: ['income'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['dashboard-trends'] })
      qc.invalidateQueries({ queryKey: ['calendar'] })
      qc.invalidateQueries({ queryKey: ['payment-methods'] })
      onClose()
    },
    onError: () => {
      setErrorMsg('Could not save entry. Check your connection and try again.')
    },
  })

  const applyTemplate = (tpl) => {
    setType('expense')
    setAmount(String(tpl.amount))
    setName(tpl.name)
    setCategory(tpl.category)
    setPaymentMethod(tpl.payment_method || '')
    setSplitWith((tpl.participants || []).filter(id => id !== ME_ID))
    markTemplateUsed(tpl.id).then(() => qc.invalidateQueries({ queryKey: ['expense-templates'] })).catch(() => {})
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    setErrorMsg('')
    const value = parseFloat(amount)
    if (!value || value <= 0) return
    const d = parseLocalDate(date)
    const base = {
      amount: value,
      date,
      period: getBillingPeriod(d.getDate()),
      month: d.getMonth() + 1,
      year: d.getFullYear(),
    }
    const fronted = paidBy && paidBy !== ME_ID ? paidBy : null
    const payload = type === 'expense'
      ? {
          ...base, name, category, note: '', payment_method: paymentMethod,
          participants: [ME_ID, ...splitWith], participant_amounts: {},
          receipt_image: receipt, paid_by: fronted, payable_to: fronted,
        }
      : { ...base, source: name || incomeType, type: incomeType }
    mutation.mutate(payload)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quick add"
      footer={
        <div className="space-y-2">
          {errorMsg && <p className="text-xs text-destructive text-center">{errorMsg}</p>}
          <Button type="submit" form="quick-add-form" className="w-full h-11"
            disabled={mutation.isPending || !amount}>
            {mutation.isPending ? 'Saving…' : `Add ${type === 'expense' ? 'expense' : 'income'}`}
          </Button>
        </div>
      }
    >
      <form id="quick-add-form" onSubmit={handleSubmit} className="space-y-4 pb-1">
        {/* Type toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-muted">
          {['expense', 'income'].map(t => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={cn(
                'h-9 rounded-md text-sm font-medium capitalize transition-colors',
                type === t ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground'
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {/* 1-Tap Presets */}
        {type === 'expense' && templates.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <Zap className="w-3 h-3 text-amber-500" /> Presets (tap to fill)
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {templates.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border bg-muted/40 hover:border-primary/60 hover:bg-primary/5 text-xs font-medium transition-colors"
                >
                  <span>{tpl.name}</span>
                  <span className="text-muted-foreground tabular-nums">{formatCurrency(tpl.amount)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Big amount-first input */}
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-muted-foreground pointer-events-none">{symbol}</span>
          <input
            ref={amountRef}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            placeholder="0.00"
            required
            className="w-full h-16 rounded-xl border border-input bg-background pl-10 pr-4 text-3xl font-bold tabular-nums text-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="space-y-1.5">
          <Label>{type === 'expense' ? 'Name (optional)' : 'Source'}</Label>
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={type === 'expense' ? 'e.g. Lunch' : 'e.g. Paycheck'}
          />
        </div>

        {type === 'expense' ? (
          <>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <div className="flex flex-wrap gap-2">
                {EXPENSE_CATEGORIES.map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={cn(
                      'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                      category === c ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40'
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            {people.length > 0 && (
              <>
                <div className="space-y-1.5">
                  <Label>Who paid?</Label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-muted">
                    {[{ key: 'me', label: 'I paid' }, { key: 'other', label: 'Someone else' }].map(opt => {
                      const active = (opt.key === 'me') === !paidBy
                      return (
                        <button key={opt.key} type="button"
                          onClick={() => setPaidBy(opt.key === 'me' ? null : (paidBy || people[0]?.id || null))}
                          className={cn('h-9 rounded-md text-sm font-medium transition-colors',
                            active ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground')}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                  {paidBy && (
                    <PersonSelect value={paidBy} onChange={v => setPaidBy(v)} people={people} />
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Split with <span className="text-muted-foreground text-xs">(even split — use Expenses for custom)</span></Label>
                  <div className="flex flex-wrap gap-2">
                    {people.map(p => {
                      const on = splitWith.includes(p.id)
                      return (
                        <button key={p.id} type="button"
                          onClick={() => setSplitWith(s => on ? s.filter(x => x !== p.id) : [...s, p.id])}
                          className={cn('flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                            on ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40')}
                        >
                          <span className="w-4 h-4 rounded-full flex items-center justify-center text-white text-[9px] font-semibold"
                            style={{ backgroundColor: p.color || '#64748b' }}>
                            {p.emoji || (p.nickname || p.name).charAt(0).toUpperCase()}
                          </span>
                          {p.nickname || p.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <Label>Payment method</Label>
              <PaymentMethodSelect value={paymentMethod} onChange={setPaymentMethod} />
            </div>
            <div className="space-y-1.5">
              <Label>Receipt <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <ReceiptCapture value={receipt} onChange={setReceipt} />
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={incomeType} onChange={e => setIncomeType(e.target.value)}>
              {INCOME_TYPES.map(t => <option key={t}>{t}</option>)}
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label>Date</Label>
          <Input type="date" value={date} onChange={e => setDate(e.target.value)} required />
        </div>
      </form>
    </Modal>
  )
}
