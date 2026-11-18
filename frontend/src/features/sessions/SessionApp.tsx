import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, formatSlot, type AvailabilitySlot, type MentorAvailability, type MentorshipSession, type Page, type SessionActionItem, type SessionParticipant } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextAreaField, TextField } from '../../components/FormFields'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { Tabs, tabPanelProps } from '../../components/Tabs'
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu'
import { m } from 'motion/react'
import { FormDialog } from '../../components/Mobile'
import { expand, pageEnter } from '../../lib/motion'
import { ExportToDriveButton } from '../integrations/Drive'
import { SessionRoom } from './SessionRoom'
import { LoadingCard } from '../../components/Skeleton'
import { notify } from '../../components/Feedback'
import { usePersistentState } from '../../lib/persist'

type Props = { user: { id: string; role: 'mentee' | 'mentor' }; csrfToken: string; initialSessionId?: string | null; onInitialSessionOpened?: () => void; onOpenSettings?: () => void }
type DetailTab = 'agenda' | 'notes' | 'actions'
type View = 'upcoming' | 'history' | 'requests'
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
const formatLabels: Record<MeetingFormat, string> = { in_person: 'In person', online: 'Online', phone: 'Phone' }
const statusLabels: Record<MentorshipSession['status'], string> = { scheduled: 'Scheduled', reschedule_pending: 'Reschedule pending', cancelled: 'Cancelled', completed: 'Completed' }
function timeParts(session: MentorshipSession) {
  const start = new Date(session.start_at)
  const end = new Date(start.getTime() + session.duration_minutes * 60000)
  const part = (options: Intl.DateTimeFormatOptions, value: Date) => new Intl.DateTimeFormat(undefined, { ...options, timeZone: timezoneName }).format(value)
  return { month: part({ month: 'short' }, start), day: part({ day: 'numeric' }, start), weekday: part({ weekday: 'long' }, start), range: `${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, start)} – ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, end)}`, ended: end.getTime() < Date.now() }
}
/** Only an http(s) link for an active, not yet finished online session can be joined. */
function joinLink(session: MentorshipSession) {
  return session.meeting_link && /^https?:\/\//i.test(session.meeting_link) && session.status === 'scheduled' && !timeParts(session).ended ? session.meeting_link : null
}

const calendarLabels: Record<string, string> = { synced: 'On Google Calendar', not_connected: 'Not on Google Calendar', failed: 'Google Calendar could not be updated' }
function CalendarStatus({ session, onOpenSettings }: { session: MentorshipSession; onOpenSettings?: () => void }) {
  if (!session.calendar_sync || session.status === 'cancelled' || session.status === 'completed') return null
  return <p className={`mt-1 inline-flex flex-wrap items-center gap-1 text-xs ${session.calendar_sync === 'synced' ? 'text-brand' : 'text-muted'}`}><Icon name="calendar" className="size-3.5" />{calendarLabels[session.calendar_sync]}
    {session.calendar_sync === 'not_connected' && <> — {onOpenSettings ? <button type="button" className="font-semibold text-brand underline-offset-2 hover:underline" onClick={onOpenSettings}>connect Calendar in Settings</button> : 'connect Calendar in Settings'}</>}</p>
}

function SessionDateTile({ session }: { session: MentorshipSession }) {
  const parts = timeParts(session)
  return <span className="session-date-tile" aria-hidden="true"><span>{parts.month}</span><strong>{parts.day}</strong></span>
}

