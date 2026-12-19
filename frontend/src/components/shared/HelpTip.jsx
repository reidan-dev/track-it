import { HelpCircle } from 'lucide-react'

/**
 * A small "?" help icon that reveals a description on hover or focus.
 * Uses right-aligned fallback on narrow viewports so it never clips off-screen.
 */
export function HelpTip({ text, className = '' }) {
  return (
    <span className={`group relative inline-flex items-center ${className}`}>
      <button
        type="button"
        aria-label="What is this for?"
        className="text-muted-foreground/50 hover:text-muted-foreground focus:text-muted-foreground focus:outline-none transition-colors"
      >
        <HelpCircle className="w-4 h-4" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card px-3 py-2 text-xs font-normal leading-relaxed text-card-foreground opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  )
}
