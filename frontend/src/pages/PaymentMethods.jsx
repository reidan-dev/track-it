import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getPaymentMethods, createPaymentMethod, updatePaymentMethod, deletePaymentMethod } from '@/api/paymentMethods'
import { Card, CardContent } from '@/components/shared/Card'
import { Button } from '@/components/shared/Button'
import { Input, Label } from '@/components/shared/Input'
import { Modal } from '@/components/shared/Modal'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { cn, formatCurrency } from '@/lib/utils'
import { Plus, Trash2, Pencil, Star } from 'lucide-react'
import { LazyEmojiPicker } from '@/components/shared/LazyEmojiPicker'
import { HexColorPicker, HexColorInput } from 'react-colorful'
import { SkeletonList } from '@/components/shared/Loading'

const DEFAULT_COLORS = ['#6b7280','#ef4444','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#8b5cf6','#ec4899']

const EMPTY_FORM = { name: '', icon: '', color: '#6b7280', is_default: false, balance: '' }

function MethodIcon({ method, size = 'md' }) {
  const sizeClass = size === 'lg' ? 'w-10 h-10 text-xl' : 'w-8 h-8 text-sm'
  return (
    <div
      className={cn('rounded-lg flex items-center justify-center font-bold text-white shrink-0', sizeClass)}
      style={{ backgroundColor: method.color || '#6b7280' }}
    >
      {method.icon || method.name.charAt(0).toUpperCase()}
    </div>
  )
}

function EmojiPicker({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background hover:bg-accent text-sm">
        {value ? <span className="text-xl">{value}</span> : <span className="text-muted-foreground">Pick icon</span>}
      </button>
      {value && <button type="button" onClick={() => onChange('')} className="ml-2 text-xs text-muted-foreground hover:text-foreground">clear</button>}
      {open && (
        <div className="mt-2">
          <LazyEmojiPicker onEmojiSelect={e => { onChange(e.native); setOpen(false) }} previewPosition="none" skinTonePosition="none" theme="auto" />
        </div>
      )}
    </div>
  )
}

function ColorPicker({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  return (
    <div className="relative" ref={ref}>
      <div className="flex items-center gap-2 flex-wrap">
        {DEFAULT_COLORS.map(c => (
          <button key={c} type="button" onClick={() => onChange(c)}
            className={cn('w-6 h-6 rounded-full transition-transform hover:scale-110', value === c && 'ring-2 ring-offset-2 ring-foreground scale-110')}
            style={{ backgroundColor: c }} />
        ))}
        <button type="button" onClick={() => setOpen(o => !o)}
          className="flex items-center gap-1.5 px-2 py-1 rounded border border-input bg-background text-xs hover:bg-accent">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: value }} />
          Custom
        </button>
      </div>
      {open && (
        <div className="mt-2 bg-card border border-border rounded-lg shadow-md p-3 space-y-2 inline-block">
          <HexColorPicker color={value} onChange={onChange} style={{ width: '200px' }} />
          <HexColorInput color={value} onChange={onChange} prefixed
            className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-sm font-mono focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </div>
      )}
    </div>
  )
}