function SessionCard({ session, onOpen, onOpenSettings }: { session: MentorshipSession; onOpen: () => void; onOpenSettings?: () => void }) {
  const parts = timeParts(session)
  const link = joinLink(session)
  return <article className="session-card">
    <SessionDateTile session={session} />
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Mentorship Session</h3>{session.status !== 'scheduled' && <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium">{statusLabels[session.status]}</span>}</div>
      <p className="text-sm text-muted">with {session.other_participant_name}</p>
      <p className="mt-1 text-sm">{parts.weekday} · {parts.range} ({formatLabels[session.format]})</p>
      {session.scripture_focus && <p className="scripture mt-1 text-sm text-accent-ink">Focus: {session.scripture_focus}</p>}
      <CalendarStatus session={session} onOpenSettings={onOpenSettings} />
    </div>
    <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
      {link && <a className="session-join session-card-join min-h-10 px-4 text-sm" href={link} target="_blank" rel="noreferrer"><Icon name="video" className="size-4" /><span className="join-label">Join Session</span></a>}
      <Button variant="secondary" className="session-open min-h-10 px-4 py-2 text-sm" onClick={onOpen}>View Details</Button>
    </div>
  </article>
}

function errorMessage(error: unknown) { return error instanceof ApiError && error.status === 409 ? 'That session change conflicts with its current status or another session.' : 'We could not load or save this session. Please try again.' }

const sessionListPath = (view: View) => view === 'requests' ? '/sessions/?status=reschedule_pending' : `/sessions/?range=${view === 'history' ? 'past' : 'upcoming'}`

export function SessionApp({ user, csrfToken, initialSessionId, onInitialSessionOpened, onOpenSettings }: Props) {
  const [view, setView] = usePersistentState<View>(`sessions-view:${user.role}`, 'upcoming', ['upcoming', 'history', 'requests'])
  const [participants, setParticipants] = useState<SessionParticipant[]>([])
  const [sessions, setSessions] = useState<MentorshipSession[]>([])
  const [selected, setSelected] = useState<MentorshipSession | null>(null)
  const [form, setForm] = useState<SessionInput>(emptyInput)
  const [scheduleParticipant, setScheduleParticipant] = useState('')
  const [scriptureFocus, setScriptureFocus] = useState('')
  const [composing, setComposing] = useState(false)
  const [instantOpen, setInstantOpen] = useState(false)
  // Errors from a form shown in a dialog appear inside that dialog, not on the page behind it.
  const [formError, setFormError] = useState('')
  const [roomOpen, setRoomOpen] = useState(false)
  const [mentorAvailability, setMentorAvailability] = useState<AvailabilitySlot[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadSessions = useCallback(async () => {
    const page = await apiRequest<Page<MentorshipSession>>(sessionListPath(view))
    setSessions(page.results)
  }, [view])
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    Promise.all([apiRequest<{ results: SessionParticipant[] }>('/sessions/participants/'), apiRequest<Page<MentorshipSession>>(sessionListPath(view))])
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
    event.preventDefault(); setBusy(true); setFormError(''); setNotice('')
    try {
      await apiRequest<MentorshipSession>('/sessions/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, scripture_focus: scriptureFocus, other_participant_id: scheduleParticipant }) }, csrfToken)
      setScriptureFocus(''); setComposing(false); setNotice('Session scheduled.'); notify('Session booked', { celebrate: true, announce: false }); await loadSessions()
    } catch (cause) { setFormError(errorMessage(cause)) } finally { setBusy(false) }
  }

  async function startInstantMeet(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFormError(''); setNotice('')
    try {
      await apiRequest<MentorshipSession>('/sessions/instant-meet/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ other_participant_id: scheduleParticipant }) }, csrfToken)
      setInstantOpen(false); setNotice('Your Meet room is ready. Use Join Session to enter; the other participant has been notified.'); await loadSessions()
    } catch (cause) { setFormError(cause instanceof ApiError && (cause.status === 409 || cause.status === 502) ? cause.message : errorMessage(cause)) } finally { setBusy(false) }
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

  const views: { value: View; label: string }[] = [{ value: 'upcoming', label: 'Upcoming' }, { value: 'history', label: 'Past' }, { value: 'requests', label: 'Requests' }]
  const canSchedule = participants.length > 0
  const emptyText = view === 'history' ? 'Completed or cancelled sessions will appear here.' : view === 'requests' ? 'Reschedule proposals waiting for an answer will appear here.' : 'No upcoming sessions are scheduled.'
  const scheduleForm = <form className="grid gap-4 sm:grid-cols-2" onSubmit={schedule}><label htmlFor="session-participant" className="grid gap-1.5 text-sm font-medium">Meet with<select id="session-participant" required className="min-h-11 rounded-lg border border-muted bg-white px-3" value={scheduleParticipant} onChange={(e) => setScheduleParticipant(e.target.value)}>{participants.map((person) => <option key={person.id} value={person.id}>{person.display_name} ({person.role})</option>)}</select></label>{mentorAvailability.length > 0 && <div className="grid gap-1.5 sm:col-span-2"><p className="text-sm font-medium">Your mentor is usually available</p><div className="flex flex-wrap gap-2">{mentorAvailability.map((slot) => <button type="button" key={`${slot.weekday}-${slot.start_time}`} className="min-h-9 rounded-full border border-ink/15 bg-white px-3.5 text-sm hover:bg-brand-soft" onClick={() => setForm({ ...form, start_at: nextSlotStart(slot) })}>{formatSlot(slot)}</button>)}</div></div>}<TextField id="session-start" label="Date and time (East Africa Time)" type="datetime-local" required value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} /><label htmlFor="session-duration" className="grid gap-1.5 text-sm font-medium">Duration<select id="session-duration" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label><label htmlFor="session-format" className="grid gap-1.5 text-sm font-medium">Meeting format<select id="session-format" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as MeetingFormat })}><option value="in_person">In person</option><option value="online">Online</option><option value="phone">Phone</option></select></label><TextField id="session-location" label="Location (optional)" maxLength={500} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /><TextField id="session-link" label="Meeting link (optional)" type="url" value={form.meeting_link} onChange={(e) => setForm({ ...form, meeting_link: e.target.value })} /><TextField id="session-scripture" label="Scripture focus (optional)" placeholder="e.g. Colossians 3:23" maxLength={255} value={scriptureFocus} onChange={(e) => setScriptureFocus(e.target.value)} />{formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900 sm:col-span-2">{formError}</p>}<div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy || !scheduleParticipant}>{busy ? 'Scheduling…' : 'Schedule session'}</Button><Button variant="tertiary" onClick={() => { setComposing(false); setFormError('') }}>Cancel</Button></div></form>
  return <section className="grid gap-5" aria-labelledby="sessions-title">
    <PageHeader fab level={1} headingId="sessions-title" title="My Sessions" description="Schedule, join and review your mentorship sessions." action={canSchedule && !selected ? <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => { setFormError(''); setInstantOpen(true); setNotice('') }}><Icon name="video" className="mr-1.5 size-4" />Instant Meet</Button><Button onClick={() => { setFormError(''); setView('upcoming'); setComposing(true); setNotice('') }}><Icon name="plus" className="mr-1.5 size-4" />New session</Button></div> : undefined} />
    <FormDialog open={instantOpen && !selected} title="Start an instant Meet" description="Creates a 30-minute video call starting now on your Google Calendar and invites the other participant. For urgent prayer and counsel." onClose={() => { setInstantOpen(false); setFormError('') }}>
      <form className="grid gap-4" onSubmit={(event) => void startInstantMeet(event)}>
        <label htmlFor="instant-participant" className="grid gap-1.5 text-sm font-medium">Meet with<select id="instant-participant" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={scheduleParticipant} onChange={(e) => setScheduleParticipant(e.target.value)}>{participants.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
        {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{formError}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || !scheduleParticipant}>{busy ? 'Creating…' : 'Start Meet now'}</Button><Button variant="tertiary" onClick={() => { setInstantOpen(false); setFormError('') }}>Cancel</Button></div>
      </form>
    </FormDialog>
    <Tabs label="Session sections" idPrefix="sessions" options={views} value={view} onChange={(next) => { setSelected(null); setRoomOpen(false); setComposing(false); setView(next) }} />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">{error}</p>}{notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    <m.div key={`${view}-${selected?.id ?? 'list'}-${roomOpen ? 'room' : 'detail'}`} {...pageEnter} {...tabPanelProps('sessions', view)} className="grid gap-4 focus-visible:outline-none">
      {selected && roomOpen ? <SessionRoom sessionId={selected.id} otherName={selected.other_participant_name} csrfToken={csrfToken} onExit={() => { setRoomOpen(false); void refreshSelected() }} />
        : selected ? <SessionDetail session={selected} user={user} csrfToken={csrfToken} busy={busy} onAction={renderAction} onRefresh={refreshSelected} onBack={() => setSelected(null)} onError={setError} onOpenRoom={() => setRoomOpen(true)} onOpenSettings={onOpenSettings} />
        : <>
          <FormDialog open={composing} title="Schedule a session" description="Times are entered and shown in East Africa Time." onClose={() => { setComposing(false); setFormError('') }}>{scheduleForm}</FormDialog>
          {loading ? <LoadingCard label="Loading sessions…" />
            : sessions.length ? <ul className="stagger grid gap-3">{sessions.map((item) => <li key={item.id}><SessionCard session={item} onOpenSettings={onOpenSettings} onOpen={() => { setSelected(item); setError(''); setNotice('') }} /></li>)}</ul>
              : <EmptyState icon="calendar" title={emptyText} action={view === 'upcoming' && canSchedule ? <Button onClick={() => { setFormError(''); setComposing(true) }}>Schedule a session</Button> : undefined} />}
          {view === 'upcoming' && !canSchedule && !loading && <Card className="p-5 text-muted">Session scheduling becomes available once you are connected with a mentor. Mentees can find one under Mentorship.</Card>}
        </>}
    </m.div>
  </section>
}

function SessionDetail({ session, user, csrfToken, busy, onAction, onRefresh, onBack, onError, onOpenRoom, onOpenSettings }: { session: MentorshipSession; user: Props['user']; csrfToken: string; busy: boolean; onAction: (action: 'cancel' | 'complete' | 'accept' | 'decline') => Promise<void>; onRefresh: () => Promise<void>; onBack: () => void; onError: (error: string) => void; onOpenRoom: () => void; onOpenSettings?: () => void }) {
  const [detailTab, setDetailTab] = useState<DetailTab>('agenda')
  const [rescheduling, setRescheduling] = useState(false)
  const [agenda, setAgenda] = useState(session.agenda ?? '')
  const [privateText, setPrivateText] = useState(session.my_private_note ?? '')
  const [sharedText, setSharedText] = useState('')
  const [items, setItems] = useState<SessionActionItem[]>([])
  const [goals, setGoals] = useState<{ id: string; title: string }[]>([])
  const [description, setDescription] = useState('')
  const [goalId, setGoalId] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [saving, setSaving] = useState(false)
  const isOtherResponder = session.status === 'reschedule_pending' && session.proposed_by_id !== user.id
  const canComplete = session.status === 'scheduled' && new Date(session.start_at).getTime() <= Date.now()

  const loadDetail = useCallback(async () => {
    try {
      const [detail, notes, actionPage, goalPage] = await Promise.all([
        apiRequest<MentorshipSession>(`/sessions/${session.id}/`),
        apiRequest<{ private_text: string; my_shared_text: string; shared_notes: MentorshipSession['shared_notes'] }>(`/sessions/${session.id}/notes/`),
        apiRequest<SessionActionItem[] | Page<SessionActionItem>>(`/sessions/${session.id}/action-items/`),
        user.role === 'mentee' ? apiRequest<Page<{ id: string; title: string }>>('/growth/goals/') : apiRequest<Page<{ id: string; title: string }>>(`/growth/mentor/mentees/${session.mentee_id}/goals/`),
      ])
      setAgenda(detail.agenda ?? ''); setPrivateText(notes.private_text); setSharedText(notes.my_shared_text)
      setItems(Array.isArray(actionPage) ? actionPage : actionPage.results ?? []); setGoals(goalPage.results ?? [])
    } catch (cause) { onError(errorMessage(cause)) }
  }, [session.id, session.mentee_id, session.mentee_name, session.mentor_name, user.role, onError])
  useEffect(() => { void loadDetail() }, [loadDetail])

  async function persist(path: string, method: string, body: unknown, message: string) {
    setSaving(true); onError('')
    try { await apiRequest(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, csrfToken); notify(message); await loadDetail(); await onRefresh() }
    catch (cause) { onError(errorMessage(cause)) } finally { setSaving(false) }
  }
  async function submitAction(event: FormEvent) {
    event.preventDefault()
    await persist(`/sessions/${session.id}/action-items/`, 'POST', { description, growth_goal_id: goalId || null, follow_up_date: followUpDate || null }, 'Action item added.')
    setDescription(''); setGoalId(''); setFollowUpDate('')
  }
  const active = session.status === 'scheduled' || session.status === 'reschedule_pending'

  const link = joinLink(session)
  const roomLabel = session.status === 'completed' || session.status === 'cancelled' ? 'View session room' : 'Open session room'
  const menu: ActionMenuItem[] = [
    ...(session.status === 'scheduled' ? [{ label: 'Request reschedule', onSelect: () => setRescheduling(true) }] : []),
    ...(active ? [{ label: 'Cancel session', danger: true, disabled: busy, onSelect: () => void onAction('cancel') }] : []),
  ]
  const tabs: { value: DetailTab; label: string }[] = [{ value: 'agenda', label: 'Agenda' }, { value: 'notes', label: 'Notes' }, { value: 'actions', label: items.length ? `Action items (${items.length})` : 'Action items' }]
  return <div className="grid gap-5"><Button variant="tertiary" className="justify-self-start" onClick={onBack}><Icon name="chevron-right" className="mr-1 size-4 rotate-180" />Back to sessions</Button>
    <Card className="p-5 sm:p-7"><div className="flex flex-wrap items-start gap-4"><SessionDateTile session={session} /><div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-wide text-accent-ink">{statusLabels[session.status]}</p><h3 className="mt-1 text-xl font-semibold sm:text-[1.375rem]">Session with {session.other_participant_name}</h3><p className="mt-1 text-muted">{displayDate(session.start_at)} · {session.duration_minutes} minutes · {formatLabels[session.format]}</p><CalendarStatus session={session} onOpenSettings={onOpenSettings} /></div>
      <div className="session-actions flex flex-wrap items-center gap-2">
        {link
          ? <><a className="session-join min-h-11 px-5" href={link} target="_blank" rel="noreferrer"><Icon name="video" className="size-4" />Join Session</a><Button variant="secondary" className="min-h-11 py-2" onClick={onOpenRoom}>{roomLabel}</Button></>
          : <Button className="min-h-11 py-2" onClick={onOpenRoom}>{roomLabel}</Button>}
        {canComplete && <Button variant="secondary" className="min-h-11 py-2" disabled={busy} onClick={() => void onAction('complete')}>Mark completed</Button>}
        <ActionMenu label="More session actions" items={menu} />
      </div></div>{session.scripture_focus && <p className="mt-2">Scripture focus: <span className="scripture">{session.scripture_focus}</span></p>}{session.location && <p className="mt-2">Location: {session.location}</p>}{session.meeting_link && !link && <p className="mt-2 break-all text-sm text-muted">Meeting link: {session.meeting_link}</p>}
      {session.status === 'reschedule_pending' && session.proposed_start_at && <div className="mt-5 rounded-xl bg-canvas p-4"><h4 className="font-semibold">Proposed new time</h4><p className="mt-2">{displayDate(session.proposed_start_at)} · {session.proposed_duration_minutes} minutes · {session.proposed_format?.replace('_', ' ')}</p>{session.proposed_location && <p className="mt-1">{session.proposed_location}</p>}{session.proposed_meeting_link && <p className="mt-1 break-all">{session.proposed_meeting_link}</p>}{isOtherResponder && <div className="mt-4 flex gap-3"><Button disabled={busy} onClick={() => void onAction('accept')}>Accept time</Button><Button variant="secondary" disabled={busy} onClick={() => void onAction('decline')}>Decline</Button></div>}</div>}
    </Card>
    {rescheduling && session.status === 'scheduled' && <m.div className="overflow-hidden" {...expand}><RescheduleForm session={session} csrfToken={csrfToken} saving={saving} onError={onError} onCancel={() => setRescheduling(false)} onSaved={async () => { setRescheduling(false); notify('Reschedule requested.'); await onRefresh() }} /></m.div>}
    <Card className="p-5 sm:p-7">
      <Tabs label="Session details" idPrefix={`session-${session.id}`} options={tabs} value={detailTab} onChange={setDetailTab} />
      <m.div key={detailTab} {...pageEnter} {...tabPanelProps(`session-${session.id}`, detailTab)} className="mt-4 focus:outline-none">
        {detailTab === 'agenda' && <><p className="text-sm text-muted">Both assigned participants can read and update this agenda.</p><form className="mt-4 grid gap-4" onSubmit={(event) => { event.preventDefault(); void persist(`/sessions/${session.id}/agenda/`, 'PATCH', { agenda }, 'Agenda saved.') }}><TextAreaField id={`agenda-${session.id}`} label="Agenda" rows={4} maxLength={10000} value={agenda} onChange={(event) => setAgenda(event.target.value)} /><Button type="submit" variant="secondary" className="justify-self-start" disabled={saving || !active}>Save agenda</Button></form></>}
        {detailTab === 'notes' && <><p className="text-sm text-muted">Private notes are visible only to you. Shared notes are visible to both assigned participants.</p><form className="mt-4 grid gap-4" onSubmit={(event) => { event.preventDefault(); void persist(`/sessions/${session.id}/notes/`, 'PUT', { private_text: privateText, shared_text: sharedText }, 'Notes saved.') }}><TextAreaField id={`private-note-${session.id}`} label="My private notes" hint="Only you can read these notes in the application." rows={5} maxLength={10000} value={privateText} onChange={(event) => setPrivateText(event.target.value)} /><TextAreaField id={`shared-note-${session.id}`} label="Notes shared with this participant" rows={5} maxLength={10000} value={sharedText} onChange={(event) => setSharedText(event.target.value)} /><Button type="submit" variant="secondary" className="justify-self-start" disabled={saving}>Save notes</Button></form>{session.shared_notes && session.shared_notes.filter((note) => note.author_id !== user.id).length > 0 && <section className="mt-6 border-t border-ink/10 pt-4"><h5 className="font-semibold">Shared by your participant</h5>{session.shared_notes.filter((note) => note.author_id !== user.id).map((note) => <p key={note.id} className="mt-3 whitespace-pre-wrap leading-7">{note.shared_text}</p>)}</section>}<div className="mt-5 border-t border-ink/10 pt-4"><ExportToDriveButton path={`/integrations/google/drive/export/sessions/${session.id}/`} csrfToken={csrfToken} label="Export minutes to Drive" /></div></>}
        {detailTab === 'actions' && <><ul className="mt-4 grid gap-3">{items.map((item) => <li key={item.id} className="rounded-lg bg-canvas p-4"><label className="flex items-start gap-3"><input type="checkbox" checked={item.is_completed} onChange={(event) => void persist(`/sessions/${session.id}/action-items/${item.id}/complete/`, 'POST', { is_completed: event.target.checked }, 'Action item updated.')} /><span className={item.is_completed ? 'line-through opacity-70' : ''}>{item.description}{item.growth_goal_title && <span className="block text-sm text-muted">Growth goal: {item.growth_goal_title}</span>}{item.follow_up_date && <span className="block text-sm text-muted">Follow up by {item.follow_up_date}</span>}</span></label></li>)}</ul>{items.length === 0 && <p className="mt-3 text-muted">No action items have been added.</p>}<form className="mt-5 grid gap-4 border-t border-ink/10 pt-5" onSubmit={submitAction}><TextField id={`action-desc-${session.id}`} label="New action item" required maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} /><label htmlFor={`action-goal-${session.id}`} className="grid gap-1.5 text-sm font-medium">Related mentee growth goal (optional)<select id={`action-goal-${session.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={goalId} onChange={(event) => setGoalId(event.target.value)}><option value="">No linked goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label><TextField id={`action-date-${session.id}`} label="Follow-up date (optional)" type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /><Button type="submit" variant="secondary" className="justify-self-start" disabled={saving || session.status === 'cancelled'}>Add action item</Button></form></>}
      </m.div>
    </Card>
  </div>
}

function RescheduleForm({ session, csrfToken, saving, onError, onSaved, onCancel }: { session: MentorshipSession; csrfToken: string; saving: boolean; onError: (error: string) => void; onSaved: () => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState<SessionInput>(() => ({ start_at: localDateTime(session.start_at), duration_minutes: session.duration_minutes, format: session.format, location: session.location, meeting_link: session.meeting_link }))
  const [submitting, setSubmitting] = useState(false)
  async function submit(event: FormEvent) { event.preventDefault(); onError(''); setSubmitting(true); try { await apiRequest(`/sessions/${session.id}/reschedule/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }, csrfToken); await onSaved() } catch (cause) { onError(errorMessage(cause)) } finally { setSubmitting(false) } }
  return <Card id={`reschedule-${session.id}`} className="p-5 sm:p-7"><h4 className="text-xl font-semibold">Request a different time</h4><p className="mt-2 text-sm text-muted">The other participant must accept. The current appointment remains reserved until the proposal is resolved.</p><form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={submit}><TextField id={`reschedule-time-${session.id}`} label="Proposed time (East Africa Time)" type="datetime-local" required value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} /><label htmlFor={`reschedule-duration-${session.id}`} className="grid gap-1.5 text-sm font-medium">Duration<select id={`reschedule-duration-${session.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label><label htmlFor={`reschedule-format-${session.id}`} className="grid gap-1.5 text-sm font-medium">Meeting format<select id={`reschedule-format-${session.id}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as MeetingFormat })}><option value="in_person">In person</option><option value="online">Online</option><option value="phone">Phone</option></select></label><TextField id={`reschedule-location-${session.id}`} label="Location (optional)" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /><TextField id={`reschedule-link-${session.id}`} label="Meeting link (optional)" type="url" value={form.meeting_link} onChange={(e) => setForm({ ...form, meeting_link: e.target.value })} /><div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={saving || submitting}>{submitting ? 'Sending…' : 'Send proposal'}</Button><Button variant="tertiary" onClick={onCancel}>Cancel</Button></div></form></Card>
}
