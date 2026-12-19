import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { X } from 'lucide-react'

// Ref-counted body scroll lock so stacked modals (e.g. Modal + ConfirmDialog)
// never leave body stuck with overflow: hidden when closed out of order.
let openModalCount = 0

export function Modal({ open, onClose, title, children, footer, className }) {
  useEffect(() => {
    if (!open) return
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    openModalCount += 1
    if (openModalCount === 1) document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', handler)
      openModalCount = Math.max(0, openModalCount - 1)
      if (openModalCount === 0) document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : 'Dialog'}
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div className={cn(
        'relative bg-card border-border shadow-xl w-full flex flex-col',
        // Mobile: full-width bottom sheet, rounded top, slide up
        'rounded-t-2xl border-t max-h-[92dvh] animate-sheet-up',
        // Desktop: centered card
        'sm:rounded-2xl sm:border sm:max-w-md sm:max-h-[90vh] sm:animate-none',
        className
      )}>
        {/* Grab handle (mobile only) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="h-1 w-9 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-2 pb-3 sm:pt-5 shrink-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close"
            className="text-muted-foreground hover:text-foreground rounded-lg p-2 -mr-2 hover:bg-accent transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto scroll-touch px-5 py-2 flex-1 min-h-0">
          {children}
        </div>

        {/* Sticky footer — rendered if footer prop is passed */}
        {footer && (
          <div className="shrink-0 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-border/70 bg-card sm:rounded-b-2xl">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
