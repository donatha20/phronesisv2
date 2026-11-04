import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from '../../lib/api'
import { navigationFor, roleLabels, type Role } from '../../lib/navigation'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard } from '../../components/SectionCard'
import { Tabs, tabPanelProps } from '../../components/Tabs'

type Encryption = { algorithm: string; active_key_id: string; key_ids: string[]; development_key: boolean; fields: { field: string; plaintext_rows: number; active_key_rows: number; older_key_rows: number }[] }
type GoogleSummary = { configured: boolean; connected_members: number; by_service: Record<string, number>; requested_scopes: Record<string, string> }
type AuditRow = { id: string; created_at: string; actor: string; action: string; target_type: string; outcome: string; metadata: Record<string, unknown> }
type AuditPage = { count: number; page: number; has_next: boolean; results: AuditRow[] }
type View = 'overview' | 'audit' | 'roles'

const areas: [string, string][] = [['', 'All activity'], ['account', 'Accounts & roles'], ['mentor', 'Mentorship'], ['google', 'Google connections'], ['drive', 'Drive exports & files'], ['library', 'Library'], ['media', 'Media'], ['cohort', 'Cohorts'], ['profile', 'Profile updates']]
const roles: Role[] = ['mentee', 'mentor', 'curator', 'administrator']
const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' })
const human = (action: string) => action.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
const fieldLabel = (field: string) => field.split('.').slice(1).join(' · ').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ')
function details(metadata: Record<string, unknown>) {
  return Object.entries(metadata).filter(([key]) => !key.endsWith('_id')).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${Array.isArray(value) ? value.join(', ') : String(value)}`).join(' · ')
}

function AuditLog() {
  const [area, setArea] = useState('')
  const [actor, setActor] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AuditPage | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page) })
    if (area) params.set('action', area)
    if (actor.trim()) params.set('actor', actor.trim())
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    setError('')
    void apiRequest<AuditPage>(`/admin/audit/?${params}`).then(setData).catch(() => setError('The audit log could not be loaded.'))
  }, [area, actor, from, to, page])
  useEffect(() => { const timer = window.setTimeout(load, 250); return () => window.clearTimeout(timer) }, [load])
  const reset = (apply: () => void) => { apply(); setPage(1) }
  return <div className="grid gap-4">
    <p className="text-sm text-muted">Every access change, export, connection, publication and profile update, newest first. Records cannot be edited or deleted, by the application or directly in the database.</p>
    <div className="grid gap-3 sm:grid-cols-4">
      <label className="grid gap-1.5 text-sm font-medium">Area<select className="min-h-10 rounded-lg border border-muted bg-white px-3" value={area} onChange={(e) => reset(() => setArea(e.target.value))}>{areas.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-1.5 text-sm font-medium">Person<input className="min-h-10 rounded-lg border border-muted px-3" placeholder="Name or email" value={actor} onChange={(e) => reset(() => setActor(e.target.value))} /></label>
      <label className="grid gap-1.5 text-sm font-medium">From<input type="date" className="min-h-10 rounded-lg border border-muted px-3" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} /></label>
      <label className="grid gap-1.5 text-sm font-medium">To<input type="date" className="min-h-10 rounded-lg border border-muted px-3" value={to} onChange={(e) => reset(() => setTo(e.target.value))} /></label>
    </div>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {!data ? <Card className="p-5" aria-live="polite">Loading the audit log…</Card> : data.results.length ? <>
      <div className="overflow-x-auto rounded-xl border border-ink/10 bg-white"><table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="bg-canvas text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">What</th><th className="p-3">Details</th></tr></thead>
        <tbody>{data.results.map((row) => <tr key={row.id} className="border-t border-ink/10 align-top"><td className="whitespace-nowrap p-3 text-muted">{when.format(new Date(row.created_at))}</td><td className="p-3">{row.actor}</td><td className="p-3 font-medium">{human(row.action)}{row.outcome !== 'success' && <span className="ml-1 text-red-800">({row.outcome})</span>}</td><td className="p-3 text-muted">{details(row.metadata) || row.target_type}</td></tr>)}</tbody>
      </table></div>
      <div className="flex items-center gap-3 text-sm"><Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button><span className="text-muted">Page {data.page} · {data.count} records</span><Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" disabled={!data.has_next} onClick={() => setPage(page + 1)}>Older</Button></div>
    </> : <EmptyState icon="shield" title="No matching records" message="Try another area, person or date range." />}
  </div>
}

function RoleMatrix() {
  // One area can carry a different name per role (e.g. Curator Studio / Write Devotions); show every name.
  const labels = new Map<string, Set<string>>()
  roles.flatMap((role) => navigationFor(role)).forEach((item) => labels.set(item.key, (labels.get(item.key) ?? new Set()).add(item.label)))
  const features = Array.from(labels, ([key, names]) => [key, Array.from(names).join(' / ')] as const)
  const can = (role: Role, key: string) => navigationFor(role).find((item) => item.key === key)
  return <div className="grid gap-3">
    <p className="text-sm text-muted">What each role can open. Data inside each area is further limited on the server: mentors see only their assigned mentees, prayers follow each request's privacy, and private reflections and notes stay with their author.</p>
    <div className="overflow-x-auto rounded-xl border border-ink/10 bg-white"><table className="w-full min-w-[36rem] text-left text-sm">
      <thead className="bg-canvas text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Area</th>{roles.map((role) => <th key={role} className="p-3 text-center">{roleLabels[role]}</th>)}</tr></thead>
      <tbody>{features.map(([key, label]) => <tr key={key} className="border-t border-ink/10"><td className="p-3 font-medium">{label}</td>{roles.map((role) => { const item = can(role, key); return <td key={role} className="p-3 text-center">{item ? <span title={item.label} className="font-semibold text-brand">✓<span className="sr-only">{` ${roleLabels[role]} can open ${item.label}`}</span></span> : <span className="text-muted">—<span className="sr-only">{` ${roleLabels[role]} cannot open this`}</span></span>}</td> })}</tr>)}</tbody>
    </table></div>
  </div>
}

/** UC-AD01, UC-AD02, FR-9: encryption and Google scope status, the audit trail, and the role access matrix. */
export function SecurityPage() {
  const [view, setView] = useState<View>('overview')
  const [encryption, setEncryption] = useState<Encryption | null>(null)
  const [googleSummary, setGoogleSummary] = useState<GoogleSummary | null>(null)
  useEffect(() => {
    void apiRequest<Encryption>('/admin/security/encryption/').then((data) => { if (Array.isArray(data?.fields)) setEncryption(data) }).catch(() => undefined)
    void apiRequest<GoogleSummary>('/admin/security/google/').then((data) => { if (data?.by_service) setGoogleSummary(data) }).catch(() => undefined)
  }, [])
  const options: { value: View; label: string }[] = [{ value: 'overview', label: 'Overview' }, { value: 'audit', label: 'Audit log' }, { value: 'roles', label: 'Role access' }]
  return <section className="grid gap-5" aria-labelledby="security-title">
    <PageHeader level={1} headingId="security-title" title="Security & Audit" description="Encryption, Google access, the audit trail and what each role can reach." />
    <Tabs label="Security sections" idPrefix="security" options={options} value={view} onChange={setView} />
    <div {...tabPanelProps('security', view)} className="grid gap-5 focus-visible:outline-none">
      {view === 'audit' ? <AuditLog /> : view === 'roles' ? <RoleMatrix /> : <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Encryption" description={encryption ? `${encryption.algorithm} · active key ${encryption.active_key_id}${encryption.key_ids.length > 1 ? ` (+${encryption.key_ids.length - 1} older)` : ''}` : 'Loading…'}>
          {encryption && <>
            {encryption.development_key && <p role="note" className="mb-3 rounded-lg bg-accent-soft p-2 text-xs text-accent-ink">Using the built-in development key. Set FIELD_ENCRYPTION_KEYS before storing real member data.</p>}
            <ul className="divide-y divide-ink/10 text-sm">{encryption.fields.map((row) => <li key={row.field} className="flex flex-wrap justify-between gap-2 py-2"><span className="capitalize">{fieldLabel(row.field)}</span><span className={row.plaintext_rows ? 'font-semibold text-red-800' : 'text-muted'}>{row.active_key_rows + row.older_key_rows} encrypted{row.older_key_rows ? ` (${row.older_key_rows} on older keys)` : ''}{row.plaintext_rows ? ` · ${row.plaintext_rows} not encrypted` : ''}</span></li>)}</ul>
          </>}
        </SectionCard>
        <SectionCard title="Google Workspace access" description={googleSummary ? (googleSummary.configured ? 'Connections members have granted. Tokens are encrypted and never shown.' : 'Google connections are not configured on this server.') : 'Loading…'}>
          {googleSummary && <dl className="grid gap-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Members connected</dt><dd className="font-semibold">{googleSummary.connected_members}</dd></div>
            {Object.entries(googleSummary.by_service).map(([service, count]) => <div key={service} className="flex justify-between"><dt className="capitalize text-muted">{service} <span className="text-xs">({googleSummary.requested_scopes[service]?.split('/').pop()})</span></dt><dd className="font-semibold">{count}</dd></div>)}
          </dl>}
        </SectionCard>
      </div>}
    </div>
  </section>
}
