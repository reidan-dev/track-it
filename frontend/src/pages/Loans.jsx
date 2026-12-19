import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getLoans, createLoan, updateLoan, deleteLoan, addLoanPayment, settleLoan } from '@/api/loans'
import { getPeople } from '@/api/people'
import { Card, CardContent } from '@/components/shared/Card'
import { Button } from '@/components/shared/Button'
import { Input, Label, Select, Textarea } from '@/components/shared/Input'
import { Badge } from '@/components/shared/Badge'
import { Modal } from '@/components/shared/Modal'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageHeader } from '@/components/shared/PageHeader'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { formatCurrency, todayISO } from '@/lib/utils'
import { Plus, Trash2, Pencil, TrendingDown } from 'lucide-react'
import { useOptimistic, tempId } from '@/lib/optimistic'
import { SkeletonList } from '@/components/shared/Loading'
import { PersonAvatars } from '@/components/shared/PersonAvatars'

const makeEmptyForm = () => ({
  person_id: '', direction: 'borrowed', principal: '', interest_rate: '',
  total_terms: '', start_date: todayISO(), notes: '',
})

const LOAN_TABS = [
  { value: 'borrowed', label: 'I Borrowed' },
  { value: 'lent', label: 'I Lent' },
]

export default function Loans() {
  const qc = useQueryClient()
  const [tab, setTab] = useState('borrowed')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [showPay, setShowPay] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [confirmSettle, setConfirmSettle] = useState(null)
  const [form, setForm] = useState(makeEmptyForm)
  const [payAmount, setPayAmount] = useState('')
  const [payNote, setPayNote] = useState('')

  const { data: loans = [], isLoading } = useQuery({ queryKey: ['loans'], queryFn: () => getLoans().then(r => r.data) })
  const { data: people = [] } = useQuery({ queryKey: ['people'], queryFn: () => getPeople().then(r => r.data) })

  const filtered = loans.filter(l => l.direction === tab)
  const activeFiltered = filtered.filter(l => l.status === 'active')
  const settledFiltered = filtered.filter(l => l.status === 'settled')

  const also = [['dashboard'], ['dashboard-trends'], ['calendar'], ['payoff-timeline']]

  const addMutation = useOptimistic(qc, ['loans'], {
    mutationFn: createLoan,
    apply: (loans, data) => [...loans, { id: tempId(), payments: [], terms_paid: 0, status: 'active', ...data }],
    onSuccess: () => closeForm(),
    also,
  })
  const editMutation = useOptimistic(qc, ['loans'], {
    mutationFn: ({ id, data }) => updateLoan(id, data),
    apply: (loans, { id, data }) => loans.map(l => (l.id === id ? { ...l, ...data } : l)),
    onSuccess: () => closeForm(),
    also,
  })
  const delMutation = useOptimistic(qc, ['loans'], {
    mutationFn: deleteLoan,
    apply: (loans, id) => loans.filter(l => l.id !== id),
    also,
  })
  const payMutation = useOptimistic(qc, ['loans'], {
    mutationFn: ({ id, amount, note }) => addLoanPayment(id, { amount: parseFloat(amount), note }),
    apply: (loans, { id, amount, note }) => loans.map(l => (l.id === id ? {
      ...l,
      payments: [...(l.payments || []), { id: tempId(), loan_id: id, amount: parseFloat(amount), note }],
      terms_paid: (l.terms_paid || 0) + 1,
    } : l)),
    onSuccess: () => setShowPay(null),
    also,
  })
  const settleMutation = useOptimistic(qc, ['loans'], {
    mutationFn: (id) => settleLoan(id),
    apply: (loans, id) => loans.map(l => (l.id === id ? { ...l, status: 'settled' } : l)),
    also,
  })

  const openEdit = (e, loan) => {
    e.stopPropagation()
    setForm({
      person_id: String(loan.person_id),
      direction: loan.direction,
      principal: String(loan.principal),
      interest_rate: loan.interest_rate ? String(loan.interest_rate) : '',
      total_terms: loan.total_terms ? String(loan.total_terms) : '',
      start_date: loan.start_date,
      notes: loan.notes || '',
    })
    setEditingId(loan.id)
    setShowForm(true)
  }

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(makeEmptyForm()) }

  const handleSubmit = (e) => {
    e.preventDefault()
    const payload = {
      ...form,
      person_id: parseInt(form.person_id),
      principal: parseFloat(form.principal),
      interest_rate: form.interest_rate ? parseFloat(form.interest_rate) : null,
      total_terms: form.total_terms ? parseInt(form.total_terms) : null,
    }
    if (editingId) editMutation.mutate({ id: editingId, data: payload })
    else addMutation.mutate(payload)
  }

  const getPerson = (id) => people.find(p => p.id === id)

  const remaining = (loan) => {
    const paid = loan.payments?.reduce((s, p) => s + parseFloat(p.amount), 0) || 0
    return Math.max(0, parseFloat(loan.principal) - paid)
  }

  const totalOwed = activeFiltered.reduce((s, l) => s + remaining(l), 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loans"
        help="Money you've borrowed or lent. Record payments and settle once fully paid."
      >
        <Link to="/dashboard?tab=payoff">
          <Button variant="outline" size="sm">
            <TrendingDown className="w-4 h-4 mr-1.5" />Payoff Timeline
          </Button>
        </Link>
        <Button onClick={() => { setShowForm(true); setEditingId(null); setForm(makeEmptyForm()) }}>
          <Plus className="w-4 h-4 mr-1.5" />Add Loan
        </Button>
      </PageHeader>

      <SegmentedControl options={LOAN_TABS} value={tab} onChange={setTab} />

      <Card className="overflow-hidden">
        <div className={tab === 'borrowed' ? 'h-1 w-full bg-gradient-to-r from-rose-500/70 to-amber-400/20' : 'h-1 w-full bg-gradient-to-r from-emerald-500/70 to-indigo-400/20'} />
        <CardContent className="py-4">
          <p className="text-xs font-semibold text-muted-foreground">Active {tab === 'borrowed' ? 'owed by me' : 'owed to me'}</p>
          <p className="text-2xl sm:text-3xl font-extrabold tabular-nums mt-1 tracking-tight">{formatCurrency(totalOwed)}</p>
        </CardContent>
      </Card>

      {isLoading && <Card><CardContent className="py-2"><SkeletonList rows={3} /></CardContent></Card>}
      {!isLoading && activeFiltered.length === 0 && settledFiltered.length === 0 && (
        <p className="text-sm text-muted-foreground">No loans {tab === 'borrowed' ? 'borrowed' : 'lent'} yet.</p>
      )}

      <div className="space-y-2.5">
        {activeFiltered.map(loan => {
          const person = getPerson(loan.person_id)
          const rem = remaining(loan)
          return (
            <Card key={loan.id}>
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                <div className="flex-1 min-w-[180px]">
                  <p className="font-medium text-sm flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{person?.nickname || person?.name || 'Unknown'}</span>
                    {loan.person_id != null && (
                      <PersonAvatars
                        ids={[loan.person_id]}
                        people={people}
                        roles={{ [loan.person_id]: loan.direction === 'borrowed' ? 'you borrowed' : 'you lent' }}
                        title="Loan with"
                      />
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground truncate mt-0.5 tabular-nums">
                    <span className="text-foreground font-semibold">{formatCurrency(rem)}</span> left of {formatCurrency(loan.principal)}
                    {loan.total_terms ? ` · ${loan.terms_paid}/${loan.total_terms} terms` : ''}
                    {loan.notes ? ` · ${loan.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => { setShowPay(loan.id); setPayAmount(''); setPayNote('') }}>Pay</Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirmSettle(loan)}>Settle</Button>
                  <button onClick={e => openEdit(e, loan)} aria-label="Edit loan" className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => setConfirmDelete(loan)} aria-label="Delete loan" className="p-1.5 text-muted-foreground hover:text-destructive rounded-md hover:bg-accent">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      {settledFiltered.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Settled</h2>
          {settledFiltered.map(loan => (
            <Card key={loan.id} className="opacity-65">
              <CardContent className="py-3 flex justify-between items-center text-sm gap-2">
                <span className="truncate">{getPerson(loan.person_id)?.nickname || getPerson(loan.person_id)?.name} — <span className="tabular-nums">{formatCurrency(loan.principal)}</span></span>
                <Badge variant="success">Settled</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit modal */}
      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit Loan' : 'Add Loan'}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" form="loan-form" disabled={addMutation.isPending || editMutation.isPending}>
              {editingId ? 'Save changes' : 'Add'}
            </Button>
          </div>
        }
      >
        <form id="loan-form" onSubmit={handleSubmit} className="space-y-4 pb-1">
          <div className="space-y-1.5">
            <Label>Person</Label>
            <Select value={form.person_id} onChange={e => setForm(f => ({ ...f, person_id: e.target.value }))} required>
              <option value="">Select…</option>
              {people.map(p => <option key={p.id} value={p.id}>{p.nickname || p.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Direction</Label>
            <Select value={form.direction} onChange={e => setForm(f => ({ ...f, direction: e.target.value }))}>
              <option value="borrowed">I Borrowed</option>
              <option value="lent">I Lent</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Principal</Label><Input type="number" step="0.01" min="0" value={form.principal} onChange={e => setForm(f => ({ ...f, principal: e.target.value }))} required /></div>
            <div className="space-y-1.5"><Label>Terms (optional)</Label><Input type="number" min="1" value={form.total_terms} onChange={e => setForm(f => ({ ...f, total_terms: e.target.value }))} /></div>
          </div>
          <div className="space-y-1.5"><Label>Start Date</Label><Input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} required /></div>
          <div className="space-y-1.5"><Label>Notes</Label><Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} /></div>
        </form>
      </Modal>

      {/* Pay modal */}
      <Modal open={!!showPay} onClose={() => setShowPay(null)} title="Record Payment"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowPay(null)}>Cancel</Button>
            <Button onClick={() => payMutation.mutate({ id: showPay, amount: payAmount, note: payNote })} disabled={payMutation.isPending || !payAmount || parseFloat(payAmount) <= 0}>Save</Button>
          </div>
        }
      >
        <div className="space-y-4 pb-1">
          <div className="space-y-1.5"><Label>Amount</Label><Input type="number" step="0.01" min="0" value={payAmount} onChange={e => setPayAmount(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Note</Label><Input value={payNote} onChange={e => setPayNote(e.target.value)} /></div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSettle != null}
        title="Settle loan?"
        confirmLabel="Mark settled"
        message={`Mark this ${confirmSettle?.direction || ''} loan with ${getPerson(confirmSettle?.person_id)?.name || 'Unknown'} as fully settled?`}
        onCancel={() => setConfirmSettle(null)}
        onConfirm={() => { settleMutation.mutate(confirmSettle.id); setConfirmSettle(null) }}
      />

      <ConfirmDialog
        open={confirmDelete != null}
        message={`Delete this loan with ${getPerson(confirmDelete?.person_id)?.name || 'Unknown'}? This can't be undone.`}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { delMutation.mutate(confirmDelete.id); setConfirmDelete(null) }}
      />
    </div>
  )
}
