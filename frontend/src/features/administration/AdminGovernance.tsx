import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError, apiRequest } from '../../lib/api'
import { usePersistentState } from '../../lib/persist'
import { initialsOf } from '../../components/AccountMenu'
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu'
import { ActivityFeed, type ActivityRow } from '../../components/ActivityFeed'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { notify } from '../../components/Feedback'
import { Icon } from '../../components/Icon'
import { BottomSheet } from '../../components/Mobile'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard, TextAction } from '../../components/SectionCard'
import { LoadingCard } from '../../components/Skeleton'
import { Tabs, tabPanelProps } from '../../components/Tabs'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Status = 'pending' | 'approved' | 'rejected' | 'disabled'
type Account = { id: string; email: string; display_name: string; role: Role; account_status: Status; date_joined: string }
type Overview = { members_by_role: Record<Role, number>; accounts_by_status: Record<Status, number>; pending_approvals: number; content_awaiting_review: number; active_mentor_assignments: number; recent_actions: ActivityRow[] }
type Decision = { account: Account; status: Status; role: Role }

const roles: Role[] = ['mentee', 'mentor', 'curator', 'administrator']
const roleLabels: Record<Role, string> = { mentee: 'Mentee', mentor: 'Mentor', curator: 'Curator', administrator: 'Administrator' }
const statusLabels: Record<Status, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Declined', disabled: 'Disabled' }
const filters: (Status | 'all')[] = ['pending', 'approved', 'rejected', 'disabled', 'all']
const joined = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function failure(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Administrator access is required for this action.'
  if (error instanceof ApiError && error.status === 409) return 'The last active administrator must remain in place. Assign another administrator before changing this account.'
  return 'We could not load or update accounts. Please try again.'
}

const nameOf = (account: Account) => account.display_name || account.email

/** What a decision will do, in plain words, before the administrator confirms it. */
function consequence({ account, status, role }: Decision) {
  const name = nameOf(account)
  const endsAssignments = account.account_status === 'approved' && (status !== 'approved' || role !== account.role)
  const lines = {
    approved: account.account_status === 'approved' ? `${name} becomes ${roleLabels[role]}. What they can open changes straight away.` : `${name} can sign in as ${roleLabels[role]}.`,
    rejected: `${name} will not be able to sign in. You can approve the account later.`,
    disabled: `${name} is signed out and loses access until the account is approved again.`,
    pending: '',
  }
  return { text: lines[status], warning: endsAssignments ? 'Their active mentor assignments will end.' : '' }
}

