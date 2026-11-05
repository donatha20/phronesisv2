// Tests check behaviour, not motion: finish every animation at once.
import { MotionGlobalConfig } from 'motion/react'

MotionGlobalConfig.skipAnimations = true

// jsdom has no IntersectionObserver; scroll reveals only need it to exist.
if (!('IntersectionObserver' in globalThis)) {
  class NoopObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
  Object.assign(globalThis, { IntersectionObserver: NoopObserver })
}

// Each test starts on default pages and tabs, and jsdom has no scrolling.
import { afterEach } from 'vitest'
afterEach(() => { try { window.sessionStorage.clear() } catch { /* not available */ } })
window.scrollTo = (() => undefined) as typeof window.scrollTo
