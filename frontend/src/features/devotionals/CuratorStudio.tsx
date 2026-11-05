import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type ManagedDevotional, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { StepForm } from '../../components/StepForm'
import { Card } from '../../components/Card'
import { TextAreaField, TextField } from '../../components/FormFields'
import { PageHeader } from '../../components/PageHeader'
import { notify } from '../../components/Feedback'

type Props = { csrfToken: string; initialItemId?: string | null; onInitialItemOpened?: () => void }
const spheres = [
  ['personal_growth', 'Personal Growth & Spiritual Disciplines'],
  ['calling', 'Academia, Career & Calling'],
  ['relationships', 'Relationships, Marriage & Family'],
  ['stewardship', 'Finances & Biblical Stewardship'],
  ['wellbeing', 'Physical Wellbeing & Temple Health'],
] as const
const labels: Record<ManagedDevotional['status'], string> = {
  draft: 'Draft', submitted_for_review: 'Submitted for review', returned_for_revision: 'Returned for revision',
  approved: 'Approved', published: 'Published', archived: 'Archived',
}
const errText = (error: unknown, action: 'load' | 'save' | 'update') => {
  if (error instanceof ApiError && error.status === 409) {
    return 'This item has changed workflow state. Refresh the list and review its current status.'
  }
  if (error instanceof ApiError) return error.message
  if (action === 'load') return 'We could not load your devotionals. Please try again.'
  return action === 'save'
    ? 'We could not save this devotional. Check the required fields and try again.'
    : 'We could not update this devotional. Please try again.'
}

