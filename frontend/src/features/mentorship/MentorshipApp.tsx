import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, apiRequest, formatSlot, type AdminMentorProfile, type AvailabilitySlot, type MentorDirectoryProfile, type MentorshipRequest, type OwnMentorProfile, type Page } from '../../lib/api'
import { initialsOf } from '../../components/AccountMenu'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { TextAreaField, TextField } from '../../components/FormFields'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard } from '../../components/SectionCard'
import { LoadingCard } from '../../components/Skeleton'
import { FormDialog } from '../../components/Mobile'

const spheres = [
  ['personal_spiritual', 'Personal Growth & Spiritual Disciplines'], ['academia_career', 'Academia, Career & Calling'],
  ['relationships_family', 'Relationships, Marriage & Family'], ['finances_stewardship', 'Finances & Biblical Stewardship'],
  ['physical_wellbeing', 'Physical Wellbeing & Temple Health'],
] as const
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const slotIsValid = (slot: AvailabilitySlot) => Boolean(slot.start_time && slot.end_time) && slot.end_time > slot.start_time
/** One hour after an "HH:MM" time, capped at 23:59. */
function hourAfter(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours >= 23 ? '23:59' : `${String(hours + 1).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}
type Assignment = { id: string; mentor_id: string; mentor_name: string }
const json = (body: unknown) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const shortDate = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))

function errorText(error: unknown, fallback: string) {
  return error instanceof ApiError && error.status !== 500 ? error.message : fallback
}

function Feedback({ error, notice }: { error: string; notice: string }) {
  return <>{error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}{notice && <p role="status" className="rounded-xl bg-brand-soft p-4 text-sm text-brand">{notice}</p>}</>
}

function SphereTags({ labels }: { labels: string[] }) {
  return <ul className="flex flex-wrap gap-1.5">{labels.map((label) => <li key={label} className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">{label}</li>)}</ul>
}

function MentorCard({ profile, children }: { profile: Omit<MentorDirectoryProfile, 'id'>; children?: ReactNode }) {
  return <Card className="flex h-full flex-col p-5">
    <div className="flex items-start gap-3">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent-ink" aria-hidden="true">{initialsOf(profile.display_name)}</span>
      <div className="min-w-0"><h3 className="card-title">{profile.display_name}</h3><p className="text-sm text-muted">Mentor{profile.years_in_ministry !== null ? ` · ${profile.years_in_ministry} ${profile.years_in_ministry === 1 ? 'year' : 'years'} in ministry` : ''}</p></div>
    </div>
    {profile.focus_sphere_labels.length > 0 && <div className="mt-3"><SphereTags labels={profile.focus_sphere_labels} /></div>}
    {profile.bio && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-ink">{profile.bio}</p>}
    {profile.availability.length > 0 && <p className="mt-3 text-xs text-muted">Usually available: {profile.availability.map(formatSlot).join(' · ')}</p>}
    {children && <div className="mt-auto pt-4">{children}</div>}
  </Card>
}

/** Mentee view: your mentor, your pending request, or the directory to find one. */
export function MenteeMentorship({ csrfToken, onNavigate }: { csrfToken: string; onNavigate: (tab: 'sessions' | 'growth') => void }) {
  const [mentor, setMentor] = useState<Assignment | null>(null)
  const [requests, setRequests] = useState<MentorshipRequest[]>([])
  const [directory, setDirectory] = useState<MentorDirectoryProfile[]>([])
  const [sphere, setSphere] = useState('')
  const [requesting, setRequesting] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    const [assignment, sent] = await Promise.all([
      apiRequest<Assignment | null>('/growth/mentee/mentor/'),
      apiRequest<Page<MentorshipRequest>>('/mentorship-requests/'),
    ])
    setMentor(assignment); setRequests(sent.results)
  }, [])
  useEffect(() => { void load().catch(() => setError('Your mentorship details could not be loaded. Please try again.')).finally(() => setLoading(false)) }, [load])
  const pending = requests.find((item) => item.status === 'pending')
  const showDirectory = !loading && !mentor && !pending
  useEffect(() => {
    if (!showDirectory) return
    void apiRequest<Page<MentorDirectoryProfile>>(`/mentors/${sphere ? `?sphere=${sphere}` : ''}`).then((page) => setDirectory(page.results)).catch(() => setError('The mentor directory could not be loaded. Please try again.'))
  }, [showDirectory, sphere])

  const requestTarget = directory.find((profile) => profile.id === requesting)
  async function send(event: FormEvent, profile: MentorDirectoryProfile) {
    event.preventDefault(); setBusy(true); setFormError(''); setNotice('')
    try {
      await apiRequest('/mentorship-requests/', { method: 'POST', ...json({ mentor_id: profile.mentor_id, message }) }, csrfToken)
      setRequesting(null); setMessage(''); setNotice(`Your request was sent to ${profile.display_name}.`); await load()
    } catch (cause) { setFormError(errorText(cause, 'We could not send your request. Please try again.')) } finally { setBusy(false) }
  }
  async function withdraw(item: MentorshipRequest) {
    setBusy(true); setError(''); setNotice('')
    try { await apiRequest(`/mentorship-requests/${item.id}/withdraw/`, { method: 'POST' }, csrfToken); setNotice('Your request was withdrawn. You can choose another mentor.'); await load() }
    catch (cause) { setError(errorText(cause, 'We could not withdraw your request. Please try again.')) } finally { setBusy(false) }
  }

  const latest = requests[0]
  return <section className="grid gap-5" aria-labelledby="mentorship-title">
    <PageHeader level={1} headingId="mentorship-title" title="Mentorship" description="Guidance and support from a verified mentor." />
    <Feedback error={error} notice={notice} />
    {loading ? <LoadingCard label="Loading your mentorship…" />
      : mentor ? <SectionCard title="Your mentor" description="You are connected. Book time together and review your growth plan.">
        <div className="flex flex-wrap items-center gap-4"><span className="grid size-14 place-items-center rounded-full bg-accent-soft text-lg font-semibold text-accent-ink" aria-hidden="true">{initialsOf(mentor.mentor_name)}</span><div className="min-w-0 flex-1"><p className="text-lg font-semibold">{mentor.mentor_name}</p><p className="text-sm text-muted">Mentor</p></div>
          <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => onNavigate('growth')}>Growth plan</Button><Button onClick={() => onNavigate('sessions')}>Book a session</Button></div></div>
      </SectionCard>
      : pending ? <SectionCard title="Request sent" description={`Waiting for ${pending.mentor_name} to respond.`}>
        <dl className="grid gap-3 text-sm sm:grid-cols-2"><div className="rounded-xl bg-canvas p-3"><dt className="text-muted">Sent</dt><dd className="font-medium">{shortDate(pending.created_at)}</dd></div><div className="rounded-xl bg-canvas p-3"><dt className="text-muted">Expires if unanswered</dt><dd className="font-medium">{shortDate(pending.expires_at)}</dd></div></dl>
        {pending.message && <p className="mt-3 rounded-xl border border-ink/10 p-3 text-sm"><span className="block text-xs text-muted">Your message</span>{pending.message}</p>}
        <Button variant="secondary" className="mt-4" disabled={busy} onClick={() => void withdraw(pending)}>Withdraw request</Button>
      </SectionCard>
      : <>
        {latest && (latest.status === 'declined' || latest.status === 'expired') && <p className="rounded-xl border border-ink/10 bg-white p-4 text-sm text-muted">{latest.status === 'declined' ? `${latest.mentor_name} is unable to take your request.` : `Your request to ${latest.mentor_name} expired without an answer.`} You can choose another mentor below.</p>}
        <SectionCard title="Find a mentor" description="Choose a verified mentor whose focus matches where you want to grow.">
          <div role="group" aria-label="Filter mentors by life sphere" className="flex flex-wrap gap-2">
            {[['', 'All spheres'] as const, ...spheres].map(([value, label]) => <button key={value} aria-pressed={sphere === value} className={`min-h-9 rounded-full border px-3.5 text-sm font-medium transition ${sphere === value ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink hover:bg-brand-soft'}`} onClick={() => setSphere(value)}>{label}</button>)}
          </div>
          {directory.length ? <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{directory.map((profile) => <li key={profile.id}><MentorCard profile={profile}>
            <Button className="w-full" onClick={() => { setFormError(''); setRequesting(profile.id); setMessage(''); setNotice('') }}>Request mentorship</Button>
          </MentorCard></li>)}</ul>
            : <div className="mt-5"><EmptyState icon="users" title={sphere ? 'No mentors in this sphere yet' : 'No mentors available yet'} message="Verified mentors who are accepting requests will appear here." /></div>}
        </SectionCard>
        {requestTarget && <FormDialog title={`Request mentorship from ${requestTarget.display_name}`} description="Only this mentor will see your message." onClose={() => { setRequesting(null); setMessage(''); setFormError('') }}>
          <form className="grid gap-4" onSubmit={(event) => void send(event, requestTarget)}>
            <TextAreaField id={`request-message-${requestTarget.id}`} label={`Message to ${requestTarget.display_name}`} hint="Share what you hope to grow in." rows={4} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} />
            {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{formError}</p>}
            <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</Button><Button variant="tertiary" onClick={() => { setRequesting(null); setMessage(''); setFormError('') }}>Cancel</Button></div>
          </form>
        </FormDialog>}
      </>}
  </section>
}

