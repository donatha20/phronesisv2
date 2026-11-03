import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, formatSlot, type AvailabilitySlot, type MentorAvailability, type MentorshipSession, type Page, type SessionActionItem, type SessionParticipant } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextAreaField, TextField } from '../../components/FormFields'
import { PageHeader } from '../../components/PageHeader'

type Props = { user: { id: string; role: 'mentee' | 'mentor' }; csrfToken: string; initialSessionId?: string | null; onInitialSessionOpened?: () => void }
type View = 'upcoming' | 'history'
type MeetingFormat = MentorshipSession['format']
type SessionInput = { start_at: string; duration_minutes: number; format: MeetingFormat; location: string; meeting_link: string }
const timezoneName = 'Africa/Dar_es_Salaam'
const emptyInput = (): SessionInput => ({ start_at: localDateTime(Date.now() + 2 * 86400000), duration_minutes: 60, format: 'online', location: '', meeting_link: '' })

function localDateTime(value: number | string) {
  const date = new Date(value)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneName, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date)
  const part = (name: string) => parts.find((item) => item.type === name)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}
/** The next start of a weekly slot, as an East Africa Time datetime-local value. */
function nextSlotStart(slot: AvailabilitySlot) {
  const [today, now] = localDateTime(Date.now()).split('T')
  const [year, month, day] = today.split('-').map(Number)
  const base = Date.UTC(year, month - 1, day)
  const mondayIndex = (new Date(base).getUTCDay() + 6) % 7
  let offset = (slot.weekday - mondayIndex + 7) % 7
  if (offset === 0 && slot.start_time.slice(0, 5) <= now) offset = 7
  return `${new Date(base + offset * 86400000).toISOString().slice(0, 10)}T${slot.start_time.slice(0, 5)}`
}
function displayDate(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short', timeZone: timezoneName }).format(new Date(value)) }
function errorMessage(error: unknown) { return error instanceof ApiError && error.status === 409 ? 'That session change conflicts with its current status or another session.' : 'We could not load or save this session. Please try again.' }

export function SessionApp({ user, csrfToken, initialSessionId, onInitialSessionOpened }: Props) {
  const [view, setView] = useState<View>('upcoming')
  const [participants, setParticipants] = useState<SessionParticipant[]>([])
  const [sessions, setSessions] = useState<MentorshipSession[]>([])
  const [selected, setSelected] = useState<MentorshipSession | null>(null)
  const [form, setForm] = useState<SessionInput>(emptyInput)
  const [scheduleParticipant, setScheduleParticipant] = useState('')
  const [scriptureFocus, setScriptureFocus] = useState('')
  const [mentorAvailability, setMentorAvailability] = useState<AvailabilitySlot[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadSessions = useCallback(async () => {
    const range = view === 'history' ? 'past' : 'upcoming'
    const page = await apiRequest<Page<MentorshipSession>>(`/sessions/?range=${range}`)
    setSessions(page.results)
  }, [view])
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    const range = view === 'history' ? 'past' : 'upcoming'
    Promise.all([apiRequest<{ results: SessionParticipant[] }>('/sessions/participants/'), apiRequest<Page<MentorshipSession>>(`/sessions/?range=${range}`)])
      .then(([people, page]) => { if (active) { setParticipants(people.results); setSessions(page.results); setScheduleParticipant((current) => current || people.results[0]?.id || '') } })
      .catch((cause) => { if (active) setError(errorMessage(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [view])
  useEffect(() => {
    if (user.role !== 'mentee') return
    void apiRequest<MentorAvailability | null>('/mentee/mentor-availability/').then((result) => setMentorAvailability(result?.availability ?? [])).catch(() => setMentorAvailability([]))
  }, [user.role])
  useEffect(() => {
    if (!initialSessionId) return
    let active = true
    setLoading(true); setError('')
    apiRequest<MentorshipSession>(`/sessions/${initialSessionId}/`)
      .then((session) => { if (active) setSelected(session) })
      .catch(() => { if (active) setError('This session is no longer available to your account.') })
      .finally(() => { if (active) { setLoading(false); onInitialSessionOpened?.() } })
    return () => { active = false }
  }, [initialSessionId])

  async function schedule(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const item = await apiRequest<MentorshipSession>('/sessions/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, scripture_focus: scriptureFocus, other_participant_id: scheduleParticipant }) }, csrfToken)
      setSelected(item); setScriptureFocus(''); setNotice('Session scheduled.'); await loadSessions()
    } catch (cause) { setError(errorMessage(cause)) } finally { setBusy(false) }
  }

  async function refreshSelected() {
    if (!selected) return
    const updated = await apiRequest<MentorshipSession>(`/sessions/${selected.id}/`)
    setSelected(updated); await loadSessions()
  }

  async function renderAction(action: 'cancel' | 'complete' | 'accept' | 'decline') {
    if (!selected) return
    const path = action === 'cancel' ? 'cancel/' : action === 'complete' ? 'complete/' : 'reschedule/'
    const method = action === 'accept' || action === 'decline' ? 'PATCH' : 'POST'
    const body = action === 'accept' || action === 'decline' ? JSON.stringify({ decision: action }) : undefined
    setBusy(true); setError(''); setNotice('')
    try { await apiRequest(`/sessions/${selected.id}/${path}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body } : {}) }, csrfToken); await refreshSelected(); setNotice(action === 'cancel' ? 'Session cancelled.' : action === 'complete' ? 'Session marked complete.' : `Reschedule ${action}ed.`) }
    catch (cause) { setError(errorMessage(cause)) } finally { setBusy(false) }
  }

  const heading = view === 'upcoming' ? 'Upcoming sessions' : 'Session history'
  return <section className="grid gap-6" aria-labelledby="sessions-title">
    <PageHeader level={1} headingId="sessions-title" title="Mentorship sessions" description="Plan time together, agree on an agenda, and keep follow-up actions in one place." />
    <nav aria-label="Session sections" className="flex flex-wrap gap-2 rounded-2xl border border-ink/10 bg-white p-2"><button aria-current={view === 'upcoming' ? 'page' : undefined} className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-ink ${view === 'upcoming' ? 'bg-brand text-white ring-1 ring-brand' : 'text-muted hover:bg-brand-soft'}`} onClick={() => { setSelected(null); setView('upcoming') }}>Upcoming</button><button aria-current={view === 'history' ? 'page' : undefined} className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-ink ${view === 'history' ? 'bg-brand text-white ring-1 ring-brand' : 'text-muted hover:bg-brand-soft'}`} onClick={() => { setSelected(null); setView('history') }}>History</button>{view === 'upcoming' && <button className="min-h-11 rounded-xl px-4 text-sm font-semibold text-muted hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ink" onClick={() => setSelected(null)}>Schedule</button>}</nav>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">{error}</p>}{notice && <p role="status" className="text-ink">{notice}</p>}
    {selected ? <SessionDetail session={selected} user={user} csrfToken={csrfToken} busy={busy} onAction={renderAction} onRefresh={refreshSelected} onBack={() => setSelected(null)} onError={setError} /> : view === 'upcoming' && participants.length > 0 ? <><Card variant="featured" className="p-5 sm:p-7"><h3 className="text-xl font-semibold">Schedule a session</h3><p className="mt-2 text-sm text-muted">Times are entered and displayed in East Africa Time (Africa/Dar_es_Salaam).</p><form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={schedule}><label htmlFor="session-participant" className="grid gap-1.5 text-sm font-medium">Meet with<select id="session-participant" required className="min-h-11 rounded-lg border border-muted bg-white px-3" value={scheduleParticipant} onChange={(e) => setScheduleParticipant(e.target.value)}>{participants.map((person) => <option key={person.id} value={person.id}>{person.display_name} ({person.role})</option>)}</select></label>{mentorAvailability.length > 0 && <div className="grid gap-1.5 sm:col-span-2"><p className="text-sm font-medium">Your mentor is usually available</p><div className="flex flex-wrap gap-2">{mentorAvailability.map((slot) => <button type="button" key={`${slot.weekday}-${slot.start_time}`} className="min-h-9 rounded-full border border-ink/15 bg-white px-3.5 text-sm hover:bg-brand-soft" onClick={() => setForm({ ...form, start_at: nextSlotStart(slot) })}>{formatSlot(slot)}</button>)}</div></div>}<TextField id="session-start" label="Date and time (East Africa Time)" type="datetime-local" required value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} /><label htmlFor="session-duration" className="grid gap-1.5 text-sm font-medium">Duration<select id="session-duration" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label><label htmlFor="session-format" className="grid gap-1.5 text-sm font-medium">Meeting format<select id="session-format" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as MeetingFormat })}><option value="in_person">In person</option><option value="online">Online</option><option value="phone">Phone</option></select></label><TextField id="session-location" label="Location (optional)" maxLength={500} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /><TextField id="session-link" label="Meeting link (optional)" type="url" value={form.meeting_link} onChange={(e) => setForm({ ...form, meeting_link: e.target.value })} /><TextField id="session-scripture" label="Scripture focus (optional)" placeholder="e.g. Colossians 3:23" maxLength={255} value={scriptureFocus} onChange={(e) => setScriptureFocus(e.target.value)} /><div className="sm:col-span-2"><Button type="submit" disabled={busy || !scheduleParticipant}>{busy ? 'Scheduling…' : 'Schedule session'}</Button></div></form></Card><Card className="p-5"><h3 className="text-lg font-semibold">Upcoming sessions</h3>{sessions.length ? <ul className="mt-3 divide-y divide-ink/10">{sessions.map((item) => <li key={item.id} className="py-3"><button className="w-full rounded-lg p-2 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:outline-ink" onClick={() => { setSelected(item); setError(''); setNotice('') }}><span className="font-semibold">{displayDate(item.start_at)}</span><span className="mt-1 block text-sm text-muted">With {item.other_participant_name} · {item.duration_minutes} min · {item.status.replace('_', ' ')}</span></button></li>)}</ul> : <p className="mt-3 text-muted">No upcoming sessions are scheduled.</p>}</Card></> : loading ? <Card className="p-6" aria-live="polite">Loading sessions…</Card> : <div className="grid gap-4"><Card className="p-5"><h3 className="text-lg font-semibold">{heading}</h3>{sessions.length ? <ul className="mt-3 divide-y divide-ink/10">{sessions.map((session) => <li key={session.id} className="py-3"><button className="w-full rounded-lg p-2 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:outline-ink" onClick={() => { setSelected(session); setError(''); setNotice('') }}><span className="font-semibold">{displayDate(session.start_at)}</span><span className="mt-1 block text-sm text-muted">With {session.other_participant_name} · {session.duration_minutes} min · {session.status.replace('_', ' ')}</span></button></li>)}</ul> : <p className="mt-3 text-muted">{view === 'history' ? 'Completed or cancelled sessions will appear here.' : 'No upcoming sessions are scheduled.'}</p>}</Card>{view === 'upcoming' && participants.length === 0 && <Card className="p-5 text-muted">Session scheduling becomes available once you are connected with a mentor. Mentees can find one under Mentorship.</Card>}</div>}
  </section>
}

function SessionDetail({ session, user, csrfToken, busy, onAction, onRefresh, onBack, onError }: { session: MentorshipSession; user: Props['user']; csrfToken: string; busy: boolean; onAction: (action: 'cancel' | 'complete' | 'accept' | 'decline') => Promise<void>; onRefresh: () => Promise<void>; onBack: () => void; onError: (error: string) => void }) {
  const [agenda, setAgenda] = useState(session.agenda ?? '')
  const [privateText, setPrivateText] = useState(session.my_private_note ?? '')
  const [sharedText, setSharedText] = useState('')
  const [items, setItems] = useState<SessionActionItem[]>([])
  const [goals, setGoals] = useState<{ id: string; title: string }[]>([])
  const [description, setDescription] = useState('')
  const [goalId, setGoalId] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const isOtherResponder = session.status === 'reschedule_pending' && session.proposed_by_id !== user.id
  const canComplete = session.status === 'scheduled' && new Date(session.start_at).getTime() <= Date.now()

  const loadDetail = useCallback(async () => {
    try {
      const [detail, notes, actionPage, goalPage] = await Promise.all([
        apiRequest<MentorshipSession>(`/sessions/${session.id}/`),
        apiRequest<{ private_text: string; my_shared_text: string; shared_notes: MentorshipSession['shared_notes'] }>(`/sessions/${session.id}/notes/`),
        apiRequest<Page<SessionActionItem>>(`/sessions/${session.id}/action-items/`),
        user.role === 'mentee' ? apiRequest<Page<{ id: string; title: string }>>('/growth/goals/') : apiRequest<Page<{ id: string; title: string }>>(`/growth/mentor/mentees/${session.mentee_id}/goals/`),
      ])
      setAgenda(detail.agenda ?? ''); setPrivateText(notes.private_text); setSharedText(notes.my_shared_text)
      setItems(actionPage.results); setGoals(goalPage.results)
    } catch (cause) { onError(errorMessage(cause)) }
  }, [session.id, session.mentee_id, session.mentee_name, session.mentor_name, user.role, onError])
  useEffect(() => { void loadDetail() }, [loadDetail])

  async function persist(path: string, method: string, body: unknown, message: string) {
    setSaving(true); onError('')
    try { await apiRequest(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, csrfToken); setNotice(message); await loadDetail(); await onRefresh() }
    catch (cause) { onError(errorMessage(cause)) } finally { setSaving(false) }
  }
  async function submitAction(event: FormEvent) {
    event.preventDefault()
    await persist(`/sessions/${session.id}/action-items/`, 'POST', { description, growth_goal_id: goalId || null, follow_up_date: followUpDate || null }, 'Action item added.')
    setDescription(''); setGoalId(''); setFollowUpDate('')
  }
  const active = session.status === 'scheduled' || session.status === 'reschedule_pending'

  return <div className="grid gap-5"><Button className="justify-self-start bg-white text-ink ring-1 ring-ink/50" onClick={onBack}>Back to sessions</Button>
    <Card className="p-5 sm:p-7"><p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">{session.status.replace('_', ' ')}</p><h3 className="mt-2 text-2xl font-semibold">Session with {session.other_participant_name}</h3><p className="mt-2 text-muted">{displayDate(session.start_at)} · {session.duration_minutes} minutes · {session.format.replace('_', ' ')}</p>{session.scripture_focus && <p className="mt-2">Scripture focus: <span className="scripture">{session.scripture_focus}</span></p>}{session.location && <p className="mt-2">Location: {session.location}</p>}{session.meeting_link && <p className="mt-2"><a className="underline decoration-accent underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink" href={session.meeting_link} target="_blank" rel="noreferrer">Open meeting link</a></p>}
      {session.status === 'reschedule_pending' && session.proposed_start_at && <div className="mt-5 rounded-xl bg-canvas p-4"><h4 className="font-semibold">Proposed new time</h4><p className="mt-2">{displayDate(session.proposed_start_at)} · {session.proposed_duration_minutes} minutes · {session.proposed_format?.replace('_', ' ')}</p>{session.proposed_location && <p className="mt-1">{session.proposed_location}</p>}{session.proposed_meeting_link && <p className="mt-1 break-all">{session.proposed_meeting_link}</p>}{isOtherResponder && <div className="mt-4 flex gap-3"><Button disabled={busy} onClick={() => void onAction('accept')}>Accept time</Button><Button variant="secondary" disabled={busy} onClick={() => void onAction('decline')}>Decline</Button></div>}</div>}
      {active && <div className="mt-5 flex flex-wrap gap-3">{session.status === 'scheduled' && <Button variant="secondary" onClick={() => document.getElementById(`reschedule-${session.id}`)?.scrollIntoView({ behavior: 'smooth' })}>Request reschedule</Button>}<Button variant="secondary" disabled={busy} onClick={() => void onAction('cancel')}>Cancel session</Button>{canComplete && <Button disabled={busy} onClick={() => void onAction('complete')}>Mark completed</Button>}</div>}
      {notice && <p role="status" className="mt-4 text-ink">{notice}</p>}
    </Card>
    {session.status === 'scheduled' && <RescheduleForm session={session} csrfToken={csrfToken} saving={saving} onError={onError} onSaved={async () => { setNotice('Reschedule requested.'); await onRefresh() }} />}
    <Card className="p-5 sm:p-7"><h4 className="text-xl font-semibold">Shared agenda</h4><p className="mt-1 text-sm text-muted">Both assigned participants can read and update this agenda.</p><form className="mt-4 grid gap-4" onSubmit={(event) => { event.preventDefault(); void persist(`/sessions/${session.id}/agenda/`, 'PATCH', { agenda }, 'Agenda saved.') }}><TextAreaField id={`agenda-${session.id}`} label="Agenda" rows={4} maxLength={10000} value={agenda} onChange={(event) => setAgenda(event.target.value)} /><Button type="submit" disabled={saving || !active}>Save agenda</Button></form></Card>
    <Card className="p-5 sm:p-7"><h4 className="text-xl font-semibold">Session notes</h4><p className="mt-1 text-sm text-muted">Private notes are visible only to you. Shared notes are visible to both assigned participants.</p><form className="mt-4 grid gap-4" onSubmit={(event) => { event.preventDefault(); void persist(`/sessions/${session.id}/notes/`, 'PUT', { private_text: privateText, shared_text: sharedText }, 'Notes saved.') }}><TextAreaField id={`private-note-${session.id}`} label="My private notes" hint="Only you can read these notes in the application." rows={5} maxLength={10000} value={privateText} onChange={(event) => setPrivateText(event.target.value)} /><TextAreaField id={`shared-note-${session.id}`} label="Notes shared with this participant" rows={5} maxLength={10000} value={sharedText} onChange={(event) => setSharedText(event.target.value)} /><Button type="submit" disabled={saving}>Save notes</Button></form>{session.shared_notes && session.shared_notes.filter((note) => note.author_id !== user.id).length > 0 && <section className="mt-6 border-t border-ink/10 pt-4"><h5 className="font-semibold">Shared by your participant</h5>{session.shared_notes.filter((note) => note.author_id !== user.id).map((note) => <p key={note.id} className="mt-3 whitespace-pre-wrap leading-7">{note.shared_text}</p>)}</section>}</Card>
    <Card className="p-5 sm:p-7"><h4 className="text-xl font-semibold">Action items</h4><ul className="mt-4 grid gap-3">{items.map((item) => <li key={item.id} className="rounded-lg bg-canvas p-4"><label className="flex items-start gap-3"><input type="checkbox" checked={item.is_completed} onChange={(event) => void persist(`/sessions/${session.id}/action-items/${item.id}/complete/`, 'POST', { is_completed: event.target.checked }, 'Action item updated.')} /><span className={item.is_completed ? 'line-through opacity-70' : ''}>{item.description}{item.growth_goal_title && <span className="block text-sm text-muted">Growth goal: {item.growth_goal_title}</span>}{item.follow_up_date && <span className="block text-sm text-muted">Follow up by {item.follow_up_date}</span>}</span></label></li>)}</ul>{items.length === 0 && <p className="mt-3 text-muted">No action items have been added.</p>}<form className="mt-5 grid gap-4 border-t border-ink/10 pt-5" onSubmit={submitAction}><TextField id={`action-desc-${session.id}`} label="New action item" required maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} /><label htmlFor={`action-goal-${session.id}`} className="grid gap-1.5 text-sm font-medium">Related mentee growth goal (optional)<select id={`action-goal-${session.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={goalId} onChange={(event) => setGoalId(event.target.value)}><option value="">No linked goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label><TextField id={`action-date-${session.id}`} label="Follow-up date (optional)" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /><Button type="submit" disabled={saving || session.status === 'cancelled'}>Add action item</Button></form></Card>
  </div>
}

function RescheduleForm({ session, csrfToken, saving, onError, onSaved }: { session: MentorshipSession; csrfToken: string; saving: boolean; onError: (error: string) => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState<SessionInput>(() => ({ start_at: localDateTime(session.start_at), duration_minutes: session.duration_minutes, format: session.format, location: session.location, meeting_link: session.meeting_link }))
  const [submitting, setSubmitting] = useState(false)
  async function submit(event: FormEvent) { event.preventDefault(); onError(''); setSubmitting(true); try { await apiRequest(`/sessions/${session.id}/reschedule/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }, csrfToken); await onSaved() } catch (cause) { onError(errorMessage(cause)) } finally { setSubmitting(false) } }
  return <Card id={`reschedule-${session.id}`} className="p-5 sm:p-7"><h4 className="text-xl font-semibold">Request a different time</h4><p className="mt-2 text-sm text-muted">The other participant must accept. The current appointment remains reserved until the proposal is resolved.</p><form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={submit}><TextField id={`reschedule-time-${session.id}`} label="Proposed time (East Africa Time)" type="datetime-local" required value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} /><label htmlFor={`reschedule-duration-${session.id}`} className="grid gap-1.5 text-sm font-medium">Duration<select id={`reschedule-duration-${session.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label><label htmlFor={`reschedule-format-${session.id}`} className="grid gap-1.5 text-sm font-medium">Meeting format<select id={`reschedule-format-${session.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as MeetingFormat })}><option value="in_person">In person</option><option value="online">Online</option><option value="phone">Phone</option></select></label><TextField id={`reschedule-location-${session.id}`} label="Location (optional)" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /><TextField id={`reschedule-link-${session.id}`} label="Meeting link (optional)" type="url" value={form.meeting_link} onChange={(e) => setForm({ ...form, meeting_link: e.target.value })} /><Button type="submit" disabled={saving || submitting}>{submitting ? 'Sending…' : 'Send proposal'}</Button></form></Card>
}
