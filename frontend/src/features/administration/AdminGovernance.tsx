import { useCallback, useEffect, useState } from 'react'
import { ApiError, apiRequest } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { PageHeader } from '../../components/PageHeader'
import { LoadingCard } from '../../components/Skeleton'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Status = 'pending' | 'approved' | 'rejected' | 'disabled'
type Account = { id: string; email: string; display_name: string; role: Role; account_status: Status; date_joined: string }
type Audit = { id: string; actor: string; action: string; target_type: string; outcome: string; created_at: string }
type Overview = { members_by_role: Record<Role, number>; accounts_by_status: Record<Status, number>; pending_approvals: number; content_awaiting_review: number; active_mentor_assignments: number; recent_actions: Audit[] }
const roles: Role[] = ['mentee', 'mentor', 'curator', 'administrator']

function failure(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Administrator access is required for this action.'
  if (error instanceof ApiError && error.status === 409) return 'The last active administrator must remain in place. Assign another administrator before changing this account.'
  return 'We could not load or update platform governance. Please try again.'
}

export function AdminGovernance({ csrfToken }: { csrfToken: string }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [filter, setFilter] = useState<Status | 'all'>('pending')
  const [roleChoice, setRoleChoice] = useState<Record<string, Role>>({})
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [summary, accountRows] = await Promise.all([
        apiRequest<Overview>('/admin/overview/'),
        apiRequest<Account[]>(`/admin/accounts/${filter === 'all' ? '' : `?status=${filter}`}`),
      ])
      setOverview(summary); setAccounts(accountRows)
      setRoleChoice((current) => Object.fromEntries(accountRows.map((account) => [account.id, current[account.id] ?? account.role])))
    } catch (cause) { setError(failure(cause)) } finally { setLoading(false) }
  }, [filter])
  useEffect(() => { void load() }, [load])

  async function decide(account: Account, accountStatus: Status) {
    const role = roleChoice[account.id] ?? account.role
    if (!window.confirm(`${accountStatus === 'approved' ? `Approve the account as ${role}` : `${accountStatus} the account`} for ${account.display_name || account.email}?`)) return
    setBusyId(account.id); setError(''); setNotice('')
    try {
      await apiRequest(`/admin/accounts/${account.id}/decision/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, account_status: accountStatus }),
      }, csrfToken)
      await load(); setNotice(`Account updated: ${accountStatus} · ${role}.`)
    } catch (cause) { setError(failure(cause)) } finally { setBusyId(null) }
  }

  return <section className="grid gap-6" aria-labelledby="admin-title">
    <PageHeader level={1} headingId="admin-title" eyebrow="Platform governance" title="Users & Roles" description="Review account status, approve members, and assign platform roles." />
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-ink">{notice}</p>}
    {loading && !overview ? <LoadingCard label="Loading administration data…" /> : overview && <>
      <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-semibold">Account governance</h3><p className="mt-1 text-sm text-muted">Approval and role decisions are recorded in the governance audit trail.</p></div><label className="grid gap-1 text-sm font-medium" htmlFor="admin-account-filter">Status<select id="admin-account-filter" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={filter} onChange={(event) => setFilter(event.target.value as Status | 'all')}><option value="pending">Pending approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="disabled">Disabled</option><option value="all">All accounts</option></select></label></div>
        {loading ? <p className="mt-4 text-sm text-muted" aria-live="polite">Loading accounts…</p> : accounts.length ? <ul className="mt-4 divide-y divide-ink/10">{accounts.map((account) => <li key={account.id} className="grid gap-3 py-4 lg:grid-cols-[minmax(0,1fr)_12rem_auto] lg:items-center"><div><p className="font-medium">{account.display_name || 'Name not provided'}</p><p className="text-sm text-muted">{account.email} · Joined {new Date(account.date_joined).toLocaleDateString()}</p><p className="mt-1 text-xs font-semibold uppercase tracking-wide text-accent-ink">{account.account_status} · {account.role}</p></div><label className="grid gap-1 text-sm font-medium" htmlFor={`account-role-${account.id}`}>Role<select id={`account-role-${account.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={roleChoice[account.id] ?? account.role} onChange={(event) => setRoleChoice((current) => ({ ...current, [account.id]: event.target.value as Role }))}>{roles.map((role) => <option key={role} value={role}>{role}</option>)}</select></label><div className="flex flex-wrap gap-2">{account.account_status === 'approved' && roleChoice[account.id] !== account.role && <Button disabled={busyId === account.id} onClick={() => void decide(account, 'approved')}>Save role</Button>}{account.account_status !== 'approved' && <Button disabled={busyId === account.id} onClick={() => void decide(account, 'approved')}>Approve</Button>}{account.account_status !== 'rejected' && <Button className="bg-white px-3 text-ink ring-1 ring-ink/30" disabled={busyId === account.id} onClick={() => void decide(account, 'rejected')}>Reject</Button>}{account.account_status !== 'disabled' && <Button className="bg-white px-3 text-ink ring-1 ring-ink/30" disabled={busyId === account.id} onClick={() => void decide(account, 'disabled')}>Disable</Button>}</div></li>)}</ul> : <p className="mt-4 rounded-lg bg-canvas p-4 text-sm text-muted">No accounts match this status.</p>}
      </Card>
      <Card className="p-5"><h3 className="text-lg font-semibold">Recent governance actions</h3>{overview.recent_actions.length ? <ul className="mt-3 divide-y divide-ink/10">{overview.recent_actions.map((event) => <li key={event.id} className="flex flex-wrap justify-between gap-2 py-3"><span><strong>{event.actor}</strong> · {event.action.replaceAll('_', ' ')} <span className="text-muted">({event.target_type}, {event.outcome})</span></span><time className="text-sm text-muted" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time></li>)}</ul> : <p className="mt-3 text-sm text-muted">Governance actions will appear here when recorded.</p>}</Card>
    </>}
    <p className="text-sm text-muted">Mentor assignment management is available in the Assignments section. Changes take effect immediately for access checks.</p>
  </section>
}
