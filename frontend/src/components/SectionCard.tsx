import type { ReactNode } from 'react'
import { Card } from './Card'
import { Reveal } from './Motion'

type SectionCardProps = {
  title: string
  description?: string
  action?: ReactNode
  headingId?: string
  className?: string
  children: ReactNode
}

/** A titled dashboard panel with an optional header action such as a "View all" link. */
export function SectionCard({ title, description, action, headingId, className = '', children }: SectionCardProps) {
  return <Reveal className="min-w-0"><Card className={`p-5 ${className}`} aria-labelledby={headingId}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h2 id={headingId} className="section-title">{title}</h2>{description && <p className="mt-1 text-sm text-muted">{description}</p>}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
    <div className="mt-4">{children}</div>
  </Card></Reveal>
}

export function TextAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="text-sm font-semibold text-brand hover:text-brand-bright" onClick={onClick}>{children}</button>
}
