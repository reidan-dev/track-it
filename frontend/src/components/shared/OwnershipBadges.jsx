import { cn, formatCurrency } from '@/lib/utils'
import { Clock } from 'lucide-react'

// Status labels/colors for a money item's payment state:
//   unpaid   — nothing recorded yet
//   paid     — settled (paid, and — if split — everyone's share is cleared)
//   covered  — I fronted/paid it myself; others' shares are still owed back
//   saved    — money set aside, not yet actually paid (no other participant
//              to owe/be owed, so "covered" has no meaning here)
const STATUS_META = {
  unpaid: { label: 'UNPAID', className: 'text-muted-foreground' },
  paid: { label: 'PAID', className: 'text-green-600 dark:text-green-400' },
  covered: { label: 'COVERED', className: 'text-amber-600 dark:text-amber-400' },
  saved: { label: 'SAVED', className: 'text-amber-600 dark:text-amber-400' },
}

// Payment status dropdown. `options` lists which states apply to this item
// (e.g. a solo item with nobody else involved offers "saved", not "covered").
export function StatusSelect({ value, options, onChange, className, title }) {
  return (
    <select
      value={value}
      title={title}
      onChange={(e) => onChange(e.target.value)}
      className={cn('text-[11px] font-semibold rounded-md border border-border bg-background px-1.5 py-1 shrink-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary',
        STATUS_META[value]?.className, className)}
    >
      {options.map(opt => <option key={opt} value={opt}>{STATUS_META[opt].label}</option>)}
    </select>
  )
}

// Left accent stripe in the person's color. Solid for items that are someone
// else's obligation (owner/fronted), faint for ordinary splits. Parent needs
// `relative overflow-hidden`.
export function OwnershipStripe({ ownership }) {
  if (!ownership) return null
  return (
    <span
      aria-hidden
      className={cn('absolute left-0 top-0 bottom-0 w-1 rounded-full pointer-events-none',
        ownership.tier === 'shared' ? 'opacity-40' : 'opacity-90')}
      style={{ backgroundColor: ownership.color }}
    />
  )
}

// "🦁 Jay's" chip — only for items that belong to someone else entirely.
export function OwnerChip({ ownership }) {
  if (!ownership || ownership.tier !== 'owner') return null
  const p = ownership.person
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white shrink-0"
      style={{ backgroundColor: ownership.color }}
      title={`This is ${ownership.label.toLowerCase()} — you're just tracking it`}
    >
      {p?.emoji && <span>{p.emoji}</span>}
      {ownership.label}
    </span>
  )
}

// Amber "Awaiting ₱X" chip: I've already paid, others' shares outstanding.
export function AwaitingChip({ amount }) {
  if (!amount || amount <= 0) return null
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0"
      title="You've paid this — waiting for their shares">
      <Clock className="w-3 h-3" />
      Awaiting {formatCurrency(amount)}
    </span>
  )
}
