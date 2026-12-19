import { cn } from '@/lib/utils'

export function SegmentedControl({ options, value, onChange, className }) {
  return (
    <div className={cn('inline-flex items-center gap-0.5 p-1 rounded-xl bg-muted/80 border border-border/50', className)}>
      {options.map(opt => {
        const active = value === opt.value
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all',
              active
                ? 'bg-card text-foreground shadow-sm ring-1 ring-border/50'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
