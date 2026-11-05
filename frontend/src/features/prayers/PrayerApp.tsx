import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { TextAreaField, TextField } from '../../components/FormFields'
import { Icon, type IconName } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { Tabs, tabPanelProps } from '../../components/Tabs'
import { LoadingCard } from '../../components/Skeleton'
import { notify } from '../../components/Feedback'
import { usePersistentState } from '../../lib/persist'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Visibility = 'private' | 'mentor_only' | 'community'
type Encouragement = { id: string; author_name: string; text: string; created_at: string }
type Prayer = { id: string; title: string; body: string; visibility: Visibility; status: 'active' | 'answered' | 'archived'; testimony: string; answered_at: string | null; created_at: string; mentee_name?: string; support_count?: number; has_prayed?: boolean; encouragements?: Encouragement[] }
type Props = { user: { role: Role }; csrfToken: string; initialPrayer?: { id: string; kind: string } | null; onInitialPrayerOpened?: () => void }
type View = 'mine' | 'answered' | 'shared' | 'mentor' | 'community'

const privacy: Record<Visibility, { label: string; description: string; icon: IconName; tone: string }> = {
  private: { label: 'Private', description: 'Only you can see it. Stored encrypted.', icon: 'shield', tone: 'bg-brand-soft text-brand' },
  mentor_only: { label: 'Mentor only', description: 'You and your assigned mentor.', icon: 'user', tone: 'bg-accent-soft text-accent-ink' },
  community: { label: 'Community intercession', description: 'Approved mentees and mentors can pray with you.', icon: 'users', tone: 'bg-sky-50 text-sky-800' },
}
const json = (body: unknown) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const shortDate = (value: string) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))
function safeMessage(error: unknown) { return error instanceof ApiError && error.status === 403 ? 'Your account is not allowed to make this change.' : 'We could not load or save prayer requests. Please try again.' }

