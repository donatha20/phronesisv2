import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

type StatTileProps = {
  label: string
  value: ReactNode
  icon: IconName
  hint?: string
  action?: ReactNode
}

export function StatTile({ label, value, icon, hint, action }: StatTileProps) {
  return <article className="stat-tile">
    <span className="stat-tile-icon"><Icon name={icon} /></span>
    <div className="min-w-0">
      <p className="text-2xl font-semibold leading-tight text-ink">{value}</p>
      <p className="text-sm text-muted">{label}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {action}
    </div>
  </article>
}
