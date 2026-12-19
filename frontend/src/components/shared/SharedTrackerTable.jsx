import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Card, CardContent } from '@/components/shared/Card'
import { Badge } from '@/components/shared/Badge'
import { Input, Textarea, Select } from '@/components/shared/Input'
import { ParticipantsEditor, ME_ID } from '@/components/shared/ParticipantsEditor'
import { cn } from '@/lib/utils'

const toggleId = (ids, id) => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])

function Row({ row, isEditor, people, onLabelChange, onDelete, onAllowedHoldersChange, onRowChange, onEntryChange }) {
  const [label, setLabel] = useState(row.label)
  const [amount, setAmount] = useState(row.entry.amount ?? '')
  const [notes, setNotes] = useState(row.entry.notes ?? '')
  const [dueDay, setDueDay] = useState(row.due_day ?? '')
  const [totalTerms, setTotalTerms] = useState(row.total_terms ?? '')

  useEffect(() => { setLabel(row.label) }, [row.label])
  useEffect(() => {
    setAmount(row.entry.amount ?? '')
    setNotes(row.entry.notes ?? '')
  }, [row.entry.id, row.entry.amount, row.entry.notes])
  useEffect(() => {
    setDueDay(row.due_day ?? '')
    setTotalTerms(row.total_terms ?? '')
  }, [row.due_day, row.total_terms])

  const paid = row.entry.state === 'paid'
  const typeLocked = row.linked_master_id != null || row.entry.linked_record_id != null

  return (
    <Card>
      <CardContent className="py-3 space-y-2">
        <div className="flex items-center gap-2">
          {isEditor ? (
            <Input
              value={label}
              onChange={e => setLabel(e.target.value)}
              onBlur={() => { if (label.trim() && label.trim() !== row.label) onLabelChange(label.trim()) }}
              className="font-medium text-sm h-8 flex-1"
            />
          ) : (
            <p className="font-medium text-sm flex-1 truncate">{row.label}</p>
          )}
          {isEditor && (
            <button onClick={onDelete} aria-label="Delete row"
              className="p-1.5 text-muted-foreground hover:text-destructive rounded hover:bg-accent shrink-0">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="number" inputMode="decimal" step="0.01" placeholder="Amount"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            onBlur={() => {
              const next = amount === '' ? null : parseFloat(amount)
              const prev = row.entry.amount == null ? null : parseFloat(row.entry.amount)
              if (next !== prev && !(Number.isNaN(next) && prev == null)) {
                onEntryChange({ amount: Number.isNaN(next) ? null : next })
              }
            }}
            className="h-8 text-sm flex-1"
          />
          <button onClick={() => onEntryChange({ state: paid ? 'unpaid' : 'paid' })} className="shrink-0">
            <Badge variant={paid ? 'success' : 'warning'} className={cn('cursor-pointer select-none')}>
              {paid ? 'Paid' : 'Unpaid'}
            </Badge>
          </button>
        </div>

        {isEditor && (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={row.row_type ?? ''}
              disabled={typeLocked}
              onChange={e => onRowChange({ row_type: e.target.value || null })}
              className="h-8 text-xs flex-1 min-w-[130px]"
            >
              <option value="">Type — none —</option>
              <option value="bill">Bill</option>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
              <option value="installment">Installment</option>
            </Select>
            {row.row_type === 'bill' && (
              <Input
                type="number" inputMode="numeric" min="1" max="31" placeholder="Due day"
                value={dueDay}
                onChange={e => setDueDay(e.target.value)}
                onBlur={() => {
                  const next = dueDay === '' ? null : parseInt(dueDay)
                  if (next !== (row.due_day ?? null)) onRowChange({ due_day: Number.isNaN(next) ? null : next })
                }}
                className="h-8 text-xs w-24"
              />
            )}
            {row.row_type === 'installment' && (
              <Input
                type="number" inputMode="numeric" min="1" placeholder="Terms"
                value={totalTerms}
                onChange={e => setTotalTerms(e.target.value)}
                onBlur={() => {
                  const next = totalTerms === '' ? null : parseInt(totalTerms)
                  if (next !== (row.total_terms ?? null)) onRowChange({ total_terms: Number.isNaN(next) ? null : next })
                }}
                className="h-8 text-xs w-24"
              />
            )}
            {row.row_type && (
              <Select
                value={row.entry.period ?? ''}
                onChange={e => onEntryChange({ period: e.target.value ? parseInt(e.target.value) : null })}
                className="h-8 text-xs w-32"
              >
                <option value="">Whole month</option>
                <option value="1">1st–15th</option>
                <option value="2">16th–End</option>
              </Select>
            )}
          </div>
        )}

        {isEditor && row.row_type && (
          <div className="space-y-1">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Distribute among</p>
            <ParticipantsEditor
              participants={row.entry.participants || []}
              participantAmounts={row.entry.participant_amounts || {}}
              onParticipantsChange={(participants) => onEntryChange({ participants })}
              onAmountsChange={(participant_amounts) => onEntryChange({ participant_amounts })}
              people={people}
              totalAmount={row.entry.amount}
            />
          </div>
        )}

        {isEditor && (
          <div className="space-y-1">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Who can hold this</p>
            <div className="flex flex-wrap gap-1.5">
              {people.map(p => {
                const name = p.nickname || p.name
                const active = row.allowed_holders.includes(p.id)
                return (
                  <button key={p.id} type="button"
                    onClick={() => onAllowedHoldersChange(toggleId(row.allowed_holders, p.id))}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-xs border transition-colors',
                      active ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40'
                    )}
                  >
                    {name}
                  </button>
                )
              })}
              {people.length === 0 && <p className="text-xs text-muted-foreground">Add people under Settings → People first.</p>}
            </div>
          </div>
        )}

        <Select
          value={row.entry.held_by ?? ''}
          onChange={e => onEntryChange({ held_by: e.target.value ? parseInt(e.target.value) : null })}
          className="h-8 text-xs"
        >
          <option value="">Held by — none —</option>
          {row.holders.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </Select>

        <Textarea
          placeholder="Notes" rows={1} value={notes}
          onChange={e => setNotes(e.target.value)}
          onBlur={() => {
            const next = notes.trim() === '' ? null : notes.trim()
            if (next !== (row.entry.notes ?? null)) onEntryChange({ notes: next })
          }}
          className="text-xs min-h-0 h-8 py-1.5"
        />
      </CardContent>
    </Card>
  )
}

export function SharedTrackerTable({ rows, isEditor, people = [], onRenameRow, onDeleteRow, onAllowedHoldersChange, onRowChange, onEntryChange }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No rows yet{isEditor ? ' — add one below.' : '.'}</p>
  }
  return (
    <div className="space-y-2">
      {rows.map(row => (
        <Row
          key={row.id}
          row={row}
          isEditor={isEditor}
          people={people}
          onLabelChange={(label) => onRenameRow(row.id, label)}
          onDelete={() => onDeleteRow(row.id)}
          onAllowedHoldersChange={(ids) => onAllowedHoldersChange(row.id, ids)}
          onRowChange={(data) => onRowChange(row.id, data)}
          onEntryChange={(data) => onEntryChange(row.entry.id, data)}
        />
      ))}
    </div>
  )
}
