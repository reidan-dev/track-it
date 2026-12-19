import { cn } from '@/lib/utils'

export function ProgressBar({ value, max, className }) {
  const safeMax = Number(max)
  const safeVal = Number(value)
  const raw = safeMax > 0 && Number.isFinite(safeVal) ? Math.round((safeVal / safeMax) * 100) : 0
  const pct = Math.max(0, Math.min(100, raw))
  const color = pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-amber-500' : 'bg-primary'
  return (
    <div className={cn('w-full bg-muted rounded-full h-2 overflow-hidden', className)}>
      <div className={cn('h-2 rounded-full transition-all', color)} style={{ width: `${pct}%` }} />
    </div>
  )
}
