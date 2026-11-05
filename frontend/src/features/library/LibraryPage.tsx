import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type Page } from '../../lib/api'
import type { Role } from '../../lib/navigation'
import { Button } from '../../components/Button'
import { StepForm } from '../../components/StepForm'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { TextAreaField, TextField } from '../../components/FormFields'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard } from '../../components/SectionCard'
import { Tabs, tabPanelProps } from '../../components/Tabs'
import type { DriveFile } from '../integrations/Drive'
import { pickDriveFile, pickerAvailable } from '../integrations/picker'
import { LoadingCard } from '../../components/Skeleton'
import { usePersistentState } from '../../lib/persist'

type Tier = 'public' | 'registered' | 'elders' | 'cohort'
type Category = 'book' | 'article' | 'guide' | 'course' | 'curriculum'
export type Resource = {
  id: string; title: string; description: string; category: Category; category_label: string; life_sphere: string; tier: Tier; tier_label: string
  cohort_id: string | null; cohort_name: string | null; source: 'link' | 'drive'; url: string; file_type: string; file_size: number | null
  author_name: string; is_saved: boolean; can_manage: boolean; created_at: string
}
type Cohort = { id: string; name: string; description: string; leader_name: string; members: { id: string; display_name: string }[] }
type Flag = { id: string; resource: Resource; reporter_name: string; reason: string; created_at: string }
type View = 'browse' | 'cohorts' | 'moderation'

const categories: [Category | '', string][] = [['', 'All'], ['book', 'Books'], ['article', 'Articles'], ['guide', 'Guides'], ['course', 'Courses'], ['curriculum', 'Curricula']]
const tiers: [Tier, string, string][] = [
  ['public', 'Open Public', 'Anyone, even without an account'], ['registered', 'Registered Disciples', 'All approved members'],
  ['elders', 'Elders Only', 'Mentors and administrators'], ['cohort', 'Enrolled Cohort', 'Members of one cohort'],
]
const spheres: [string, string][] = [['', 'Any life sphere'], ['personal_spiritual', 'Personal Growth & Spiritual Disciplines'], ['academia_career', 'Academia, Career & Calling'], ['relationships_family', 'Relationships, Marriage & Family'], ['finances_stewardship', 'Finances & Biblical Stewardship'], ['physical_wellbeing', 'Physical Wellbeing & Temple Health']]
const json = (body: unknown) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const errorText = (error: unknown) => error instanceof ApiError ? error.message : 'We could not complete that request. Please try again.'
const fileKind: Record<string, string> = { 'application/pdf': 'PDF', 'application/vnd.google-apps.document': 'Google Doc', 'application/vnd.google-apps.presentation': 'Google Slides', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint' }
function describe(resource: Resource) {
  if (resource.source === 'link') return 'Web link'
  const size = resource.file_size ? ` · ${(resource.file_size / 1048576).toFixed(1)} MB` : ''
  return `${fileKind[resource.file_type] ?? 'Drive file'}${size}`
}

function ResourceRow({ resource, signedIn, csrfToken, onChanged }: { resource: Resource; signedIn: boolean; csrfToken: string; onChanged: (message: string) => void }) {
  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [error, setError] = useState('')
  async function run(work: () => Promise<unknown>, message: string) {
    setError('')
    try { await work(); onChanged(message) } catch (cause) { setError(errorText(cause)) }
  }
  return <li className="notification-row">
    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink"><Icon name="book" /></span>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{resource.title}</h3><span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-medium">{resource.tier === 'cohort' && resource.cohort_name ? `Cohort: ${resource.cohort_name}` : resource.tier_label}</span></div>
      <p className="text-xs text-muted">{resource.category_label} · {describe(resource)} · by {resource.author_name}</p>
      {resource.description && <p className="mt-1 text-sm leading-6">{resource.description}</p>}
      {reporting && <form className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); void run(() => apiRequest(`/library/resources/${resource.id}/flag/`, { method: 'POST', ...json({ reason }) }, csrfToken), 'Thank you. An administrator will review it.') }}>
        <TextField id={`flag-${resource.id}`} label="What is wrong with this resource?" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="flex gap-2"><Button type="submit" className="min-h-9 px-3 py-1.5 text-sm">Send report</Button><Button variant="tertiary" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => setReporting(false)}>Cancel</Button></div>
      </form>}
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <a className="session-join min-h-9 px-3 text-sm" href={resource.url} target="_blank" rel="noreferrer">Open</a>
      {signedIn && <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" aria-pressed={resource.is_saved} onClick={() => void run(() => apiRequest(`/library/resources/${resource.id}/save/`, { method: resource.is_saved ? 'DELETE' : 'PUT' }, csrfToken), resource.is_saved ? 'Removed from saved.' : 'Saved to your library.')}>{resource.is_saved ? 'Saved' : 'Save'}</Button>}
      {signedIn && !resource.can_manage && !reporting && <button className="text-xs font-semibold text-muted hover:underline" onClick={() => setReporting(true)}>Report</button>}
      {resource.can_manage && (confirmRemove
        ? <span className="flex items-center gap-1 text-xs"><Button variant="destructive" className="min-h-8 px-2 py-1 text-xs" onClick={() => void run(() => apiRequest(`/library/resources/${resource.id}/`, { method: 'DELETE' }, csrfToken), 'Resource removed from the Library.')}>Remove</Button><Button variant="tertiary" className="min-h-8 px-2 py-1 text-xs" onClick={() => setConfirmRemove(false)}>Keep</Button></span>
        : <button className="text-xs font-semibold text-red-800 hover:underline" aria-label={`Remove ${resource.title}`} onClick={() => setConfirmRemove(true)}>Remove</button>)}
    </div>
  </li>
}

