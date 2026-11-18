import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { TextAreaField, TextField } from '../../components/FormFields'
import { Icon, type IconName } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'
import { ExportToDriveButton } from '../integrations/Drive'
import { LoadingCard } from '../../components/Skeleton'
import { notify } from '../../components/Feedback'
import { FormDialog } from '../../components/Mobile'
import { StatGrid } from '../../components/StatGrid'
import { plural } from '../../lib/format'
import { ProgressRing } from '../../components/ProgressRing'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Props = { user: { id: string; display_name: string; role: Role }; csrfToken: string; onNavigate?: (tab: 'mentorship' | 'sessions') => void }
type Sphere = { value: string; label: string; short: string; description: string; icon: IconName; tone: string; bar: string; ring: string }
type Signoff = { id: string; mentor_name: string; decision: 'approved' | 'needs_work'; note: string; created_at: string }
type Milestone = { id: string; title: string; description: string; due_date: string | null; is_completed: boolean; completed_at: string | null; signoffs: Signoff[] }
type Goal = { id: string; title: string; description: string; life_sphere: string; life_sphere_label: string; scripture_reference: string; target_date: string | null; status: string; milestones?: Milestone[]; progress_updates?: { id: string; author_name: string; note: string; created_at: string }[]; mentor_feedback?: { id: string; mentor_name: string; note: string; created_at: string }[]; milestone_count?: number; completed_milestone_count?: number }
type Activity = { kind: string; goal_id: string; goal_title: string; label: string; at: string }
type Overview = { total_goals: number; active_goals: number; completed_goals: number; overdue_goals: number; by_sphere: { life_sphere: string; label: string; goal_count: number; percent: number }[]; recent_activity: Activity[] }
type Assignment = { id: string; mentor_id: string; mentor_name: string; mentee_id: string; mentee_name: string; status: 'active' | 'revoked'; created_at: string; revoked_at: string | null }
type AssignmentAccount = { id: string; display_name: string; email: string; role: Role }
const spheres: Sphere[] = [
  { value: 'personal_spiritual', label: 'Personal Growth & Spiritual Disciplines', short: 'Spiritual Growth', description: 'Grow in your walk with God.', icon: 'sprout', tone: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-600', ring: 'text-emerald-600' },
  { value: 'academia_career', label: 'Academia, Career & Calling', short: 'Academia & Calling', description: 'Excel in study, work and your calling.', icon: 'briefcase', tone: 'bg-amber-50 text-amber-700', bar: 'bg-amber-500', ring: 'text-amber-500' },
  { value: 'relationships_family', label: 'Relationships, Marriage & Family', short: 'Relationships & Family', description: 'Build healthy and godly relationships.', icon: 'heart', tone: 'bg-rose-50 text-rose-600', bar: 'bg-rose-500', ring: 'text-rose-500' },
  { value: 'finances_stewardship', label: 'Finances & Biblical Stewardship', short: 'Finances & Stewardship', description: 'Manage resources with wisdom.', icon: 'wallet', tone: 'bg-lime-50 text-lime-700', bar: 'bg-lime-600', ring: 'text-lime-600' },
  { value: 'physical_wellbeing', label: 'Physical Wellbeing & Temple Health', short: 'Physical Wellbeing', description: 'Care for your body as God’s temple.', icon: 'activity', tone: 'bg-violet-50 text-violet-600', bar: 'bg-violet-500', ring: 'text-violet-500' },
]
const sphereFor = (value: string) => spheres.find((item) => item.value === value) ?? spheres[0]
const statusLabels: Record<string, string> = { active: 'Active', completed: 'Completed', paused: 'Paused', archived: 'Archived' }

function errorText(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Your account is not authorised for this action.'
  if (error instanceof ApiError && error.status === 404) return 'This record is unavailable or you no longer have access.'
  return 'We could not complete that request. Please try again.'
}
function applicationDateToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
function isOverdue(goal: Goal) { return goal.status === 'active' && Boolean(goal.target_date && goal.target_date < applicationDateToday()) }
function goalPercent(goal: Goal) {
  const total = goal.milestone_count ?? goal.milestones?.length ?? 0
  const done = goal.completed_milestone_count ?? goal.milestones?.filter((item) => item.is_completed).length ?? 0
  return total ? Math.round(done * 100 / total) : goal.status === 'completed' ? 100 : 0
}
const shortDate = (value: string) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))
const dateOnly = (value: string) => { const [y, m, d] = value.split('-').map(Number); return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))) }

