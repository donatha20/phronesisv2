import { useEffect, useState } from 'react'

/**
 * Remembers a small UI choice (which tab is open) for this browser tab's session, so returning to a page or
 * reloading keeps your place. Only names of views are stored: never anything a member has typed.
 */
export function usePersistentState<T extends string>(key: string, fallback: T, allowed?: readonly T[]) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = window.sessionStorage.getItem(`phronesis:${key}`) as T | null
      return saved && (!allowed || allowed.includes(saved)) ? saved : fallback
    } catch { return fallback }
  })
  useEffect(() => {
    try { window.sessionStorage.setItem(`phronesis:${key}`, value) } catch { /* Storage may be unavailable (private mode); the choice simply is not kept. */ }
  }, [key, value])
  return [value, setValue] as const
}