function AddResource({ role, csrfToken, cohorts, onSaved, onCancel }: { role: Role; csrfToken: string; cohorts: Cohort[]; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ title: '', description: '', category: 'guide' as Category, life_sphere: '', tier: 'registered' as Tier, cohort_id: '', source: 'link' as 'link' | 'drive', url: '', drive_file_id: '', share_with_link: false })
  const [driveFiles, setDriveFiles] = useState<DriveFile[] | null>(null)
  const [pickedName, setPickedName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (form.source !== 'drive' || driveFiles) return
    void apiRequest<{ files: DriveFile[] }>('/integrations/google/drive/files/').then((data) => setDriveFiles(data.files.filter((file) => file.mime_type !== 'application/vnd.google-apps.folder'))).catch((cause) => { setDriveFiles([]); setError(errorText(cause)) })
  }, [form.source, driveFiles])
  async function pick() {
    setError('')
    try { const file = await pickDriveFile(); if (file) { setForm({ ...form, drive_file_id: file.id }); setPickedName(file.name) } } catch (cause) { setError(cause instanceof Error ? cause.message : errorText(cause)) }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await apiRequest('/library/resources/', { method: 'POST', ...json({ ...form, cohort_id: form.tier === 'cohort' ? form.cohort_id : null }) }, csrfToken); onSaved() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  const allowedTiers = tiers.filter(([value]) => value !== 'cohort' || cohorts.length > 0)
  return <SectionCard title="Add a resource" description="Readers see it according to the access tier you choose.">
    <form className="grid gap-4" onSubmit={save}>
      <StepForm stepped onCancel={onCancel} label="New resource" steps={[
        { title: 'About the resource', content: <>
      <TextField id="resource-title" label="Title" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <TextAreaField id="resource-description" label="Description" rows={2} maxLength={3000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">Category<select className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>{categories.slice(1).map(([value, label]) => <option key={value} value={value}>{label.replace(/s$/, '').replace('Curricula', 'Curriculum')}</option>)}</select></label>
        <label className="grid gap-1.5 text-sm font-medium">Life sphere<select className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.life_sphere} onChange={(e) => setForm({ ...form, life_sphere: e.target.value })}>{spheres.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
        </> },
        { title: 'Who can see it', content: <>
        <div className="grid gap-2 sm:grid-cols-2">{allowedTiers.map(([value, label, hint]) => <label key={value} className={`privacy-option ${form.tier === value ? 'is-selected' : ''}`}><input type="radio" className="sr-only" name="resource-tier" checked={form.tier === value} onChange={() => setForm({ ...form, tier: value })} /><span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{hint}</span></span></label>)}</div>
        {form.tier === 'cohort' && <label className="grid gap-1.5 text-sm font-medium">Cohort<select required className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.cohort_id} onChange={(e) => setForm({ ...form, cohort_id: e.target.value })}><option value="">Choose a cohort</option>{cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}</select></label>}
        {role === 'curator' && <p className="text-xs text-muted">Enrolled Cohort is available to cohort leaders and administrators.</p>}
        </> },
        { title: 'Source', content: <>
        <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" name="resource-source" checked={form.source === 'link'} onChange={() => setForm({ ...form, source: 'link' })} />Web link</label><label className="flex items-center gap-2"><input type="radio" name="resource-source" checked={form.source === 'drive'} onChange={() => setForm({ ...form, source: 'drive' })} />Google Drive file</label></div>
        {form.source === 'link'
          ? <TextField id="resource-url" label="Web address" type="url" required placeholder="https://" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          : <div className="grid gap-2">
            <label className="grid gap-1.5 text-sm font-medium">From your Phronesis folder<select className="min-h-11 rounded-lg border border-muted bg-white px-3" value={pickedName ? '' : form.drive_file_id} onChange={(e) => { setPickedName(''); setForm({ ...form, drive_file_id: e.target.value }) }}><option value="">{driveFiles === null ? 'Loading…' : driveFiles.length ? 'Choose a file' : 'No files in your Phronesis folder'}</option>{driveFiles?.map((file) => <option key={file.id} value={file.id}>{file.name}</option>)}</select></label>
            {pickerAvailable() && <div className="flex flex-wrap items-center gap-2"><Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => void pick()}>Choose from anywhere in Google Drive</Button>{pickedName && <span className="text-sm">Selected: {pickedName}</span>}</div>}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.share_with_link} onChange={(e) => setForm({ ...form, share_with_link: e.target.checked })} /><span>Let anyone with the link view this file in Drive, so readers can open it. Otherwise make sure the file is shared with the people who should read it.</span></label>
          </div>}
        </> }
      ]} footer={<>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={busy || (form.source === 'drive' && !form.drive_file_id)}>{busy ? 'Publishing…' : 'Publish to Library'}</Button><Button variant="secondary" onClick={onCancel}>Cancel</Button></div>
      </>} />
    </form>
  </SectionCard>
}

