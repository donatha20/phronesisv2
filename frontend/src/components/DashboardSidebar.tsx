import { useState } from 'react'
import { Icon, type IconName } from './Icon'

export type DashboardSidebarItem = { key: string; label: string; icon: IconName; badge?: string; group?: string; children?: { key: string; label: string }[] }

type DashboardSidebarProps = {
  roleLabel: string
  activeKey: string
  items: DashboardSidebarItem[]
  onNavigate: (key: string) => void
  /** Heading for each group key; groups listed in `collapsible` start folded unless they hold the active page. */
  groupLabels?: Record<string, string>
  collapsible?: string[]
}

const owns = (item: DashboardSidebarItem, key: string) => item.key === key || !!item.children?.some((child) => child.key === key)

function SidebarLink({ item, activeKey, onNavigate }: { item: DashboardSidebarItem; activeKey: string; onNavigate: (key: string) => void }) {
  const open = owns(item, activeKey)
  // A destination with sub-pages lists them beneath itself while one of them is open.
  return <>
    <button aria-current={!item.children && activeKey === item.key ? 'page' : undefined} data-open={item.children && open ? 'true' : undefined} onClick={() => onNavigate(item.key)}>
      <Icon name={item.icon} className="size-[1.15rem] shrink-0" /><span className="truncate">{item.label}</span>
      {item.badge && <span className="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">{item.badge}</span>}
    </button>
    {item.children && open && <div className="sidebar-sub">{item.children.map((child) => <button key={child.key} aria-current={activeKey === child.key ? 'page' : undefined} onClick={() => onNavigate(child.key)}>{child.label}</button>)}</div>}
  </>
}

export function DashboardSidebar({ roleLabel, activeKey, items, onNavigate, groupLabels = {}, collapsible = [] }: DashboardSidebarProps) {
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const main = items.filter((item) => !item.group)
  const groups = [...new Set(items.flatMap((item) => item.group ? [item.group] : []))]
  return <aside className="dashboard-sidebar" aria-label={`${roleLabel} workspace`}>
    <a href="/" className="sidebar-brand"><span className="sidebar-brand-mark" aria-hidden="true">✝</span><span><strong>PHRONESIS</strong><small>Christian Mentorship</small></span></a>
    <nav aria-label="Main navigation" className="sidebar-links">
      {main.map((item) => <SidebarLink key={item.key} item={item} activeKey={activeKey} onNavigate={onNavigate} />)}
      {groups.map((group) => {
        const members = items.filter((item) => item.group === group)
        const folds = collapsible.includes(group)
        const open = !folds || opened[group] || members.some((item) => owns(item, activeKey))
        const label = groupLabels[group] ?? group
        return <div key={group} className="sidebar-group">
          {folds
            ? <button type="button" className="sidebar-group-toggle" aria-expanded={open} aria-controls={`sidebar-group-${group}`} onClick={() => setOpened((state) => ({ ...state, [group]: !open }))}>{label}<Icon name="chevron-down" className={`ml-auto size-4 transition ${open ? 'rotate-180' : ''}`} /></button>
            : <p className="sidebar-group-label">{label}</p>}
          {open && <div id={`sidebar-group-${group}`} className="grid gap-[.2rem]">{members.map((item) => <SidebarLink key={item.key} item={item} activeKey={activeKey} onNavigate={onNavigate} />)}</div>}
        </div>
      })}
    </nav>
  </aside>
}
