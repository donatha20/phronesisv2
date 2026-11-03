import { useEffect, useState } from 'react'
import { apiRequest, type ManagedDevotional, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'

type Counts = { total: number; drafts: number; inReview: number; published: number }
const statusLabels: Record<ManagedDevotional['status'], string> = {
  draft: 'Draft', submitted_for_review: 'In review', returned_for_revision: 'Returned',
  approved: 'Approved', published: 'Published', archived: 'Archived',
}

export function CuratorDashboard({ onOpenContent }: { onOpenContent: (itemId?: string) => void }) {
  const [recent, setRecent] = useState<ManagedDevotional[]>([])
  const [counts, setCounts] = useState<Counts | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void Promise.all([
      apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?page_size=5'),
      apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?page_size=1&status=draft'),
      apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?page_size=1&status=submitted_for_review'),
      apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?page_size=1&status=published'),
    ]).then(([all, drafts, inReview, published]) => {
      if (!active) return
      setRecent(all.results)
      setCounts({ total: all.count, drafts: drafts.count, inReview: inReview.count, published: published.count })
    }).catch(() => { if (active) setError('Your content overview could not be loaded. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return <section className="grid gap-5" aria-label="Curator dashboard">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {loading && !counts ? <Card className="p-6" aria-live="polite">Loading your content…</Card> : counts && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Total Content', counts.total], ['Drafts', counts.drafts], ['In Review', counts.inReview], ['Published', counts.published],
        ].map(([label, value]) => <Card key={label} className="dashboard-stat-card p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold text-brand">{value}</p></Card>)}
      </div>
      <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Recent Uploads</h2><p className="mt-1 text-sm text-muted">Your latest devotional content.</p></div><Button onClick={() => onOpenContent()}>New Upload</Button></div>
        {recent.length ? <ul className="mt-4 grid gap-3 lg:grid-cols-2">{recent.map((item) => <li key={item.id}><article className="flex min-h-20 items-center gap-3 rounded-xl border border-ink/10 bg-white p-3"><span className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-soft text-xl text-brand" aria-hidden="true">✝</span><div className="min-w-0 flex-1"><h3 className="truncate font-semibold">{item.title || 'Untitled devotional'}</h3><p className="mt-1 truncate text-sm text-muted">{item.scripture_reference || 'Scripture reference not added'} · {item.publication_date}</p></div>{item.status === 'approved' ? <Button className="shrink-0 px-3 py-2 text-sm" onClick={() => onOpenContent(item.id)}>Publish</Button> : <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-ink">{statusLabels[item.status]}</span>}</article></li>)}</ul> : <p className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">You have no devotional content yet. Create a draft to get started.</p>}
      </Card>
    </>}
  </section>
}
