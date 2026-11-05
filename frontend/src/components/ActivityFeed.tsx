import { Icon, type IconName } from './Icon'

export type ActivityRow = { id: string; created_at: string; summary: string; kind: string; outcome: string }

const kindIcons: Record<string, IconName> = { account: 'user', verify: 'check', assignment: 'link', content: 'book', integration: 'settings' }
const exact = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' })
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

/** "5 min ago", "Yesterday", "3 Nov": short for recent events, a date for older ones. */
export function timeAgo(value: string, now = Date.now()) {
  const seconds = Math.round((new Date(value).getTime() - now) / 1000)
  const minutes = Math.round(seconds / 60), hours = Math.round(seconds / 3600), days = Math.round(seconds / 86400)
  if (Math.abs(seconds) < 60) return 'Just now'
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute')
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour')
  if (Math.abs(days) < 7) return relative.format(days, 'day').replace(/^./, (letter) => letter.toUpperCase())
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(value))
}

/** One sentence per event, with its kind as an icon; the outcome appears only when something failed. */
export function ActivityFeed({ rows }: { rows: ActivityRow[] }) {
  return <ul className="activity-feed">{rows.map((row) => <li key={row.id}>
    <span className={`activity-icon ${row.outcome !== 'success' ? 'is-failed' : ''}`} aria-hidden="true"><Icon name={row.outcome !== 'success' ? 'shield' : kindIcons[row.kind] ?? 'shield'} className="size-4" /></span>
    <span className="min-w-0 flex-1 text-sm leading-5">{row.summary}{row.outcome !== 'success' && <span className="activity-failed">{row.outcome === 'failed' ? 'Failed' : row.outcome}</span>}</span>
    <time dateTime={row.created_at} title={exact.format(new Date(row.created_at))} className="shrink-0 text-xs text-muted">{timeAgo(row.created_at)}</time>
  </li>)}</ul>
}
