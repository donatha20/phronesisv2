import { useEffect, useRef, useState } from 'react'
import { m } from 'motion/react'
import { popIn } from '../lib/motion'
import { Icon } from './Icon'

export type ActionMenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean }

/** A "⋯" button that holds a screen's secondary actions, so the main action stands alone. */
export function ActionMenu({ label = 'More actions', items }: { label?: string; items: ActionMenuItem[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  if (!items.length) return null
  return <div ref={root} className="action-menu" onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
    <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} className="grid size-11 place-items-center rounded-xl border border-brand/20 bg-white text-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ink" onClick={() => setOpen((value) => !value)}><Icon name="more" /></button>
    {open && <m.div role="menu" aria-label={label} className="action-menu-list" {...popIn}>
      {items.map((item) => <button key={item.label} type="button" role="menuitem" disabled={item.disabled} className={item.danger ? 'danger' : ''} onClick={() => { setOpen(false); item.onSelect() }}>{item.label}</button>)}
    </m.div>}
  </div>
}
