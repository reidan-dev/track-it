import { HelpTip } from '@/components/shared/HelpTip'

export function PageHeader({ title, help, subtitle, children }) {
  return (
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[1.7rem] font-extrabold tracking-tight flex items-center gap-2">
          {title}
          {help && <HelpTip text={help} />}
        </h1>
        {subtitle && <p className="text-muted-foreground text-xs sm:text-sm mt-0.5 font-medium">{subtitle}</p>}
      </div>
      {children && <div className="flex items-center gap-2 flex-wrap shrink-0">{children}</div>}
    </div>
  )
}
