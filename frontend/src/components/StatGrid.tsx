import type { ReactNode } from 'react'

/**
 * A row or grid of StatTiles. On phones the tiles become compact: three across, or two across for two or four
 * tiles, instead of one tall full-width box per number. `count` is how many tiles it holds.
 */
export function StatGrid({ count, children, className = '' }: { count: 2 | 3 | 4; children: ReactNode; className?: string }) {
  return <div className={`stat-grid stagger ${className}`} data-count={count}>{children}</div>
}
