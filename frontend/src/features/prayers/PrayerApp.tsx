import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextAreaField, TextField } from '../../components/FormFields'
import { PageHeader } from '../../components/PageHeader'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Prayer = { id: string; title: string; body: string; visibility: 'private' | 'mentor_only' | 'community'; status: 'active' | 'answered' | 'archived'; testimony: string; answered_at: string | null; created_at: string; mentee_name?: string; support_count?: number; has_prayed?: boolean }
type Props = { user: { role: Role }; csrfToken: string; initialPrayer?: { id: string; kind: string } | null; onInitialPrayerOpened?: () => void }
type Tab = 'mine' | 'mentor' | 'community'

function safeMessage(error: unknown) { return error instanceof ApiError && error.status === 403 ? 'Your account is not allowed to make this change.' : 'We could not load or save prayer requests. Please try again.' }

export function PrayerApp({ user, csrfToken, initialPrayer, onInitialPrayerOpened }: Props) {
  const [tab, setTab] = useState<Tab>('mine')
  const [items, setItems] = useState<Prayer[]>([])
  const [status, setStatus] = useState('')
  const [visibility, setVisibility] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [share, setShare] = useState<'private' | 'mentor_only' | 'community'>('private')
  const [editing, setEditing] = useState<string | null>(null)
  const [testimony, setTestimony] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const isMentee = user.role === 'mentee'
  const canCommunity = isMentee || user.role === 'mentor'

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const params = new URLSearchParams()
      if (tab === 'mine') { if (status) params.set('status', status); if (visibility) params.set('visibility', visibility); if (from) params.set('date_from', from); if (to) params.set('date_to', to) }
      const path = tab === 'mine' ? '/prayers/' : tab === 'mentor' ? '/prayers/mentor/' : '/prayers/community/'
      const page = await apiRequest<Page<Prayer>>(`${path}${params.size ? `?${params}` : ''}`)
      setItems(page.results)
    } catch (cause) { setError(safeMessage(cause)); setItems([]) } finally { setLoading(false) }
  }, [tab, status, visibility, from, to])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!initialPrayer) return
    let active = true
    setTab(user.role === 'mentor' && initialPrayer.kind === 'prayer_mentor_shared' ? 'mentor' : 'mine')
    apiRequest<Prayer>(`/prayers/${initialPrayer.id}/`)
      .then(() => { if (active) setFocusedId(initialPrayer.id) })
      .catch(() => { if (active) setError('This prayer request is no longer available to your account.') })
      .finally(() => { if (active) onInitialPrayerOpened?.() })
    return () => { active = false }
  }, [initialPrayer])
  useEffect(() => {
    if (!focusedId || !items.some((item) => item.id === focusedId)) return
    document.getElementById(`prayer-${focusedId}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }, [focusedId, items])

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const saved = await apiRequest<Prayer>(editing ? `/prayers/${editing}/` : '/prayers/', { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, body, visibility: share }) }, csrfToken)
      setTitle(''); setBody(''); setShare('private'); setEditing(null); setNotice('Prayer request saved.'); await load()
      if (saved.status === 'archived') setNotice('Prayer request saved.')
    } catch (cause) { setError(safeMessage(cause)) } finally { setBusy(false) }
  }
  function edit(item: Prayer) { setEditing(item.id); setTitle(item.title); setBody(item.body); setShare(item.visibility); setNotice('') }
  async function action(id: string, name: 'answer' | 'archive') {
    setBusy(true); setError(''); setNotice('')
    try { await apiRequest(`/prayers/${id}/${name}/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: name === 'answer' ? JSON.stringify({ testimony: testimony[id] ?? '' }) : undefined }, csrfToken); setNotice(name === 'answer' ? 'Marked as answered.' : 'Prayer request archived.'); await load() }
    catch (cause) { setError(safeMessage(cause)) } finally { setBusy(false) }
  }
  async function support(item: Prayer) {
    setBusy(true); setError('')
    try { await apiRequest(`/prayers/community/${item.id}/pray/`, { method: item.has_prayed ? 'DELETE' : 'POST' }, csrfToken); await load() }
    catch (cause) { setError(safeMessage(cause)) } finally { setBusy(false) }
  }
  const tabs: { key: Tab; label: string }[] = [{ key: 'mine', label: 'My prayers' }, ...(user.role === 'mentor' ? [{ key: 'mentor' as const, label: 'Mentee requests' }] : []), ...(canCommunity ? [{ key: 'community' as const, label: 'Community' }] : [])]

  return <section aria-labelledby="prayer-heading" className="grid gap-6">
    <PageHeader level={1} headingId="prayer-heading" title="Prayer & intercession" description="Keep personal requests, share intentionally, and support requests shared with the community." />
    <nav aria-label="Prayer sections" className="grid grid-cols-2 gap-2 rounded-2xl border border-ink/10 bg-white p-2 sm:flex sm:flex-wrap">{tabs.map(({ key, label }) => <button key={key} aria-current={tab === key ? 'page' : undefined} className={`min-h-11 rounded-xl px-3 py-2 text-left text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-ink sm:px-4 ${tab === key ? 'bg-brand text-white ring-1 ring-brand shadow-sm' : 'text-muted hover:bg-brand-soft'}`} onClick={() => { setTab(key); setError(''); setNotice('') }}>{label}</button>)}</nav>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">{error}</p>}{notice && <p role="status" className="text-ink">{notice}</p>}
    {tab === 'mine' && <>
      <Card variant="featured" className="p-5 sm:p-7"><h3 className="text-xl font-semibold">{editing ? 'Edit prayer request' : 'Add a prayer request'}</h3><p className="mt-2 text-sm text-muted">Private requests are visible only to you. Mentor-only requests are visible to your assigned active mentor. Community requests are visible to approved mentees and mentors.</p>
        <form className="mt-5 grid gap-4" onSubmit={save}><TextField id="prayer-title" label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /><TextAreaField id="prayer-body" label="Prayer request" required rows={5} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} /><label className="grid gap-1.5 text-sm font-medium" htmlFor="prayer-visibility">Who can see this?<select id="prayer-visibility" className="min-h-11 rounded-lg border border-muted bg-white px-3 focus-visible:outline-2 focus-visible:outline-ink" value={share} onChange={(e) => setShare(e.target.value as typeof share)}><option value="private">Only me</option>{isMentee && <option value="mentor_only">My assigned mentor</option>}{canCommunity && <option value="community">Community intercession</option>}</select></label><div className="flex gap-3"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save prayer'}</Button>{editing && <Button disabled={busy} className="bg-white text-ink ring-1 ring-ink/50" onClick={() => { setEditing(null); setTitle(''); setBody('') }}>Cancel</Button>}</div></form>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium">Status<select aria-label="Filter by status" className="mt-1 block min-h-11 w-full rounded-lg border border-muted bg-white px-3" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="answered">Answered</option><option value="archived">Archived</option></select></label><label className="text-sm font-medium">Visibility<select aria-label="Filter by visibility" className="mt-1 block min-h-11 w-full rounded-lg border border-muted bg-white px-3" value={visibility} onChange={(e) => setVisibility(e.target.value)}><option value="">All visibility</option><option value="private">Only me</option>{isMentee && <option value="mentor_only">My assigned mentor</option>}{canCommunity && <option value="community">Community</option>}</select></label><TextField id="prayer-from" label="Created from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><TextField id="prayer-to" label="Created to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
    </>}
    {tab === 'community' && <p className="rounded-lg bg-canvas p-4 text-sm leading-6">These requests were deliberately shared with approved mentees and mentors. Please treat them with care.</p>}
    {loading ? <Card className="p-6" aria-live="polite">Loading prayer requests…</Card> : items.length === 0 ? <Card className="p-6 text-muted">{tab === 'mine' ? 'No prayer requests match these filters.' : tab === 'mentor' ? 'No requests have been shared with you by your assigned mentees.' : 'No community prayer requests are currently shared.'}</Card> : <div className="grid gap-4">{items.map((item) => <Card id={`prayer-${item.id}`} key={item.id} className={`p-5 sm:p-6 ${focusedId === item.id ? 'ring-2 ring-ink' : ''}`}><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-accent-ink">{tab === 'mentor' ? item.mentee_name : item.visibility.replace('_', ' ')} · {item.status}</p><h3 className="mt-2 text-xl font-semibold">{item.title}</h3></div>{tab === 'community' && <span className="text-sm text-muted">{item.support_count ?? 0} praying</span>}</div><p className="mt-4 whitespace-pre-wrap leading-7">{item.body}</p>{item.status === 'answered' && item.testimony && <div className="mt-4 rounded-lg bg-canvas p-4"><h4 className="font-semibold">Answered prayer</h4><p className="scripture mt-2 whitespace-pre-wrap leading-7">{item.testimony}</p></div>}
      {tab === 'mine' && <div className="mt-5 flex flex-wrap gap-3">{item.status !== 'archived' && <><Button variant="secondary" disabled={busy} onClick={() => edit(item)}>Edit</Button>{item.status === 'active' && <><label className="sr-only" htmlFor={`testimony-${item.id}`}>Optional testimony</label><input id={`testimony-${item.id}`} className="min-h-11 min-w-48 flex-1 rounded-lg border border-muted px-3" placeholder="Optional testimony" value={testimony[item.id] ?? ''} onChange={(e) => setTestimony((v) => ({ ...v, [item.id]: e.target.value }))} /><Button disabled={busy} onClick={() => void action(item.id, 'answer')}>Mark answered</Button></>}<Button variant="secondary" disabled={busy} onClick={() => void action(item.id, 'archive')}>Archive</Button></>}</div>}
      {tab === 'community' && <Button className="mt-5" disabled={busy || item.status === 'answered'} onClick={() => void support(item)}>{item.has_prayed ? 'I’m praying · Remove' : 'I’m praying'}</Button>}</Card>)}</div>}
  </section>
}
