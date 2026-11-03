import { useEffect, useState } from 'react'
import { apiRequest } from '../../lib/api'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard, TextAction } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Audit = { id: string; actor: string; action: string; target_type: string; outcome: string; created_at: string }
type Overview = { members_by_role: Record<Role, number>; accounts_by_status: Record<string, number>; pending_approvals: number; content_awaiting_review: number; active_mentor_assignments: number; recent_actions: Audit[] }
const roles: Role[] = ['mentee', 'mentor', 'curator', 'administrator']

export function AdminDashboard({ onNavigate }: { onNavigate: (key: 'manage' | 'administration') => void }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void apiRequest<Overview>('/admin/overview/')
      .then((data) => { if (active) setOverview(data) })
      .catch(() => { if (active) setError('System overview could not be loaded. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const totalUsers = overview ? Object.values(overview.accounts_by_status).reduce((sum, count) => sum + count, 0) : 0
  return <section className="grid gap-5" aria-labelledby="admin-dashboard-title">
    <PageHeader level={1} headingId="admin-dashboard-title" eyebrow="Platform governance" title="System Overview" description="A clear view of membership, reviews, assignments, and recent platform activity." />
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {loading && !overview ? <Card className="p-6" aria-live="polite">Loading system overview…</Card> : overview && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon="users" label="Total users" value={totalUsers} />
        <StatTile icon="shield" label="Pending approvals" value={overview.pending_approvals}
          action={overview.pending_approvals > 0 ? <p className="mt-2"><TextAction onClick={() => onNavigate('administration')}>Review accounts</TextAction></p> : undefined} />
        <StatTile icon="check" label="Content awaiting review" value={overview.content_awaiting_review}
          action={overview.content_awaiting_review > 0 ? <p className="mt-2"><TextAction onClick={() => onNavigate('manage')}>Review submitted content</TextAction></p> : undefined} />
        <StatTile icon="link" label="Active mentor assignments" value={overview.active_mentor_assignments} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,.8fr)]">
        <SectionCard title="Recent Activity" description="Latest governance actions recorded by the platform.">
          {overview.recent_actions.length ? <ul className="divide-y divide-ink/10">{overview.recent_actions.slice(0, 6).map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><p className="font-medium">{event.action.replaceAll('_', ' ')}</p><p className="text-sm text-muted">{event.actor} · {event.target_type} · {event.outcome}</p></div><time className="text-xs text-muted" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time></li>)}</ul>
            : <EmptyState icon="shield" title="No activity yet" message="Platform governance actions will appear here when recorded." />}
        </SectionCard>
        <SectionCard title="Membership by Role" description="Approved accounts across the platform.">
          <dl className="grid grid-cols-2 gap-2">{roles.map((role) => <div key={role} className="rounded-xl bg-canvas p-3"><dt className="text-sm capitalize text-muted">{role}</dt><dd className="mt-1 text-xl font-semibold text-brand">{overview.members_by_role[role]}</dd></div>)}</dl>
        </SectionCard>
      </div>
    </>}
  </section>
}
