import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

type EmptyStateProps = { icon: IconName; title: string; message?: string; action?: ReactNode }

export function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  return <div className="flex flex-col items-center rounded-xl bg-canvas px-4 py-6 text-center">
    <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-brand"><Icon name={icon} /></span>
    <p className="mt-3 font-semibold">{title}</p>
    {message && <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
}
