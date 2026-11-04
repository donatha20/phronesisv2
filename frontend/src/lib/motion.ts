/**
 * One place for Phronesis motion: calm, eased, never longer than ~400 ms.
 * Change these to make the whole app faster or slower. Viewers who ask their
 * system for reduced motion get instant changes (see MotionConfig in App).
 */
import { MotionGlobalConfig, type Transition } from 'motion/react'

export const durations = { quick: 0.18, base: 0.3, page: 0.32, count: 0.9, ring: 0.9 } as const

/** Soft deceleration: starts briskly, settles gently. */
export const easeOut = [0.22, 1, 0.36, 1] as const

/** Sliding selection highlights (sidebar, tabs, phone bar). */
export const slide: Transition = { type: 'spring', stiffness: 230, damping: 30, mass: 1 }

export const pageEnter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: durations.page, ease: easeOut },
} as const

export const expand = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: 'auto' },
  transition: { duration: durations.base, ease: easeOut },
} as const

export const popIn = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { duration: durations.quick, ease: easeOut },
} as const

/** True when animations are switched off (tests, or a viewer who prefers reduced motion). */
export function motionSkipped() {
  if (MotionGlobalConfig.skipAnimations) return true
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
