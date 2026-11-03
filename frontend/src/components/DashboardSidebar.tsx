import { Icon, type IconName } from './Icon'

export type DashboardSidebarItem = { key: string; label: string; icon: IconName; badge?: string }

type DashboardSidebarProps = {
  roleLabel: string
  activeKey: string
  items: DashboardSidebarItem[]
  onNavigate: (key: string) => void
}

export function DashboardSidebar({ roleLabel, activeKey, items, onNavigate }: DashboardSidebarProps) {
  return <aside className="dashboard-sidebar" aria-label={`${roleLabel} workspace`}>
    <a href="/" className="sidebar-brand"><span className="sidebar-brand-mark" aria-hidden="true">✝</span><span><strong>PHRONESIS</strong><small>Christian Mentorship</small></span></a>
    <nav aria-label="Main navigation" className="sidebar-links">{items.map((item) => <button key={item.key} aria-current={activeKey === item.key ? 'page' : undefined} onClick={() => onNavigate(item.key)}>
      <Icon name={item.icon} className="size-[1.15rem] shrink-0" /><span className="truncate">{item.label}</span>
      {item.badge && <span className="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">{item.badge}</span>}
    </button>)}</nav>
  </aside>
}
