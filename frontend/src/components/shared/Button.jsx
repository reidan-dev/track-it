import { cn } from '@/lib/utils'

const variants = {
  default:
    'bg-primary text-primary-foreground shadow-md shadow-primary/25 hover:brightness-105 hover:shadow-primary/35',
  secondary:
    'bg-secondary text-secondary-foreground hover:bg-secondary/80',
  destructive:
    'bg-destructive text-destructive-foreground shadow-sm shadow-destructive/20 hover:bg-destructive/90',
  outline:
    'border border-border/80 bg-card hover:bg-accent/70 hover:border-border hover:text-accent-foreground shadow-xs',
  ghost:
    'hover:bg-accent/80 hover:text-accent-foreground',
}

const sizes = {
  default: 'h-9 px-4 py-2 text-sm',
  sm: 'h-8 rounded-lg px-3 text-xs',
  lg: 'h-11 rounded-xl px-6 text-sm',
  icon: 'h-9 w-9',
}

export function Button({ variant = 'default', size = 'default', className, children, ...props }) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-xl font-semibold transition-all active:scale-[0.98]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}