function PrivacyBadge({ visibility }: { visibility: Visibility }) {
  const item = privacy[visibility]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${item.tone}`}><Icon name={item.icon} className="size-3.5" />{item.label}</span>
}

function PrayerForm({ editing, isMentee, canCommunity, hasMentor, csrfToken, onSaved, onCancel }: {
  editing: Prayer | null; isMentee: boolean; canCommunity: boolean; hasMentor: boolean; csrfToken: string; onSaved: () => void; onCancel: () => void
}) {
  const [title, setTitle] = useState(editing?.title ?? '')
  const [body, setBody] = useState(editing?.body ?? '')
  const [share, setShare] = useState<Visibility>(editing?.visibility ?? 'private')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const options = (Object.keys(privacy) as Visibility[]).filter((value) => value === 'private' || (value === 'mentor_only' ? isMentee : canCommunity))
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await apiRequest(editing ? `/prayers/${editing.id}/` : '/prayers/', { method: editing ? 'PATCH' : 'POST', ...json({ title, body, visibility: share }) }, csrfToken)
      onSaved()
    } catch (cause) { setError(safeMessage(cause)) } finally { setBusy(false) }
  }
  return <Card variant="featured" className="p-5 sm:p-7">
    <h2 className="section-title">{editing ? 'Edit prayer request' : 'New prayer request'}</h2>
    <form className="mt-4 grid gap-4" onSubmit={save}>
      <TextField id="prayer-title" label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextAreaField id="prayer-body" label="Prayer request" required rows={4} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
      <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Who can see this?</legend>
        <div className="grid gap-2 sm:grid-cols-3">{options.map((value) => <label key={value} className={`privacy-option ${share === value ? 'is-selected' : ''}`}>
          <input type="radio" name="prayer-visibility" className="sr-only" value={value} checked={share === value} onChange={() => setShare(value)} />
          <span className={`grid size-8 place-items-center rounded-lg ${privacy[value].tone}`}><Icon name={privacy[value].icon} className="size-4" /></span>
          <span><span className="block text-sm font-semibold">{privacy[value].label}</span><span className="block text-xs text-muted">{privacy[value].description}</span></span>
        </label>)}</div>
        {share === 'mentor_only' && !hasMentor && <p className="text-xs text-accent-ink">You are not connected with a mentor yet, so no one else will see this until you are.</p>}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex gap-3"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save prayer'}</Button><Button variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button></div>
    </form>
  </Card>
}

function Encouragements({ items, heading }: { items: Encouragement[]; heading: string }) {
  if (!items.length) return null
  return <section className="mt-4 grid gap-2" aria-label={heading}>{items.map((item) => <blockquote key={item.id} className="rounded-xl border-l-4 border-brand bg-brand-soft p-3"><p className="whitespace-pre-wrap text-sm">{item.text}</p><footer className="mt-1 text-xs text-muted">{item.author_name} · {shortDate(item.created_at)}</footer></blockquote>)}</section>
}

export function PrayerApp({ user, csrfToken, initialPrayer, onInitialPrayerOpened }: Props) {
  const isMentee = user.role === 'mentee'
  const canCommunity = isMentee || user.role === 'mentor'
  const views: { value: View; label: string }[] = [
    { value: 'mine', label: 'My Prayers' }, { value: 'answered', label: 'Answered' },
    ...(isMentee ? [{ value: 'shared' as const, label: 'Shared with Mentor' }] : []),
    ...(user.role === 'mentor' ? [{ value: 'mentor' as const, label: 'Mentee Requests' }] : []),
    ...(canCommunity ? [{ value: 'community' as const, label: 'Community' }] : []),
  ]
  const [view, setView] = usePersistentState<View>(`prayer-view:${user.role}`, 'mine', ['mine', 'answered', 'shared', 'mentor', 'community'])
  const [showArchived, setShowArchived] = useState(false)
  const [items, setItems] = useState<Prayer[]>([])
  const [composing, setComposing] = useState(false)
  const [editing, setEditing] = useState<Prayer | null>(null)
  const [answering, setAnswering] = useState<string | null>(null)
  const [testimony, setTestimony] = useState('')
  const [encouragement, setEncouragement] = useState<Record<string, string>>({})
  const [hasMentor, setHasMentor] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [focusedId, setFocusedId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const path = view === 'mentor' ? '/prayers/mentor/' : view === 'community' ? '/prayers/community/'
        : view === 'answered' ? '/prayers/?status=answered' : view === 'shared' ? '/prayers/?visibility=mentor_only'
          : `/prayers/?status=${showArchived ? 'archived' : 'active'}`
      setItems((await apiRequest<Page<Prayer>>(path)).results.filter((item) => view !== 'shared' || item.status !== 'archived'))
    } catch (cause) { setError(safeMessage(cause)); setItems([]) } finally { setLoading(false) }
  }, [view, showArchived])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (isMentee) void apiRequest<{ id: string } | null>('/growth/mentee/mentor/').then((assignment) => setHasMentor(Boolean(assignment))).catch(() => setHasMentor(false))
  }, [isMentee])
  useEffect(() => {
    if (!initialPrayer) return
    let active = true
    setView(user.role === 'mentor' && initialPrayer.kind === 'prayer_mentor_shared' ? 'mentor' : 'mine')
    apiRequest<Prayer>(`/prayers/${initialPrayer.id}/`)
      .then((prayer) => { if (active) { setFocusedId(initialPrayer.id); if (prayer.status === 'answered' && user.role !== 'mentor') setView('answered') } })
      .catch(() => { if (active) setError('This prayer request is no longer available to your account.') })
      .finally(() => { if (active) onInitialPrayerOpened?.() })
    return () => { active = false }
  }, [initialPrayer])
  useEffect(() => {
    if (!focusedId || !items.some((item) => item.id === focusedId)) return
    document.getElementById(`prayer-${focusedId}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }, [focusedId, items])

  async function run(work: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setNotice('')
    try { await work(); setNotice(success); await load() } catch (cause) { setError(safeMessage(cause)) } finally { setBusy(false) }
  }
  const answer = (id: string) => run(async () => { await apiRequest(`/prayers/${id}/answer/`, { method: 'POST', ...json({ testimony }) }, csrfToken); setAnswering(null); setTestimony(''); notify('Prayer answered — praise God', { celebrate: true, announce: false }) }, 'Marked as answered. Praise God!')
  const archive = (id: string) => run(() => apiRequest(`/prayers/${id}/archive/`, { method: 'POST' }, csrfToken), 'Prayer request archived.')
  const pray = (item: Prayer) => run(() => apiRequest(`/prayers/${view === 'mentor' ? 'mentor' : 'community'}/${item.id}/pray/`, { method: item.has_prayed ? 'DELETE' : 'POST' }, csrfToken), item.has_prayed ? 'You are no longer marked as praying.' : 'Thank you for praying.')
  const encourage = (event: FormEvent, item: Prayer) => {
    event.preventDefault()
    void run(async () => { await apiRequest(`/prayers/mentor/${item.id}/encouragements/`, { method: 'POST', ...json({ text: encouragement[item.id] ?? '' }) }, csrfToken); setEncouragement((value) => ({ ...value, [item.id]: '' })) }, 'Encouragement sent. Only your mentee can read it.')
  }
  const formOpen = composing || editing !== null
  const empty = { mine: showArchived ? 'No archived prayer requests.' : 'No prayer requests match these filters.', answered: 'Answered prayers and praise reports will gather here.', shared: 'Requests you share with your mentor will appear here.', mentor: 'No requests have been shared with you by your assigned mentees.', community: 'No community prayer requests are currently shared.' }[view]

  return <section aria-labelledby="prayer-heading" className="grid gap-5">
    <PageHeader fab level={1} headingId="prayer-heading" title="Prayer Vault" description="A private space for your prayers. Share only what you choose, with whom you choose." action={!formOpen ? <Button onClick={() => { setComposing(true); setNotice('') }}><Icon name="plus" className="mr-1.5 size-4" />New Prayer</Button> : undefined} />
    {formOpen && <PrayerForm key={editing?.id ?? 'new'} editing={editing} isMentee={isMentee} canCommunity={canCommunity} hasMentor={hasMentor} csrfToken={csrfToken}
      onSaved={() => { setComposing(false); setEditing(null); setNotice('Prayer request saved.'); void load() }} onCancel={() => { setComposing(false); setEditing(null) }} />}
    <Tabs label="Prayer sections" idPrefix="prayers" options={views} value={view} onChange={(next) => { setView(next); setError(''); setNotice(''); setAnswering(null) }} />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">{error}</p>}{notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    <div {...tabPanelProps('prayers', view)} className="grid gap-4 focus-visible:outline-none">
      {view === 'mine' && <label className="flex items-center gap-2 justify-self-end text-sm text-muted"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label>}
      {view === 'community' && <p className="rounded-xl bg-canvas p-4 text-sm leading-6">These requests were deliberately shared with approved mentees and mentors. Please treat them with care.</p>}
      {view === 'mentor' && <p className="rounded-xl bg-canvas p-4 text-sm leading-6">Your mentees chose to share these with you alone. Encouragement you write is visible only to that mentee.</p>}
      {loading ? <LoadingCard label="Loading prayer requests…" />
        : items.length === 0 ? <EmptyState icon="heart" title={empty} />
          : <ul className="grid gap-4 lg:grid-cols-2">{items.map((item) => <li key={item.id}><Card id={`prayer-${item.id}`} className={`flex h-full flex-col p-5 ${focusedId === item.id ? 'ring-2 ring-brand' : ''}`}>
            <div className="flex flex-wrap items-center gap-2">
              {view === 'mentor' ? <span className="text-sm font-semibold text-accent-ink">{item.mentee_name}</span> : <PrivacyBadge visibility={item.visibility} />}
              {item.status === 'answered' && <span className="answered-glow rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Answered</span>}
              <span className="ml-auto text-xs text-muted">{shortDate(item.created_at)}</span>
            </div>
            <h3 className="mt-3 card-title">{item.title}</h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{item.body}</p>
            {item.status === 'answered' && <div className="mt-4 rounded-xl bg-accent-soft p-4"><h4 className="text-sm font-semibold text-accent-ink">Praise report{item.answered_at ? ` · ${shortDate(item.answered_at)}` : ''}</h4>{item.testimony ? <p className="scripture mt-1 whitespace-pre-wrap leading-7">{item.testimony}</p> : <p className="mt-1 text-sm text-muted">Marked as answered.</p>}</div>}
            {(item.support_count ?? 0) > 0 && <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted"><Icon name="heart" className="size-4 text-rose-500" />{item.support_count} praying with {view === 'mine' || view === 'answered' || view === 'shared' ? 'you' : 'them'}</p>}
            <Encouragements items={item.encouragements ?? []} heading={view === 'mentor' ? 'Your encouragement' : 'Encouragement from your mentor'} />
            <div className="mt-auto pt-4">
              {(view === 'mine' || view === 'shared') && item.status !== 'archived' && (answering === item.id
                ? <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void answer(item.id) }}><TextAreaField id={`testimony-${item.id}`} label="How did God answer?" hint="Optional. Your praise report stays with this request's privacy." rows={3} maxLength={5000} value={testimony} onChange={(e) => setTestimony(e.target.value)} /><div className="flex gap-2"><Button type="submit" disabled={busy}>Mark answered</Button><Button variant="secondary" onClick={() => setAnswering(null)}>Cancel</Button></div></form>
                : <div className="flex flex-wrap gap-2">
                  {item.status === 'active' && <Button className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => { setAnswering(item.id); setTestimony('') }}>Mark answered</Button>}
                  <Button variant="secondary" className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => { setEditing(item); setComposing(false); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>Edit</Button>
                  <Button variant="tertiary" className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => void archive(item.id)}>Archive</Button>
                </div>)}
              {view === 'answered' && <Button variant="tertiary" className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => void archive(item.id)}>Archive</Button>}
              {view === 'community' && <Button className="min-h-10 px-4 py-2 text-sm" variant={item.has_prayed ? 'secondary' : 'primary'} disabled={busy || item.status === 'answered'} onClick={() => void pray(item)}>{item.has_prayed ? 'I’m praying · Remove' : 'I’m praying'}</Button>}
              {view === 'mentor' && <div className="grid gap-3">
                {item.status === 'active' && <Button className="min-h-10 justify-self-start px-4 py-2 text-sm" variant={item.has_prayed ? 'secondary' : 'primary'} disabled={busy} onClick={() => void pray(item)}>{item.has_prayed ? 'Praying with you · Remove' : 'Praying with you'}</Button>}
                <form className="grid gap-2" onSubmit={(event) => encourage(event, item)}><TextAreaField id={`encourage-${item.id}`} label="Write encouragement" hint="Confidential: only this mentee can read it." rows={2} maxLength={2000} required value={encouragement[item.id] ?? ''} onChange={(e) => setEncouragement((value) => ({ ...value, [item.id]: e.target.value }))} /><Button type="submit" variant="secondary" className="min-h-10 justify-self-start px-4 py-2 text-sm" disabled={busy || !(encouragement[item.id] ?? '').trim()}>Send encouragement</Button></form>
              </div>}
            </div>
          </Card></li>)}</ul>}
    </div>
  </section>
}