type ProfileForm = { bio: string; focus_spheres: string[]; years_in_ministry: string; accepting_requests: boolean; availability: AvailabilitySlot[] }

/** Mentor view: directory profile with weekly availability, and requests to answer. */
export function MentorMentorship({ csrfToken }: { csrfToken: string }) {
  const [profile, setProfile] = useState<OwnMentorProfile | null>(null)
  const [form, setForm] = useState<ProfileForm | null>(null)
  const [requests, setRequests] = useState<MentorshipRequest[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadRequests = useCallback(async () => {
    setRequests((await apiRequest<Page<MentorshipRequest>>('/mentorship-requests/')).results)
  }, [])
  useEffect(() => {
    void Promise.all([apiRequest<OwnMentorProfile>('/mentor/profile/'), loadRequests()]).then(([own]) => {
      setProfile(own)
      setForm({ bio: own.bio, focus_spheres: own.focus_spheres, years_in_ministry: own.years_in_ministry === null ? '' : String(own.years_in_ministry), accepting_requests: own.accepting_requests, availability: own.availability.map((slot) => ({ ...slot, start_time: slot.start_time.slice(0, 5), end_time: slot.end_time.slice(0, 5) })) })
    }).catch(() => setError('Your mentorship details could not be loaded. Please try again.'))
  }, [loadRequests])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    const invalid = form.availability.findIndex((slot) => !slotIsValid(slot))
    if (invalid >= 0) {
      setNotice(''); setError(`${weekdays[form.availability[invalid].weekday]}: the end time must be after the start time.`)
      return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const saved = await apiRequest<OwnMentorProfile>('/mentor/profile/', { method: 'PUT', ...json({ ...form, years_in_ministry: form.years_in_ministry === '' ? null : Number(form.years_in_ministry) }) }, csrfToken)
      setProfile(saved); setNotice(saved.is_verified ? 'Profile saved.' : 'Profile saved. An administrator will verify it before it appears in the directory.')
    } catch (cause) { setError(errorText(cause, 'We could not save your profile. Check the details and try again.')) } finally { setBusy(false) }
  }
  async function decide(item: MentorshipRequest, decision: 'accept' | 'decline') {
    setBusy(true); setError(''); setNotice('')
    try {
      await apiRequest(`/mentorship-requests/${item.id}/${decision}/`, { method: 'POST' }, csrfToken)
      setNotice(decision === 'accept' ? `You are now ${item.mentee_name}'s mentor. They can book sessions with you.` : 'Request declined.'); await loadRequests()
    } catch (cause) { setError(errorText(cause, 'We could not update this request. Please try again.')); await loadRequests() } finally { setBusy(false) }
  }

  const pending = requests.filter((item) => item.status === 'pending')
  const updateSlot = (index: number, patch: Partial<AvailabilitySlot>) => form && setForm({ ...form, availability: form.availability.map((slot, i) => i === index ? { ...slot, ...patch } : slot) })
  return <section className="grid gap-5" aria-labelledby="mentor-mentorship-title">
    <PageHeader level={1} headingId="mentor-mentorship-title" title="Mentorship" description="Answer requests and keep your directory profile current." />
    <Feedback error={error} notice={notice} />
    <SectionCard title="Mentorship requests" description="Accepting a request connects you with the mentee straight away.">
      {pending.length ? <ul className="grid gap-3">{pending.map((item) => <li key={item.id} className="rounded-xl border border-ink/10 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{item.mentee_name}</p><p className="text-xs text-muted">Sent {shortDate(item.created_at)} · expires {shortDate(item.expires_at)}</p></div>
          <div className="flex gap-2"><Button variant="secondary" className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => void decide(item, 'decline')}>Decline</Button><Button className="min-h-10 px-4 py-2 text-sm" disabled={busy} onClick={() => void decide(item, 'accept')}>Accept</Button></div></div>
        {item.message && <p className="mt-3 whitespace-pre-line text-sm">{item.message}</p>}
      </li>)}</ul> : <EmptyState icon="users" title="No pending requests" message="Mentees who choose you from the directory will appear here." />}
    </SectionCard>
    {form && profile && <SectionCard title="Directory profile" description="Mentees see this when choosing a mentor." action={<span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${profile.is_verified ? 'bg-brand-soft text-brand' : 'bg-accent-soft text-accent-ink'}`}>{profile.is_verified ? 'Verified' : 'Awaiting verification'}</span>}>
      <form className="grid gap-4" onSubmit={(event) => void save(event)}>
        <TextAreaField id="mentor-bio" label="About you" hint="Your ministry, background, and how you like to mentor." rows={4} maxLength={3000} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} />
        <fieldset className="grid gap-2"><legend className="text-sm font-medium">Focus spheres</legend><div className="grid gap-2 sm:grid-cols-2">{spheres.map(([value, label]) => <label key={value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.focus_spheres.includes(value)} onChange={(event) => setForm({ ...form, focus_spheres: event.target.checked ? [...form.focus_spheres, value] : form.focus_spheres.filter((item) => item !== value) })} />{label}</label>)}</div></fieldset>
        <div className="grid gap-4 sm:grid-cols-2"><TextField id="mentor-years" label="Years in ministry" type="number" min={0} max={80} value={form.years_in_ministry} onChange={(event) => setForm({ ...form, years_in_ministry: event.target.value })} />
          <label className="flex items-center gap-2 self-end pb-3 text-sm font-medium"><input type="checkbox" checked={form.accepting_requests} onChange={(event) => setForm({ ...form, accepting_requests: event.target.checked })} />Accepting new mentees</label></div>
        <fieldset className="grid gap-2"><legend className="text-sm font-medium">Weekly availability (East Africa Time)</legend>
          {form.availability.map((slot, index) => <div key={index} className="grid grid-cols-[minmax(0,14rem)_auto_auto_auto] items-center gap-2 sm:justify-start">
            <select aria-label={`Day for available time ${index + 1}`} className="min-h-11 rounded-lg border border-muted bg-white px-3" value={slot.weekday} onChange={(event) => updateSlot(index, { weekday: Number(event.target.value) })}>{weekdays.map((day, value) => <option key={day} value={value}>{day}</option>)}</select>
            <input aria-label={`Start of available time ${index + 1}`} type="time" required className="min-h-11 rounded-lg border px-2" value={slot.start_time} onChange={(event) => { const start = event.target.value; updateSlot(index, { start_time: start, ...(start && slot.end_time <= start ? { end_time: hourAfter(start) } : {}) }) }} />
            <input aria-label={`End of available time ${index + 1}`} type="time" required aria-invalid={!slotIsValid(slot) || undefined} className={`min-h-11 rounded-lg border px-2 ${slotIsValid(slot) ? '' : 'border-red-700 bg-red-50'}`} value={slot.end_time} onChange={(event) => updateSlot(index, { end_time: event.target.value })} />
            <Button variant="tertiary" className="min-h-11 px-3" aria-label={`Remove available time ${index + 1}`} onClick={() => setForm({ ...form, availability: form.availability.filter((_, i) => i !== index) })}>✕</Button>
          </div>)}
          {form.availability.length < 21 && <Button variant="secondary" className="justify-self-start min-h-10 px-4 py-2 text-sm" onClick={() => setForm({ ...form, availability: [...form.availability, { weekday: 0, start_time: '16:00', end_time: '17:00' }] })}>Add available time</Button>}
        </fieldset>
        <Button type="submit" className="justify-self-start" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button>
      </form>
    </SectionCard>}
  </section>
}

/** Administrator view: verify mentors before they appear in the directory. */
export function AdminMentorVerification({ csrfToken }: { csrfToken: string }) {
  const [filter, setFilter] = useState<'false' | 'true' | ''>('false')
  const [profiles, setProfiles] = useState<AdminMentorProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    setProfiles((await apiRequest<Page<AdminMentorProfile>>(`/admin/mentor-profiles/${filter ? `?verified=${filter}` : ''}`)).results)
  }, [filter])
  useEffect(() => { setLoading(true); void load().catch(() => setError('Mentor profiles could not be loaded. Please try again.')).finally(() => setLoading(false)) }, [load])

  async function verify(profile: AdminMentorProfile, verified: boolean) {
    setBusy(true); setError(''); setNotice('')
    try { await apiRequest(`/admin/mentor-profiles/${profile.mentor_id}/verify/`, { method: 'POST', ...json({ verified }) }, csrfToken); setNotice(verified ? `${profile.display_name} is verified and visible in the directory.` : `${profile.display_name} is no longer listed in the directory.`); await load() }
    catch (cause) { setError(errorText(cause, 'We could not update this profile. Please try again.')) } finally { setBusy(false) }
  }

  return <section className="grid gap-5" aria-labelledby="mentor-verification-title">
    <PageHeader level={1} headingId="mentor-verification-title" title="Mentor verification" description="Only verified mentors appear in the directory that mentees choose from." />
    <Feedback error={error} notice={notice} />
    <div role="group" aria-label="Filter mentor profiles" className="flex flex-wrap gap-2">{([['false', 'Awaiting verification'], ['true', 'Verified'], ['', 'All']] as const).map(([value, label]) => <button key={value} aria-pressed={filter === value} className={`min-h-9 rounded-full border px-3.5 text-sm font-medium ${filter === value ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white hover:bg-brand-soft'}`} onClick={() => setFilter(value)}>{label}</button>)}</div>
    {loading ? <LoadingCard label="Loading mentor profiles…" />
      : profiles.length ? <ul className="grid gap-4 md:grid-cols-2">{profiles.map((profile) => <li key={profile.mentor_id}><MentorCard profile={profile}>
        {!profile.has_profile && <p className="mb-2 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent-ink">No directory profile yet. Verifying lists this mentor by name; they can add a bio and available times from their Mentorship page.</p>}
        <p className="mb-3 text-xs text-muted">{profile.email}{profile.accepting_requests ? '' : ' · not accepting new mentees'}</p>
        {profile.is_verified ? <Button variant="secondary" disabled={busy} onClick={() => void verify(profile, false)}>Remove verification</Button> : <Button disabled={busy} onClick={() => void verify(profile, true)}>Verify mentor</Button>}
      </MentorCard></li>)}</ul>
        : <EmptyState icon="shield" title={filter === 'false' ? 'No profiles awaiting verification' : 'No mentor profiles'} message="Approved mentor accounts appear here. Give an account the mentor role under Users & Roles." />}
  </section>
}
