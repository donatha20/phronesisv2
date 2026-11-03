import { useEffect, useState } from 'react'
import { apiRequest, type ManagedDevotional, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { SectionCard } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'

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
        <StatTile icon="book" label="Total Content" value={counts.total} />
        <StatTile icon="edit" label="Drafts" value={counts.drafts} />
        <StatTile icon="bell" label="In Review" value={counts.inReview} />
        <StatTile icon="check" label="Published" value={counts.published} />
      </div>
      <SectionCard title="Recent Uploads" description="Your latest devotional content." action={<Button className="min-h-10 px-4 py-2 text-sm" onClick={() => onOpenContent()}>New Upload</Button>}>
        {recent.length ? <ul className="grid gap-3 lg:grid-cols-2">{recent.map((item) => <li key={item.id}><article className="flex min-h-20 items-center gap-3 rounded-xl border border-ink/10 bg-white p-3"><span className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Icon name="book" /></span><div className="min-w-0 flex-1"><h3 className="truncate font-semibold">{item.title || 'Untitled devotional'}</h3><p className="mt-1 truncate text-sm text-muted">{item.scripture_reference || 'Scripture reference not added'} · {item.publication_date}</p></div>{item.status === 'approved' ? <Button className="shrink-0 px-3 py-2 text-sm" onClick={() => onOpenContent(item.id)}>Publish</Button> : <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-ink">{statusLabels[item.status]}</span>}</article></li>)}</ul>
          : <EmptyState icon="edit" title="No devotional content yet" message="Create a draft to get started." />}
      </SectionCard>
    </>}
  </section>
}
