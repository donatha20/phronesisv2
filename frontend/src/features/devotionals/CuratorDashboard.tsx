import { useEffect, useState } from 'react'
import { ApiError, apiRequest, type ManagedDevotional, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { SectionCard, TextAction } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'
import { LoadingCard } from '../../components/Skeleton'
import { StatGrid } from '../../components/StatGrid'

type Counts = { inReview: number; episodes: number; resources: number }
const statusLabels: Record<ManagedDevotional['status'], string> = {
  draft: 'Draft', submitted_for_review: 'In review', returned_for_revision: 'Returned',
  approved: 'Approved', published: 'Published', archived: 'Archived',
}

export function CuratorDashboard({ onOpenContent, onNavigate }: { onOpenContent: (itemId?: string) => void; onNavigate: (tab: 'media' | 'library') => void }) {
  const [recent, setRecent] = useState<ManagedDevotional[]>([])
  const [counts, setCounts] = useState<Counts | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [todayMissing, setTodayMissing] = useState(false)

  useEffect(() => {
    let active = true
    void Promise.all([
      apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?page_size=5'),
      apiRequest<Page<ManagedDevotional>>('/devotionals/manage/?page_size=1&status=submitted_for_review'),
      apiRequest<Page<unknown>>('/media/episodes/?mine=1&page_size=1'),
      apiRequest<Page<unknown>>('/library/resources/?mine=1&page_size=1'),
    ]).then(([all, inReview, episodes, resources]) => {
      if (!active) return
      setRecent(all.results)
      setCounts({ inReview: inReview.count, episodes: episodes.count, resources: resources.count })
    }).catch(() => { if (active) setError('Your content overview could not be loaded. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    // Members see an empty Today page when nothing is published for the date; flag it so it can be scheduled.
    void apiRequest('/devotionals/daily/').catch((cause) => { if (active && cause instanceof ApiError && cause.status === 404) setTodayMissing(true) })
    return () => { active = false }
  }, [])

  return <section className="grid gap-5" aria-label="Curator dashboard">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {loading && !counts ? <LoadingCard label="Loading your content…" /> : counts && <>
      {todayMissing && <Card className="flex flex-wrap items-center justify-between gap-3 border-accent/40 bg-accent-soft p-4">
        <div className="min-w-0"><p className="font-semibold">No devotional is published for today</p><p className="text-sm text-muted">Members see an empty Today page until one is published for this date.</p></div>
        <Button className="min-h-10 px-4 py-2 text-sm" onClick={() => onOpenContent()}>Schedule one</Button>
      </Card>}
      <StatGrid count={3}>
        <StatTile icon="bell" label="In review" value={counts.inReview} hint="Waiting for an administrator" onClick={() => onOpenContent()} />
        <StatTile icon="video" label="Media episodes" value={counts.episodes} onClick={() => onNavigate('media')} />
        <StatTile icon="library" label="Library resources" value={counts.resources} onClick={() => onNavigate('library')} />
      </StatGrid>
      <SectionCard title="Recent Uploads" description="Your five latest devotionals." action={<span className="flex items-center gap-3"><TextAction onClick={() => onOpenContent()}>View all</TextAction><Button variant="secondary" className="min-h-10 px-4 py-2 text-sm" onClick={() => onOpenContent()}>New draft</Button></span>}>
        {recent.length ? <ul className="grid gap-3 lg:grid-cols-2">{recent.map((item) => <li key={item.id}><article className="flex min-h-20 items-center gap-3 rounded-xl border border-ink/10 bg-white p-3"><span className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Icon name="book" /></span><div className="min-w-0 flex-1"><h3 className="truncate font-semibold">{item.title || 'Untitled devotional'}</h3><p className="mt-1 truncate text-sm text-muted">{item.scripture_reference || 'Scripture reference not added'} · {item.publication_date}</p></div>{item.status === 'approved' ? <Button className="shrink-0 px-3 py-2 text-sm" onClick={() => onOpenContent(item.id)}>Publish</Button> : <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-ink">{statusLabels[item.status]}</span>}</article></li>)}</ul>
          : <EmptyState icon="edit" title="No devotional content yet" message="Create a draft to get started." />}
      </SectionCard>
    </>}
  </section>
}