function ProgressBar({ value, tone, label }: { value: number; tone: string; label: string }) {
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="h-2 overflow-hidden rounded-full bg-[var(--line)]"><div className={`h-full rounded-full ${tone}`} style={{ width: `${value}%` }} /></div>
}

function GoalEditor({ goal, initialSphere, csrfToken, onSaved, onCancel }: { goal?: Goal; initialSphere?: string; csrfToken: string; onSaved: (value: Goal) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [lifeSphere, setLifeSphere] = useState(goal?.life_sphere ?? initialSphere ?? spheres[0].value)
  const [scripture, setScripture] = useState(goal?.scripture_reference ?? '')
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? '')
  const [status, setStatus] = useState(goal?.status ?? 'active')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const saved = await apiRequest<Goal>(goal ? `/growth/goals/${goal.id}/` : '/growth/goals/', {
        method: goal ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description, life_sphere: lifeSphere, scripture_reference: scripture, target_date: targetDate || null, status }),
      }, csrfToken)
      onSaved(saved)
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <FormDialog title={goal ? 'Edit growth goal' : 'Create a growth goal'} description="Anchor the goal in Scripture and break it into milestones you can tick off." onClose={onCancel}>
    <form className="grid gap-4" onSubmit={submit}>
      <TextField id="goal-title" label="Goal title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      <TextAreaField id="goal-description" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={5000} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2"><label htmlFor="goal-sphere" className="text-sm font-medium">Life sphere</label><select id="goal-sphere" className="min-h-12 rounded-lg border border-muted bg-white px-3" value={lifeSphere} onChange={(e) => setLifeSphere(e.target.value)}>{spheres.map((sphere) => <option key={sphere.value} value={sphere.value}>{sphere.label}</option>)}</select></div>
        <TextField id="goal-scripture" label="Scripture anchor" placeholder="e.g. Colossians 3:23" value={scripture} onChange={(e) => setScripture(e.target.value)} maxLength={255} />
        <TextField id="goal-target-date" label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        {goal && <div className="grid gap-2"><label htmlFor="goal-status" className="text-sm font-medium">Status</label><select id="goal-status" className="min-h-12 rounded-lg border border-muted bg-white px-3" value={status} onChange={(e) => setStatus(e.target.value)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>}
      </div>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex gap-3"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save goal'}</Button><Button variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </form>
  </FormDialog>
}

