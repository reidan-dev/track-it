import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '@/components/shared/PageHeader'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { getExpenses, searchExpenses, createExpense, updateExpense, deleteExpense, settleExpenseParticipant, unsettleExpenseParticipant, getExpenseReceipt } from '@/api/expenses'
import { getExpenseTemplates, createExpenseTemplate, deleteExpenseTemplate, markTemplateUsed } from '@/api/expenseTemplates'
import { getPeople } from '@/api/people'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/shared/Card'
import { Button } from '@/components/shared/Button'
import { Input, Label, Select, Textarea } from '@/components/shared/Input'
import { Badge } from '@/components/shared/Badge'
import { Modal } from '@/components/shared/Modal'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { formatCurrency, EXPENSE_CATEGORIES, getBillingPeriod, todayISO, parseLocalDate, cn } from '@/lib/utils'
import { PaymentMethodSelect, PaymentMethodBadge } from '@/components/shared/PaymentMethodSelect'
import { ParticipantsEditor, ME_ID } from '@/components/shared/ParticipantsEditor'
import { PersonSelect, personName } from '@/components/shared/PersonSelect'
import { SplitTracker } from '@/components/shared/SplitTracker'
import { ReceiptCapture } from '@/components/shared/ReceiptCapture'
import { SwipeableRow } from '@/components/shared/SwipeableRow'
import { PullToRefresh } from '@/components/shared/PullToRefresh'
import { SkeletonList } from '@/components/shared/Loading'
import { PersonAvatars } from '@/components/shared/PersonAvatars'
import { involvedPeople } from '@/lib/involved'
import { ownershipOf, awaitingAmount } from '@/lib/ownership'
import { OwnershipStripe, OwnerChip, AwaitingChip, StatusSelect } from '@/components/shared/OwnershipBadges'
import { settledPersonIds, isSplit, allSettledAfterToggle } from '@/lib/settlement'
import { useDeductions, deductionsFor, remainingAmount } from '@/lib/deductions'
import { useSavedMarks, isSaved } from '@/lib/savedMarks'
import { markSaved, unmarkSaved } from '@/api/savedMarks'
import { DeductionsPanel } from '@/components/shared/DeductionsPanel'
import { CategoryIcon } from '@/components/shared/CategoryIcon'
import { Plus, Trash2, Pencil, Users, Paperclip, CalendarClock, Search, X, Zap, BookmarkPlus } from 'lucide-react'
import { useOptimistic, tempId } from '@/lib/optimistic'
import { usePeriod } from '@/contexts/PeriodContext'

const makeEmptyForm = () => ({
  name: '', amount: '', category: 'Food', date: todayISO(), note: '',
  payment_method: '', participants: [ME_ID], participant_amounts: {}, receipt_image: null,
  paid_by: null, payable_to: null, due_date: '',
})

const EMPTY_TEMPLATE = { name: '', amount: '', category: 'Food', payment_method: '', note: '' }

function shareOf(amount, participants, participantAmounts, pid) {
  if (!amount) return 0
  const custom = participantAmounts?.[String(pid)]
  if (custom != null && custom !== '') return parseFloat(custom)
  return parseFloat(amount) / (participants?.length || 1)
}

const creditorOf = (e) => e.payable_to ?? (e.paid_by && e.paid_by !== ME_ID ? e.paid_by : null)

const involvedFor = (e) => involvedPeople(e, {
  share: (pid) => formatCurrency(shareOf(e.amount, e.participants || [], e.participant_amounts, pid)),
  payableLabel: 'you owe',
})