export function CuratorStudio({ csrfToken, initialItemId, onInitialItemOpened }: Props) {
  const blank = (): Partial<ManagedDevotional> => ({
    title: '', publication_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }),
    scripture_reference: '', scripture_text: '', memory_verse: '', memory_verse_reference: '', body: '',
    theme: '', life_sphere: '', estimated_reading_minutes: 5, practical_application: '', elder_commentary: '', reflection_questions: [], status: 'draft',
    submitted_at: null, reviewed_at: null, reviewed_by: null, review_note: '', published_at: null, archived_at: null,
  })
  const [items, setItems] = useState<ManagedDevotional[]>([])
  const [form, setForm] = useState<Partial<ManagedDevotional>>(blank)
  const [selected, setSelected] = useState<string | null>(null)
  const [questions, setQuestions] = useState('')
  const [filter, setFilter] = useState('all')
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const page = await apiRequest<Page<ManagedDevotional>>(`/devotionals/manage/${filter === 'all' ? '' : `?status=${filter}`}`)
    setItems(page.results)
  }, [filter])
  useEffect(() => { void load().catch((cause) => setError(errText(cause, 'load'))) }, [load])
  useEffect(() => {
    if (!initialItemId) return
    void apiRequest<ManagedDevotional>(`/devotionals/manage/${initialItemId}/`).then((item) => {
      setSelected(item.id); setForm(item); setQuestions(item.reflection_questions.join('\n')); setNotice(''); onInitialItemOpened?.()
    }).catch(() => { setError('This devotional is no longer available to your account.'); onInitialItemOpened?.() })
  }, [initialItemId, onInitialItemOpened])

  function edit(item: ManagedDevotional) { setSelected(item.id); setForm(item); setQuestions(item.reflection_questions.join('\n')); setPreview(false); setNotice('') }
  function newDraft() { setSelected(null); setForm(blank()); setQuestions(''); setPreview(false); setNotice(''); setError('') }
  function update<K extends keyof ManagedDevotional>(key: K, value: ManagedDevotional[K]) { setForm((current) => ({ ...current, [key]: value })) }

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    const payload = { ...form, reflection_questions: questions.split('\n').map((q) => q.trim()).filter(Boolean) }
    try {
      const saved = await apiRequest<ManagedDevotional>(selected ? `/devotionals/manage/${selected}/` : '/devotionals/manage/', {
        method: selected ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }, csrfToken)
      setSelected(saved.id); setForm(saved); setQuestions(saved.reflection_questions.join('\n')); await load(); setNotice('Draft saved.')
    } catch (cause) { setError(errText(cause, 'save')) } finally { setBusy(false) }
  }
  function currentPayload() {
    return { ...form, reflection_questions: questions.split('\n').map((question) => question.trim()).filter(Boolean) }
  }
  async function action(name: 'submit' | 'publish' | 'archive', itemId = selected) {
    if (!itemId) return
    if (name === 'submit') {
      const missing = [
        ['Title', form.title],
        ['Publication date', form.publication_date],
        ['Theme', form.theme],
        ['Life sphere', form.life_sphere],
        ['Estimated reading time', form.estimated_reading_minutes],
        ['Scripture reference', form.scripture_reference],
        ['Devotional reading', form.body],
        ['Practical application', form.practical_application],
      ].filter(([, value]) => value === null || value === undefined || String(value).trim() === '').map(([label]) => label)
      if (missing.length) {
        setError(`Complete these fields before submitting for review: ${missing.join(', ')}.`)
        setNotice('')
        return
      }
    }
    setBusy(true); setError(''); setNotice('')
    try {
      if (name === 'submit') {
        const saved = await apiRequest<ManagedDevotional>(`/devotionals/manage/${itemId}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentPayload()),
        }, csrfToken)
        setSelected(saved.id)
        setForm(saved)
        setQuestions(saved.reflection_questions.join('\n'))
      }
      const saved = await apiRequest<ManagedDevotional>(`/devotionals/manage/${itemId}/${name}/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
      }, csrfToken)
      if (selected === itemId) setForm(saved)
      await load(); setNotice(`Status updated: ${labels[saved.status]}.`)
      if (saved.status === 'submitted_for_review' || saved.status === 'published') notify(saved.status === 'published' ? 'Devotional published' : 'Sent for review', { celebrate: true, announce: false })
    } catch (cause) { setError(errText(cause, 'update')) } finally { setBusy(false) }
  }

  const canEdit = !selected || form.status === 'draft' || form.status === 'returned_for_revision'
  return <section className="grid gap-5" aria-labelledby="studio-title">
    <PageHeader level={1} headingId="studio-title" eyebrow="Content workspace" title="Curator Studio" description="Create drafts, submit them for administrator review, then publish approved devotionals here." action={<p className="max-w-sm text-sm leading-6 text-muted">Scripture references are creator-supplied and are not automatically verified.</p>} />
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,0.9fr)_minmax(0,1.2fr)] xl:grid-cols-[minmax(20rem,0.95fr)_minmax(0,1.2fr)]">
      <Card className="p-4 sm:p-5 lg:sticky lg:top-6"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-semibold">Your library</h3><p className="mt-1 text-sm text-muted">Drafts and published work</p></div><Button variant="secondary" className="min-h-10 rounded-xl px-4 py-2 text-sm" onClick={newDraft}>New draft</Button></div>
        <label className="mt-5 grid gap-2 text-sm font-semibold" htmlFor="studio-status">Filter by status<select id="studio-status" className="min-h-12 rounded-xl border border-muted bg-white px-3 font-normal shadow-sm focus-visible:outline-2 focus-visible:outline-ink" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All content</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <ul className="mt-4 grid max-h-[24rem] gap-2 overflow-y-auto pr-1 sm:max-h-[30rem]">{items.map((item) => <li key={item.id}><button aria-current={selected === item.id ? 'true' : undefined} className={`w-full rounded-2xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-ink ${selected === item.id ? 'border-ink bg-brand-soft' : 'border-transparent hover:border-ink/10 hover:bg-canvas'}`} onClick={() => edit(item)}><span className="block font-semibold">{item.title || 'Untitled draft'}</span><span className="mt-2 inline-flex rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-ink">{labels[item.status]}</span><span className="mt-2 block text-xs text-muted">{item.publication_date}</span></button></li>)}</ul>
        {items.length === 0 && <div className="mt-4 rounded-2xl bg-canvas p-5"><p className="font-medium">No content in this view</p><p className="mt-1 text-sm text-muted">Create a draft to begin building a devotional.</p></div>}
      </Card>
      <Card variant="featured" className="min-w-0 p-4 sm:p-6 lg:p-7"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow text-xs font-bold uppercase">{selected ? 'Content details' : 'Start with a draft'}</p><h3 className="mt-1 text-xl font-semibold sm:text-2xl">{preview ? 'Reader preview' : selected ? 'Edit devotional' : 'Create devotional draft'}</h3>{selected && <p className="mt-2 inline-flex rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-ink">{labels[form.status ?? 'draft']}</p>}</div><div className="flex flex-wrap gap-2"><Button variant="secondary" className="min-h-10 rounded-xl px-4 py-2 text-sm" onClick={() => setPreview((value) => !value)}>{preview ? 'Back to editor' : 'Preview'}</Button>{selected && form.status === 'approved' && <Button type="button" disabled={busy} onClick={() => void action('publish')}>Publish devotional</Button>}</div></div>
        {preview ? <article className="mt-5 rounded-2xl border border-ink/10 bg-canvas/60 p-5 sm:p-8"><p className="text-sm font-semibold text-accent-ink">{form.life_sphere && spheres.find(([key]) => key === form.life_sphere)?.[1]}{form.theme ? ` · ${form.theme}` : ''}{form.estimated_reading_minutes ? ` · ${form.estimated_reading_minutes} min read` : ''}</p><h4 className="scripture mt-3 text-3xl font-semibold">{form.title || 'Untitled devotional'}</h4><p className="mt-5 font-semibold">{form.scripture_reference}</p>{form.scripture_text && <blockquote className="scripture mt-3 border-l-4 border-accent pl-5 text-xl leading-relaxed">{form.scripture_text}</blockquote>}<div className="mt-7 whitespace-pre-wrap text-base leading-8">{form.body}</div>{form.reflection_questions?.length ? <section className="mt-7"><h5 className="font-semibold">For reflection</h5><ol className="mt-3 list-decimal space-y-2 pl-6">{form.reflection_questions.map((question, index) => <li key={`${question}-${index}`}>{question}</li>)}</ol></section> : questions.trim() && <section className="mt-7"><h5 className="font-semibold">For reflection</h5><ol className="mt-3 list-decimal space-y-2 pl-6">{questions.split('\n').filter(Boolean).map((question, index) => <li key={`${question}-${index}`}>{question}</li>)}</ol></section>}{form.elder_commentary && <section className="mt-7 border-l-4 border-accent pl-5"><h5 className="font-semibold">Elder commentary</h5><p className="mt-2 whitespace-pre-wrap leading-7">{form.elder_commentary}</p></section>}<section className="mt-7 rounded-2xl bg-white p-5"><h5 className="font-semibold">Practical application</h5><p className="mt-2 whitespace-pre-wrap leading-7">{form.practical_application}</p></section></article> : <form className="mt-6 grid gap-4" onSubmit={save}>
          <StepForm stepped={!selected} label="New devotional" steps={[
            { title: 'Basic details', content: <>
          <TextField id="studio-title-field" label="Title" value={form.title ?? ''} onChange={(e) => update('title', e.target.value)} maxLength={200} required disabled={!canEdit} />
          <div className="grid gap-4 sm:grid-cols-2"><TextField id="studio-date" label="Publication date" type="date" value={form.publication_date ?? ''} onChange={(e) => update('publication_date', e.target.value)} required disabled={!canEdit} /><TextField id="studio-theme" label="Theme" value={form.theme ?? ''} onChange={(e) => update('theme', e.target.value)} maxLength={120} required disabled={!canEdit} /></div>
          <label className="grid gap-1.5 text-sm font-medium" htmlFor="studio-sphere">Life sphere<select id="studio-sphere" required disabled={!canEdit} className="min-h-11 rounded-lg border border-muted bg-white px-3 disabled:bg-canvas" value={form.life_sphere ?? ''} onChange={(e) => update('life_sphere', e.target.value)}><option value="">Choose a life sphere</option>{spheres.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <TextField id="studio-time" label="Estimated reading time (minutes)" type="number" min={1} max={60} value={form.estimated_reading_minutes ?? ''} onChange={(e) => update('estimated_reading_minutes', e.target.value === '' ? null : Number(e.target.value))} required disabled={!canEdit} />
            </> },
            { title: 'Scripture and devotional reading', content: <>
          <TextField id="studio-reference" label="Scripture reference" hint="Required before review. Enter a reference only; Phronesis does not verify references or supply Bible text." value={form.scripture_reference ?? ''} onChange={(e) => update('scripture_reference', e.target.value)} maxLength={255} disabled={!canEdit} />
          <TextAreaField id="studio-scripture" label="Creator-supplied Scripture text (optional)" value={form.scripture_text ?? ''} onChange={(e) => update('scripture_text', e.target.value)} rows={3} maxLength={30000} disabled={!canEdit} />
          <TextAreaField id="studio-reading" label="Devotional reading" value={form.body ?? ''} onChange={(e) => update('body', e.target.value)} rows={8} maxLength={50000} required disabled={!canEdit} />
            </> },
            { title: 'Reflection and application', content: <>
          <TextAreaField id="studio-questions" label="Reflection questions" hint="One question per line, up to 10." value={questions} onChange={(e) => setQuestions(e.target.value)} rows={4} disabled={!canEdit} />
          <TextAreaField id="studio-application" label="Practical application" value={form.practical_application ?? ''} onChange={(e) => update('practical_application', e.target.value)} rows={4} maxLength={10000} required disabled={!canEdit} />
          <TextAreaField id="studio-commentary" label="Elder commentary" hint="A short word of wisdom from an elder or pastor, shown with the reading." value={form.elder_commentary ?? ''} onChange={(e) => update('elder_commentary', e.target.value)} rows={3} maxLength={10000} disabled={!canEdit} />
          <div className="grid gap-4 sm:grid-cols-2"><TextField id="studio-memory-ref" label="Memory verse reference (optional)" value={form.memory_verse_reference ?? ''} onChange={(e) => update('memory_verse_reference', e.target.value)} maxLength={255} disabled={!canEdit} /><TextField id="studio-memory-text" label="Creator-supplied memory verse text (optional)" value={form.memory_verse ?? ''} onChange={(e) => update('memory_verse', e.target.value)} maxLength={10000} disabled={!canEdit} /></div>
            </> }
          ]} footer={<>
          {form.review_note && <p className="rounded-lg bg-canvas p-3 text-sm"><strong>Reviewer note:</strong> {form.review_note}</p>}
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}{notice && <p role="status" className="text-sm text-ink">{notice}</p>}
          <div className="flex flex-wrap gap-3">{canEdit && <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</Button>}{selected && ['draft', 'returned_for_revision'].includes(form.status ?? '') && <Button variant="secondary" type="button" disabled={busy} onClick={() => void action('submit')}>Submit for review</Button>}{selected && form.status === 'published' && <Button variant="secondary" type="button" disabled={busy} onClick={() => void action('archive')}>Archive</Button>}</div>
          <p className="text-xs leading-5 text-muted">References are not verified automatically. Enter only Scripture text the platform has permission to publish; no translation text is provided by this tool.</p>
          </>} />
        </form>}
      </Card>
    </div>
  </section>
}
