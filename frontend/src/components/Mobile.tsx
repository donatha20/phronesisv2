import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { m } from 'motion/react'
import { slide } from '../lib/motion'

const PHONE_QUERY = '(max-width: 1023px)'

/** True below the desktop layout (phones and small tablets), where the bottom bar replaces the sidebar. */
export function useIsPhone() {
  const query = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches
  const [phone, setPhone] = useState(query)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(PHONE_QUERY)
    const update = () => setPhone(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return phone
}

/** A panel that slides up from the bottom of a phone screen, over a dimmed page. */
export function BottomSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  // Callers often pass a new onClose each render; read it through a ref so opening runs once and never steals focus from a field.
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close.current() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; previous?.focus?.() }
  }, [open])
  if (!open) return null
  // Rendered at the end of <body> so no ancestor (the blurred bottom bar, a card) can clip or trap it.
  return createPortal(<div className="bottom-sheet-layer">
    <m.button type="button" aria-label="Close" className="bottom-sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
    <m.div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="bottom-sheet" initial={{ y: '100%' }} animate={{ y: 0 }} transition={slide}>
      <div className="bottom-sheet-handle" aria-hidden="true" />
      <div className="flex items-center justify-between gap-3 px-5 pb-2"><h2 className="text-lg font-semibold">{title}</h2><button type="button" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas" aria-label={`Close ${title}`} onClick={onClose}>✕</button></div>
      <div className="bottom-sheet-body">{children}</div>
    </m.div>
  </div>, document.body)
}

/** Inline on large screens; a bottom sheet on phones, so long forms do not push the page down. */
export function ResponsiveSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const phone = useIsPhone()
  if (!phone) return open ? <>{children}</> : null
  return <BottomSheet open={open} title={title} onClose={onClose}>{children}</BottomSheet>
}
