import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getInstallments, createInstallment, updateInstallment, deleteInstallment, payInstallment, unpayInstallment, settleInstallmentParticipant, unsettleInstallmentParticipant } from '@/api/installments'
import { getPeople } from '@/api/people'
import { Card, CardContent } from '@/components/shared/Card'
import { Button } from '@/components/shared/Button'
import { Input, Label, Select, Textarea } from '@/components/shared/Input'
import { Badge } from '@/components/shared/Badge'
import { ProgressBar } from '@/components/shared/ProgressBar'
import { Modal } from '@/components/shared/Modal'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageHeader } from '@/components/shared/PageHeader'
import { formatCurrency, getBillingPeriod, cn } from '@/lib/utils'
import { PaymentMethodSelect, PaymentMethodBadge } from '@/components/shared/PaymentMethodSelect'
import { ParticipantsEditor, ME_ID } from '@/components/shared/ParticipantsEditor'
import { SplitTracker } from '@/components/shared/SplitTracker'
import { Plus, Trash2, CheckCircle, Pencil, ChevronDown, ChevronUp, Users, TrendingDown } from 'lucide-react'
import { useOptimistic, tempId } from '@/lib/optimistic'
import { usePeriod } from '@/contexts/PeriodContext'
import { SkeletonList } from '@/components/shared/Loading'
import { PersonAvatars } from '@/components/shared/PersonAvatars'
import { PersonSelect } from '@/components/shared/PersonSelect'
import { involvedPeople } from '@/lib/involved'
import { ownershipOf, awaitingAmount } from '@/lib/ownership'
import { OwnershipStripe, OwnerChip, AwaitingChip, StatusSelect } from '@/components/shared/OwnershipBadges'
import { settledPersonIds } from '@/lib/settlement'
import { useDeductions, deductionsFor, remainingAmount } from '@/lib/deductions'
import { useSavedMarks, isSaved } from '@/lib/savedMarks'
import { markSaved, unmarkSaved } from '@/api/savedMarks'
import { DeductionsPanel } from '@/components/shared/DeductionsPanel'

const makeEmptyForm = (month, year) => ({
  name: '',
  loaned_amount: '',
  installment_amount: '',
  total_terms: '',
  terms_paid: '0',
  start_month: month,
  start_year: year,
  due_day: '',
  due_day_1: '',
  due_day_2: '',
  frequency: 'monthly',
  participants: [ME_ID],
  participant_amounts: {},
  payment_method: '',
  payable_to: null,
  notes: '',
})

function PeriodBadge({ due_day }) {
  if (!due_day) return null
  const period = getBillingPeriod(parseInt(due_day))
  return (
    <Badge variant={period === 1 ? 'default' : 'warning'}>
      {period === 1 ? '1st–15th' : '16th–end'} (due {due_day}{ordinal(due_day)})
    </Badge>
  )
}

