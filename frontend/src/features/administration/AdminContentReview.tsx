import { useCallback, useEffect, useState } from 'react'
import { ApiError, apiRequest, type ManagedDevotional, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextAreaField } from '../../components/FormFields'
import { PageHeader } from '../../components/PageHeader'
import { LoadingCard } from '../../components/Skeleton'

export function AdminContentReview({ csrfToken }: { csrfToken: string }) {
  const [items, setItems] = useState<ManagedDevotional[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const selected = items.find((item) => item.id === selectedId) ?? null

  const load = useCallback(async () => {
    setError('')
    try {
      const page = await apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?status=submitted_for_review')
      setItems(page.results)
      setSelectedId((current) => page.results.some((item) => item.id === current) ? current : page.results[0]?.id ?? null)
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 403
        ? 'Administrator access is required to review content.'
        : cause instanceof Error ? cause.message : 'We could not load submitted content. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function decide(action: 'approve-and-publish' | 'return') {
    if (!selected) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await apiRequest<ManagedDevotional>(`/devotionals/manage/${selected.id}/${action}/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'return' ? { note: reviewNote } : {}),
      }, csrfToken)
      setNotice(action === 'return'
        ? `${result.title} was returned to the curator for revision.`
        : `${result.title} is published. Mentees can read it on or after ${result.publication_date}.`)
      setReviewNote('')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not update this submission. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="grid gap-5" aria-labelledby="content-review-title">
    <PageHeader
      level={1}
      headingId="content-review-title"
      eyebrow="Administrator"
      title="Content review"
      description="Review curator submissions. Approving and publishing makes a devotional visible to mentees on its publication date."
    />
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-4 text-sm text-ink">{notice}</p>}
    {loading ? <LoadingCard label="Loading submitted content…" /> : items.length === 0
      ? <Card className="p-6"><h2 className="text-lg font-semibold">No submissions awaiting review</h2><p className="mt-2 text-sm text-muted">Curators’ submitted devotionals will appear here.</p></Card>
      : <div className="grid items-start gap-5 lg:grid-cols-[minmax(17rem,.75fr)_minmax(0,1.4fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Awaiting your decision ({items.length})</h2>
          <ul className="mt-3 grid gap-2">
            {items.map((item) => <li key={item.id}>
              <button
                type="button"
                aria-current={selectedId === item.id ? 'true' : undefined}
                className={`w-full rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-ink ${selectedId === item.id ? 'border-brand bg-brand-soft' : 'border-ink/10 hover:bg-canvas'}`}
                onClick={() => { setSelectedId(item.id); setReviewNote('') }}
              >
                <span className="block font-semibold">{item.title}</span>
                <span className="mt-1 block text-sm text-muted">{item.author_name || 'Curator'} · {item.publication_date}</span>
              </button>
            </li>)}
          </ul>
        </Card>
        {selected && <Card className="grid gap-5 p-5 sm:p-7">
          <div>
            <p className="text-sm font-semibold text-accent-ink">{selected.theme} · {selected.life_sphere.replaceAll('_', ' ')}</p>
            <h2 className="mt-1 text-2xl font-semibold">{selected.title}</h2>
            <p className="mt-2 text-sm text-muted">Submitted by {selected.author_name || 'Curator'} · Publication date {selected.publication_date}</p>
          </div>
          <section><h3 className="font-semibold">Scripture reference</h3><p className="mt-1">{selected.scripture_reference}</p>
            {selected.scripture_text && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-canvas p-4">{selected.scripture_text}</p>}
          </section>
          <section><h3 className="font-semibold">Devotional</h3><p className="mt-2 whitespace-pre-wrap leading-7">{selected.body}</p></section>
          {selected.memory_verse && <section><h3 className="font-semibold">Memory verse</h3><p className="mt-1 whitespace-pre-wrap">{selected.memory_verse}</p><p className="text-sm text-muted">{selected.memory_verse_reference}</p></section>}
          {selected.reflection_questions.length > 0 && <section><h3 className="font-semibold">Reflection questions</h3><ol className="mt-2 list-decimal space-y-1 pl-6">{selected.reflection_questions.map((question, index) => <li key={`${question}-${index}`}>{question}</li>)}</ol></section>}
          <section><h3 className="font-semibold">Practical application</h3><p className="mt-1 whitespace-pre-wrap">{selected.practical_application}</p></section>
          <div className="grid gap-3 border-t border-ink/10 pt-5">
            <p className="text-sm text-muted">Publishing makes this devotional available to mentees on or after its publication date.</p>
            <Button disabled={busy} onClick={() => void decide('approve-and-publish')}>{busy ? 'Publishing…' : 'Approve & publish for mentees'}</Button>
            <TextAreaField id="content-review-note" label="Revision note for curator" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={1000} rows={3} />
            <Button variant="secondary" disabled={busy || !reviewNote.trim()} onClick={() => void decide('return')}>Return for revision</Button>
          </div>
        </Card>}
      </div>}
  </section>
}
