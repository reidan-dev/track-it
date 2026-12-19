import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getBills, createBill, updateBill, deleteBill, payBill, unpayBill, settleBillParticipant, unsettleBillParticipant } from '@/api/bills'
import { getPeople } from '@/api/people'
import { Card, CardContent } from '@/components/shared/Card'
import { Button } from '@/components/shared/Button'
import { Input, Label, Select, Textarea } from '@/components/shared/Input'
import { Modal } from '@/components/shared/Modal'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageHeader } from '@/components/shared/PageHeader'
import { formatCurrency, getBillingPeriod, cn } from '@/lib/utils'
import { PaymentMethodSelect, PaymentMethodBadge } from '@/components/shared/PaymentMethodSelect'
import { ParticipantsEditor, ME_ID } from '@/components/shared/ParticipantsEditor'
import { SplitTracker } from '@/components/shared/SplitTracker'
import { Plus, Trash2, Pencil, ChevronDown, ChevronUp, Users } from 'lucide-react'
import { useOptimistic, tempId } from '@/lib/optimistic'
import { usePeriod } from '@/contexts/PeriodContext'
import { SkeletonList } from '@/components/shared/Loading'
import { PersonAvatars } from '@/components/shared/PersonAvatars'
import { involvedPeople } from '@/lib/involved'
import { ownershipOf, awaitingAmount } from '@/lib/ownership'
import { OwnershipStripe, OwnerChip, AwaitingChip, StatusSelect } from '@/components/shared/OwnershipBadges'
import { settledPersonIds } from '@/lib/settlement'
import { useDeductions, deductionsFor, remainingAmount } from '@/lib/deductions'
import { useSavedMarks, isSaved } from '@/lib/savedMarks'
import { markSaved, unmarkSaved } from '@/api/savedMarks'
import { DeductionsPanel } from '@/components/shared/DeductionsPanel'
import { CategoryIcon } from '@/components/shared/CategoryIcon'

const BILL_CATEGORIES = ['Rent', 'Utilities', 'Subscription', 'Insurance', 'Other']
const EMPTY_FORM = {
  name: '', amount: '', due_day: '1', due_day_2: '16', frequency: 'monthly',
  category: 'Utilities', is_recurring: true, notes: '',
  payment_method: '', payable_to: '', participants: [ME_ID], participant_amounts: {},
}