function GoalDetail({ goal, csrfToken, onChanged, mentorMode = false, menteeId }: { goal: Goal; csrfToken: string; onChanged: (goal: Goal) => void; mentorMode?: boolean; menteeId?: string }) {
  const [milestoneTitle, setMilestoneTitle] = useState('')
  const [milestoneDescription, setMilestoneDescription] = useState('')
  const [milestoneDue, setMilestoneDue] = useState('')
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null)
  const [progressNote, setProgressNote] = useState('')
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  async function reload() {
    const path = mentorMode ? `/growth/mentor/mentees/${menteeId}/goals/${goal.id}/` : `/growth/goals/${goal.id}/`
    onChanged(await apiRequest<Goal>(path))
  }
  async function run(work: () => Promise<unknown>, success = '') {
    setBusy(true); setError(''); setNotice('')
    try { await work(); await reload(); if (success) setNotice(success) }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  const post = (path: string, body: unknown, method = 'POST') => apiRequest(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, csrfToken)
  function resetMilestoneForm() { setEditingMilestoneId(null); setMilestoneTitle(''); setMilestoneDescription(''); setMilestoneDue('') }
  function addMilestone(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await post(editingMilestoneId ? `/growth/goals/${goal.id}/milestones/${editingMilestoneId}/` : `/growth/goals/${goal.id}/milestones/`, { title: milestoneTitle, description: milestoneDescription, due_date: milestoneDue || null }, editingMilestoneId ? 'PATCH' : 'POST')
      resetMilestoneForm()
    })
  }
  const sphere = sphereFor(goal.life_sphere)
  const milestones = goal.milestones ?? []
  const done = milestones.filter((item) => item.is_completed).length
  const percent = milestones.length ? Math.round(done * 100 / milestones.length) : goal.status === 'completed' ? 100 : 0
  return <div className="grid gap-5">
    <Card className="p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3"><span className={`grid size-11 shrink-0 place-items-center rounded-xl ${sphere.tone}`}><Icon name={sphere.icon} /></span>
          <div className="min-w-0"><p className="text-sm font-medium text-accent-ink">{goal.life_sphere_label}</p><h2 className="mt-1 text-2xl font-semibold">{goal.title}</h2></div></div>
        {!mentorMode && <Button variant="secondary" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit goal'}</Button>}
      </div>
      {goal.description && <p className="mt-4 whitespace-pre-wrap leading-7">{goal.description}</p>}
      <div className="mt-5 grid gap-2"><div className="flex items-center justify-between text-sm"><span className="text-muted">{done} of {plural(milestones.length, 'milestone')}</span><span className="font-semibold">{percent}%</span></div><ProgressBar value={percent} tone={sphere.bar} label={`${goal.title} progress`} /></div>
      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl bg-canvas p-3"><dt className="text-muted">Status</dt><dd className="font-medium">{statusLabels[goal.status] ?? goal.status}</dd></div>
        <div className="rounded-xl bg-canvas p-3"><dt className="text-muted">Target date</dt><dd className="font-medium">{goal.target_date ? dateOnly(goal.target_date) : 'Not set'}{isOverdue(goal) && <span className="ml-2 font-semibold text-red-800">Overdue</span>}</dd></div>
        <div className="rounded-xl bg-canvas p-3"><dt className="text-muted">Scripture anchor</dt><dd className="scripture font-medium">{goal.scripture_reference || 'Not set'}</dd></div>
      </dl>
    </Card>
    {editing && <GoalEditor goal={goal} csrfToken={csrfToken} onSaved={(saved) => { setEditing(false); onChanged(saved) }} onCancel={() => setEditing(false)} />}
    <SectionCard title="Milestones" description={mentorMode ? 'Review the mentee’s milestones and record a sign-off.' : 'Tick each step off as you complete it.'}>
      {milestones.length ? <ul className="divide-y divide-ink/10">{milestones.map((milestone) => <li key={milestone.id} className="flex flex-wrap items-start gap-3 py-3">
        {mentorMode
          ? <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border ${milestone.is_completed ? 'border-brand bg-brand text-white' : 'border-muted'}`} aria-label={milestone.is_completed ? 'Completed' : 'Not completed'}>{milestone.is_completed && '✓'}</span>
          : <input type="checkbox" className="mt-1 size-4 shrink-0" aria-label={milestone.title} checked={milestone.is_completed} disabled={busy} onChange={() => void run(async () => { await post(`/growth/goals/${goal.id}/milestones/${milestone.id}/`, { is_completed: !milestone.is_completed }, 'PATCH'); if (!milestone.is_completed) notify('Milestone completed', { celebrate: true }) })} />}
        <div className="min-w-0 flex-1">
          <p className={`font-medium ${milestone.is_completed ? 'text-muted line-through' : ''}`}>{milestone.title}</p>
          {milestone.description && <p className="mt-1 text-sm text-muted">{milestone.description}</p>}
          {milestone.due_date && <p className="mt-1 text-xs text-muted">Due {dateOnly(milestone.due_date)}</p>}
          {milestone.signoffs.map((item) => <p key={item.id} className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${item.decision === 'approved' ? 'bg-brand-soft text-brand' : 'bg-accent-soft text-accent-ink'}`}>{item.mentor_name}: {item.decision === 'approved' ? 'signed off' : 'needs more work'}{item.note && ` — ${item.note}`}</p>)}
        </div>
        {mentorMode
          ? <div className="flex gap-2"><Button className="min-h-9 px-3 py-1.5 text-sm" disabled={busy} onClick={() => void run(() => post(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/milestones/${milestone.id}/signoffs/`, { decision: 'approved' }), 'Mentor review recorded. The mentee’s completion status remains their own record.')}>Sign off</Button><Button variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" disabled={busy} onClick={() => void run(() => post(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/milestones/${milestone.id}/signoffs/`, { decision: 'needs_work' }), 'Mentor review recorded. The mentee’s completion status remains their own record.')}>Needs work</Button></div>
          : <div className="flex gap-3 text-sm"><button className="font-semibold text-brand hover:underline disabled:opacity-50" aria-label={`Edit milestone ${milestone.title}`} disabled={busy} onClick={() => { setEditingMilestoneId(milestone.id); setMilestoneTitle(milestone.title); setMilestoneDescription(milestone.description); setMilestoneDue(milestone.due_date ?? '') }}>Edit</button><button className="font-semibold text-red-800 hover:underline disabled:opacity-50" aria-label={`Delete milestone ${milestone.title}`} disabled={busy} onClick={() => void run(() => apiRequest(`/growth/goals/${goal.id}/milestones/${milestone.id}/`, { method: 'DELETE' }, csrfToken))}>Delete</button></div>}
      </li>)}</ul> : <EmptyState icon="check" title="No milestones yet" message={mentorMode ? 'The mentee has not added milestones to this goal.' : 'Break this goal into a few concrete steps.'} />}
      {!mentorMode && <form className="mt-4 grid gap-3 border-t border-ink/10 pt-4 sm:grid-cols-2" onSubmit={addMilestone}>
        <TextField id={`milestone-${goal.id}`} label={editingMilestoneId ? 'Edit milestone title' : 'New milestone'} value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} maxLength={200} required />
        <TextField id={`milestone-due-${goal.id}`} label="Due date" type="date" value={milestoneDue} onChange={(e) => setMilestoneDue(e.target.value)} />
        <TextAreaField id={`milestone-description-${goal.id}`} label="Description" value={milestoneDescription} onChange={(e) => setMilestoneDescription(e.target.value)} rows={2} maxLength={3000} />
        <div className="flex items-end gap-2"><Button type="submit" disabled={busy}>{editingMilestoneId ? 'Save milestone' : 'Add milestone'}</Button>{editingMilestoneId && <Button variant="secondary" onClick={resetMilestoneForm}>Cancel edit</Button>}</div>
      </form>}
    </SectionCard>
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionCard title="Progress history" description="Notes on how this goal is going.">
        {!mentorMode && <form className="mb-4 grid gap-3" onSubmit={(event) => { event.preventDefault(); void run(async () => { await post(`/growth/goals/${goal.id}/updates/`, { note: progressNote }); setProgressNote('') }) }}><TextAreaField id={`progress-${goal.id}`} label="Progress note" value={progressNote} onChange={(e) => setProgressNote(e.target.value)} rows={3} maxLength={5000} required /><Button type="submit" className="justify-self-start" disabled={busy}>Record update</Button></form>}
        {goal.progress_updates?.length ? <ul className="grid gap-3">{goal.progress_updates.map((update) => <li key={update.id} className="rounded-xl bg-canvas p-3"><p className="whitespace-pre-wrap text-sm">{update.note}</p><p className="mt-2 text-xs text-muted">{update.author_name} · {shortDate(update.created_at)}</p></li>)}</ul> : <p className="text-sm text-muted">Progress updates will appear here.</p>}
      </SectionCard>
      <SectionCard title="Mentor feedback" description="Counsel from your assigned mentor.">
        {goal.mentor_feedback?.length ? <ul className="grid gap-3">{goal.mentor_feedback.map((item) => <li key={item.id} className="rounded-xl border-l-4 border-brand bg-brand-soft p-3"><p className="whitespace-pre-wrap text-sm">{item.note}</p><p className="mt-2 text-xs text-muted">{item.mentor_name} · {shortDate(item.created_at)}</p></li>)}</ul> : <p className="text-sm text-muted">Feedback from an assigned mentor will appear here.</p>}
        {mentorMode && <form className="mt-4 grid gap-3 border-t border-ink/10 pt-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await post(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/feedback/`, { note: feedback }); setFeedback('') }, 'Feedback added to the history.') }}><TextAreaField id={`feedback-${goal.id}`} label="Add mentor feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} maxLength={5000} required /><Button type="submit" className="justify-self-start" disabled={busy}>Add feedback</Button></form>}
      </SectionCard>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}{notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
  </div>
}

