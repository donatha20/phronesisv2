import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { m } from 'motion/react'
import { easeOut, popIn } from '../lib/motion'

type Toast = { id: number; message: string; tone: 'success' | 'error'; celebrate: boolean; announce: boolean }
type ToastOptions = { tone?: Toast['tone']; celebrate?: boolean; announce?: boolean }

const listeners = new Set<(toast: Toast) => void>()
let nextId = 1

/**
 * Show a short confirmation at the bottom of the screen. `celebrate` marks a meaningful moment (a published
 * devotional, an answered prayer). Pass `announce: false` when the page already announces the same words, so
 * screen readers do not hear them twice.
 */
export function notify(message: string, { tone = 'success', celebrate = false, announce = true }: ToastOptions = {}) {
  const toast = { id: nextId++, message, tone, celebrate, announce }
  listeners.forEach((listener) => listener(toast))
}

/** A check mark that draws itself. */
export function DrawnCheck({ size = 20 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <m.circle cx="12" cy="12" r="10" initial={{ pathLength: 0, opacity: 0.4 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.45, ease: easeOut }} />
    <m.path d="m7.5 12.4 3 3 6-6.4" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.3, ease: easeOut }} />
  </svg>
}

/** Mounted once by the app shell; shows confirmations one after another. */
export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([])
  useEffect(() => {
    const add = (toast: Toast) => {
      setToasts((current) => [...current.slice(-2), toast])
      window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== toast.id)), toast.celebrate ? 3600 : 2600)
    }
    listeners.add(add)
    return () => { listeners.delete(add) }
  }, [])
  return createPortal(<div className="toast-region">
    {/* Announced politely; the visible stack is presentation only. */}
    <div className="sr-only" aria-live="polite">{toasts.filter((toast) => toast.announce).map((toast) => <p key={toast.id}>{toast.message}</p>)}</div>
    {toasts.map((toast) => <m.div key={toast.id} aria-hidden="true" className={`toast ${toast.tone === 'error' ? 'toast-error' : ''} ${toast.celebrate ? 'toast-celebrate' : ''}`} {...popIn}>
      {toast.tone === 'error' ? <span className="toast-icon">!</span> : <span className="toast-icon"><DrawnCheck size={toast.celebrate ? 26 : 20} /></span>}
      <span>{toast.message}</span>
    </m.div>)}
  </div>, document.body)
}