function BillCard({
  bill, open, onToggleOpen, month, year, people, allDeductions,
  isFullyPaid, othersOf, billStatus, setBillStatus, toggleShareBill, settleMutation, openEdit, onConfirmDelete,
}) {
  const biweekly = bill.frequency === 'biweekly'
  const paid = isFullyPaid(bill)
  const parts = bill.participants || []
  const hasSplit = parts.length > 1
  const payee = bill.payable_to ? people.find(p => p.id === bill.payable_to) : null
  const involved = involvedPeople(bill)
  const own = ownershipOf(bill, people)
  const deductions = deductionsFor(allDeductions, 'bill', bill.id)
  const remainingBill = remainingAmount(bill.amount, deductions)
  const paidPeriods = biweekly
    ? [1, 2].filter(per => (bill.payments || []).some(p => p.period === per && p.month === month && p.year === year))
    : (paid ? [null] : [])
  const awaiting = own?.tier === 'owner' ? 0 : awaitingAmount(bill, bill.amount, month, year, paidPeriods, deductions)
  const avatarProps = {
    ids: involved.ids, people, roles: involved.roles, title: 'Involved',
    ...(hasSplit && !biweekly ? { settleableIds: parts, settledIds: [...settledPersonIds(bill, month, year, null)], onToggleSettled: (pid) => toggleShareBill(bill, pid) } : {}),
  }
  return (
    <Card className="relative overflow-hidden">
      <OwnershipStripe ownership={own} />
      <div className="flex items-center gap-3 px-3.5 py-3 pl-4">
        <CategoryIcon category={bill.category} size="md" className="hidden sm:inline-flex" />
        {biweekly ? (
          <div className="flex gap-2 shrink-0">
            {[1, 2].map(per => {
              const pPaid = (bill.payments || []).some(x => x.period === per && x.month === month && x.year === year)
              return (
                <div key={per} className="flex flex-col items-center gap-0.5">
                  <StatusSelect value={billStatus(bill, pPaid, per)}
                    options={othersOf(bill).length > 0 ? ['unpaid', 'paid', 'covered'] : ['unpaid', 'saved', 'paid']}
                    onChange={(target) => setBillStatus(bill, pPaid, per, target)} />
                  <span className="text-[10px] text-muted-foreground">{per === 1 ? '1–15' : '16+'}</span>
                </div>
              )
            })}
          </div>
        ) : (
          <StatusSelect
            className="shrink-0"
            value={billStatus(bill, paid, null)}
            options={othersOf(bill).length > 0 ? ['unpaid', 'paid', 'covered'] : ['unpaid', 'saved', 'paid']}
            onChange={(target) => setBillStatus(bill, paid, null, target)}
          />
        )}

        <button onClick={onToggleOpen} className="flex-1 min-w-0 text-left">
          <div className="flex items-center gap-1.5">
            <span className={cn('font-medium text-sm truncate', paid && 'text-muted-foreground')}>{bill.name}</span>
            <OwnerChip ownership={own} />
            {involved.ids.length > 0 && <PersonAvatars {...avatarProps} />}
            {hasSplit && <Users className="w-3 h-3 text-muted-foreground shrink-0" />}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-xs text-muted-foreground truncate">
              {bill.category}
              {biweekly ? ' · biweekly' : ` · due ${bill.due_day}`}
              {bill.is_recurring && ' · recurring'}
            </p>
            <AwaitingChip amount={awaiting} />
          </div>
        </button>

        <span className={cn('text-sm font-semibold tabular-nums shrink-0 text-right', paid && 'text-muted-foreground line-through')}>
          {bill.amount != null
            ? biweekly ? `${formatCurrency(bill.amount)}×2` : formatCurrency(deductions.length ? remainingBill : bill.amount)
            : <span className="text-muted-foreground text-xs font-normal">variable</span>
          }
          {!biweekly && deductions.length > 0 && (
            <span className="block text-[10px] text-muted-foreground font-normal line-through">{formatCurrency(bill.amount)}</span>
          )}
        </span>

        <button onClick={onToggleOpen} className="shrink-0 text-muted-foreground hover:text-foreground">
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-border px-3 py-2.5 space-y-2">
          {(bill.payment_method || payee) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {bill.payment_method && <PaymentMethodBadge value={bill.payment_method} />}
              {payee && <span>Payable to <span className="font-medium text-foreground">{payee.nickname || payee.name}</span></span>}
            </div>
          )}
          {bill.notes && <p className="text-xs text-muted-foreground">{bill.notes}</p>}
          {bill.amount != null && <DeductionsPanel
            itemType="bill"
            itemId={bill.id}
            amount={bill.amount}
            participants={parts}
            people={people}
            month={month}
            year={year}
            deductions={deductions}
          />}
          <SplitTracker
            entry={bill}
            amount={bill.amount}
            people={people}
            month={month}
            year={year}
            deductions={deductions}
            onToggle={(personId, period, settled) => period == null
              ? toggleShareBill(bill, personId)
              : settleMutation.mutate({ id: bill.id, personId, period, settled })}
          />
          <div className="flex justify-end gap-1.5 pt-0.5">
            <button onClick={e => openEdit(e, bill)} className="flex items-center gap-1 text-xs px-2 py-1 text-muted-foreground hover:text-foreground rounded hover:bg-accent"><Pencil className="w-3.5 h-3.5" />Edit</button>
            <button onClick={() => onConfirmDelete(bill)} className="flex items-center gap-1 text-xs px-2 py-1 text-muted-foreground hover:text-destructive rounded hover:bg-accent"><Trash2 className="w-3.5 h-3.5" />Delete</button>
          </div>
        </div>
      )}
    </Card>
  )
}