function MenteeArea({ csrfToken, onNavigate }: { csrfToken: string; onNavigate?: Props['onNavigate'] }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [goals, setGoals] = useState<Goal[]>([])
  const [mentorAssignment, setMentorAssignment] = useState<Assignment | null>(null)
  const [sphere, setSphere] = useState('')
  const [selected, setSelected] = useState<Goal | null>(null)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [summary, page, assignment] = await Promise.all([
        apiRequest<Overview>('/growth/overview/'),
        apiRequest<Page<Goal>>(`/growth/goals/${sphere ? `?life_sphere=${encodeURIComponent(sphere)}` : ''}`),
        apiRequest<Assignment | null>('/growth/mentee/mentor/'),
      ])
      setOverview(summary); setGoals(page.results); setMentorAssignment(assignment)
    } catch (cause) { setError(errorText(cause)) } finally { setLoading(false) }
  }, [sphere])
  useEffect(() => { void load() }, [load])
  const openGoal = (id: string) => void apiRequest<Goal>(`/growth/goals/${id}/`).then(setSelected).catch((cause) => setError(errorText(cause)))

  if (selected) return <div className="grid gap-4"><Button variant="secondary" className="justify-self-start" onClick={() => { setSelected(null); void load() }}>{sphere ? `Back to ${sphereFor(sphere).label}` : 'Back to Life Spheres'}</Button><GoalDetail goal={selected} csrfToken={csrfToken} onChanged={setSelected} /></div>
  const percentFor = (value: string) => overview?.by_sphere.find((entry) => entry.life_sphere === value)?.percent ?? 0
  const countFor = (value: string) => overview?.by_sphere.find((entry) => entry.life_sphere === value)?.goal_count ?? 0
  const current = sphere ? sphereFor(sphere) : null
  return <div className="grid gap-5">
    {creating && <GoalEditor initialSphere={sphere || undefined} csrfToken={csrfToken} onSaved={() => { setCreating(false); setNotice('Goal created. Open it to add milestones.'); void load() }} onCancel={() => setCreating(false)} />}
    <PageHeader fab level={1} headingId="growth-title" title={current ? current.label : 'My 5 Life Spheres'} description={current ? current.description : 'Set goals, track progress and grow in every area of life.'} action={<Button onClick={() => setCreating(true)}><Icon name="plus" className="mr-1.5 size-4" />{current ? 'New goal' : 'Create goal'}</Button>} />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}{notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    {loading ? <LoadingCard label="Loading your growth goals…" /> : current ? <>
      <Button variant="secondary" className="justify-self-start" onClick={() => setSphere('')}>Back to all spheres</Button>
      {goals.length ? <ul className="grid gap-4 md:grid-cols-2">{goals.map((goal) => { const value = goalPercent(goal); return <li key={goal.id}>
        <button className="goal-card" aria-label={`Open: ${goal.title}`} onClick={() => openGoal(goal.id)}>
          <span className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block font-semibold">{goal.title}</span>{goal.scripture_reference && <span className="scripture block text-sm text-muted">{goal.scripture_reference}</span>}</span><span className="shrink-0 rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium">{statusLabels[goal.status] ?? goal.status}</span></span>
          <span className="mt-3 grid gap-1.5"><span className="flex justify-between text-xs text-muted"><span>{goal.completed_milestone_count ?? 0} of {plural(goal.milestone_count ?? 0, 'milestone')}</span><span>{value}%</span></span><ProgressBar value={value} tone={current.bar} label={`${goal.title} progress`} /></span>
          {goal.target_date && <span className={`mt-2 block text-xs ${isOverdue(goal) ? 'font-semibold text-red-800' : 'text-muted'}`}>{isOverdue(goal) ? 'Overdue · ' : 'Target · '}{dateOnly(goal.target_date)}</span>}
        </button></li> })}</ul>
        : <EmptyState icon={current.icon} title="No goals here yet" message="Create a goal for this sphere when you are ready." action={<Button onClick={() => setCreating(true)}>New goal</Button>} />}
    </> : <>
      <ExportToDriveButton path="/integrations/google/drive/export/growth-plan/" csrfToken={csrfToken} label="Export growth plan to Drive" />
      <StatGrid count={4}>
        <StatTile icon="layers" label="All goals" value={overview?.total_goals ?? 0} />
        <StatTile icon="activity" label="Active" value={overview?.active_goals ?? 0} />
        <StatTile icon="check" label="Completed" value={overview?.completed_goals ?? 0} />
        <StatTile icon="calendar" label="Overdue" value={overview?.overdue_goals ?? 0} />
      </StatGrid>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,.6fr)]">
        <SectionCard title="Five life spheres" description="Choose a sphere to see and add its goals.">
          <ul className="grid gap-2.5">{spheres.map((item) => { const value = percentFor(item.value); return <li key={item.value} className="min-w-0">
            <button className="sphere-row" aria-label={`${item.label}, ${plural(countFor(item.value), 'goal')}`} onClick={() => setSphere(item.value)}>
              <span className={`sphere-row-icon ${item.tone}`}><Icon name={item.icon} /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{item.short}</span><span className="block text-sm text-muted">{plural(countFor(item.value), 'goal')}</span></span>
              <ProgressRing value={value} label={item.label} size={46} stroke={5} className={item.ring} />
              <Icon name="chevron-right" className="sphere-row-arrow size-4 shrink-0 text-muted" />
            </button></li> })}</ul>
        </SectionCard>
        <div className="grid content-start gap-5">
          <SectionCard title="Your mentor">
            {mentorAssignment
              ? <><p className="font-medium">{mentorAssignment.mentor_name}</p><p className="mt-1 text-sm text-muted">Your mentor can review your goals and give feedback.</p></>
              : <><p className="text-sm text-muted">You are not connected with a mentor yet.</p>{onNavigate && <Button variant="secondary" className="mt-3" onClick={() => onNavigate('mentorship')}>Find a mentor</Button>}</>}
          </SectionCard>
          <SectionCard title="Recent activity">
            {overview?.recent_activity?.length ? <ul className="grid gap-3">{overview.recent_activity.map((item) => <li key={`${item.kind}-${item.goal_id}-${item.at}`}><button className="flex w-full items-start gap-2.5 text-left" onClick={() => openGoal(item.goal_id)}><span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Icon name="check" className="size-3.5" /></span><span className="min-w-0"><span className="block text-sm font-medium">{item.label}</span><span className="block text-xs text-muted">{shortDate(item.at)}</span></span></button></li>)}</ul>
              : <p className="text-sm text-muted">Completed milestones, progress notes and mentor feedback will appear here.</p>}
          </SectionCard>
        </div>
      </div>
    </>}
  </div>
}