export function AdminGovernance({ csrfToken, onViewActivity }: { csrfToken: string; onViewActivity?: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [filter, setFilter] = usePersistentState<Status | 'all'>('accounts-filter', 'pending', filters)
  const [search, setSearch] = useState('')
  const [roleChoice, setRoleChoice] = useState<Record<string, Role>>({})
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<Decision | null>(null)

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

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return term ? accounts.filter((account) => `${account.display_name} ${account.email}`.toLowerCase().includes(term)) : accounts
  }, [accounts, search])

  async function confirm() {
    if (!pending) return
    const { account, status, role } = pending
    setPending(null); setBusyId(account.id); setError('')
    try {
      await apiRequest(`/admin/accounts/${account.id}/decision/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, account_status: status }),
      }, csrfToken)
      await load()
      notify(status === 'approved' ? (account.account_status === 'approved' ? `${nameOf(account)} is now ${roleLabels[role]}` : `${nameOf(account)} approved as ${roleLabels[role]}`) : `${nameOf(account)}’s account ${statusLabels[status].toLowerCase()}`)
    } catch (cause) { setError(failure(cause)) } finally { setBusyId(null) }
  }

  const counts = overview?.accounts_by_status
  const tabLabel = (value: Status | 'all') => {
    const label = value === 'all' ? 'All' : statusLabels[value]
    const count = !counts ? null : value === 'all' ? Object.values(counts).reduce((sum, n) => sum + n, 0) : counts[value]
    return count === null ? label : `${label} · ${count}`
  }
  const accountActivity = overview?.recent_actions.filter((row) => row.kind === 'account').slice(0, 5) ?? []
  const detail = pending && consequence(pending)

  return <section className="grid gap-6" aria-labelledby="admin-title">
    <PageHeader level={1} headingId="admin-title" eyebrow="Platform governance" title="Users & Roles" description="Approve new members, choose what each person can do, and pause access when needed." />
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {loading && !overview ? <LoadingCard label="Loading accounts…" /> : overview && <>
      <SectionCard title="Accounts" description="Every decision is recorded in the security audit log.">
        <div className="account-toolbar"><label className="account-search"><Icon name="search" className="size-4 text-muted" /><span className="sr-only">Search accounts</span><input type="search" placeholder="Search name or email" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
        <Tabs label="Account status" idPrefix="accounts" options={filters.map((value) => ({ value, label: tabLabel(value) }))} value={filter} onChange={setFilter} />
        <div {...tabPanelProps('accounts', filter)} className="mt-4 focus:outline-none">
          {loading ? <LoadingCard label="Loading accounts…" rows={2} />
            : visible.length ? <ul className="account-list stagger">{visible.map((account) => {
              const choice = roleChoice[account.id] ?? account.role
              const busy = busyId === account.id
              const ask = (status: Status) => setPending({ account, status, role: status === 'approved' ? choice : account.role })
              const menu: ActionMenuItem[] = [
                ...(account.account_status !== 'rejected' && account.account_status !== 'approved' ? [{ label: 'Decline', onSelect: () => ask('rejected') }] : []),
                ...(account.account_status !== 'disabled' && account.account_status !== 'pending' ? [{ label: 'Disable account', danger: true, onSelect: () => ask('disabled') }] : []),
              ]
              const roleChanged = account.account_status === 'approved' && choice !== account.role
              return <li key={account.id} className="account-row">
                <span className="account-row-avatar" aria-hidden="true">{initialsOf(nameOf(account))}</span>
                <div className="account-row-who">
                  <p className="truncate font-semibold">{account.display_name || 'Name not provided'}</p>
                  <p className="truncate text-sm text-muted">{account.email} · Joined {joined.format(new Date(account.date_joined))}</p>
                </div>
                <span className={`status-badge status-${account.account_status}`}>{statusLabels[account.account_status]}</span>
                <div className="account-row-role"><label htmlFor={`account-role-${account.id}`} className="text-xs font-semibold text-muted">Role</label>
                  <select id={`account-role-${account.id}`} value={choice} disabled={busy} onChange={(event) => setRoleChoice((current) => ({ ...current, [account.id]: event.target.value as Role }))}>{roles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}</select>
                </div>
                <div className="account-row-actions">
                  {account.account_status !== 'approved' && <Button className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => ask('approved')}>Approve</Button>}
                  {roleChanged && <Button className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => ask('approved')}>Save role</Button>}
                  {account.account_status === 'pending' && <Button variant="secondary" className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => ask('rejected')}>Decline</Button>}
                  <ActionMenu label={`More actions for ${nameOf(account)}`} items={account.account_status === 'pending' ? [] : menu} />
                </div>
              </li>
            })}</ul>
              : <EmptyState icon="users" title={search ? 'No one matches that search' : filter === 'pending' ? 'No one is waiting for approval' : 'No accounts here'} message={search ? 'Try part of a name or email address.' : filter === 'pending' ? 'New sign-ups appear here for you to approve.' : undefined} />}
        </div>
      </SectionCard>
      <SectionCard title="Recent account decisions" description="Approvals, declines and role changes." action={onViewActivity && <TextAction onClick={onViewActivity}>View all</TextAction>}>
        {accountActivity.length ? <ActivityFeed rows={accountActivity} /> : <EmptyState icon="shield" title="No decisions yet" message="Approvals and role changes will appear here." />}
      </SectionCard>
    </>}
    <p className="text-sm text-muted">Pair mentors with mentees under Assignments. Access changes take effect immediately.</p>
    <BottomSheet open={Boolean(pending)} title={pending ? (pending.status === 'approved' ? (pending.account.account_status === 'approved' ? 'Change role?' : 'Approve account?') : pending.status === 'rejected' ? 'Decline account?' : 'Disable account?') : ''} onClose={() => setPending(null)}>
      {pending && detail && <div className="grid gap-4 pb-2">
        <div className="flex items-center gap-3"><span className="account-row-avatar" aria-hidden="true">{initialsOf(nameOf(pending.account))}</span><div className="min-w-0"><p className="truncate font-semibold">{nameOf(pending.account)}</p><p className="truncate text-sm text-muted">{pending.account.email} · Joined {joined.format(new Date(pending.account.date_joined))}</p></div></div>
        <p>{detail.text}</p>
        {detail.warning && <p className="rounded-xl bg-accent-soft p-3 text-sm text-accent-ink">{detail.warning}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
          <Button variant={pending.status === 'approved' ? 'primary' : 'destructive'} onClick={() => void confirm()}>{pending.status === 'approved' ? (pending.account.account_status === 'approved' ? `Make ${roleLabels[pending.role]}` : `Approve as ${roleLabels[pending.role]}`) : pending.status === 'rejected' ? 'Decline' : 'Disable'}</Button>
        </div>
      </div>}
    </BottomSheet>
  </section>
}