export default function Expenses() {
  const qc = useQueryClient()
  const { month, year } = usePeriod()
  const [period, setPeriod] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(makeEmptyForm)
  const [saveAsTemplate, setSaveAsTemplate] = useState(false)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [debounced, setDebounced] = useState('')
  const [showTplModal, setShowTplModal] = useState(false)
  const [tplForm, setTplForm] = useState(EMPTY_TEMPLATE)
  const [presetToast, setPresetToast] = useState('')
  const receiptTouchedRef = useRef(false)
  const receiptReqIdRef = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])
  const searching = debounced.length > 0

  const expensesKey = ['expenses', month, year, period]

  const { data: monthExpenses = [], refetch, isLoading, isFetching } = useQuery({
    queryKey: expensesKey,
    queryFn: () => getExpenses({ month, year, ...(period ? { period } : {}) }).then(r => r.data),
    placeholderData: keepPreviousData,
  })
  const { data: searchResults = [], isLoading: searchLoading } = useQuery({
    queryKey: ['expenses-search', debounced],
    queryFn: () => searchExpenses({ q: debounced }).then(r => r.data),
    enabled: searching,
  })
  const { data: templates = [] } = useQuery({
    queryKey: ['expense-templates'],
    queryFn: () => getExpenseTemplates().then(r => r.data),
  })
  const expenses = searching ? searchResults : monthExpenses
  const { data: people = [] } = useQuery({ queryKey: ['people'], queryFn: () => getPeople().then(r => r.data) })
  const allDeductions = useDeductions(month, year)
  const allSaved = useSavedMarks(month, year)

  const also = [
    ['dashboard'],
    ['dashboard-trends'],
    ['calendar'],
    ['payment-methods'],
    ...(searching ? [['expenses-search']] : []),
  ]

  const addMutation = useOptimistic(qc, expensesKey, {
    mutationFn: createExpense,
    apply: (list, data) => [{ id: tempId(), settlements: [], ...data, has_receipt: !!data.receipt_image }, ...list],
    onSuccess: () => closeForm(),
    also: [...also, ['expenses']],
  })
  const editMutation = useOptimistic(qc, expensesKey, {
    mutationFn: ({ id, data }) => updateExpense(id, data),
    apply: (list, { id, data }) => list.map(e => (e.id === id ? {
      ...e,
      ...data,
      has_receipt: 'receipt_image' in data ? !!data.receipt_image : e.has_receipt,
    } : e)),
    onSuccess: () => closeForm(),
    also: [...also, ['expenses']],
  })
  const delMutation = useOptimistic(qc, expensesKey, {
    mutationFn: deleteExpense,
    apply: (list, id) => list.filter(e => e.id !== id),
    also: [...also, ['expenses']],
  })
  const paidMutation = useOptimistic(qc, expensesKey, {
    mutationFn: ({ id, is_paid }) => updateExpense(id, { is_paid }),
    apply: (list, { id, is_paid }) => list.map(e => (e.id === id ? { ...e, is_paid } : e)),
    also,
  })
  const settleMutation = useOptimistic(qc, expensesKey, {
    mutationFn: ({ id, personId, period: prd, settled, m, y }) =>
      settled
        ? unsettleExpenseParticipant(id, personId, m, y, prd)
        : settleExpenseParticipant(id, personId, m, y, prd),
    apply: (list, { id, personId, period: prd, settled, m, y }) => list.map(e => (e.id === id ? {
      ...e,
      settlements: settled
        ? (e.settlements || []).filter(s => !(s.person_id === personId && s.month === m && s.year === y && (s.period ?? null) === (prd ?? null)))
        : [...(e.settlements || []), { id: tempId(), expense_id: id, person_id: personId, month: m, year: y, period: prd ?? null }],
    } : e)),
    also,
  })

  const createTplMutation = useMutation({
    mutationFn: createExpenseTemplate,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expense-templates'] })
      setShowTplModal(false)
      setTplForm(EMPTY_TEMPLATE)
    },
  })
  const deleteTplMutation = useMutation({
    mutationFn: deleteExpenseTemplate,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['expense-templates'] }),
  })

  const savedKey = ['saved-marks', month, year]
  const markSavedMutation = useOptimistic(qc, savedKey, {
    mutationFn: ({ itemId }) => markSaved('expense', itemId, month, year),
    apply: (list, { itemId }) => [...(list || []), { item_type: 'expense', item_id: itemId, month, year, period: null }],
  })
  const unmarkSavedMutation = useOptimistic(qc, savedKey, {
    mutationFn: ({ itemId }) => unmarkSaved('expense', itemId, month, year),
    apply: (list, { itemId }) => (list || []).filter(mark => !(mark.item_type === 'expense' && mark.item_id === itemId)),
  })

  const logFromTemplate = (tpl) => {
    const today = new Date()
    const iso = todayISO(today)
    const payload = {
      name: tpl.name,
      amount: parseFloat(tpl.amount),
      category: tpl.category,
      date: iso,
      note: tpl.note || '',
      payment_method: tpl.payment_method || '',
      participants: tpl.participants?.length ? tpl.participants : [ME_ID],
      participant_amounts: tpl.participant_amounts || {},
      receipt_image: null,
      paid_by: null,
      payable_to: null,
      due_date: null,
      period: getBillingPeriod(today.getDate()),
      month: today.getMonth() + 1,
      year: today.getFullYear(),
    }
    addMutation.mutate(payload)
    markTemplateUsed(tpl.id).then(() => qc.invalidateQueries({ queryKey: ['expense-templates'] })).catch(() => {})
    setPresetToast(`Logged "${tpl.name}" (${formatCurrency(tpl.amount)})`)
    setTimeout(() => setPresetToast(''), 2500)
  }

  const toggleShare = (e, personId) => {
    const wasSettled = settledPersonIds(e, e.month, e.year).has(personId)
    settleMutation.mutate({ id: e.id, personId, period: null, settled: wasSettled, m: e.month, y: e.year })
    if (!isSplit(e) || creditorOf(e)) return
    const allPaid = allSettledAfterToggle(e, e.month, e.year, null, personId, !wasSettled)
    if (allPaid && !e.is_paid) paidMutation.mutate({ id: e.id, is_paid: true })
    else if (!allPaid && e.is_paid) paidMutation.mutate({ id: e.id, is_paid: false })
  }

  const setExpStatus = (e, others, unsettledIds, creditor, target) => {
    if (creditor || others.length === 0) {
      const currentlySaved = isSaved(allSaved, 'expense', e.id)
      if (target === 'unpaid') {
        if (e.is_paid) paidMutation.mutate({ id: e.id, is_paid: false })
        if (currentlySaved) unmarkSavedMutation.mutate({ itemId: e.id })
        return
      }
      if (target === 'saved') {
        if (!e.is_paid && !currentlySaved) markSavedMutation.mutate({ itemId: e.id })
        return
      }
      paidMutation.mutate({ id: e.id, is_paid: true })
      if (currentlySaved) unmarkSavedMutation.mutate({ itemId: e.id })
      return
    }
    if (target === 'paid') {
      unsettledIds.forEach(pid => settleMutation.mutate({ id: e.id, personId: pid, period: null, settled: false, m: e.month, y: e.year }))
      if (!e.is_paid) paidMutation.mutate({ id: e.id, is_paid: true })
    } else {
      others.filter(pid => !unsettledIds.includes(pid)).forEach(pid =>
        settleMutation.mutate({ id: e.id, personId: pid, period: null, settled: true, m: e.month, y: e.year }))
      if (e.is_paid) paidMutation.mutate({ id: e.id, is_paid: false })
    }
  }

  const openEdit = (e) => {
    receiptTouchedRef.current = false
    const reqId = ++receiptReqIdRef.current
    setForm({
      name: e.name || '',
      amount: String(e.amount),
      category: e.category,
      date: e.date,
      note: e.note || '',
      payment_method: e.payment_method || '',
      participants: e.participants?.length ? e.participants : [ME_ID],
      participant_amounts: e.participant_amounts || {},
      receipt_image: null,
      paid_by: creditorOf(e),
      payable_to: null,
      due_date: e.due_date || '',
    })
    setSaveAsTemplate(false)
    setEditingId(e.id)
    setShowForm(true)
    if (e.has_receipt) {
      setReceiptLoading(true)
      getExpenseReceipt(e.id)
        .then(r => {
          if (receiptReqIdRef.current === reqId && !receiptTouchedRef.current) {
            setForm(f => ({ ...f, receipt_image: r.data.receipt_image }))
          }
        })
        .catch(() => {})
        .finally(() => {
          if (receiptReqIdRef.current === reqId) setReceiptLoading(false)
        })
    }
  }

  const closeForm = () => {
    receiptReqIdRef.current += 1
    receiptTouchedRef.current = false
    setShowForm(false)
    setEditingId(null)
    setSaveAsTemplate(false)
    setForm(makeEmptyForm())
    setReceiptLoading(false)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const d = parseLocalDate(form.date)
    const fronted = form.paid_by && form.paid_by !== ME_ID ? form.paid_by : null
    const { receipt_image, ...rest } = form
    const payload = {
      ...rest,
      amount: parseFloat(form.amount),
      paid_by: fronted,
      payable_to: fronted,
      due_date: fronted && form.due_date ? form.due_date : null,
      period: getBillingPeriod(d.getDate()),
      month: d.getMonth() + 1,
      year: d.getFullYear(),
      // Only include receipt_image on create or if user explicitly changed/removed it
      ...(!editingId || receiptTouchedRef.current ? { receipt_image } : {}),
    }
    if (editingId) {
      editMutation.mutate({ id: editingId, data: payload })
    } else {
      addMutation.mutate(payload)
      if (saveAsTemplate && (form.name.trim() || form.category)) {
        createTplMutation.mutate({
          name: form.name.trim() || form.category,
          amount: parseFloat(form.amount),
          category: form.category,
          payment_method: form.payment_method || null,
          note: form.note || null,
          participants: form.participants,
          participant_amounts: form.participant_amounts,
        })
      }
    }
  }

  const total = expenses.reduce((s, e) => s + parseFloat(e.amount), 0)

  return (
    <PullToRefresh onRefresh={refetch}>
      <div className="space-y-6">
        <PageHeader
          title="Expenses"
          help="Log spending by category and payment method. Add participants to split a cost, or save frequent expenses as 1-tap presets."
          subtitle={isFetching && !isLoading ? 'Updating…' : undefined}
        >
          <Button variant="outline" size="sm" onClick={() => setShowTplModal(true)}>
            <BookmarkPlus className="w-4 h-4 mr-1.5" />Presets
          </Button>
          <Button onClick={() => { setShowForm(true); setEditingId(null); setSaveAsTemplate(false); setForm(makeEmptyForm()) }}>
            <Plus className="w-4 h-4 mr-1.5" />Add Expense
          </Button>
        </PageHeader>

        {/* 1-Tap Expense Presets bar */}
        {templates.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <Zap className="w-3 h-3 text-amber-500" /> 1-Tap Presets
              </span>
              {presetToast && <span className="text-xs font-medium text-green-600 dark:text-green-400">{presetToast}</span>}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {templates.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => logFromTemplate(tpl)}
                  className="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-card hover:border-primary/60 hover:bg-primary/5 text-xs font-medium shadow-sm transition-colors active:scale-95"
                  title={`Log ${tpl.name} (${formatCurrency(tpl.amount)}) for today`}
                >
                  <span className="truncate max-w-[140px]">{tpl.name}</span>
                  <span className="text-muted-foreground tabular-nums">{formatCurrency(tpl.amount)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          <SegmentedControl
            options={[{ value: null, label: 'All' }, { value: 1, label: '1st–15th' }, { value: 2, label: '16th–end' }]}
            value={period}
            onChange={setPeriod}
          />
          <div className="relative flex-1 min-w-[180px] max-w-xs ml-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search all months…"
              className="w-full h-9 rounded-lg border border-input bg-card pl-8 pr-8 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            {search && (
              <button onClick={() => setSearch('')} aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">{searching ? `Results for “${debounced}” · all months` : 'Total'}</CardTitle>
              <span className="text-lg font-bold tabular-nums">{formatCurrency(total)}</span>
            </div>
          </CardHeader>
          <CardContent>
            {(searching ? searchLoading : isLoading)
              ? <SkeletonList rows={4} />
              : expenses.length === 0
              ? <p className="text-sm text-muted-foreground py-4 text-center">{searching ? 'No matches across any month.' : 'No expenses found.'}</p>
              : (
                <ul className="divide-y divide-border">
                  {expenses.map(e => {
                    const parts = e.participants || []
                    const hasSplit = parts.length > 1
                    const creditor = creditorOf(e)
                    const deductions = searching ? [] : deductionsFor(allDeductions, 'expense', e.id)
                    const involved = involvedFor(e)
                    const own = ownershipOf(e, people)
                    const others = parts.filter(p => p !== ME_ID)
                    const unsettledIds = others.filter(pid => !settledPersonIds(e, e.month, e.year).has(pid))
                    const noSplit = creditor || others.length === 0
                    const status = noSplit
                      ? (e.is_paid ? 'paid' : (!searching && isSaved(allSaved, 'expense', e.id) ? 'saved' : 'unpaid'))
                      : (unsettledIds.length ? 'covered' : 'paid')
                    const statusOptions = noSplit ? ['unpaid', 'saved', 'paid'] : ['covered', 'paid']
                    const awaiting = own?.tier === 'owner' || (creditor && !e.is_paid)
                      ? 0
                      : awaitingAmount(e, e.amount, e.month, e.year, [null], deductions)
                    const settledIds = [...settledPersonIds(e, e.month, e.year)]
                    const avatarProps = {
                      ids: involved.ids, people, roles: involved.roles, title: 'Involved',
                      ...(hasSplit ? { settleableIds: parts, settledIds, onToggleSettled: (pid) => toggleShare(e, pid) } : {}),
                    }
                    return (
                      <li key={e.id}>
                        <SwipeableRow actions={[
                          { icon: Pencil, label: 'Edit', onClick: () => openEdit(e), className: 'bg-blue-500' },
                          { icon: Trash2, label: 'Delete', onClick: () => setConfirmDelete(e), className: 'bg-destructive' },
                        ]}>
                          <div className="relative py-2.5 pl-2.5 text-sm">
                            <OwnershipStripe ownership={own} />
                            <div className="flex items-center justify-between gap-2.5">
                              <CategoryIcon category={e.category} size="md" className="hidden sm:inline-flex" />
                              <StatusSelect
                                className="shrink-0"
                                value={status}
                                options={statusOptions}
                                onChange={(target) => setExpStatus(e, others, unsettledIds, creditor, target)}
                                title={creditor ? `Repaid ${personName(people, creditor)}?` : undefined}
                              />
                              <div className="min-w-0 flex-1">
                                {e.name && (
                                  <p className="font-medium text-sm flex items-center gap-1.5 min-w-0">
                                    <span className={cn('truncate', e.is_paid && 'text-muted-foreground line-through')}>{e.name}</span>
                                    <OwnerChip ownership={own} />
                                    {involved.ids.length > 0 && <PersonAvatars {...avatarProps} />}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Badge variant="muted">{e.category}</Badge>
                                  <span className="text-xs text-muted-foreground">{e.date}</span>
                                  {!e.name && involved.ids.length > 0 && <PersonAvatars {...avatarProps} />}
                                  {hasSplit && <Users className="w-3 h-3 text-muted-foreground" />}
                                  {!e.name && <OwnerChip ownership={own} />}
                                  {e.has_receipt && <Paperclip className="w-3 h-3 text-muted-foreground" />}
                                  {e.payment_method && <PaymentMethodBadge value={e.payment_method} />}
                                  <AwaitingChip amount={awaiting} />
                                </div>
                                {creditor && (
                                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-xs">
                                    <CalendarClock className="w-3 h-3 shrink-0 text-muted-foreground" />
                                    <span className="text-muted-foreground">{personName(people, creditor)} fronted it</span>
                                    {e.is_paid
                                      ? <span className="text-green-600 dark:text-green-400 font-medium">· repaid</span>
                                      : <>
                                          <span className="text-red-500 font-medium">· you owe {formatCurrency(remainingAmount(e.amount, deductions))}</span>
                                          {e.due_date && <span className="text-muted-foreground">· by {e.due_date}</span>}
                                        </>}
                                  </div>
                                )}
                                {e.note && <p className="text-xs text-muted-foreground mt-0.5 truncate">{e.note}</p>}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className={cn('font-medium tabular-nums mr-0.5', e.is_paid && 'text-muted-foreground line-through')}>{formatCurrency(e.amount)}</span>
                                <button onClick={() => openEdit(e)} aria-label="Edit expense" className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => setConfirmDelete(e)} aria-label="Delete expense" className="p-1.5 text-muted-foreground hover:text-destructive rounded-md hover:bg-accent">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <SplitTracker
                              entry={e}
                              amount={e.amount}
                              people={people}
                              month={e.month}
                              year={e.year}
                              deductions={deductions}
                              onToggle={(personId) => toggleShare(e, personId)}
                            />
                            {!searching && (hasSplit || deductions.length > 0) && (
                              <div className="mt-2">
                                <DeductionsPanel
                                  itemType="expense"
                                  itemId={e.id}
                                  amount={e.amount}
                                  participants={parts}
                                  people={people}
                                  month={e.month}
                                  year={e.year}
                                  deductions={deductions}
                                />
                              </div>
                            )}
                          </div>
                        </SwipeableRow>
                      </li>
                    )
                  })}
                </ul>
              )}
          </CardContent>
        </Card>

        {/* Add / Edit Expense Modal */}
        <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit Expense' : 'Add Expense'} className="sm:max-w-lg"
          footer={
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
              <Button type="submit" form="expense-form" disabled={addMutation.isPending || editMutation.isPending}>
                {editingId ? 'Save changes' : 'Add'}
              </Button>
            </div>
          }
        >
          <form id="expense-form" onSubmit={handleSubmit} className="space-y-4 pb-1">
            <div className="space-y-1.5">
              <Label>Name <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Grocery run, Dinner out" />
            </div>
            <div className="space-y-1.5">
              <Label>Amount</Label>
              <Input type="number" step="0.01" min="0" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} required />
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                {EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Transaction date</Label>
              <Input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
            </div>
            <div className="space-y-1.5">
              <Label>Who paid?</Label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-muted">
                {[
                  { key: 'me', label: 'I paid' },
                  { key: 'other', label: 'Someone else' },
                ].map(opt => {
                  const active = (opt.key === 'me') === !form.paid_by
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, paid_by: opt.key === 'me' ? null : (f.paid_by || people[0]?.id || null), due_date: opt.key === 'me' ? '' : f.due_date }))}
                      className={cn('h-9 rounded-md text-sm font-medium transition-colors',
                        active ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground')}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {people.length === 0 && (
                <p className="text-xs text-muted-foreground">Add people under Settings → People to track who fronted an expense.</p>
              )}
              {form.paid_by ? (
                <div className="space-y-2 rounded-lg border border-border p-3 mt-1">
                  <div className="space-y-1.5">
                    <Label>Who fronted it? <span className="text-muted-foreground text-xs">(you'll owe them the full amount)</span></Label>
                    <PersonSelect value={form.paid_by} onChange={v => setForm(f => ({ ...f, paid_by: v }))} people={people} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Repay by <span className="text-muted-foreground text-xs">(optional)</span></Label>
                    <Input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
                  </div>
                </div>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label>Note (optional)</Label>
              <Textarea value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <PaymentMethodSelect value={form.payment_method} onChange={v => setForm(f => ({ ...f, payment_method: v }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Receipt <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <ReceiptCapture
                value={form.receipt_image}
                loading={receiptLoading}
                onChange={v => {
                  receiptTouchedRef.current = true
                  setForm(f => ({ ...f, receipt_image: v }))
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Participants & Split <span className="text-muted-foreground text-xs">(who shares this cost)</span></Label>
              <ParticipantsEditor
                participants={form.participants}
                participantAmounts={form.participant_amounts}
                onParticipantsChange={v => setForm(f => ({ ...f, participants: v }))}
                onAmountsChange={v => setForm(f => ({ ...f, participant_amounts: v }))}
                people={people}
                totalAmount={form.amount}
              />
            </div>
            {!editingId && (
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAsTemplate}
                  onChange={e => setSaveAsTemplate(e.target.checked)}
                  className="w-4 h-4 rounded border-border"
                />
                <span className="text-sm">Also save as a 1-tap preset</span>
              </label>
            )}
          </form>
        </Modal>

        {/* Manage 1-Tap Expense Presets Modal */}
        <Modal
          open={showTplModal}
          onClose={() => setShowTplModal(false)}
          title="1-Tap Expense Presets"
          className="sm:max-w-md"
        >
          <div className="space-y-4 pb-2">
            <p className="text-xs text-muted-foreground">
              Save frequent purchases (commute, coffee, lunch) so you can log them in one tap here or inside Quick Add.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!tplForm.name.trim() || !parseFloat(tplForm.amount)) return
                createTplMutation.mutate({
                  name: tplForm.name.trim(),
                  amount: parseFloat(tplForm.amount),
                  category: tplForm.category,
                  payment_method: tplForm.payment_method || null,
                  note: tplForm.note || null,
                })
              }}
              className="space-y-3 rounded-xl border border-border p-3 bg-muted/30"
            >
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Preset name (e.g. Coffee)"
                  value={tplForm.name}
                  onChange={e => setTplForm(f => ({ ...f, name: e.target.value }))}
                  required
                />
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Amount"
                  value={tplForm.amount}
                  onChange={e => setTplForm(f => ({ ...f, amount: e.target.value }))}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select value={tplForm.category} onChange={e => setTplForm(f => ({ ...f, category: e.target.value }))}>
                  {EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </Select>
                <PaymentMethodSelect value={tplForm.payment_method} onChange={v => setTplForm(f => ({ ...f, payment_method: v }))} />
              </div>
              <Button type="submit" size="sm" className="w-full" disabled={createTplMutation.isPending}>
                <Plus className="w-3.5 h-3.5 mr-1.5" />Save Preset
              </Button>
            </form>

            <div className="space-y-1.5">
              {templates.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-3">No presets yet.</p>
              ) : templates.map(tpl => (
                <div key={tpl.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{tpl.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {tpl.category}{tpl.payment_method ? ` · ${tpl.payment_method}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold tabular-nums">{formatCurrency(tpl.amount)}</span>
                    <button
                      type="button"
                      onClick={() => deleteTplMutation.mutate(tpl.id)}
                      aria-label="Delete preset"
                      className="p-1 text-muted-foreground hover:text-destructive rounded hover:bg-accent"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Modal>

        <ConfirmDialog
          open={confirmDelete != null}
          message={`Delete "${confirmDelete?.name || confirmDelete?.note || confirmDelete?.category}"? This can't be undone.`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { delMutation.mutate(confirmDelete.id); setConfirmDelete(null) }}
        />
      </div>
    </PullToRefresh>
  )
}