function MentorArea({ csrfToken }: { csrfToken: string }) {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [menteeId, setMenteeId] = useState('')
  const [goals, setGoals] = useState<Goal[]>([])
  const [selected, setSelected] = useState<Goal | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => { void apiRequest<Page<Assignment>>('/growth/mentor/mentees/').then((p) => setAssignments(p.results)).catch((cause) => setError(errorText(cause))).finally(() => setLoading(false)) }, [])
  async function chooseMentee(id: string) {
    setMenteeId(id); setSelected(null); setError('')
    if (!id) { setGoals([]); return }
    try { const page = await apiRequest<Page<Goal>>(`/growth/mentor/mentees/${id}/goals/`); setGoals(page.results) } catch (cause) { setError(errorText(cause)) }
  }
  return <div className="grid gap-5"><div><h2 className="section-title">Assigned mentees</h2><p className="mt-1 text-sm text-muted">Mentees you are connected with appear here, whether they requested you or an administrator assigned them.</p></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
    {loading ? <LoadingCard label="Loading assigned mentees…" /> : assignments.length === 0 ? <Card className="p-6">There are no active mentee assignments.</Card> : <div className="grid gap-5 md:grid-cols-[minmax(14rem,0.7fr)_minmax(0,1.5fr)]"><Card className="p-5"><label htmlFor="assigned-mentee" className="text-sm font-semibold">Choose a mentee</label><select id="assigned-mentee" className="mt-2 min-h-12 w-full rounded-lg border border-muted bg-white px-3" value={menteeId} onChange={(e) => void chooseMentee(e.target.value)}><option value="">Select assigned mentee</option>{assignments.map((assignment) => <option key={assignment.id} value={assignment.mentee_id}>{assignment.mentee_name}</option>)}</select>{menteeId && <ul className="mt-4 grid gap-2">{goals.map((goal) => <li key={goal.id}><button className="w-full rounded-lg bg-canvas p-3 text-left" onClick={() => void apiRequest<Goal>(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/`).then(setSelected).catch((cause) => setError(errorText(cause)))}>{goal.title}<span className="mt-1 block text-xs text-muted">{goal.life_sphere_label}</span></button></li>)}</ul>}{menteeId && goals.length === 0 && <p className="mt-3 text-sm text-muted">This mentee has no shared goals yet.</p>}</Card>{selected ? <GoalDetail goal={selected} csrfToken={csrfToken} onChanged={setSelected} mentorMode menteeId={menteeId} /> : <Card className="grid min-h-40 place-items-center p-6 text-center text-muted">Select a goal to review progress and provide feedback.</Card>}</div>}
  </div>
}

function AssignmentAdmin({ csrfToken }: { csrfToken: string }) {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState('')
  const [eligibleAccounts, setEligibleAccounts] = useState<AssignmentAccount[]>([])
  const [mentorId, setMentorId] = useState('')
  const [menteeId, setMenteeId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const [p, accounts] = await Promise.all([
      apiRequest<Page<Assignment>>('/admin/mentor-assignments/'),
      apiRequest<AssignmentAccount[]>('/admin/accounts/?status=approved'),
    ])
    setAssignments(p.results); setEligibleAccounts(accounts.filter((account) => account.role === 'mentor' || account.role === 'mentee'))
  }, [])
  useEffect(() => { void load().catch((cause) => setError(errorText(cause))) }, [load])
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFormError(''); setNotice('')
    try { await apiRequest('/admin/mentor-assignments/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mentor_id: mentorId, mentee_id: menteeId }) }, csrfToken); setMentorId(''); setMenteeId(''); setCreating(false); await load(); setNotice('Assignment created.') }
    catch (cause) { setFormError(cause instanceof ApiError && cause.status === 409 ? 'This mentee already has an active mentor.' : errorText(cause)) } finally { setBusy(false) }
  }
  async function revoke(id: string) {
    if (!window.confirm('Revoke this mentor assignment? The mentor will immediately lose access to the mentee’s shared information.')) return
    setBusy(true); setError(''); setNotice('')
    try { await apiRequest(`/admin/mentor-assignments/${id}/revoke/`, { method: 'POST' }, csrfToken); await load(); setNotice('Assignment revoked.') }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <div className="grid gap-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="section-title">Mentor assignments</h2><p className="mt-1 text-sm text-muted">Assignments control mentor access. Goal descriptions and progress notes are never shown here.</p></div><Button onClick={() => { setFormError(''); setCreating(true); setNotice('') }}><Icon name="plus" className="mr-1.5 size-4" />New assignment</Button></div>
    {creating && <FormDialog title="Create an assignment" description="Only approved mentors and mentees appear. Each mentee can have one active mentor." onClose={() => { setCreating(false); setFormError('') }}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={create}><label className="grid gap-1.5 text-sm font-medium" htmlFor="assignment-mentor">Approved mentor<select id="assignment-mentor" className="min-h-12 rounded-lg border border-muted bg-white px-3" value={mentorId} onChange={(e) => setMentorId(e.target.value)} required><option value="">Choose mentor</option>{eligibleAccounts.filter((account) => account.role === 'mentor').map((account) => <option key={account.id} value={account.id}>{account.display_name || account.email}</option>)}</select></label><label className="grid gap-1.5 text-sm font-medium" htmlFor="assignment-mentee">Approved mentee<select id="assignment-mentee" className="min-h-12 rounded-lg border border-muted bg-white px-3" value={menteeId} onChange={(e) => setMenteeId(e.target.value)} required><option value="">Choose mentee</option>{eligibleAccounts.filter((account) => account.role === 'mentee').map((account) => <option key={account.id} value={account.id}>{account.display_name || account.email}</option>)}</select></label>{formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900 sm:col-span-2">{formError}</p>}<div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy || !mentorId || !menteeId}>Assign mentor</Button><Button variant="tertiary" onClick={() => { setCreating(false); setFormError('') }}>Cancel</Button></div></form>
    </FormDialog>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}{notice && <p role="status" className="text-sm text-ink">{notice}</p>}
    <Card className="p-5"><h3 className="text-lg font-semibold">Assignment history</h3>{assignments.length ? <ul className="mt-3 divide-y divide-ink/10">{assignments.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{item.mentor_name} → {item.mentee_name}</p><p className="text-sm text-muted">{item.status}{item.revoked_at ? ` · Revoked ${new Date(item.revoked_at).toLocaleDateString()}` : ''}</p></div>{item.status === 'active' && <Button className="bg-white px-3 text-ink ring-1 ring-ink/50" disabled={busy} onClick={() => void revoke(item.id)}>Revoke</Button>}</li>)}</ul> : <p className="mt-3 text-sm text-muted">No assignments recorded.</p>}</Card>
  </div>
}

export function GrowthApp({ user, csrfToken, onNavigate }: Props) {
  if (user.role === 'mentee') return <section className="grid gap-6" aria-labelledby="growth-title"><MenteeArea csrfToken={csrfToken} onNavigate={onNavigate} /></section>
  return <section className="grid gap-6" aria-labelledby="growth-title"><PageHeader level={1} headingId="growth-title" title={user.role === 'administrator' ? 'Assignments' : user.role === 'mentor' ? 'My Mentees' : 'Growth & accountability'} description="Goals across the five life spheres and how they are going." />
    {user.role === 'mentor' && <MentorArea csrfToken={csrfToken} />}{user.role === 'administrator' && <AssignmentAdmin csrfToken={csrfToken} />}{user.role === 'curator' && <Card className="p-6">Growth records are not available for curator accounts.</Card>}
  </section>
}
