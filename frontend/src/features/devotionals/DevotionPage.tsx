import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, formatPublicationDate, type Devotional, type Page, type ReadingProgress, type Reflection } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { TextAreaField } from '../../components/FormFields'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { Tabs, tabPanelProps } from '../../components/Tabs'
import { LoadingCard } from '../../components/Skeleton'
import { notify } from '../../components/Feedback'
import { usePersistentState } from '../../lib/persist'
import { BackLink } from '../../components/BackLink'

export const lifeSpheres = [
  ['personal_growth', 'Personal Growth & Spiritual Disciplines'], ['calling', 'Academia, Career & Calling'],
  ['relationships', 'Relationships, Marriage & Family'], ['stewardship', 'Finances & Biblical Stewardship'],
  ['wellbeing', 'Physical Wellbeing & Temple Health'],
] as const
const timeZone = 'Africa/Dar_es_Salaam'
type View = 'today' | 'week' | 'saved' | 'reflections'
const views: { value: View; label: string }[] = [
  { value: 'today', label: 'Today' }, { value: 'week', label: 'This Week' }, { value: 'saved', label: 'Saved' }, { value: 'reflections', label: 'My Reflections' },
]

export function messageFor(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Your account cannot make this change.'
  if (error instanceof ApiError && error.status === 404) return 'This devotional is not available.'
  return 'We could not load or save this information. Please try again.'
}

