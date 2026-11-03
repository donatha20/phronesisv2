import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextAreaField, TextField } from '../../components/FormFields'
import { PageHeader } from '../../components/PageHeader'

type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
type Props = { user: { id: string; display_name: string; role: Role }; csrfToken: string }
type Sphere = { value: string; label: string }
type Signoff = { id: string; mentor_name: string; decision: 'approved' | 'needs_work'; note: string; created_at: string }
type Milestone = { id: string; title: string; description: string; due_date: string | null; is_completed: boolean; completed_at: string | null; signoffs: Signoff[] }
type Goal = { id: string; title: string; description: string; life_sphere: string; life_sphere_label: string; scripture_reference: string; target_date: string | null; status: string; milestones?: Milestone[]; progress_updates?: { id: string; author_name: string; note: string; created_at: string }[]; mentor_feedback?: { id: string; mentor_name: string; note: string; created_at: string }[]; milestone_count?: number; completed_milestone_count?: number }
type Overview = { total_goals: number; active_goals: number; completed_goals: number; overdue_goals: number; by_sphere: { life_sphere: string; label: string; goal_count: number }[] }
type Assignment = { id: string; mentor_id: string; mentor_name: string; mentee_id: string; mentee_name: string; status: 'active' | 'revoked'; created_at: string; revoked_at: string | null }
type AssignmentAccount = { id: string; display_name: string; email: string; role: Role }
const spheres: Sphere[] = [
  { value: 'personal_spiritual', label: 'Personal Growth & Spiritual Disciplines.' },
  { value: 'academia_career', label: 'Academia, Career & Calling.' },
  { value: 'relationships_family', label: 'Relationships, Marriage & Family.' },
  { value: 'finances_stewardship', label: 'Finances & Biblical Stewardship.' },
  { value: 'physical_wellbeing', label: 'Physical Wellbeing & Temple Health.' },
]

function errorText(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Your account is not authorised for this action.'
  if (error instanceof ApiError && error.status === 404) return 'This record is unavailable or you no longer have access.'
  return 'We could not complete that request. Please try again.'
}
function applicationDateToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
function isOverdue(goal: Goal) { return goal.status === 'active' && Boolean(goal.target_date && goal.target_date < applicationDateToday()) }

