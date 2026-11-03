import { useCallback, useEffect, useState } from 'react'
import { ApiError, apiRequest, type InAppNotification, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { PageHeader } from '../../components/PageHeader'

type Props = {
  onOpen: (notification: InAppNotification) => void
  onUnreadCount: (count: number) => void
}
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' })

export function NotificationInbox({ onOpen, onUnreadCount }: Props) {
  const [items, setItems] = useState<InAppNotification[]>([])
  const [nextPage, setNextPage] = useState<string | null>(null)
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
      const updated = await apiRequest<InAppNotification>(`/notifications/${item.id}/read/`, { method: 'PATCH' })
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
      const result = await apiRequest<{ unread_count: number }>('/notifications/read-all/', { method: 'POST' })
      const readAt = new Date().toISOString()
      setItems((current) => current.map((item) => item.is_read ? item : { ...item, is_read: true, read_at: readAt }))
      onUnreadCount(result.unread_count)
    } catch { setError('We could not update notifications. Please try again.') }
    finally { setBusy(false) }
  }

  return <section aria-labelledby="notifications-title" className="grid gap-5">
    <PageHeader level={1} headingId="notifications-title" title="Notifications" description="Private updates about your mentor connection, sessions, growth, shared prayer requests and devotional reviews." action={items.some((item) => !item.is_read) ? <Button variant="secondary" disabled={busy} onClick={() => void markAllRead()}>Mark all as read</Button> : undefined} />
    {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">{error}</p>}
    {loading && items.length === 0 ? <Card className="p-5" aria-live="polite">Loading notifications…</Card> : items.length === 0 ? <Card className="flex items-start gap-4 p-5 sm:p-6"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-ink" aria-hidden="true"><svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg></span><div><h3 className="section-title">All caught up</h3><p className="mt-1 text-sm leading-6 text-muted">You’ve read every notification. New updates will appear here.</p></div></Card> : <><ul className="grid gap-3">{items.map((item) => <li key={item.id}><Card className={`p-4 sm:p-5 ${item.is_read ? 'opacity-80' : 'border-l-4 border-l-accent-ink'}`}><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h3 className={`font-semibold ${item.is_read ? '' : 'text-ink'}`}>{item.title}</h3>{!item.is_read && <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-medium text-ink">Unread</span>}</div><p className="mt-1 text-sm leading-6 text-muted">{item.message}</p><time className="mt-2 block text-xs text-muted" dateTime={item.created_at}>{dateFormat.format(new Date(item.created_at))}</time></div><div className="flex gap-2"><Button className="px-3 py-2 text-sm" disabled={busy} onClick={() => void open(item)}>Open</Button>{!item.is_read && <Button className="bg-white px-3 py-2 text-sm text-ink ring-1 ring-ink/50" disabled={busy} onClick={() => void markRead(item)}>Mark read</Button>}</div></div></Card></li>)}</ul>{nextPage && <Button className="justify-self-center bg-white text-ink ring-1 ring-ink/50" disabled={loading} onClick={() => { const page = new URL(nextPage).searchParams.get('page'); void load(Number(page), true) }}>Load more</Button>}</>}
  </section>
}
