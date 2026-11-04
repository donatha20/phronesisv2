import { useEffect, useRef, useState } from 'react'
import { m } from 'motion/react'
import { popIn } from '../lib/motion'
import { Icon } from './Icon'

export function initialsOf(name: string) {
  return name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?'
}

type AccountMenuProps = { displayName: string; roleLabel: string; onSignOut?: () => void; onProfile?: () => void; onSettings?: () => void }

export function AccountMenu({ displayName, roleLabel, onSignOut, onProfile, onSettings }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const firstName = displayName.trim().split(/\s+/)[0]
  return <div ref={root} className="relative" onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
    <button className="account-menu-trigger" aria-expanded={open} aria-haspopup="menu" aria-label={`Account menu for ${displayName}`} onClick={() => setOpen((value) => !value)}>
      <span className="account-avatar" aria-hidden="true">{initialsOf(displayName)}</span>
      <span className="account-menu-name">{firstName}</span>
      <Icon name="chevron-down" className="account-menu-name size-4" />
    </button>
    {open && <m.div role="menu" className="account-menu-panel" {...popIn}>
      <div className="border-b border-ink/10 px-3 pb-2.5 pt-1"><p className="truncate text-sm font-semibold text-ink">{displayName}</p><p className="text-xs text-muted">{roleLabel}</p></div>
      {onProfile && <button role="menuitem" className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-brand-soft" onClick={() => { setOpen(false); onProfile() }}><Icon name="user" className="size-4" />My profile</button>}
      {onSettings && <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-brand-soft" onClick={() => { setOpen(false); onSettings() }}><Icon name="settings" className="size-4" />Settings</button>}
      {onSignOut && <button role="menuitem" className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-brand-soft" onClick={() => { setOpen(false); onSignOut() }}><Icon name="logout" className="size-4" />Sign out</button>}
    </m.div>}
  </div>
}
