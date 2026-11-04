import type { ReactNode } from 'react'

type PageHeaderProps = {
  title: string
  description?: string
  eyebrow?: string
  action?: ReactNode
  headingId?: string
  level?: 1 | 2
  className?: string
  /** On phones, float the action as a thumb-reachable button instead of wrapping it under the title. */
  fab?: boolean
}

export function PageHeader({ title, description, eyebrow, action, headingId, level = 2, className = '', fab = false }: PageHeaderProps) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <header className={`page-header ${className}`}>
      <div className="page-header-copy">
        {eyebrow && <p className="eyebrow mb-2 text-xs font-semibold uppercase">{eyebrow}</p>}
        <Heading id={headingId} className="page-title">{title}</Heading>
        {description && <p className="page-description">{description}</p>}
      </div>
      {action && fab ? <div className="page-header-fab">{action}</div> : action}
    </header>
  )
}
