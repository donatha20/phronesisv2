import { useEffect, useRef, useState, type ReactNode } from 'react'
import { m, useInView } from 'motion/react'
import { durations, easeOut, motionSkipped } from '../lib/motion'

// Same curve as `easeOut`, as a function for the frame-by-frame counter.
const [x1, y1, x2, y2] = easeOut
function bezier(progress: number) {
  // Solve the curve's x for this progress, then read its y (a few Newton steps are plenty here).
  let t = progress
  for (let step = 0; step < 5; step += 1) {
    const x = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3 - progress
    const dx = 3 * (1 - t) ** 2 * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t ** 2 * (1 - x2)
    if (Math.abs(dx) < 1e-6) break
    t = Math.min(1, Math.max(0, t - x / dx))
  }
  return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3
}

/** Counts up to a number the first time it appears; text values render unchanged. */
export function CountUp({ value }: { value: ReactNode }) {
  const target = typeof value === 'number' && Number.isFinite(value) ? value : null
  const [shown, setShown] = useState(() => target === null || motionSkipped() ? target : 0)
  const started = useRef(false)
  useEffect(() => {
    if (target === null) return
    // Later changes (a refresh) jump straight to the new figure; only the first appearance counts.
    if (started.current || motionSkipped()) { setShown(target); return }
    started.current = true
    let frame = 0
    const begin = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - begin) / (durations.count * 1000))
      setShown(Math.round(target * bezier(progress)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return <>{target === null ? value : shown}</>
}

/** Fades and lifts content into place once, the first time it scrolls into view. */
export function Reveal({ children, className, as = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' }) {
  const ref = useRef<HTMLElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.12 })
  const [skip] = useState(motionSkipped)
  const Tag = m[as]
  return <Tag ref={ref as never} className={className} initial={skip ? false : { opacity: 0, y: 14 }} animate={skip || seen ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.45, ease: easeOut }}>{children}</Tag>
}
