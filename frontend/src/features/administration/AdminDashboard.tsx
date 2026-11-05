import { useEffect, useState } from 'react'
import { apiRequest } from '../../lib/api'
import { EmptyState } from '../../components/EmptyState'
import { ActivityFeed, type ActivityRow } from '../../components/ActivityFeed'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard, TextAction } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'
import { LoadingCard } from '../../components/Skeleton'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type EncryptionStatus = { algorithm: string; active_key_id: string; key_ids: string[]; development_key: boolean; fields: { field: string; plaintext_rows: number; active_key_rows: number; older_key_rows: number }[] }
type Overview = { members_by_role: Record<Role, number>; accounts_by_status: Record<string, number>; pending_approvals: number; content_awaiting_review: number; active_mentor_assignments: number; recent_actions: ActivityRow[] }
const roles: Role[] = ['mentee', 'mentor', 'curator', 'administrator']

export function AdminDashboard({ onNavigate }: { onNavigate: (key: 'manage' | 'administration' | 'growth' | 'security') => void }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [encryption, setEncryption] = useState<EncryptionStatus | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void apiRequest<Overview>('/admin/overview/')
      .then((data) => { if (active) setOverview(data) })
      .catch(() => { if (active) setError('System overview could not be loaded. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    void apiRequest<EncryptionStatus>('/admin/security/encryption/').then((data) => { if (active && Array.isArray(data?.fields)) setEncryption(data) }).catch(() => undefined)
    return () => { active = false }
  }, [])

  return <section className="grid gap-5" aria-labelledby="admin-dashboard-title">
    <PageHeader level={1} headingId="admin-dashboard-title" eyebrow="Platform governance" title="System Overview" description="A clear view of membership, reviews, assignments, and recent platform activity." />
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {loading && !overview ? <LoadingCard label="Loading system overview…" /> : overview && <>
      <div className="stat-row stagger grid gap-3 sm:grid-cols-3">
        <StatTile icon="shield" label="Pending approvals" value={overview.pending_approvals} hint={overview.pending_approvals ? 'Review accounts' : 'No one is waiting'} onClick={() => onNavigate('administration')} />
        <StatTile icon="check" label="Content awaiting review" value={overview.content_awaiting_review} hint={overview.content_awaiting_review ? 'Review submitted content' : 'Nothing to review'} onClick={() => onNavigate('manage')} />
        <StatTile icon="link" label="Active mentor assignments" value={overview.active_mentor_assignments} onClick={() => onNavigate('growth')} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,.8fr)]">
        <SectionCard title="Recent activity" description="The latest approvals, role changes, reviews and anything that failed." action={<TextAction onClick={() => onNavigate('security')}>View all</TextAction>}>
          {overview.recent_actions.length ? <ActivityFeed rows={overview.recent_actions.slice(0, 5)} />
            : <EmptyState icon="shield" title="No activity yet" message="Approvals, role changes and reviews will appear here." />}
        </SectionCard>
        {encryption && <SectionCard title="Security" description="Private member text is encrypted at rest.">
          {(() => { const sum = (key: 'plaintext_rows' | 'active_key_rows' | 'older_key_rows') => encryption.fields.reduce((total, row) => total + row[key], 0); return <dl className="grid gap-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Algorithm</dt><dd className="font-medium">{encryption.algorithm}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Active key</dt><dd className="font-medium">{encryption.active_key_id}{encryption.key_ids.length > 1 ? ` (+${encryption.key_ids.length - 1} older)` : ''}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Encrypted values</dt><dd className="font-medium">{sum('active_key_rows') + sum('older_key_rows')}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Not yet encrypted</dt><dd className={`font-medium ${sum('plaintext_rows') ? 'text-red-800' : ''}`}>{sum('plaintext_rows')}</dd></div>
            {sum('older_key_rows') > 0 && <p className="text-xs text-accent-ink">{sum('older_key_rows')} values still use an older key. Run rotate_encryption_keys to move them.</p>}
            {encryption.development_key && <p role="note" className="rounded-lg bg-accent-soft p-2 text-xs text-accent-ink">Using the built-in development key. Set FIELD_ENCRYPTION_KEYS before storing real member data.</p>}
          </dl> })()}
        </SectionCard>}
        <SectionCard title="Members" description="Approved accounts by role.">
          <dl className="membership-row">{roles.map((role) => <div key={role}><dd>{overview.members_by_role[role]}</dd><dt className="capitalize">{role === 'administrator' ? 'Admins' : `${role}s`}</dt></div>)}</dl>
        </SectionCard>
      </div>
    </>}
  </section>
}