function ordinal(n) {
  const num = parseInt(n)
  if (num >= 11 && num <= 13) return 'th'
  switch (num % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}


function InstallmentCard({
  inst, period, dueDay, open, onToggleOpen,
  month, year, people, allDeductions, isPaid, othersOf, instStatus, setInstStatus, settleMutation, openEdit, onConfirmDelete,
}) {
  const biweekly = inst.frequency === 'biweekly'
  const completed = inst.status === 'completed'
  const paid = !completed && isPaid(inst, period)
  const totalAmount = inst.total_amount ?? (inst.total_terms * parseFloat(inst.installment_amount))
  const remaining = Math.max(0, (inst.total_terms - inst.terms_paid) * parseFloat(inst.installment_amount))
  const parts = inst.participants || []
  const hasSplit = parts.length > 1
  const payee = inst.payable_to ? people.find(p => p.id === inst.payable_to) : null
  const involved = involvedPeople(inst)
  const own = ownershipOf(inst, people)
  const deductions = deductionsFor(allDeductions, 'installment', inst.id)
    .filter(d => completed || (d.period ?? null) === (period ?? null))
  const remainingTerm = remainingAmount(inst.installment_amount, deductions)
  const paidPeriods = paid ? [period] : []
  const awaiting = own?.tier === 'owner' || completed ? 0 : awaitingAmount(inst, inst.installment_amount, month, year, paidPeriods, deductions)
  const avatarProps = {
    ids: involved.ids, people, roles: involved.roles, title: 'Involved',
    ...(hasSplit && !completed ? {
      settleableIds: parts, settledIds: [...settledPersonIds(inst, month, year, period)],
      onToggleSettled: (pid) => settleMutation.mutate({ id: inst.id, personId: pid, period, settled: settledPersonIds(inst, month, year, period).has(pid) }),
    } : {}),
  }
  const statusLabel = completed ? 'Done' : paid ? 'Paid' : 'Unpaid'
  const shownDueDay = dueDay ?? inst.due_day

  return (
    <Card className="relative overflow-hidden">
      <OwnershipStripe ownership={own} />
      <div className="px-3 py-2.5 pl-4">
        <div className="flex items-center gap-3">
          {completed ? (
            <CheckCircle className="w-5 h-5 text-green-500 shrink-0" />
          ) : (
            <StatusSelect
              className="shrink-0"
              value={instStatus(inst, period)}
              options={othersOf(inst).length > 0 ? ['unpaid', 'paid', 'covered'] : ['unpaid', 'saved', 'paid']}
              onChange={(target) => setInstStatus(inst, period, target)}
            />
          )}

          <button onClick={onToggleOpen} className="flex-1 min-w-0 text-left">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-sm truncate">{inst.name}</span>
              <OwnerChip ownership={own} />
              {involved.ids.length > 0 && <PersonAvatars {...avatarProps} />}
              {hasSplit && <Users className="w-3 h-3 text-muted-foreground shrink-0" />}
              {biweekly && (
                <Badge variant="warning" className="text-[10px]">
                  biweekly{period != null ? ` · ${period === 1 ? '1–15' : '16+'}` : ''}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-xs text-muted-foreground truncate tabular-nums">
                {inst.terms_paid}/{inst.total_terms} terms · {formatCurrency(remaining)} left
              </p>
              <AwaitingChip amount={awaiting} />
            </div>
          </button>

          <div className="text-right shrink-0 tabular-nums">
            <span className="text-sm font-semibold block">{formatCurrency(deductions.length ? remainingTerm : inst.installment_amount)}</span>
            {deductions.length > 0
              ? <span className="text-[10px] text-muted-foreground line-through">{formatCurrency(inst.installment_amount)}</span>
              : <span className="text-[10px] text-muted-foreground">/term</span>}
          </div>

          <button onClick={onToggleOpen} className="shrink-0 text-muted-foreground hover:text-foreground">
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        <ProgressBar value={inst.terms_paid} max={inst.total_terms} className="mt-2" />
      </div>

      {open && (
        <div className="border-t border-border px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>Total <span className="text-foreground font-medium tabular-nums">{formatCurrency(totalAmount)}</span></span>
            {inst.loaned_amount != null && (
              <span>Loaned <span className="text-foreground font-medium tabular-nums">{formatCurrency(inst.loaned_amount)}</span></span>
            )}
            {shownDueDay && (
              <span>due {period == null && biweekly ? String(shownDueDay) : `${shownDueDay}${ordinal(shownDueDay)}`}</span>
            )}
            <Badge variant={completed || paid ? 'success' : 'warning'} className="text-[10px]">{statusLabel}</Badge>
            {inst.payment_method && <PaymentMethodBadge value={inst.payment_method} />}
            {payee && <span>Payable to <span className="font-medium text-foreground">{payee.nickname || payee.name}</span></span>}
          </div>
          {inst.notes && <p className="text-xs text-muted-foreground">{inst.notes}</p>}
          {!completed && (
            <DeductionsPanel
              itemType="installment"
              itemId={inst.id}
              amount={inst.installment_amount}
              participants={parts}
              people={people}
              month={month}
              year={year}
              period={period}
              deductions={deductions}
            />
          )}
          <SplitTracker
            entry={inst}
            period={period}
            amount={inst.installment_amount}
            people={people}
            month={month}
            year={year}
            deductions={deductions}
            onToggle={(personId, _p, settled) => settleMutation.mutate({ id: inst.id, personId, period, settled })}
          />
          <div className="flex justify-end gap-1.5 pt-0.5">
            <button onClick={e => openEdit(e, inst)} className="flex items-center gap-1 text-xs px-2 py-1 text-muted-foreground hover:text-foreground rounded hover:bg-accent"><Pencil className="w-3.5 h-3.5" />Edit</button>
            <button onClick={() => onConfirmDelete(inst)} className="flex items-center gap-1 text-xs px-2 py-1 text-muted-foreground hover:text-destructive rounded hover:bg-accent"><Trash2 className="w-3.5 h-3.5" />Delete</button>
          </div>
        </div>
      )}
    </Card>
  )
}

export default function Installments() {
  const qc = useQueryClient()
  const { month: M, year: Y } = usePeriod()
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(() => makeEmptyForm(M, Y))
  const [openIds, setOpenIds] = useState({})
  const toggleOpen = (id) => setOpenIds(o => ({ ...o, [id]: !o[id] }))
  const [confirmDelete, setConfirmDelete] = useState(null)

  const { data: installments = [], isLoading } = useQuery({
    queryKey: ['installments'],
    queryFn: () => getInstallments().then(r => r.data),
  })
  const { data: people = [] } = useQuery({
    queryKey: ['people'],
    queryFn: () => getPeople().then(r => r.data),
  })

  const allDeductions = useDeductions(M, Y)
  const allSaved = useSavedMarks(M, Y)

  // One installment can show as two cards (one per due day) when it's
  // biweekly — both read/write the same shared terms_paid, just distinguished
  // by `period` (1/2 for biweekly, null for a plain monthly card).
  const isPaid = (inst, period) =>
    inst.payments?.some(p => p.month === M && p.year === Y && (p.period ?? null) === (period ?? null))

  const sortPaidLast = (rows) => [...rows].sort((a, b) => Number(isPaid(a.inst, a.period)) - Number(isPaid(b.inst, b.period)))

  // Payment status dropdown (see Bills): UNPAID / PAID (settled) / COVERED
  // (paid by me, others' shares still owed back) when there's a split, or
  // SAVED (money set aside, not yet actually paid) when there isn't — there's
  // no one else to be "covered" for. Selecting a target state directly
  // computes the diff from wherever the item currently is.
  const othersOf = (inst) => (inst.participants || []).filter(p => p !== ME_ID)
  const unsettledOthers = (inst, period) => {
    const done = settledPersonIds(inst, M, Y, period)
    return othersOf(inst).filter(pid => !done.has(pid))
  }
  const instStatus = (inst, period) => {
    const hasOthers = othersOf(inst).length > 0
    if (!isPaid(inst, period)) {
      return !hasOthers && isSaved(allSaved, 'installment', inst.id, period) ? 'saved' : 'unpaid'
    }
    return hasOthers && unsettledOthers(inst, period).length ? 'covered' : 'paid'
  }
  const setInstStatus = (inst, period, target) => {
    const wasPaid = isPaid(inst, period)
    const hasOthers = othersOf(inst).length > 0
    const currentlySaved = !hasOthers && isSaved(allSaved, 'installment', inst.id, period)
    if (target === 'unpaid') {
      if (wasPaid) unpayMutation.mutate({ id: inst.id, period })
      if (currentlySaved) unmarkSavedMutation.mutate({ itemId: inst.id, period })
      return
    }
    if (target === 'saved') {
      if (!wasPaid && !currentlySaved) markSavedMutation.mutate({ itemId: inst.id, period })
      return
    }
    if (!wasPaid) payMutation.mutate({ id: inst.id, period })
    if (currentlySaved) unmarkSavedMutation.mutate({ itemId: inst.id, period })
    if (target === 'paid') {
      unsettledOthers(inst, period).forEach(pid =>
        settleMutation.mutate({ id: inst.id, personId: pid, period, settled: false }))
    } else {
      const done = settledPersonIds(inst, M, Y, period)
      othersOf(inst).filter(pid => done.has(pid)).forEach(pid =>
        settleMutation.mutate({ id: inst.id, personId: pid, period, settled: true }))
    }
  }

  const sectionOf = (dueDay) => dueDay ? getBillingPeriod(parseInt(String(dueDay).trim())) : 1
  // A biweekly installment is one record but shows as two cards, one per due
  // day, each reading/writing that day's own `period` on the shared record.
  const cardRows = (list) => list.flatMap(inst => {
    if (inst.frequency === 'biweekly') {
      const [d1, d2] = String(inst.due_day || '').split(',').map(s => s.trim())
      return [
        { inst, period: 1, dueDay: d1 },
        { inst, period: 2, dueDay: d2 },
      ]
    }
    return [{ inst, period: null, dueDay: inst.due_day }]
  })
  // Mirrors backend active_installments(): don't show (or let it be paid) before its start month.
  const started = (i) => i.start_year * 100 + i.start_month <= Y * 100 + M
  const activeList = installments.filter(i => i.status === 'active' && started(i))
  const completed = installments.filter(i => i.status === 'completed')
  const activeRows = cardRows(activeList)
  const p1 = sortPaidLast(activeRows.filter(r => sectionOf(r.dueDay) === 1))
  const p2 = sortPaidLast(activeRows.filter(r => sectionOf(r.dueDay) === 2))

  const newInstRow = (data) => ({ id: tempId(), payments: [], settlements: [], participants: [], participant_amounts: {}, status: 'active', terms_paid: 0, ...data })

  const also = [['dashboard'], ['dashboard-trends'], ['calendar'], ['payoff-timeline']]

  const addMutation = useOptimistic(qc, ['installments'], {
    mutationFn: createInstallment,
    apply: (list, data) => [...list, newInstRow(data)],
    onSuccess: () => closeForm(),
    also,
  })
  const editMutation = useOptimistic(qc, ['installments'], {
    mutationFn: ({ id, data }) => updateInstallment(id, data),
    apply: (list, { id, data }) => list.map(i => (i.id === id ? { ...i, ...data } : i)),
    onSuccess: () => closeForm(),
    also,
  })
  const delMutation = useOptimistic(qc, ['installments'], {
    mutationFn: deleteInstallment,
    apply: (list, id) => list.filter(i => i.id !== id),
    also,
  })
  const payMutation = useOptimistic(qc, ['installments'], {
    mutationFn: ({ id, period = null }) => payInstallment(id, M, Y, period),
    apply: (list, { id, period = null }) => list.map(i => {
      if (i.id !== id) return i
      const terms_paid = (i.terms_paid || 0) + 1
      return {
        ...i,
        payments: [...(i.payments || []), { id: tempId(), installment_id: id, month: M, year: Y, period: period ?? null }],
        terms_paid,
        status: terms_paid >= i.total_terms ? 'completed' : i.status,
      }
    }),
    also,
  })
  const unpayMutation = useOptimistic(qc, ['installments'], {
    mutationFn: ({ id, period = null }) => unpayInstallment(id, M, Y, period),
    apply: (list, { id, period = null }) => list.map(i => {
      if (i.id !== id) return i
      const terms_paid = Math.max(0, (i.terms_paid || 0) - 1)
      return {
        ...i,
        payments: (i.payments || []).filter(p => !(p.month === M && p.year === Y && (p.period ?? null) === (period ?? null))),
        terms_paid,
        status: i.status === 'completed' && terms_paid < i.total_terms ? 'active' : i.status,
      }
    }),
    also,
  })
  const settleMutation = useOptimistic(qc, ['installments'], {
    mutationFn: ({ id, personId, period, settled }) =>
      settled
        ? unsettleInstallmentParticipant(id, personId, M, Y, period)
        : settleInstallmentParticipant(id, personId, M, Y, period),
    apply: (list, { id, personId, period, settled }) => list.map(i => (i.id === id ? {
      ...i,
      settlements: settled
        ? (i.settlements || []).filter(s => !(s.person_id === personId && s.month === M && s.year === Y && (s.period ?? null) === (period ?? null)))
        : [...(i.settlements || []), { id: tempId(), installment_id: id, person_id: personId, month: M, year: Y, period: period ?? null }],
    } : i)),
    also,
  })

  const savedKey = ['saved-marks', M, Y]
  const markSavedMutation = useOptimistic(qc, savedKey, {
    mutationFn: ({ itemId, period }) => markSaved('installment', itemId, M, Y, period),
    apply: (list, { itemId, period }) =>
      [...(list || []), { item_type: 'installment', item_id: itemId, month: M, year: Y, period: period ?? null }],
  })
  const unmarkSavedMutation = useOptimistic(qc, savedKey, {
    mutationFn: ({ itemId, period }) => unmarkSaved('installment', itemId, M, Y, period),
    apply: (list, { itemId, period }) =>
      (list || []).filter(m => !(m.item_type === 'installment' && m.item_id === itemId && (m.period ?? null) === (period ?? null))),
  })

  const openEdit = (e, inst) => {
    e.stopPropagation()
    const [d1, d2] = (inst.due_day ? String(inst.due_day).split(',') : []).map(s => s.trim())
    setForm({
      name: inst.name,
      loaned_amount: inst.loaned_amount != null ? String(inst.loaned_amount) : '',
      installment_amount: String(inst.installment_amount),
      total_terms: String(inst.total_terms),
      terms_paid: String(inst.terms_paid),
      start_month: inst.start_month,
      start_year: inst.start_year,
      due_day: inst.due_day ? String(inst.due_day) : '',
      due_day_1: inst.frequency === 'biweekly' ? (d1 || '') : '',
      due_day_2: inst.frequency === 'biweekly' ? (d2 || '') : '',
      frequency: inst.frequency || 'monthly',
      participants: inst.participants?.length ? inst.participants : [ME_ID],
      participant_amounts: inst.participant_amounts || {},
      payment_method: inst.payment_method || '',
      payable_to: inst.payable_to ?? null,
      notes: inst.notes || '',
    })
    setEditingId(inst.id)
    setShowForm(true)
  }

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(makeEmptyForm(M, Y)) }

  const handleSubmit = (e) => {
    e.preventDefault()
    const { due_day_1, due_day_2, ...rest } = form
    const base = {
      ...rest,
      loaned_amount: form.loaned_amount !== '' ? parseFloat(form.loaned_amount) : null,
      installment_amount: parseFloat(form.installment_amount),
      total_terms: parseInt(form.total_terms),
      terms_paid: parseInt(form.terms_paid) || 0,
    }
    if (editingId) {
      const due_day = form.frequency === 'biweekly' ? `${due_day_1}, ${due_day_2}` : (form.due_day || null)
      editMutation.mutate({ id: editingId, data: { ...base, due_day } })
      return
    }
    // Biweekly is one record paid twice a month — shown as two cards, one per
    // due day, sharing total_terms/terms_paid (see cardRows).
    if (form.frequency === 'biweekly') {
      addMutation.mutate({ ...base, frequency: 'biweekly', due_day: `${due_day_1}, ${due_day_2}` })
      return
    }
    addMutation.mutate({ ...base, frequency: 'monthly', due_day: form.due_day || null })
  }

  const rowAmount = (row) => remainingAmount(row.inst.installment_amount,
    deductionsFor(allDeductions, 'installment', row.inst.id).filter(d => (d.period ?? null) === (row.period ?? null)))
  const paidThisMonth = activeRows.filter(r => isPaid(r.inst, r.period)).reduce((s, r) => s + rowAmount(r), 0)
  const unpaidThisMonth = activeRows.filter(r => !isPaid(r.inst, r.period)).reduce((s, r) => s + rowAmount(r), 0)

  const cardSharedProps = {
    month: M, year: Y, people, allDeductions, isPaid, othersOf, instStatus, setInstStatus, settleMutation, openEdit,
    onConfirmDelete: setConfirmDelete,
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Installments"
        help="Things paid off over fixed terms (loans, gadgets). Track progress and per-term payments by period."
      >
        <Link to="/dashboard?tab=payoff">
          <Button variant="outline" size="sm">
            <TrendingDown className="w-4 h-4 mr-1.5" />Payoff Timeline
          </Button>
        </Link>
        <Button onClick={() => { setShowForm(true); setEditingId(null); setForm(makeEmptyForm(M, Y)) }}>
          <Plus className="w-4 h-4 mr-1.5" />Add
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Card className="overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-rose-500/70 to-rose-400/20" />
          <CardContent className="pt-3.5 pb-4 min-w-0">
            <p className="text-xs font-semibold text-muted-foreground truncate">Unpaid this month</p>
            <p className="text-xl sm:text-2xl font-extrabold text-rose-500 tabular-nums break-words leading-tight mt-1">{formatCurrency(unpaidThisMonth)}</p>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-500/70 to-emerald-400/20" />
          <CardContent className="pt-3.5 pb-4 min-w-0">
            <p className="text-xs font-semibold text-muted-foreground truncate">Paid this month</p>
            <p className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums break-words leading-tight mt-1">{formatCurrency(paidThisMonth)}</p>
          </CardContent>
        </Card>
      </div>

      {isLoading && <Card><CardContent className="py-2"><SkeletonList rows={4} /></CardContent></Card>}
      {!isLoading && activeRows.length === 0 && completed.length === 0 && (
        <p className="text-sm text-muted-foreground">No active installments for this month.</p>
      )}

      {/* Period 1 */}
      {p1.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">1st – 15th</h2>
          {p1.map(r => <InstallmentCard key={`${r.inst.id}-${r.period ?? 'm'}`} inst={r.inst} period={r.period} dueDay={r.dueDay}
            open={!!openIds[`${r.inst.id}-${r.period ?? 'm'}`]} onToggleOpen={() => toggleOpen(`${r.inst.id}-${r.period ?? 'm'}`)} {...cardSharedProps} />)}
        </div>
      )}

      {/* Period 2 */}
      {p2.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">16th – end of month</h2>
          {p2.map(r => <InstallmentCard key={`${r.inst.id}-${r.period ?? 'm'}`} inst={r.inst} period={r.period} dueDay={r.dueDay}
            open={!!openIds[`${r.inst.id}-${r.period ?? 'm'}`]} onToggleOpen={() => toggleOpen(`${r.inst.id}-${r.period ?? 'm'}`)} {...cardSharedProps} />)}
        </div>
      )}

      {/* Completed */}
      {completed.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Completed</h2>
          {completed.map(i => <InstallmentCard key={i.id} inst={i} open={!!openIds[i.id]} onToggleOpen={() => toggleOpen(i.id)} {...cardSharedProps} />)}
        </div>
      )}

      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit Installment' : 'Add Installment'} className="sm:max-w-lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" form="installment-form" disabled={addMutation.isPending || editMutation.isPending}>
              {editingId ? 'Save changes' : 'Add'}
            </Button>
          </div>
        }
      >
        <form id="installment-form" onSubmit={handleSubmit} className="space-y-4 pb-1">

          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Loaned Amount <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <Input type="number" step="0.01" min="0" value={form.loaned_amount} onChange={e => setForm(f => ({ ...f, loaned_amount: e.target.value }))} placeholder="e.g. 50000" />
            </div>
            <div className="space-y-1.5">
              <Label>Amount per Term</Label>
              <Input type="number" step="0.01" value={form.installment_amount} onChange={e => setForm(f => ({ ...f, installment_amount: e.target.value }))} required />
            </div>
          </div>

          {form.installment_amount && form.total_terms && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-muted text-sm">
              <span className="text-muted-foreground">Total Amount</span>
              <span className="font-semibold text-foreground ml-auto">
                {formatCurrency(parseFloat(form.installment_amount || 0) * parseInt(form.total_terms || 0))}
              </span>
              <span className="text-xs text-muted-foreground">
                ({form.total_terms} × {formatCurrency(form.installment_amount)})
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Frequency</Label>
            <Select value={form.frequency} onChange={e => setForm(f => ({ ...f, frequency: e.target.value }))} disabled={!!editingId}>
              <option value="monthly">Monthly (once/month)</option>
              <option value="biweekly">Biweekly (one loan, two due days)</option>
            </Select>
            {form.frequency === 'biweekly' && !editingId && (
              <p className="text-xs text-muted-foreground">Shows as two cards, one per due day, but they're the same loan — Total Terms is the combined count across both.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Total Terms</Label>
              <Input type="number" min="1" value={form.total_terms} onChange={e => setForm(f => ({ ...f, total_terms: e.target.value }))} required />
            </div>
            <div className="space-y-1.5">
              <Label>Terms Already Paid</Label>
              <Input type="number" min="0" value={form.terms_paid} onChange={e => setForm(f => ({ ...f, terms_paid: e.target.value }))} />
            </div>
          </div>

          {/* Due day(s) */}
          {form.frequency === 'biweekly' ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>First due day <span className="text-muted-foreground text-xs">(1–15)</span></Label>
                <Input type="number" min="1" max="15" value={form.due_day_1} onChange={e => setForm(f => ({ ...f, due_day_1: e.target.value }))} placeholder="e.g. 5" required />
              </div>
              <div className="space-y-1.5">
                <Label>Second due day <span className="text-muted-foreground text-xs">(16–31)</span></Label>
                <Input type="number" min="16" max="31" value={form.due_day_2} onChange={e => setForm(f => ({ ...f, due_day_2: e.target.value }))} placeholder="e.g. 20" required />
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label>Due Day (1–31)</Label>
              <Input type="number" min="1" max="31" value={form.due_day} onChange={e => setForm(f => ({ ...f, due_day: e.target.value }))} placeholder="e.g. 10" />
              {form.due_day && (
                <div className="flex items-center gap-2 text-sm mt-1">
                  <PeriodBadge due_day={form.due_day} />
                  <span className="text-muted-foreground">
                    — shows in {getBillingPeriod(parseInt(form.due_day)) === 1 ? '1st–15th' : '16th–end'} view
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Participants & Split</Label>
            <ParticipantsEditor
              participants={form.participants}
              participantAmounts={form.participant_amounts}
              onParticipantsChange={v => setForm(f => ({ ...f, participants: v }))}
              onAmountsChange={v => setForm(f => ({ ...f, participant_amounts: v }))}
              people={people}
              totalAmount={form.installment_amount}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Payment Method</Label>
            <PaymentMethodSelect value={form.payment_method} onChange={v => setForm(f => ({ ...f, payment_method: v }))} />
          </div>

          <div className="space-y-1.5">
            <Label>Payable To <span className="text-muted-foreground text-xs">(who you pay each term — defaults to Me)</span></Label>
            <PersonSelect value={form.payable_to} onChange={v => setForm(f => ({ ...f, payable_to: v }))} people={people} includeMe />
          </div>

          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} />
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
