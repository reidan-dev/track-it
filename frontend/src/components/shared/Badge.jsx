import { cn } from '@/lib/utils'

const variants = {
  default: 'bg-primary/12 text-primary ring-1 ring-inset ring-primary/20',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 ring-1 ring-inset ring-emerald-500/20',
  warning: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 ring-1 ring-inset ring-amber-500/25',
  danger: 'bg-rose-500/12 text-rose-700 dark:text-rose-400 ring-1 ring-inset ring-rose-500/20',
  muted: 'bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70',
}

export function Badge({ variant = 'default', className, children }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight', variants[variant], className)}>
      {children}
    </span>
  )
}