function GoalEditor({ goal, csrfToken, onSaved, onCancel }: { goal?: Goal; csrfToken: string; onSaved: (value: Goal) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [lifeSphere, setLifeSphere] = useState(goal?.life_sphere ?? spheres[0].value)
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
  return <Card variant="featured" className="p-5 sm:p-7"><h2 className="text-xl font-semibold">{goal ? 'Edit growth goal' : 'Create a growth goal'}</h2><form className="mt-5 grid gap-4" onSubmit={submit}>
    <TextField id="goal-title" label="Goal title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
    <TextAreaField id="goal-description" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={5000} />
    <div className="grid gap-2"><label htmlFor="goal-sphere" className="text-sm font-medium">Life sphere</label><select id="goal-sphere" className="min-h-12 rounded-lg border border-muted bg-white px-3 focus-visible:outline-2 focus-visible:outline-ink" value={lifeSphere} onChange={(e) => setLifeSphere(e.target.value)}>{spheres.map((sphere) => <option key={sphere.value} value={sphere.value}>{sphere.label}</option>)}</select></div>
    <TextField id="goal-scripture" label="Scripture reference (optional)" value={scripture} onChange={(e) => setScripture(e.target.value)} maxLength={255} />
    <TextField id="goal-target-date" label="Target date (optional)" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
    {goal && <div className="grid gap-2"><label htmlFor="goal-status" className="text-sm font-medium">Status</label><select id="goal-status" className="min-h-12 rounded-lg border border-muted bg-white px-3 focus-visible:outline-2 focus-visible:outline-ink" value={status} onChange={(e) => setStatus(e.target.value)}>{['active', 'completed', 'paused', 'archived'].map((option) => <option key={option} value={option}>{option}</option>)}</select></div>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}<div className="flex gap-3"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save goal'}</Button><Button className="bg-white text-ink ring-1 ring-ink/50" onClick={onCancel}>Cancel</Button></div>
  </form></Card>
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
  async function addMilestone(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await apiRequest(editingMilestoneId ? `/growth/goals/${goal.id}/milestones/${editingMilestoneId}/` : `/growth/goals/${goal.id}/milestones/`, { method: editingMilestoneId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: milestoneTitle, description: milestoneDescription, due_date: milestoneDue || null }) }, csrfToken); setMilestoneTitle(''); setMilestoneDescription(''); setMilestoneDue(''); setEditingMilestoneId(null); await reload() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  async function deleteMilestone(milestoneId: string) {
    setBusy(true); setError('')
    try { await apiRequest(`/growth/goals/${goal.id}/milestones/${milestoneId}/`, { method: 'DELETE' }, csrfToken); await reload() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  async function addProgress(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await apiRequest(`/growth/goals/${goal.id}/updates/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: progressNote }) }, csrfToken); setProgressNote(''); await reload() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  async function addFeedback(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await apiRequest(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/feedback/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: feedback }) }, csrfToken); setFeedback(''); setNotice('Feedback added to the history.'); await reload() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  async function signoff(milestoneId: string, decision: 'approved' | 'needs_work') {
    setBusy(true); setError('')
    try { await apiRequest(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/milestones/${milestoneId}/signoffs/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) }, csrfToken); setNotice('Mentor review recorded. The mentee’s completion status remains their own record.'); await reload() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  async function toggleMilestone(milestone: Milestone) {
    setBusy(true); setError('')
    try { await apiRequest(`/growth/goals/${goal.id}/milestones/${milestone.id}/`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_completed: !milestone.is_completed }) }, csrfToken); await reload() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <div className="grid gap-5">
    <Card className="p-5 sm:p-7"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium text-accent-ink">{goal.life_sphere_label}</p><h2 className="mt-2 text-2xl font-semibold">{goal.title}</h2></div>{!mentorMode && <Button className="bg-white text-ink ring-1 ring-ink/50" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit goal'}</Button>}</div>
      {goal.description && <p className="mt-4 whitespace-pre-wrap leading-7">{goal.description}</p>}{goal.scripture_reference && <p className="mt-3 text-sm text-muted">Scripture: {goal.scripture_reference}</p>}
      <p className="mt-3 text-sm text-muted">Status: {goal.status}{goal.target_date && ` · Target ${goal.target_date}`}{isOverdue(goal) && <span className="ml-2 font-semibold text-red-800">Overdue</span>}</p>
    </Card>
    {editing && <GoalEditor goal={goal} csrfToken={csrfToken} onSaved={(saved) => { setEditing(false); onChanged(saved) }} onCancel={() => setEditing(false)} />}
    <Card className="p-5"><h3 className="text-lg font-semibold">Milestones</h3>{goal.milestones?.length ? <ul className="mt-3 divide-y divide-ink/10">{goal.milestones.map((milestone) => <li key={milestone.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className={`font-medium ${milestone.is_completed ? 'line-through text-muted' : ''}`}>{milestone.title}</p>{milestone.description && <p className="mt-1 text-sm text-muted">{milestone.description}</p>}{milestone.due_date && <p className="mt-1 text-sm text-muted">Due {milestone.due_date}</p>}{milestone.signoffs.map((item) => <p key={item.id} className="mt-2 text-sm text-accent-ink">Mentor review: {item.decision === 'approved' ? 'approved' : 'needs more work'}{item.note && ` — ${item.note}`}</p>)}</div>
      {!mentorMode ? <div className="flex flex-wrap gap-2"> <Button className="px-3" disabled={busy} onClick={() => void toggleMilestone(milestone)}>{milestone.is_completed ? 'Mark incomplete' : 'Mark complete'}</Button><Button variant="secondary" className="px-3" disabled={busy} onClick={() => { setEditingMilestoneId(milestone.id); setMilestoneTitle(milestone.title); setMilestoneDescription(milestone.description); setMilestoneDue(milestone.due_date ?? '') }}>Edit</Button><Button variant="destructive" className="px-3" disabled={busy} onClick={() => void deleteMilestone(milestone.id)}>Delete</Button></div> : <div className="flex gap-2"><Button className="px-3" disabled={busy} onClick={() => void signoff(milestone.id, 'approved')}>Sign off</Button><Button variant="secondary" className="px-3" disabled={busy} onClick={() => void signoff(milestone.id, 'needs_work')}>Needs work</Button></div>}</div></li>)}</ul> : <p className="mt-3 text-sm text-muted">No milestones yet.</p>}
      {!mentorMode && <form className="mt-4 grid gap-3 border-t border-ink/10 pt-4 sm:grid-cols-2" onSubmit={addMilestone}><TextField id={`milestone-${goal.id}`} label={editingMilestoneId ? 'Edit milestone title' : 'New milestone'} value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} maxLength={200} required /><TextField id={`milestone-due-${goal.id}`} label="Due date" type="date" value={milestoneDue} onChange={(e) => setMilestoneDue(e.target.value)} /><TextAreaField id={`milestone-description-${goal.id}`} label="Description (optional)" value={milestoneDescription} onChange={(e) => setMilestoneDescription(e.target.value)} rows={2} maxLength={3000} /><div className="flex items-end gap-2"><Button type="submit" disabled={busy}>{editingMilestoneId ? 'Save milestone' : 'Add milestone'}</Button>{editingMilestoneId && <Button className="bg-white text-ink ring-1 ring-ink/50" onClick={() => { setEditingMilestoneId(null); setMilestoneTitle(''); setMilestoneDescription(''); setMilestoneDue('') }}>Cancel edit</Button>}</div></form>}
    </Card>
    {!mentorMode && <Card className="p-5"><h3 className="text-lg font-semibold">Add a progress update</h3><form className="mt-3 grid gap-3" onSubmit={addProgress}><TextAreaField id={`progress-${goal.id}`} label="Progress note" value={progressNote} onChange={(e) => setProgressNote(e.target.value)} rows={3} maxLength={5000} required /><Button type="submit" className="justify-self-start" disabled={busy}>Record update</Button></form></Card>}
    <div className="grid gap-5 lg:grid-cols-2"><Card className="p-5"><h3 className="text-lg font-semibold">Progress history</h3>{goal.progress_updates?.length ? <ul className="mt-3 grid gap-3">{goal.progress_updates.map((update) => <li key={update.id} className="rounded-lg bg-canvas p-3"><p className="whitespace-pre-wrap">{update.note}</p><p className="mt-2 text-xs text-muted">{update.author_name} · {new Date(update.created_at).toLocaleString()}</p></li>)}</ul> : <p className="mt-3 text-sm text-muted">Progress updates will appear here.</p>}</Card>
      <Card className="p-5"><h3 className="text-lg font-semibold">Mentor feedback</h3>{goal.mentor_feedback?.length ? <ul className="mt-3 grid gap-3">{goal.mentor_feedback.map((item) => <li key={item.id} className="rounded-lg bg-canvas p-3"><p className="whitespace-pre-wrap">{item.note}</p><p className="mt-2 text-xs text-muted">{item.mentor_name} · {new Date(item.created_at).toLocaleString()}</p></li>)}</ul> : <p className="mt-3 text-sm text-muted">Feedback from an assigned mentor will appear here.</p>}
        {mentorMode && <form className="mt-4 grid gap-3 border-t border-ink/10 pt-4" onSubmit={addFeedback}><TextAreaField id={`feedback-${goal.id}`} label="Add mentor feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} maxLength={5000} required /><Button type="submit" className="justify-self-start" disabled={busy}>Add feedback</Button></form>}</Card></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}{notice && <p role="status" className="rounded-lg bg-white p-3 text-sm text-ink">{notice}</p>}
  </div>
}

function MenteeArea({ csrfToken }: { csrfToken: string }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [goals, setGoals] = useState<Goal[]>([])
  const [mentorAssignment, setMentorAssignment] = useState<Assignment | null>(null)
  const [sphere, setSphere] = useState('')
  const [selected, setSelected] = useState<Goal | null>(null)
  const [creating, setCreating] = useState(false)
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
  if (selected) return <div><Button className="mb-4 bg-white text-ink ring-1 ring-ink/50" onClick={() => { setSelected(null); void load() }}>Back to growth overview</Button><GoalDetail goal={selected} csrfToken={csrfToken} onChanged={setSelected} /></div>
  if (creating) return <GoalEditor csrfToken={csrfToken} onSaved={(goal) => { setSelected(goal); setCreating(false) }} onCancel={() => setCreating(false)} />
  return <div className="grid gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-semibold">Your growth overview</h2><p className="mt-1 text-sm text-muted">Personal goals are private. Only an explicitly assigned active mentor can review them.</p></div><Button onClick={() => setCreating(true)}>Create goal</Button></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
    {loading ? <Card className="p-6" aria-live="polite">Loading your growth goals…</Card> : <>
      <Card className="p-5">
        <h3 className="font-semibold">Your mentor</h3>
        {mentorAssignment
          ? <><p className="mt-1">{mentorAssignment.mentor_name}</p><p className="mt-1 text-sm text-muted">Your administrator-assigned mentor can review goals you choose to share and meet with you through Sessions.</p></>
          : <p className="mt-1 text-sm text-muted">No mentor is assigned yet. An administrator can connect you with an approved mentor.</p>}
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['All goals', overview?.total_goals], ['Active', overview?.active_goals], ['Completed', overview?.completed_goals], ['Overdue', overview?.overdue_goals]].map(([label, value]) => <Card variant="muted" key={String(label)} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></Card>)}</div>
      <Card className="p-5"><h3 className="font-semibold">Five life spheres</h3><div className="mt-3 flex flex-wrap gap-2">{spheres.map((item) => <button key={item.value} aria-pressed={sphere === item.value} className={`min-h-10 rounded-xl px-3 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-ink ${sphere === item.value ? 'bg-brand text-white ring-1 ring-brand' : 'bg-canvas text-ink hover:bg-brand-soft'}`} onClick={() => setSphere(sphere === item.value ? '' : item.value)}>{item.label.replace(/\.$/, '')} <span className="ml-1 opacity-80">{overview?.by_sphere.find((entry) => entry.life_sphere === item.value)?.goal_count ?? 0}</span></button>)}</div></Card>
      {goals.length ? <ul className="grid gap-4 md:grid-cols-2">{goals.map((goal) => <li key={goal.id}><Card className="h-full p-5"><p className="text-sm text-accent-ink">{goal.life_sphere_label}</p><h3 className="mt-2 text-xl font-semibold">{goal.title}</h3><p className="mt-2 text-sm text-muted">{goal.completed_milestone_count ?? 0} of {goal.milestone_count ?? 0} milestones · {goal.status}</p>{goal.target_date && <p className={`mt-2 text-sm ${isOverdue(goal) ? 'font-semibold text-red-800' : 'text-muted'}`}>{isOverdue(goal) ? 'Overdue · ' : 'Target · '}{goal.target_date}</p>}<Button className="mt-4" aria-label={`Open: ${goal.title}`} onClick={() => void apiRequest<Goal>(`/growth/goals/${goal.id}/`).then(setSelected).catch((cause) => setError(errorText(cause)))}>Open goal</Button></Card></li>)}</ul> : <Card className="p-6"><h3 className="font-semibold">No goals here yet</h3><p className="mt-2 text-sm text-muted">Choose a life sphere and create a goal when you are ready.</p></Card>}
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
  return <div className="grid gap-5"><div><h2 className="text-2xl font-semibold">Assigned mentees</h2><p className="mt-1 text-sm text-muted">Only mentees with an active administrator-created assignment appear here.</p></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
    {loading ? <Card className="p-6">Loading assigned mentees…</Card> : assignments.length === 0 ? <Card className="p-6">There are no active mentee assignments.</Card> : <div className="grid gap-5 md:grid-cols-[minmax(14rem,0.7fr)_minmax(0,1.5fr)]"><Card className="p-5"><label htmlFor="assigned-mentee" className="text-sm font-semibold">Choose a mentee</label><select id="assigned-mentee" className="mt-2 min-h-12 w-full rounded-lg border border-muted bg-white px-3" value={menteeId} onChange={(e) => void chooseMentee(e.target.value)}><option value="">Select assigned mentee</option>{assignments.map((assignment) => <option key={assignment.id} value={assignment.mentee_id}>{assignment.mentee_name}</option>)}</select>{menteeId && <ul className="mt-4 grid gap-2">{goals.map((goal) => <li key={goal.id}><button className="w-full rounded-lg bg-canvas p-3 text-left" onClick={() => void apiRequest<Goal>(`/growth/mentor/mentees/${menteeId}/goals/${goal.id}/`).then(setSelected).catch((cause) => setError(errorText(cause)))}>{goal.title}<span className="mt-1 block text-xs text-muted">{goal.life_sphere_label}</span></button></li>)}</ul>}{menteeId && goals.length === 0 && <p className="mt-3 text-sm text-muted">This mentee has no shared goals yet.</p>}</Card>{selected ? <GoalDetail goal={selected} csrfToken={csrfToken} onChanged={setSelected} mentorMode menteeId={menteeId} /> : <Card className="grid min-h-40 place-items-center p-6 text-center text-muted">Select a goal to review progress and provide feedback.</Card>}</div>}
  </div>
}

function AssignmentAdmin({ csrfToken }: { csrfToken: string }) {
  const [assignments, setAssignments] = useState<Assignment[]>([])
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
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try { await apiRequest('/admin/mentor-assignments/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mentor_id: mentorId, mentee_id: menteeId }) }, csrfToken); setMentorId(''); setMenteeId(''); await load(); setNotice('Assignment created.') }
    catch (cause) { setError(cause instanceof ApiError && cause.status === 409 ? 'This mentee already has an active mentor.' : errorText(cause)) } finally { setBusy(false) }
  }
  async function revoke(id: string) {
    if (!window.confirm('Revoke this mentor assignment? The mentor will immediately lose access to the mentee’s shared information.')) return
    setBusy(true); setError(''); setNotice('')
    try { await apiRequest(`/admin/mentor-assignments/${id}/revoke/`, { method: 'POST' }, csrfToken); await load(); setNotice('Assignment revoked.') }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <div className="grid gap-5"><div><h2 className="text-2xl font-semibold">Mentor assignments</h2><p className="mt-1 text-sm text-muted">Assignments control mentor access. This screen does not show goal descriptions or progress notes.</p></div>
    <Card className="p-5"><h3 className="text-lg font-semibold">Create an assignment</h3><form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={create}><label className="grid gap-1.5 text-sm font-medium" htmlFor="assignment-mentor">Approved mentor<select id="assignment-mentor" className="min-h-12 rounded-lg border border-muted bg-white px-3" value={mentorId} onChange={(e) => setMentorId(e.target.value)} required><option value="">Choose mentor</option>{eligibleAccounts.filter((account) => account.role === 'mentor').map((account) => <option key={account.id} value={account.id}>{account.display_name || account.email}</option>)}</select></label><label className="grid gap-1.5 text-sm font-medium" htmlFor="assignment-mentee">Approved mentee<select id="assignment-mentee" className="min-h-12 rounded-lg border border-muted bg-white px-3" value={menteeId} onChange={(e) => setMenteeId(e.target.value)} required><option value="">Choose mentee</option>{eligibleAccounts.filter((account) => account.role === 'mentee').map((account) => <option key={account.id} value={account.id}>{account.display_name || account.email}</option>)}</select></label><Button type="submit" className="sm:col-span-2 sm:justify-self-start" disabled={busy || !mentorId || !menteeId}>Assign mentor</Button></form><p className="mt-3 text-xs leading-5 text-muted">Only approved active accounts with mentor and mentee roles appear. Each mentee can have one active assignment.</p></Card>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}{notice && <p role="status" className="text-sm text-ink">{notice}</p>}
    <Card className="p-5"><h3 className="text-lg font-semibold">Assignment history</h3>{assignments.length ? <ul className="mt-3 divide-y divide-ink/10">{assignments.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{item.mentor_name} → {item.mentee_name}</p><p className="text-sm text-muted">{item.status}{item.revoked_at ? ` · Revoked ${new Date(item.revoked_at).toLocaleDateString()}` : ''}</p></div>{item.status === 'active' && <Button className="bg-white px-3 text-ink ring-1 ring-ink/50" disabled={busy} onClick={() => void revoke(item.id)}>Revoke</Button>}</li>)}</ul> : <p className="mt-3 text-sm text-muted">No assignments recorded.</p>}</Card>
  </div>
}

export function GrowthApp({ user, csrfToken }: Props) {
  return <section className="grid gap-6" aria-labelledby="growth-title"><PageHeader level={1} headingId="growth-title" eyebrow="Personal development" title="Growth & accountability" description="Set thoughtful goals across five life spheres and review progress with an explicitly assigned mentor." />
    {user.role === 'mentee' && <MenteeArea csrfToken={csrfToken} />}{user.role === 'mentor' && <MentorArea csrfToken={csrfToken} />}{user.role === 'administrator' && <AssignmentAdmin csrfToken={csrfToken} />}{user.role === 'curator' && <Card className="p-6">Growth records are not available for curator accounts.</Card>}
  </section>
}
