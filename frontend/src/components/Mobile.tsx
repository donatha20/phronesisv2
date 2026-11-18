import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { m } from 'motion/react'
import { easeOut, slide } from '../lib/motion'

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

type SheetProps = {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  /** `form` makes the large-screen dialog wider, for create and edit forms. */
  size?: 'compact' | 'form'
  /** Forms keep what was typed: clicking the dimmed page behind them does not close them. */
  dismissOnBackdrop?: boolean
}

/**
 * The one pop-up used everywhere: a dialog centred over a blurred page on large screens and a sheet that slides up
 * from the bottom on phones. Confirmations, the phone "More" menu and every create form use it, so people stay on
 * the page they were on.
 */
export function BottomSheet({ open, title, description, onClose, children, size = 'compact', dismissOnBackdrop = true }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null)
  const phone = useIsPhone()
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
    <m.button type="button" aria-label="Close" tabIndex={-1} className="bottom-sheet-backdrop" onClick={dismissOnBackdrop ? onClose : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
    <m.div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="bottom-sheet" data-size={size}
      initial={phone ? { y: '100%' } : { opacity: 0, y: 14, scale: 0.98 }} animate={phone ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }} transition={phone ? slide : { duration: 0.22, ease: easeOut }}>
      <div className="bottom-sheet-handle" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3 px-5 pb-2">
        <div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2>{description && <p className="mt-0.5 text-sm text-muted">{description}</p>}</div>
        <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-canvas" aria-label={`Close ${title}`} onClick={onClose}>✕</button>
      </div>
      <div className="bottom-sheet-body">{children}</div>
    </m.div>
  </div>, document.body)
}

/** The pop-up for creating or editing something: mount it while the form is open, and it closes with `onClose`. */
export function FormDialog(props: Omit<SheetProps, 'size' | 'dismissOnBackdrop' | 'open'> & { open?: boolean }) {
  return <BottomSheet open={props.open ?? true} {...props} size="form" dismissOnBackdrop={false} />
}