/** Monday of the current East Africa Time week, as YYYY-MM-DD. */
function weekStart() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  const [year, month, day] = today.split('-').map(Number)
  const base = Date.UTC(year, month - 1, day)
  return new Date(base - ((new Date(base).getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10)
}

const sphereLabel = (value: string) => lifeSpheres.find(([key]) => key === value)?.[1] ?? value.replaceAll('_', ' ')

function DevotionalReader({ devotional, csrfToken, streak, onCompleted, onBack }: {
  devotional: Devotional; csrfToken: string; streak: number | null; onCompleted: () => void; onBack?: () => void
}) {
  const [reflection, setReflection] = useState<Reflection | null>(null)
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(devotional.is_completed)
  const [saved, setSaved] = useState(Boolean(devotional.is_saved))
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    apiRequest<{ reflection: Reflection | null }>(`/devotionals/${devotional.id}/reflection/`)
      .then(({ reflection: result }) => { if (active) { setReflection(result); setDraft(result?.text ?? '') } })
      .catch((cause) => { if (active && !(cause instanceof ApiError && cause.status === 404)) setError(messageFor(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [devotional.id])

  async function saveReflection(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError('')
    try {
      const { reflection: result } = await apiRequest<{ reflection: Reflection }>(`/devotionals/${devotional.id}/reflection/`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: draft }),
      }, csrfToken)
      setReflection(result)
    } catch (cause) { setError(messageFor(cause)) } finally { setSaving(false) }
  }
  async function deleteReflection() {
    setSaving(true); setError('')
    try {
      await apiRequest<void>(`/devotionals/${devotional.id}/reflection/`, { method: 'DELETE' }, csrfToken)
      setReflection(null); setDraft('')
    } catch (cause) { setError(messageFor(cause)) } finally { setSaving(false) }
  }
  async function markComplete() {
    setSaving(true); setError('')
    try {
      await apiRequest(`/devotionals/${devotional.id}/complete/`, { method: 'POST' }, csrfToken)
      setDone(true); onCompleted(); notify('Reading completed', { celebrate: true })
    } catch (cause) { setError(messageFor(cause)) } finally { setSaving(false) }
  }
  async function toggleSaved() {
    setError('')
    try {
      await apiRequest(`/devotionals/${devotional.id}/save/`, { method: saved ? 'DELETE' : 'PUT' }, csrfToken)
      setSaved(!saved)
    } catch (cause) { setError(messageFor(cause)) }
  }

  const details = [devotional.life_sphere && sphereLabel(devotional.life_sphere), devotional.theme, devotional.estimated_reading_minutes && `${devotional.estimated_reading_minutes} min read`].filter(Boolean).join(' · ')
  return <div className="grid gap-5">
    {onBack && <BackLink to="Devotionals" onClick={onBack} />}
    <section className="devotion-hero" aria-labelledby={`devotion-${devotional.id}`}>
      <div className="devotion-art absolute inset-0" aria-hidden="true"><span className="devotion-art-cross">✝</span><span className="devotion-art-hill devotion-art-hill-one" /><span className="devotion-art-hill devotion-art-hill-two" /></div>
      <p className="pr-24 text-xs font-semibold uppercase tracking-[.12em] text-[#f2d985]">{formatPublicationDate(devotional.publication_date)}</p>
      <h2 id={`devotion-${devotional.id}`} className="mt-2 pr-20 text-2xl font-semibold leading-snug text-white sm:text-3xl">{devotional.title}</h2>
      {devotional.scripture_reference && <p className="mt-1 text-white/85">{devotional.scripture_reference}</p>}
      {details && <p className="mt-3 text-sm text-white/70">{details}</p>}
      <button className="devotion-save" aria-pressed={saved} onClick={() => void toggleSaved()}><Icon name="book" className="size-4" />{saved ? 'Saved' : 'Save'}</button>
    </section>

    <Card className="p-6 sm:p-8">
      {devotional.scripture_text && <section><h3 className="section-title">Scripture</h3><blockquote className="scripture mt-3 border-l-4 border-accent pl-4 text-xl leading-relaxed">{devotional.scripture_text}</blockquote>{devotional.scripture_reference && <p className="mt-2 text-sm text-muted">{devotional.scripture_reference}</p>}</section>}
      {devotional.memory_verse && <section className="mt-6 rounded-xl bg-accent-soft p-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-accent-ink">Memory verse{devotional.memory_verse_reference ? ` · ${devotional.memory_verse_reference}` : ''}</h3><p className="scripture mt-2 text-lg leading-relaxed">{devotional.memory_verse}</p></section>}
      <div className="reading-content mt-7 whitespace-pre-wrap leading-8">{devotional.body}</div>
      {devotional.elder_commentary && <section className="mt-8 rounded-xl border-l-4 border-brand bg-brand-soft p-5"><h3 className="font-semibold text-brand">Elder commentary</h3><p className="mt-2 whitespace-pre-wrap leading-7">{devotional.elder_commentary}</p>{devotional.author_name && <p className="mt-2 text-sm text-muted">— {devotional.author_name}</p>}</section>}
      {devotional.reflection_questions.length > 0 && <section className="mt-8"><h3 className="text-lg font-semibold">For reflection</h3><ol className="mt-3 list-decimal space-y-2 pl-6 leading-7">{devotional.reflection_questions.map((question, index) => <li key={`${index}-${question}`}>{question}</li>)}</ol></section>}
      {devotional.practical_application && <section className="mt-8 rounded-xl bg-canvas p-5"><h3 className="text-lg font-semibold">Practical application</h3><p className="mt-2 whitespace-pre-wrap leading-7">{devotional.practical_application}</p></section>}
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-ink/10 pt-5">
        <Button key={done ? 'done' : 'open'} className={done ? 'celebrate' : ''} disabled={saving || done} onClick={markComplete}>{done ? 'Reading completed' : 'Mark as read'}</Button>
        {streak !== null && <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1.5 text-sm font-semibold text-orange-700"><Icon name="flame" className="size-4" />{streak}-day streak</span>}
      </div>
    </Card>

    <Card className="p-6 sm:p-8">
      <h2 className="section-title">Reflection</h2>
      <p className="mt-1 text-muted">What is God saying to you today?</p>
      <p className="mt-2 text-sm leading-6 text-muted">Only you can view this reflection. It is not shared with mentors or content curators.</p>
      {loading ? <p className="mt-5 text-muted" aria-live="polite">Loading your reflection…</p> : <form className="mt-5 grid gap-4" onSubmit={saveReflection}>
        <TextAreaField id={`reflection-${devotional.id}`} label="Reflection notes" hint="Write at your own pace. You can edit or delete this later." value={draft} onChange={(event) => setDraft(event.target.value)} rows={6} maxLength={10000} />
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-3"><Button type="submit" disabled={saving || !draft.trim()}>{saving ? 'Saving…' : reflection ? 'Save changes' : 'Save reflection'}</Button>{reflection && <Button variant="destructive" disabled={saving} onClick={deleteReflection}>Delete reflection</Button>}</div>
      </form>}
    </Card>
  </div>
}

function DevotionList({ items, emptyTitle, emptyMessage, onOpen }: { items: Devotional[]; emptyTitle: string; emptyMessage: string; onOpen: (item: Devotional) => void }) {
  if (!items.length) return <EmptyState icon="book" title={emptyTitle} message={emptyMessage} />
  return <ul className="grid gap-3 sm:grid-cols-2">{items.map((item) => <li key={item.id}>
    <button className="dashboard-link-card h-full" onClick={() => onOpen(item)}>
      <span className="dashboard-link-card-icon bg-brand-soft text-brand"><Icon name="book" /></span>
      <span className="min-w-0 flex-1"><span className="block text-xs text-accent-ink">{formatPublicationDate(item.publication_date)}</span><span className="mt-0.5 block font-semibold">{item.title}</span><span className="block truncate text-sm text-muted">{item.scripture_reference}</span></span>
      {item.is_completed && <span className="shrink-0 text-xs font-semibold text-brand">Read</span>}
      <Icon name="chevron-right" className="size-4 shrink-0 text-muted" />
    </button>
  </li>)}</ul>
}

/** The Devotion area: today's reading, this week's, saved readings, private reflections, and the full archive. */
export function DevotionPage({ csrfToken, onCompleted }: { csrfToken: string; onCompleted?: () => void }) {
  const [view, setView] = usePersistentState<View>('devotion-view', 'today', ['today', 'week', 'saved', 'reflections'])
  const [daily, setDaily] = useState<Devotional | null>(null)
  const [dailyState, setDailyState] = useState<'loading' | 'ready' | 'none'>('loading')
  const [items, setItems] = useState<Devotional[]>([])
  const [reflections, setReflections] = useState<Reflection[]>([])
  const [archive, setArchive] = useState(false)
  const [sphereFilter, setSphereFilter] = useState('')
  const [themeFilter, setThemeFilter] = useState('')
  const [selected, setSelected] = useState<Devotional | null>(null)
  const [streak, setStreak] = useState<number | null>(null)
  const [error, setError] = useState('')

  const loadStreak = useCallback(() => {
    void apiRequest<ReadingProgress>('/progress/?page_size=1').then((progress) => setStreak(progress.stats?.currentStreakDays ?? null)).catch(() => setStreak(null))
  }, [])
  useEffect(() => {
    loadStreak()
    apiRequest<Devotional>('/devotionals/daily/').then((item) => { setDaily(item); setDailyState('ready') })
      .catch((cause) => { setDailyState('none'); if (!(cause instanceof ApiError && cause.status === 404)) setError(messageFor(cause)) })
  }, [loadStreak])
  useEffect(() => {
    setError('')
    if (view === 'week') {
      const params = new URLSearchParams()
      if (archive && sphereFilter) params.set('life_sphere', sphereFilter)
      if (archive && themeFilter.trim()) params.set('theme', themeFilter.trim())
      const path = archive ? `/devotionals/previous/${params.size ? `?${params}` : ''}` : '/devotionals/'
      void apiRequest<Page<Devotional>>(path).then((page) => {
        const monday = weekStart()
        setItems(archive ? page.results : page.results.filter((item) => item.publication_date >= monday))
      }).catch((cause) => setError(messageFor(cause)))
    }
    if (view === 'saved') void apiRequest<Page<Devotional>>('/devotionals/saved/').then((page) => setItems(page.results)).catch((cause) => setError(messageFor(cause)))
    if (view === 'reflections') void apiRequest<Page<Reflection>>('/reflections/').then((page) => setReflections(page.results)).catch((cause) => setError(messageFor(cause)))
  }, [view, archive, sphereFilter, themeFilter])

  function open(id: string) {
    setError('')
    void apiRequest<Devotional>(`/devotionals/${id}/`).then(setSelected).catch((cause) => setError(messageFor(cause)))
  }
  const completed = () => { loadStreak(); onCompleted?.() }
  const today = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(new Date())
  return <section className="grid gap-5" aria-labelledby="devotion-title">
    <PageHeader level={1} headingId="devotion-title" title="Devotionals" description="Scripture · Reflection · Application" action={<p className="text-sm text-muted">{today}</p>} />
    <Tabs label="Devotion sections" idPrefix="devotion" options={views} value={view} onChange={(next) => { setView(next); setSelected(null); setArchive(false) }} />
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    <div {...tabPanelProps('devotion', view)} className="grid gap-4 focus-visible:outline-none">
      {selected ? <DevotionalReader key={selected.id} devotional={selected} csrfToken={csrfToken} streak={streak} onCompleted={completed} onBack={() => setSelected(null)} />
        : view === 'today' ? (dailyState === 'loading' ? <LoadingCard label="Loading today’s devotional…" />
          : daily ? <DevotionalReader devotional={daily} csrfToken={csrfToken} streak={streak} onCompleted={completed} />
            : <EmptyState icon="book" title="Today’s devotional is not available yet" message="Please check again later, or read one from this week." />)
          : view === 'week' ? <>
            {archive && <div className="grid gap-4 rounded-xl bg-white p-4 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-medium" htmlFor="reader-sphere-filter">Filter by life sphere<select id="reader-sphere-filter" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={sphereFilter} onChange={(event) => setSphereFilter(event.target.value)}><option value="">All life spheres</option>{lifeSpheres.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="grid gap-1.5 text-sm font-medium" htmlFor="reader-theme-filter">Filter by theme<input id="reader-theme-filter" className="min-h-11 rounded-lg border border-muted bg-white px-3" maxLength={120} value={themeFilter} onChange={(event) => setThemeFilter(event.target.value)} /></label></div>}
            <DevotionList items={items} emptyTitle={archive ? 'No past devotionals found' : 'Nothing published this week yet'} emptyMessage={archive ? 'Try another life sphere or theme.' : 'Earlier devotionals are in the archive.'} onOpen={(item) => open(item.id)} />
            <Button variant="secondary" className="justify-self-start" onClick={() => setArchive(!archive)}>{archive ? 'Show this week only' : 'Browse all past devotionals'}</Button>
          </>
            : view === 'saved' ? <DevotionList items={items} emptyTitle="No saved devotionals" emptyMessage="Use Save on any reading to keep it here." onOpen={(item) => open(item.id)} />
              : reflections.length ? <ul className="grid gap-3">{reflections.map((item) => <li key={item.id}><button className="dashboard-link-card" onClick={() => open(item.devotional_id)}>
                <span className="dashboard-link-card-icon bg-accent-soft text-accent-ink"><Icon name="edit" /></span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{item.devotional_title}</span><span className="block text-xs text-muted">{formatPublicationDate(item.publication_date)}</span><span className="mt-1 line-clamp-2 block text-sm text-ink">{item.text}</span></span>
                <Icon name="chevron-right" className="size-4 shrink-0 text-muted" />
              </button></li>)}</ul>
                : <EmptyState icon="edit" title="No reflections yet" message="Your private reflections on each reading will gather here." />}
    </div>
  </section>
}
