import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import { CountUp } from './Motion'

type StatTileProps = {
  label: string
  value: ReactNode
  icon: IconName
  hint?: string
  action?: ReactNode
  /** Makes the whole tile a button that opens the related page. */
  onClick?: () => void
}

export function StatTile({ label, value, icon, hint, action, onClick }: StatTileProps) {
  const body = <>
    <span className="stat-tile-icon"><Icon name={icon} /></span>
    <span className="block min-w-0">
      <span className="block text-2xl font-semibold leading-tight text-ink"><CountUp value={value} /></span>
      <span className="block text-sm text-muted">{label}</span>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {action}
    </span>
  </>
  if (onClick) return <button type="button" className="stat-tile" onClick={onClick}>{body}<Icon name="chevron-right" className="ml-auto size-4 self-center text-muted" /></button>
  return <article className="stat-tile">{body}</article>
}