export default function PaymentMethods({ embedded = false }) {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [confirmDelete, setConfirmDelete] = useState(null)

  const { data: methods = [], isLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: () => getPaymentMethods().then(r => r.data),
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['payment-methods'] })
    qc.invalidateQueries({ queryKey: ['expenses'] })
    qc.invalidateQueries({ queryKey: ['bills'] })
    qc.invalidateQueries({ queryKey: ['installments'] })
  }
  const addMutation = useMutation({ mutationFn: createPaymentMethod, onSuccess: () => { invalidate(); closeForm() } })
  const editMutation = useMutation({ mutationFn: ({ id, data }) => updatePaymentMethod(id, data), onSuccess: () => { invalidate(); closeForm() } })
  const delMutation = useMutation({ mutationFn: deletePaymentMethod, onSuccess: invalidate })

  const openEdit = (m) => {
    setForm({ name: m.name, icon: m.icon || '', color: m.color || '#6b7280', is_default: m.is_default, balance: m.balance ?? '' })
    setEditingId(m.id)
    setShowForm(true)
  }

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM) }

  const handleSubmit = (e) => {
    e.preventDefault()
    const { balance, ...rest } = form
    const editing = editingId ? methods.find(m => m.id === editingId) : null
    const data = { ...rest }
    // Allow setting a balance, updating it, or clearing an existing balance back to null.
    if (balance === '') {
      if (editing?.balance != null) data.balance = null
    } else if (parseFloat(balance) !== (editing?.balance ?? null)) {
      data.balance = parseFloat(balance)
    }
    if (editingId) editMutation.mutate({ id: editingId, data })
    else addMutation.mutate(data)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          {!embedded && <h1 className="text-2xl font-bold">Payment Methods</h1>}
          <p className="text-sm text-muted-foreground mt-0.5">Your methods appear when adding bills, expenses, and installments.</p>
        </div>
        <Button onClick={() => { setShowForm(true); setEditingId(null); setForm(EMPTY_FORM) }}>
          <Plus className="w-4 h-4 mr-2" />Add Method
        </Button>
      </div>

      {isLoading && <Card><CardContent className="py-2"><SkeletonList rows={3} /></CardContent></Card>}
      {!isLoading && methods.length === 0 && (
        <p className="text-sm text-muted-foreground">No payment methods yet. Add one to use it across your entries.</p>
      )}

      <div className="space-y-2">
        {methods.map(m => (
          <Card key={m.id}>
            <CardContent className="py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <MethodIcon method={m} />
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-sm">{m.name}</p>
                    {m.is_default && (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-500">
                        <Star className="w-3 h-3 fill-current" />default
                      </span>
                    )}
                  </div>
                  {m.current_balance != null
                    ? <p className={cn('text-xs tabular-nums font-medium', m.current_balance < 0 ? 'text-red-500' : 'text-muted-foreground')}>
                        {formatCurrency(m.current_balance)} left
                        {m.spent_since_anchor > 0 && <span className="text-muted-foreground font-normal"> · {formatCurrency(m.spent_since_anchor)} spent since set</span>}
                      </p>
                    : <p className="text-xs text-muted-foreground">No balance set</p>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => openEdit(m)} className="p-1.5 text-muted-foreground hover:text-foreground rounded hover:bg-accent">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setConfirmDelete(m)} className="p-1.5 text-muted-foreground hover:text-destructive rounded hover:bg-accent">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit Payment Method' : 'Add Payment Method'} className="sm:max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" form="pm-form" disabled={addMutation.isPending || editMutation.isPending}>
              {editingId ? 'Save changes' : 'Add'}
            </Button>
          </div>
        }
      >
        <form id="pm-form" onSubmit={handleSubmit} className="space-y-4 pb-1">

          {/* Live preview */}
          <div className="flex items-center gap-3 p-3 bg-muted rounded-md">
            <MethodIcon method={{ name: form.name || '?', icon: form.icon, color: form.color }} size="lg" />
            <p className="font-medium">{form.name || 'Preview'}</p>
          </div>

          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. GCash, BDO Credit" required />
          </div>

          <div className="space-y-1.5">
            <Label>Icon (emoji)</Label>
            <EmojiPicker value={form.icon} onChange={v => setForm(f => ({ ...f, icon: v }))} />
          </div>

          <div className="space-y-1.5">
            <Label>Color</Label>
            <ColorPicker value={form.color} onChange={v => setForm(f => ({ ...f, color: v }))} />
          </div>

          <div className="space-y-1.5">
            <Label>Balance <span className="text-muted-foreground text-xs">(what's in this account right now — optional)</span></Label>
            <Input type="number" inputMode="decimal" step="0.01" value={form.balance}
              onChange={e => setForm(f => ({ ...f, balance: e.target.value }))} placeholder="e.g. 5000" />
            <p className="text-xs text-muted-foreground">Expenses you log with this method count down from it automatically.</p>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.is_default} onChange={e => setForm(f => ({ ...f, is_default: e.target.checked }))}
              className="w-4 h-4 rounded border-border" />
            <span className="text-sm">Set as default</span>
          </label>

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
