import { useEffect, useState } from 'react'
import { apiRequest } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { PageHeader } from '../../components/PageHeader'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Audit = { id: string; actor: string; action: string; target_type: string; outcome: string; created_at: string }
type Overview = { members_by_role: Record<Role, number>; accounts_by_status: Record<string, number>; pending_approvals: number; content_awaiting_review: number; active_mentor_assignments: number; recent_actions: Audit[] }
const roles: Role[] = ['mentee', 'mentor', 'curator', 'administrator']

export function AdminDashboard({ onNavigate }: { onNavigate: (key: 'manage') => void }) {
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
        <Card className="dashboard-stat-card p-4"><p className="text-sm text-muted">Total users</p><p className="mt-1 text-2xl font-semibold text-brand">{totalUsers}</p></Card>
        <Card className="dashboard-stat-card p-4"><p className="text-sm text-muted">User roles</p><p className="mt-1 text-2xl font-semibold text-brand">{roles.length}</p></Card>
        <Card className="dashboard-stat-card p-4"><p className="text-sm text-muted">Mentor assignments</p><p className="mt-1 text-2xl font-semibold text-brand">{overview.active_mentor_assignments}</p></Card>
        <Card className="dashboard-stat-card p-4"><p className="text-sm text-muted">Pending reviews</p><p className="mt-1 text-2xl font-semibold text-brand">{overview.pending_approvals + overview.content_awaiting_review}</p><p className="mt-1 text-xs text-muted">{overview.pending_approvals} accounts · {overview.content_awaiting_review} content items</p>{overview.content_awaiting_review > 0 && <Button className="mt-3 min-h-10 px-3 py-2 text-sm" onClick={() => onNavigate('manage')}>Review submitted content</Button>}</Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,.8fr)]">
        <Card className="p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Recent Activity</h2><p className="mt-1 text-sm text-muted">Latest governance actions recorded by the platform.</p></div></div>
          {overview.recent_actions.length ? <ul className="mt-3 divide-y divide-ink/10">{overview.recent_actions.slice(0, 6).map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><p className="font-medium">{event.action.replaceAll('_', ' ')}</p><p className="text-sm text-muted">{event.actor} · {event.target_type} · {event.outcome}</p></div><time className="text-xs text-muted" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time></li>)}</ul> : <p className="mt-4 rounded-lg bg-canvas p-4 text-sm text-muted">Platform activity will appear here when recorded.</p>}
        </Card>
        <Card className="p-5"><h2 className="text-lg font-semibold">Membership by Role</h2><p className="mt-1 text-sm text-muted">Approved accounts across the platform.</p><dl className="mt-3 grid grid-cols-2 gap-2">{roles.map((role) => <div key={role} className="rounded-xl bg-canvas p-3"><dt className="text-sm capitalize text-muted">{role}</dt><dd className="mt-1 text-xl font-semibold text-brand">{overview.members_by_role[role]}</dd></div>)}</dl></Card>
      </div>
    </>}
  </section>
}
