import {
  Utensils, Car, Zap, Film, HeartPulse, ShoppingBag, Home, Repeat, Shield, Tag,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const CATEGORY_MAP = {
  Food:          { icon: Utensils,   bg: 'bg-amber-500/12',   text: 'text-amber-600 dark:text-amber-400',   ring: 'ring-amber-500/20' },
  Transport:     { icon: Car,        bg: 'bg-sky-500/12',     text: 'text-sky-600 dark:text-sky-400',       ring: 'ring-sky-500/20' },
  Utilities:     { icon: Zap,        bg: 'bg-blue-500/12',    text: 'text-blue-600 dark:text-blue-400',     ring: 'ring-blue-500/20' },
  Entertainment: { icon: Film,       bg: 'bg-purple-500/12',  text: 'text-purple-600 dark:text-purple-400', ring: 'ring-purple-500/20' },
  Health:        { icon: HeartPulse, bg: 'bg-rose-500/12',    text: 'text-rose-600 dark:text-rose-400',     ring: 'ring-rose-500/20' },
  Shopping:      { icon: ShoppingBag,bg: 'bg-pink-500/12',    text: 'text-pink-600 dark:text-pink-400',     ring: 'ring-pink-500/20' },
  Rent:          { icon: Home,       bg: 'bg-indigo-500/12',  text: 'text-indigo-600 dark:text-indigo-400', ring: 'ring-indigo-500/20' },
  Subscription:  { icon: Repeat,     bg: 'bg-violet-500/12',  text: 'text-violet-600 dark:text-violet-400', ring: 'ring-violet-500/20' },
  Insurance:     { icon: Shield,     bg: 'bg-emerald-500/12', text: 'text-emerald-600 dark:text-emerald-400', ring: 'ring-emerald-500/20' },
  Other:         { icon: Tag,        bg: 'bg-slate-500/12',   text: 'text-slate-600 dark:text-slate-400',   ring: 'ring-slate-500/20' },
}

export function CategoryIcon({ category, size = 'md', className }) {
  const cfg = CATEGORY_MAP[category] || CATEGORY_MAP.Other
  const Icon = cfg.icon
  const dims = size === 'sm' ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl'
  const iconDims = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center shrink-0 ring-1 ring-inset',
        dims, cfg.bg, cfg.text, cfg.ring, className
      )}
      title={category}
    >
      <Icon className={iconDims} />
    </span>
  )
}