function CohortManager({ role, csrfToken, cohorts, onChanged }: { role: Role; csrfToken: string; cohorts: Cohort[]; onChanged: () => void }) {
  const [name, setName] = useState('')
  const [candidates, setCandidates] = useState<{ id: string; display_name: string }[]>([])
  const [choice, setChoice] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  useEffect(() => {
    const load = role === 'administrator'
      ? apiRequest<{ id: string; display_name: string; email: string; role: string }[]>('/admin/accounts/?status=approved').then((rows) => rows.filter((row) => row.role === 'mentee' || row.role === 'mentor').map((row) => ({ id: row.id, display_name: row.display_name || row.email })))
      : apiRequest<Page<{ mentee_id: string; mentee_name: string }>>('/growth/mentor/mentees/').then((page) => page.results.map((row) => ({ id: row.mentee_id, display_name: row.mentee_name })))
    void load.then(setCandidates).catch(() => setCandidates([]))
  }, [role])
  async function run(work: () => Promise<unknown>) {
    setError('')
    try { await work(); onChanged() } catch (cause) { setError(errorText(cause)) }
  }
  return <div className="grid gap-4">
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(async () => { await apiRequest('/library/cohorts/', { method: 'POST', ...json({ name }) }, csrfToken); setName('') }) }}>
      <TextField id="cohort-name" label="New cohort name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" disabled={!name.trim()}>Create cohort</Button>
    </form>
    {role === 'mentor' && <p className="text-xs text-muted">You can enrol the mentees assigned to you.</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {cohorts.length ? <ul className="grid gap-3 md:grid-cols-2">{cohorts.map((cohort) => <li key={cohort.id}><Card className="p-4">
      <h3 className="font-semibold">{cohort.name}</h3><p className="text-xs text-muted">Led by {cohort.leader_name} · {cohort.members.length} {cohort.members.length === 1 ? 'member' : 'members'}</p>
      <ul className="mt-3 grid gap-1">{cohort.members.map((member) => <li key={member.id} className="flex items-center justify-between text-sm">{member.display_name}<button className="text-xs font-semibold text-red-800 hover:underline" aria-label={`Remove ${member.display_name} from ${cohort.name}`} onClick={() => void run(() => apiRequest(`/library/cohorts/${cohort.id}/members/?user_id=${member.id}`, { method: 'DELETE' }, csrfToken))}>Remove</button></li>)}</ul>
      <div className="mt-3 flex gap-2"><select aria-label={`Member to add to ${cohort.name}`} className="min-h-9 flex-1 rounded-lg border border-muted bg-white px-2 text-sm" value={choice[cohort.id] ?? ''} onChange={(e) => setChoice({ ...choice, [cohort.id]: e.target.value })}><option value="">Add a member…</option>{candidates.filter((person) => !cohort.members.some((member) => member.id === person.id)).map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select><Button className="min-h-9 px-3 py-1.5 text-sm" disabled={!choice[cohort.id]} onClick={() => void run(() => apiRequest(`/library/cohorts/${cohort.id}/members/`, { method: 'POST', ...json({ user_id: choice[cohort.id] }) }, csrfToken))}>Add</Button></div>
    </Card></li>)}</ul> : <EmptyState icon="users" title="No cohorts yet" message="Create a cohort to share curriculum with a study group." />}
  </div>
}

function Moderation({ csrfToken }: { csrfToken: string }) {
  const [flags, setFlags] = useState<Flag[] | null>(null)
  const [notice, setNotice] = useState('')
  const load = useCallback(() => apiRequest<Page<Flag>>('/admin/library/flags/').then((page) => setFlags(page.results)).catch(() => setFlags([])), [])
  useEffect(() => { void load() }, [load])
  async function resolve(flag: Flag, decision: 'keep' | 'remove') {
    await apiRequest(`/admin/library/flags/${flag.id}/resolve/`, { method: 'POST', ...json({ decision }) }, csrfToken)
    setNotice(decision === 'remove' ? `"${flag.resource.title}" was removed from the Library.` : `"${flag.resource.title}" stays in the Library.`)
    await load()
  }
  return <div className="grid gap-3">
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    {flags === null ? <LoadingCard label="Loading reports…" /> : flags.length ? <ul className="grid gap-3">{flags.map((flag) => <li key={flag.id}><Card className="p-4">
      <p className="font-semibold">{flag.resource.title}</p><p className="text-xs text-muted">{flag.resource.tier_label} · by {flag.resource.author_name} · reported by {flag.reporter_name}</p>
      <p className="mt-2 rounded-lg bg-canvas p-2 text-sm">{flag.reason}</p>
      <div className="mt-3 flex flex-wrap gap-2"><a className="session-join min-h-9 px-3 text-sm" href={flag.resource.url} target="_blank" rel="noreferrer">Open</a><Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => void resolve(flag, 'keep')}>Keep</Button><Button variant="destructive" className="min-h-9 px-3 py-1.5 text-sm" onClick={() => void resolve(flag, 'remove')}>Remove resource</Button></div>
    </Card></li>)}</ul> : <EmptyState icon="shield" title="No open reports" message="Resources members report appear here." />}
  </div>
}

