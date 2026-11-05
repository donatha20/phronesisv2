import { useCallback, useEffect, useState } from 'react'
import { ApiError, apiRequest, type InAppNotification, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon, type IconName } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { LoadingCard } from '../../components/Skeleton'
import { usePersistentState } from '../../lib/persist'

type Props = {
  csrfToken: string
  onOpen: (notification: InAppNotification) => void
  onUnreadCount: (count: number) => void
}
type Group = 'all' | 'sessions' | 'mentorship' | 'prayer' | 'content'
const groups: { value: Group; label: string; icon: IconName; tone: string }[] = [
  { value: 'all', label: 'All', icon: 'bell', tone: 'bg-brand-soft text-brand' },
  { value: 'sessions', label: 'Sessions', icon: 'calendar', tone: 'bg-amber-50 text-amber-700' },
  { value: 'mentorship', label: 'Mentorship', icon: 'users', tone: 'bg-emerald-50 text-emerald-700' },
  { value: 'prayer', label: 'Prayer', icon: 'heart', tone: 'bg-rose-50 text-rose-600' },
  { value: 'content', label: 'Content', icon: 'book', tone: 'bg-sky-50 text-sky-800' },
]
function groupOf(item: InAppNotification): Exclude<Group, 'all'> {
  if (item.kind.startsWith('session_')) return 'sessions'
  if (item.kind.startsWith('prayer_')) return 'prayer'
  if (item.kind.startsWith('content_')) return 'content'
  return 'mentorship'
}
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' })

export function NotificationInbox({ csrfToken, onOpen, onUnreadCount }: Props) {
  const [items, setItems] = useState<InAppNotification[]>([])
  const [nextPage, setNextPage] = useState<string | null>(null)
  const [group, setGroup] = usePersistentState<Group>('notification-group', 'all', ['all', 'sessions', 'mentorship', 'prayer', 'content'])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async (page = 1, append = false) => {
    setLoading(true); setError('')
    try {
      const result = await apiRequest<Page<InAppNotification>>(`/notifications/?page=${page}`)
      setItems((current) => append ? [...current, ...result.results] : result.results)
      setNextPage(result.next)
      const count = await apiRequest<{ unread_count: number }>('/notifications/unread-count/')
      onUnreadCount(count.unread_count)
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 403 ? 'Notifications are not available for this account.' : 'We could not load notifications. Please try again.')
    } finally { setLoading(false) }
  }, [onUnreadCount])
  useEffect(() => { void load() }, [load])

  async function markRead(item: InAppNotification) {
    if (item.is_read) return item
    setBusy(true); setError('')
    try {
      const updated = await apiRequest<InAppNotification>(`/notifications/${item.id}/read/`, { method: 'PATCH' }, csrfToken)
      setItems((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
      const count = await apiRequest<{ unread_count: number }>('/notifications/unread-count/')
      onUnreadCount(count.unread_count)
      return updated
    } catch { setError('We could not update this notification. Please try again.'); return null }
    finally { setBusy(false) }
  }

  async function open(item: InAppNotification) {
    const read = await markRead(item)
    if (read) onOpen(read)
  }

  async function markAllRead() {
    setBusy(true); setError('')
    try {
      const result = await apiRequest<{ unread_count: number }>('/notifications/read-all/', { method: 'POST' }, csrfToken)
      const readAt = new Date().toISOString()
      setItems((current) => current.map((item) => item.is_read ? item : { ...item, is_read: true, read_at: readAt }))
      onUnreadCount(result.unread_count)
    } catch { setError('We could not update notifications. Please try again.') }
    finally { setBusy(false) }
  }

  const shown = group === 'all' ? items : items.filter((item) => groupOf(item) === group)
  const present = new Set(items.map(groupOf))
  return <section aria-labelledby="notifications-title" className="grid gap-5">
    <PageHeader level={1} headingId="notifications-title" title="Notifications" description="Updates, reminders and important activity. Private details always stay on their own page." action={items.some((item) => !item.is_read) ? <Button variant="secondary" disabled={busy} onClick={() => void markAllRead()}>Mark all as read</Button> : undefined} />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">{error}</p>}
    {items.length > 0 && <div role="group" aria-label="Filter notifications" className="flex flex-wrap gap-2">{groups.filter((item) => item.value === 'all' || present.has(item.value)).map((item) => <button key={item.value} aria-pressed={group === item.value} className={`min-h-9 rounded-full border px-3.5 text-sm font-medium transition ${group === item.value ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink hover:bg-brand-soft'}`} onClick={() => setGroup(item.value)}>{item.label}</button>)}</div>}
    {loading && items.length === 0 ? <LoadingCard label="Loading notifications…" />
      : items.length === 0 ? <EmptyState icon="check" title="All caught up" message="You’ve read every notification. New updates will appear here." />
        : <>
          <ul className="grid gap-3">{shown.map((item) => { const meta = groups.find((entry) => entry.value === groupOf(item))!; return <li key={item.id}>
            <article className={`notification-row ${item.is_read ? '' : 'is-unread'}`}>
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${meta.tone}`}><Icon name={meta.icon} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.title}</h3>{!item.is_read && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">Unread</span>}</div>
                <p className="mt-0.5 text-sm leading-6 text-muted">{item.message}</p>
                <time className="mt-1 block text-xs text-muted" dateTime={item.created_at}>{dateFormat.format(new Date(item.created_at))}</time>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row"><Button className="min-h-9 px-3 py-1.5 text-sm" disabled={busy} onClick={() => void open(item)}>Open</Button>{!item.is_read && <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" disabled={busy} onClick={() => void markRead(item)}>Mark read</Button>}</div>
            </article></li> })}</ul>
          {shown.length === 0 && <EmptyState icon="bell" title="Nothing here yet" message="Try another filter." />}
          {nextPage && <Button variant="secondary" className="justify-self-center" disabled={loading} onClick={() => { const page = new URL(nextPage).searchParams.get('page'); void load(Number(page), true) }}>Load more</Button>}
        </>}
  </section>
}
