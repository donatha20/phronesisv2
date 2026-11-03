import type { ReactNode } from 'react'

export type DashboardSidebarItem = { key: string; label: string; icon: string; badge?: string }

type DashboardSidebarProps = {
  caption: string
  displayName: string
  roleLabel: string
  activeKey: string
  items: DashboardSidebarItem[]
  onNavigate: (key: string) => void
  onSignOut?: () => void
  footer?: ReactNode
}

export function DashboardSidebar({ caption, displayName, roleLabel, activeKey, items, onNavigate, onSignOut, footer }: DashboardSidebarProps) {
  const initials = displayName.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  return <aside className="dashboard-sidebar" aria-label={`${roleLabel} workspace`}>
    <a href="/" className="mentee-sidebar-brand"><span className="brand-mark grid size-9 place-items-center rounded-xl text-lg" aria-hidden="true">✝</span><span><strong>PHRONESIS</strong><small>Christian Mentorship</small></span></a>
    <p className="mentee-sidebar-caption">{caption}</p>
    <nav aria-label="Main navigation" className="mentee-sidebar-links">{items.map((item) => <button key={item.key} aria-current={activeKey === item.key ? 'page' : undefined} onClick={() => onNavigate(item.key)}><span className="mentee-sidebar-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>{item.badge && <span className="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent-ink">{item.badge}</span>}</button>)}</nav>
    <div className="mentee-sidebar-account"><span className="mentee-avatar" aria-hidden="true">{initials}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{displayName}</strong><small className="text-white/60">{roleLabel}</small></span>{footer}{onSignOut && <button aria-label="Sign out" title="Sign out" onClick={onSignOut} className="rounded-lg px-2 py-1 text-white/70 hover:bg-white/10 hover:text-white">↗</button>}</div>
  </aside>
}