/** FR-7: the categorised study library with access tiers, bookmarks, cohort curricula and moderation. */
export function LibraryPage({ role, csrfToken }: { role: Role; csrfToken: string }) {
  const isAuthor = role === 'curator' || role === 'mentor' || role === 'administrator'
  const canCohort = role === 'mentor' || role === 'administrator'
  const views: { value: View; label: string }[] = [{ value: 'browse', label: 'Browse' }, ...(canCohort ? [{ value: 'cohorts' as const, label: 'Cohorts' }] : []), ...(role === 'administrator' ? [{ value: 'moderation' as const, label: 'Moderation' }] : [])]
  const [view, setView] = usePersistentState<View>(`library-view:${role}`, 'browse', ['browse', 'cohorts', 'moderation'])
  const [items, setItems] = useState<Resource[] | null>(null)
  const [cohorts, setCohorts] = useState<Cohort[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [savedOnly, setSavedOnly] = useState(false)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (category) params.set('category', category)
    if (savedOnly) params.set('saved', '1')
    try { setItems((await apiRequest<Page<Resource>>(`/library/resources/${params.size ? `?${params}` : ''}`)).results) } catch { setItems([]) }
  }, [query, category, savedOnly])
  const loadCohorts = useCallback(() => { if (canCohort) void apiRequest<Cohort[]>('/library/cohorts/').then(setCohorts).catch(() => setCohorts([])) }, [canCohort])
  useEffect(() => { const timer = window.setTimeout(() => void load(), 250); return () => window.clearTimeout(timer) }, [load])
  useEffect(() => { loadCohorts() }, [loadCohorts])
  const changed = (message: string) => { setNotice(message); void load() }
  return <section className="grid gap-5" aria-labelledby="library-title">
    <PageHeader fab level={1} headingId="library-title" title="Library" description="Study materials, guides and growth resources." action={isAuthor && view === 'browse' && !adding ? <Button onClick={() => { setAdding(true); setNotice('') }}><Icon name="plus" className="mr-1.5 size-4" />Add resource</Button> : undefined} />
    {views.length > 1 && <Tabs label="Library sections" idPrefix="library" options={views} value={view} onChange={(next) => { setView(next); setAdding(false) }} />}
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    <div {...tabPanelProps('library', view)} className="grid gap-4 focus-visible:outline-none">
      {view === 'cohorts' ? <CohortManager role={role} csrfToken={csrfToken} cohorts={cohorts} onChanged={loadCohorts} />
        : view === 'moderation' ? <Moderation csrfToken={csrfToken} />
          : <>
            {adding && <AddResource role={role} csrfToken={csrfToken} cohorts={cohorts} onSaved={() => { setAdding(false); changed('Published to the Library.') }} onCancel={() => setAdding(false)} />}
            <input type="search" aria-label="Search resources" placeholder="Search resources, topics or authors…" className="min-h-11 rounded-xl border border-ink/15 bg-white px-4" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">{categories.map(([value, label]) => <button key={value} aria-pressed={category === value} className={`min-h-9 rounded-full border px-3.5 text-sm font-medium ${category === value ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white hover:bg-brand-soft'}`} onClick={() => setCategory(value)}>{label}</button>)}</div>
              <label className="ml-auto flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={savedOnly} onChange={(e) => setSavedOnly(e.target.checked)} />Saved only</label>
            </div>
            {items === null ? <LoadingCard label="Loading the Library…" />
              : items.length ? <ul className="grid gap-3">{items.map((resource) => <ResourceRow key={resource.id} resource={resource} signedIn csrfToken={csrfToken} onChanged={changed} />)}</ul>
                : <EmptyState icon="book" title={savedOnly ? 'No saved resources' : 'No resources found'} message={savedOnly ? 'Use Save on any resource to keep it here.' : 'Try another search or category.'} />}
          </>}
    </div>
  </section>
}
