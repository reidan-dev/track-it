import { cn, formatCurrency } from '@/lib/utils'
import { ChevronDown, Clock } from 'lucide-react'

const STATUS_META = {
  unpaid: {
    label: 'Unpaid',
    pill: 'bg-muted/80 text-muted-foreground border-border/80 hover:border-foreground/30',
    dot: 'bg-muted-foreground/60',
  },
  paid: {
    label: 'Paid',
    pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 hover:border-emerald-500/50',
    dot: 'bg-emerald-500',
  },
  covered: {
    label: 'Covered',
    pill: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30 hover:border-amber-500/55',
    dot: 'bg-amber-500',
  },
  saved: {
    label: 'Saved',
    pill: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30 hover:border-amber-500/55',
    dot: 'bg-amber-500',
  },
}

/**
 * Tinted fintech status pill backed by a native <select> so mobile/desktop
 * keyboards and pickers work natively while looking like a custom status chip.
 */
export function StatusSelect({ value, options, onChange, className, title }) {
  const meta = STATUS_META[value] || STATUS_META.unpaid
  return (
    <div className={cn('relative inline-flex items-center shrink-0', className)} title={title}>
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute left-2 w-1.5 h-1.5 rounded-full',
          meta.dot
        )}
      />
      <select
        value={value}
        aria-label={title || 'Payment status'}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'appearance-none text-[11px] font-semibold tracking-tight rounded-full border pl-5 pr-5 py-1 cursor-pointer transition-colors',
          'focus:outline-none focus:ring-2 focus:ring-primary/30',
          meta.pill
        )}
      >
        {options.map(opt => (
          <option key={opt} value={opt} className="bg-card text-foreground">
            {STATUS_META[opt].label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-1.5 w-3 h-3 opacity-60" />
    </div>
  )
}

export function OwnershipStripe({ ownership }) {
  if (!ownership) return null
  return (
    <span
      aria-hidden
      className={cn(
        'absolute left-0 top-2 bottom-2 w-1 rounded-r-full pointer-events-none',
        ownership.tier === 'shared' ? 'opacity-45' : 'opacity-95'
      )}
      style={{ backgroundColor: ownership.color }}
    />
  )
}

export function OwnerChip({ ownership }) {
  if (!ownership || ownership.tier !== 'owner') return null
  const p = ownership.person
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white shadow-xs shrink-0"
      style={{ backgroundColor: ownership.color }}
      title={`This is ${ownership.label.toLowerCase()} — you're just tracking it`}
    >
      {p?.emoji && <span>{p.emoji}</span>}
      {ownership.label}
    </span>
  )
}

export function AwaitingChip({ amount }) {
  if (!amount || amount <= 0) return null
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-400 ring-1 ring-inset ring-amber-500/25 shrink-0"
      title="You've paid this — waiting for their shares"
    >
      <Clock className="w-3 h-3" />
      Awaiting {formatCurrency(amount)}
    </span>
  )
}