export default function Bills() {
  const qc = useQueryClient()
  const { month: MONTH, year: YEAR } = usePeriod()
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [openIds, setOpenIds] = useState({})
  const toggleOpen = (id) => setOpenIds(o => ({ ...o, [id]: !o[id] }))
  const [confirmDelete, setConfirmDelete] = useState(null)

  const { data: bills = [], isLoading } = useQuery({ queryKey: ['bills'], queryFn: () => getBills().then(r => r.data) })
  const { data: people = [] } = useQuery({ queryKey: ['people'], queryFn: () => getPeople().then(r => r.data) })
  const allDeductions = useDeductions(MONTH, YEAR)
  const allSaved = useSavedMarks(MONTH, YEAR)

  const activeBills = bills.filter(b => {
    const started = b.start_year * 100 + b.start_month <= YEAR * 100 + MONTH
    const ended = b.end_year && b.end_month ? b.end_year * 100 + b.end_month < YEAR * 100 + MONTH : false
    return started && !ended
  })

  const newBillRow = (data) => ({ id: tempId(), payments: [], settlements: [], participants: [], participant_amounts: {}, ...data })

  const also = [['dashboard'], ['dashboard-trends'], ['calendar']]

  const addMutation = useOptimistic(qc, ['bills'], {
    mutationFn: createBill,
    apply: (bills, data) => [...bills, newBillRow(data)],
    onSuccess: () => closeForm(),
    also,
  })
  const addBiweeklyMutation = useOptimistic(qc, ['bills'], {
    mutationFn: ({ p1, p2 }) => Promise.all([createBill(p1), createBill(p2)]),
    apply: (bills, { p1, p2 }) => [...bills, newBillRow(p1), newBillRow(p2)],
    onSuccess: () => closeForm(),
    also,
  })
  const editMutation = useOptimistic(qc, ['bills'], {
    mutationFn: ({ id, data }) => updateBill(id, data),
    apply: (bills, { id, data }) => bills.map(b => (b.id === id ? { ...b, ...data } : b)),
    onSuccess: () => closeForm(),
    also,
  })
  const delMutation = useOptimistic(qc, ['bills'], {
    mutationFn: deleteBill,
    apply: (bills, id) => bills.filter(b => b.id !== id),
    also,
  })
  const payMutation = useOptimistic(qc, ['bills'], {
    mutationFn: ({ id, period, amount }) => payBill(id, MONTH, YEAR, { period, amount }),
    apply: (bills, { id, period, amount }) => bills.map(b => (b.id === id ? {
      ...b,
      payments: [...(b.payments || []), { id: tempId(), bill_id: id, month: MONTH, year: YEAR, period: period ?? null, amount_paid: amount ?? null }],
    } : b)),
    also,
  })
  const unpayMutation = useOptimistic(qc, ['bills'], {
    mutationFn: ({ id, period }) => unpayBill(id, MONTH, YEAR, { period }),
    apply: (bills, { id, period }) => bills.map(b => (b.id === id ? {
      ...b,
      payments: (b.payments || []).filter(p => !(p.month === MONTH && p.year === YEAR && (p.period ?? null) === (period ?? null))),
    } : b)),
    also,
  })
  const settleMutation = useOptimistic(qc, ['bills'], {
    mutationFn: ({ id, personId, period, settled }) =>
      settled
        ? unsettleBillParticipant(id, personId, MONTH, YEAR, period)
        : settleBillParticipant(id, personId, MONTH, YEAR, period),
    apply: (bills, { id, personId, period, settled }) => bills.map(b => (b.id === id ? {
      ...b,
      settlements: settled
        ? (b.settlements || []).filter(s => !(s.person_id === personId && s.month === MONTH && s.year === YEAR && (s.period ?? null) === (period ?? null)))
        : [...(b.settlements || []), { id: tempId(), bill_id: id, person_id: personId, month: MONTH, year: YEAR, period: period ?? null }],
    } : b)),
    also,
  })

  const savedKey = ['saved-marks', MONTH, YEAR]
  const markSavedMutation = useOptimistic(qc, savedKey, {
    mutationFn: ({ itemId, period }) => markSaved('bill', itemId, MONTH, YEAR, period),
    apply: (list, { itemId, period }) =>
      [...(list || []), { item_type: 'bill', item_id: itemId, month: MONTH, year: YEAR, period: period ?? null }],
  })
  const unmarkSavedMutation = useOptimistic(qc, savedKey, {
    mutationFn: ({ itemId, period }) => unmarkSaved('bill', itemId, MONTH, YEAR, period),
    apply: (list, { itemId, period }) =>
      (list || []).filter(m => !(m.item_type === 'bill' && m.item_id === itemId && (m.period ?? null) === (period ?? null))),
  })

  const isPaidMonthly = (bill) => bill.payments?.some(p => p.month === MONTH && p.year === YEAR && p.period == null)
  const isPaidPeriod = (bill, period) => bill.payments?.some(p => p.month === MONTH && p.year === YEAR && p.period === period)
  const isFullyPaid = (bill) => bill.frequency === 'biweekly'
    ? isPaidPeriod(bill, 1) && isPaidPeriod(bill, 2)
    : isPaidMonthly(bill)

  // Toggle a participant's share on a monthly bill; auto-pay/unpay the bill once
  // everyone has (or no longer has) settled. Biweekly bills keep manual control.
  // Payment status dropdown: UNPAID / PAID (everyone settled) / COVERED (paid
  // by me, shares owed back). period is null for monthly bills.
  const othersOf = (bill) => (bill.participants || []).filter(p => p !== ME_ID)
  const unsettledOthers = (bill, period) => {
    const done = settledPersonIds(bill, MONTH, YEAR, period)
    return othersOf(bill).filter(pid => !done.has(pid))
  }
  const billStatus = (bill, paidFlag, period) => {
    const hasOthers = othersOf(bill).length > 0
    if (!paidFlag) {
      return !hasOthers && isSaved(allSaved, 'bill', bill.id, period) ? 'saved' : 'unpaid'
    }
    return hasOthers && unsettledOthers(bill, period).length ? 'covered' : 'paid'
  }
  const setBillStatus = (bill, paidFlag, period, target) => {
    const hasOthers = othersOf(bill).length > 0
    const currentlySaved = !hasOthers && isSaved(allSaved, 'bill', bill.id, period)
    if (target === 'unpaid') {
      if (paidFlag) unpayMutation.mutate({ id: bill.id, period })
      if (currentlySaved) unmarkSavedMutation.mutate({ itemId: bill.id, period })
      return
    }
    if (target === 'saved') {
      if (!paidFlag && !currentlySaved) markSavedMutation.mutate({ itemId: bill.id, period })
      return
    }
    if (!paidFlag) payMutation.mutate({ id: bill.id, period })
    if (currentlySaved) unmarkSavedMutation.mutate({ itemId: bill.id, period })
    if (target === 'paid') {
      unsettledOthers(bill, period).forEach(pid =>
        settleMutation.mutate({ id: bill.id, personId: pid, period, settled: false }))
    } else {
      const done = settledPersonIds(bill, MONTH, YEAR, period)
      othersOf(bill).filter(pid => done.has(pid)).forEach(pid =>
        settleMutation.mutate({ id: bill.id, personId: pid, period, settled: true }))
    }
  }

  // Paying the bill (to the biller) and collecting shares are independent:
  // settling a share never flips the bill's paid state.
  const toggleShareBill = (bill, personId) => {
    const wasSettled = settledPersonIds(bill, MONTH, YEAR, null).has(personId)
    settleMutation.mutate({ id: bill.id, personId, period: null, settled: wasSettled })
  }

  const openEdit = (e, bill) => {
    e.stopPropagation()
    setForm({
      name: bill.name,
      amount: bill.amount != null ? String(bill.amount) : '',
      due_day: String(bill.due_day),
      due_day_2: '16',
      frequency: bill.frequency || 'monthly',
      category: bill.category,
      is_recurring: bill.is_recurring,
      notes: bill.notes || '',
      payment_method: bill.payment_method || '',
      payable_to: bill.payable_to ? String(bill.payable_to) : '',
      participants: bill.participants?.length ? bill.participants : [ME_ID],
      participant_amounts: bill.participant_amounts || {},
    })
    setEditingId(bill.id)
    setShowForm(true)
  }

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM) }

  const handleSubmit = (e) => {
    e.preventDefault()
    const { due_day_2, ...rest } = form
    const base = {
      ...rest,
      amount: form.amount !== '' ? parseFloat(form.amount) : null,
      payable_to: form.payable_to !== '' ? parseInt(form.payable_to) : null,
    }
    if (editingId) {
      editMutation.mutate({ id: editingId, data: { ...base, due_day: parseInt(form.due_day) } })
      return
    }
    // Biweekly creates two independent monthly bills, one per period.
    if (form.frequency === 'biweekly') {
      const mk = (day) => ({ ...base, frequency: 'monthly', due_day: parseInt(day), start_month: MONTH, start_year: YEAR })
      addBiweeklyMutation.mutate({ p1: mk(form.due_day), p2: mk(form.due_day_2) })
      return
    }
    addMutation.mutate({ ...base, frequency: 'monthly', due_day: parseInt(form.due_day), start_month: MONTH, start_year: YEAR })
  }

  let totalFullyPaid = 0
  let totalUnpaid = 0
  activeBills.forEach(b => {
    const deds = deductionsFor(allDeductions, 'bill', b.id)
    if (b.frequency === 'biweekly') {
      ;[1, 2].forEach(per => {
        const amt = remainingAmount(b.amount, deds.filter(d => (d.period ?? null) === per))
        if (isPaidPeriod(b, per)) totalFullyPaid += amt
        else totalUnpaid += amt
      })
    } else {
      const amt = remainingAmount(b.amount, deds)
      if (isPaidMonthly(b)) totalFullyPaid += amt
      else totalUnpaid += amt
    }
  })

  const sortPaidLast = (arr) => [...arr].sort((a, b) => Number(isFullyPaid(a)) - Number(isFullyPaid(b)))

  const p1Bills = sortPaidLast(activeBills.filter(b => b.frequency === 'biweekly' || getBillingPeriod(b.due_day) === 1))
  const p2Bills = sortPaidLast(activeBills.filter(b => b.frequency !== 'biweekly' && getBillingPeriod(b.due_day) === 2))

  const cardSharedProps = {
    month: MONTH, year: YEAR, people, allDeductions,
    isFullyPaid, othersOf, billStatus, setBillStatus, toggleShareBill, settleMutation, openEdit,
    onConfirmDelete: setConfirmDelete,
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bills"
        help="Recurring bills grouped by pay period. Mark them paid and track who shares the cost."
      >
        <Button onClick={() => { setShowForm(true); setEditingId(null); setForm(EMPTY_FORM) }}>
          <Plus className="w-4 h-4 mr-1.5" />Add Bill
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Card className="overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-rose-500/70 to-rose-400/20" />
          <CardContent className="pt-3.5 pb-4 min-w-0">
            <p className="text-xs font-semibold text-muted-foreground truncate">Unpaid this month</p>
            <p className="text-xl sm:text-2xl font-extrabold text-rose-500 tabular-nums break-words leading-tight mt-1">{formatCurrency(totalUnpaid)}</p>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-500/70 to-emerald-400/20" />
          <CardContent className="pt-3.5 pb-4 min-w-0">
            <p className="text-xs font-semibold text-muted-foreground truncate">Paid this month</p>
            <p className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums break-words leading-tight mt-1">{formatCurrency(totalFullyPaid)}</p>
          </CardContent>
        </Card>
      </div>

      {isLoading && <Card><CardContent className="py-2"><SkeletonList rows={4} /></CardContent></Card>}
      {!isLoading && activeBills.length === 0 && <p className="text-sm text-muted-foreground">No active bills.</p>}

      {p1Bills.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">1st – 15th</h2>
          {p1Bills.map(b => <BillCard key={b.id} bill={b} open={!!openIds[b.id]} onToggleOpen={() => toggleOpen(b.id)} {...cardSharedProps} />)}
        </div>
      )}

      {p2Bills.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">16th – end of month</h2>
          {p2Bills.map(b => <BillCard key={b.id} bill={b} open={!!openIds[b.id]} onToggleOpen={() => toggleOpen(b.id)} {...cardSharedProps} />)}
        </div>
      )}

      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit Bill' : 'Add Bill'} className="sm:max-w-lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" form="bill-form" disabled={addMutation.isPending || editMutation.isPending || addBiweeklyMutation.isPending}>
              {editingId ? 'Save changes' : 'Add'}
            </Button>
          </div>
        }
      >
        <form id="bill-form" onSubmit={handleSubmit} className="space-y-4 pb-1">
          <div className="space-y-1.5"><Label>Name</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required /></div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Amount <span className="text-muted-foreground text-xs">(blank = variable)</span></Label>
              <Input type="number" step="0.01" min="0" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="e.g. 1500" />
            </div>
            <div className="space-y-1.5">
              <Label>Frequency</Label>
              <Select value={form.frequency} onChange={e => setForm(f => ({ ...f, frequency: e.target.value }))} disabled={!!editingId}>
                <option value="monthly">Monthly</option>
                <option value="biweekly">Biweekly (creates 2 bills)</option>
              </Select>
            </div>
          </div>

          {/* Due day(s) */}
          {form.frequency === 'biweekly' && !editingId ? (
            <>
              <p className="text-xs text-muted-foreground -mb-1">Creates two separate bills — one in each period — that you edit independently.</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>First due day <span className="text-muted-foreground text-xs">(1–15)</span></Label>
                  <Input type="number" min="1" max="15" value={form.due_day} onChange={e => setForm(f => ({ ...f, due_day: e.target.value }))} required />
                </div>
                <div className="space-y-1.5">
                  <Label>Second due day <span className="text-muted-foreground text-xs">(16–31)</span></Label>
                  <Input type="number" min="16" max="31" value={form.due_day_2} onChange={e => setForm(f => ({ ...f, due_day_2: e.target.value }))} required />
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label>Due Day</Label>
              <Input type="number" min="1" max="31" value={form.due_day} onChange={e => setForm(f => ({ ...f, due_day: e.target.value }))} required />
              {form.due_day && (
                <p className="text-xs text-muted-foreground">→ {getBillingPeriod(parseInt(form.due_day)) === 1 ? '1st–15th' : '16th–end'}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{BILL_CATEGORIES.map(c => <option key={c}>{c}</option>)}</Select>
          </div>

          <div className="space-y-1.5"><Label>Notes</Label><Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} /></div>

          <div className="space-y-1.5">
            <Label>Payable To <span className="text-muted-foreground text-xs">(optional)</span></Label>
            <Select value={form.payable_to} onChange={e => setForm(f => ({ ...f, payable_to: e.target.value }))}>
              <option value="">— none —</option>
              {people.map(p => <option key={p.id} value={p.id}>{p.nickname || p.name}</option>)}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Payment Method</Label>
            <PaymentMethodSelect value={form.payment_method} onChange={v => setForm(f => ({ ...f, payment_method: v }))} />
          </div>

          <div className="space-y-1.5">
            <Label>Participants & Split</Label>
            <ParticipantsEditor
              participants={form.participants}
              participantAmounts={form.participant_amounts}
              onParticipantsChange={v => setForm(f => ({ ...f, participants: v }))}
              onAmountsChange={v => setForm(f => ({ ...f, participant_amounts: v }))}
              people={people}
              totalAmount={form.amount}
            />
          </div>

        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDelete != null}
        message={`Delete "${confirmDelete?.name}"? This can't be undone.`}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { delMutation.mutate(confirmDelete.id); setConfirmDelete(null) }}
      />
    </div>
  )
}
