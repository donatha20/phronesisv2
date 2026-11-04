import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { API_BASE_URL, ApiError, apiRequest } from '../../lib/api'
import { roleLabels, type Role } from '../../lib/navigation'
import { initialsOf } from '../../components/AccountMenu'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextField } from '../../components/FormFields'
import { Icon, type IconName } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'
import { DriveFiles } from '../integrations/Drive'

export type Profile = { id: string; email: string; display_name: string; role: Role; date_joined: string; google_linked: boolean; has_password: boolean }
type Journey = {
  member_since: string; devotions_last_30_days: number; devotions_total: number; current_streak_days: number; longest_streak_days: number
  active_goals: number; completed_goals: number; milestones_completed: number; sessions_completed: number; prayers_active: number; prayers_answered: number
}
type GoogleStatus = { available: boolean; connected: boolean; google_email: string | null; services: ('calendar' | 'drive')[]; connected_at: string | null }
/** Fixed outcome codes from the Google callback, shown as plain guidance. */
export const integrationMessages: Record<string, string> = {
  connected: 'Google is connected.',
  partial: 'Google is connected, but some permissions were not granted. Connect again and allow every permission listed.',
  consent_declined: 'You chose not to connect Google. Nothing was changed.',
  account_mismatch: 'Use the same Google account as your Phronesis sign-in email, then try again.',
  google_account_in_use: 'That Google account is already connected to another Phronesis member.',
  configuration_missing: 'Google connections are not set up on this server yet.',
  state_invalid: 'The connection request expired. Please start again from Settings.',
}
type Destination = 'growth' | 'devotion' | 'prayers' | 'sessions' | 'mentorship' | 'settings'
const longDate = (value: string) => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))

function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { void apiRequest<Profile>('/profile/').then(setProfile).catch(() => setError('Your profile could not be loaded. Please try again.')) }, [])
  return { profile, setProfile, error }
}

function NameEditor({ profile, csrfToken, onSaved, onCancel }: { profile: Profile; csrfToken: string; onSaved: (profile: Profile) => void; onCancel?: () => void }) {
  const [name, setName] = useState(profile.display_name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { onSaved(await apiRequest<Profile>('/profile/', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: name.trim() }) }, csrfToken)) }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Your name could not be saved. Please try again.') } finally { setBusy(false) }
  }
  return <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={save}>
    <TextField id="profile-name" label="Display name" required maxLength={255} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
    <div className="flex gap-2"><Button type="submit" disabled={busy || !name.trim() || name.trim() === profile.display_name}>{busy ? 'Saving…' : 'Save name'}</Button>{onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}</div>
    {error && <p role="alert" className="text-sm text-red-800 sm:col-span-2">{error}</p>}
  </form>
}

/** My Profile / My Journey: the member's own figures, counted on the server. */
export function ProfilePage({ csrfToken, onNavigate, onProfileChanged }: { csrfToken: string; onNavigate: (tab: Destination) => void; onProfileChanged?: () => void }) {
  const { profile, setProfile, error } = useProfile()
  const [journey, setJourney] = useState<Journey | null>(null)
  const [editing, setEditing] = useState(false)
  useEffect(() => { void apiRequest<Journey>('/profile/journey/').then(setJourney).catch(() => undefined) }, [])
  const isMentee = profile?.role === 'mentee'
  const primary: { label: string; hint: string; value: number; icon: IconName; to: Destination }[] = journey ? [
    { label: 'Devotions', hint: 'Last 30 days', value: journey.devotions_last_30_days, icon: 'book', to: 'devotion' },
    { label: 'Goals active', hint: `${journey.completed_goals} completed`, value: journey.active_goals, icon: 'layers', to: 'growth' },
    { label: 'Sessions completed', hint: profile?.role === 'mentor' ? 'With your mentees' : 'Mentorship sessions', value: journey.sessions_completed, icon: 'calendar', to: 'sessions' },
    { label: 'Day streak', hint: `Longest ${journey.longest_streak_days} days`, value: journey.current_streak_days, icon: 'flame', to: 'devotion' },
  ] : []
  return <section className="grid gap-5" aria-labelledby="profile-title">
    <PageHeader level={1} headingId="profile-title" title="My Profile" description="Your account, progress and growth journey." />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {profile && <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-accent text-xl font-bold text-brand-dark" aria-hidden="true">{initialsOf(profile.display_name)}</span>
        <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold">{profile.display_name}</h2><p className="text-sm text-muted">{roleLabels[profile.role]} · Member since {longDate(profile.date_joined)}</p></div>
        {!editing && <Button variant="secondary" onClick={() => setEditing(true)}>Edit profile</Button>}
      </div>
      {editing && <div className="mt-5 border-t border-ink/10 pt-5"><NameEditor profile={profile} csrfToken={csrfToken} onSaved={(saved) => { setProfile(saved); setEditing(false); onProfileChanged?.() }} onCancel={() => setEditing(false)} /></div>}
    </Card>}
    {journey && <>
      <h2 className="section-title">My growth overview</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{primary.map((item) => <button key={item.label} className="text-left" onClick={() => onNavigate(item.to)}><StatTile icon={item.icon} label={item.label} value={item.value} hint={item.hint} /></button>)}</div>
      <SectionCard title="Along the way" description="Every step counts.">
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[['Devotions completed', journey.devotions_total], ['Milestones completed', journey.milestones_completed], ['Prayers answered', journey.prayers_answered], ['Prayers in progress', journey.prayers_active]].map(([label, value]) => <div key={label} className="rounded-xl bg-canvas p-3"><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 text-xl font-semibold text-brand">{value}</dd></div>)}
        </dl>
      </SectionCard>
      {isMentee && <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => onNavigate('growth')}>Open Life Spheres</Button><Button variant="secondary" onClick={() => onNavigate('mentorship')}>Mentorship</Button><Button variant="tertiary" onClick={() => onNavigate('settings')}>Settings</Button></div>}
    </>}
  </section>
}

function SettingRow({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return <div className="flex items-start gap-3 py-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Icon name={icon} className="size-4" /></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><div className="mt-0.5 text-sm text-muted">{children}</div></div></div>
}

/** Settings: account and sign-in, privacy, integrations and help. Only working options are offered. */
export function SettingsPage({ csrfToken, onSignOut, onProfileChanged, initialNotice = '' }: { csrfToken: string; onSignOut?: () => void; onProfileChanged?: () => void; initialNotice?: string }) {
  const { profile, setProfile, error } = useProfile()
  const [notice, setNotice] = useState(initialNotice)
  const [google, setGoogle] = useState<GoogleStatus | null>(null)
  useEffect(() => { void apiRequest<GoogleStatus>('/integrations/google/').then(setGoogle).catch(() => setGoogle(null)) }, [])
  async function disconnectGoogle() {
    setBusy(true); setNotice('')
    try { setGoogle(await apiRequest<GoogleStatus>('/integrations/google/disconnect/', { method: 'POST' }, csrfToken)); setNotice('Google was disconnected and its access revoked.') }
    catch { setNotice('Google could not be disconnected. Please try again.') } finally { setBusy(false) }
  }
  const connectHref = (service: 'calendar' | 'drive') => `${API_BASE_URL}/integrations/google/connect/?service=${service}`
  const [busy, setBusy] = useState(false)
  async function sendReset() {
    if (!profile) return
    setBusy(true); setNotice('')
    try { await apiRequest('/auth/password/reset/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: profile.email }) }, csrfToken); setNotice(`Password reset instructions were sent to ${profile.email}.`) }
    catch { setNotice('We could not send the reset email. Please try again shortly.') } finally { setBusy(false) }
  }
  return <section className="grid gap-5" aria-labelledby="settings-title">
    <PageHeader level={1} headingId="settings-title" title="Settings" description="Manage your account, privacy and connections." />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    {profile && <SectionCard title="Account & security" description="Your name and how you sign in.">
      <NameEditor profile={profile} csrfToken={csrfToken} onSaved={(saved) => { setProfile(saved); setNotice('Your name was updated.'); onProfileChanged?.() }} />
      <div className="mt-4 divide-y divide-ink/10 border-t border-ink/10">
        <SettingRow icon="user" title="Email">{profile.email} · {roleLabels[profile.role]}</SettingRow>
        <SettingRow icon="shield" title="Sign-in methods">
          <span className="block">Google account: {profile.google_linked ? 'linked' : 'not linked'}</span>
          <span className="block">Password: {profile.has_password ? 'set' : 'not set (you sign in with Google)'}</span>
          {profile.has_password && <Button variant="secondary" className="mt-2 min-h-9 px-3 py-1.5 text-sm" disabled={busy} onClick={() => void sendReset()}>Email me a password reset link</Button>}
        </SettingRow>
      </div>
    </SectionCard>}
    <SectionCard title="Privacy" description="Who can see what you write.">
      <ul className="grid gap-2 text-sm leading-6">
        <li><strong>Reflections</strong> on devotions are only ever visible to you.</li>
        <li><strong>Growth goals</strong> are visible to you and your assigned mentor, never to administrators.</li>
        <li><strong>Prayer requests</strong> follow the privacy you choose on each one: private, mentor only, or community.</li>
        <li><strong>Session notes</strong> marked private stay with their author; shared notes are visible to both of you.</li>
        <li>Prayer requests, encouragement, reflections and session notes are <strong>stored encrypted</strong> (AES-256), so they cannot be read straight from the database.</li>
        <li>Notifications never repeat the text of your prayers, notes or goals.</li>
      </ul>
    </SectionCard>
    <SectionCard title="Integrations" description={google?.connected ? `Connected as ${google.google_email}. Phronesis asks Google only for what each feature needs.` : 'Connect Google when you want these features. You can disconnect at any time.'}>
      {!google || !google.available ? <p className="text-sm text-muted">Google connections are not set up on this server yet.</p> : <>
        <div className="divide-y divide-ink/10">
          {([['calendar', 'calendar', 'Google Calendar', 'Add mentorship sessions to your calendar.'], ['video', 'calendar', 'Google Meet', 'Create video links for sessions. Uses your Calendar connection.'], ['book', 'drive', 'Google Drive', 'Save your growth plan and session notes to files you choose.']] as const).map(([icon, service, title, text]) => <SettingRow key={title} icon={icon} title={title}>
            <span className="block">{text}</span>
            {google.services.includes(service)
              ? <span className="mt-1 inline-flex rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand">Connected</span>
              : title !== 'Google Meet' && <a className="link-secondary mt-2 min-h-9 px-3 text-sm" href={connectHref(service)}>Connect {title.replace('Google ', '')}</a>}
          </SettingRow>)}
        </div>
        {google.services.includes('drive') && <div className="mt-4 border-t border-ink/10 pt-4"><h3 className="mb-2 text-sm font-semibold">Your Phronesis folder in Drive</h3><DriveFiles csrfToken={csrfToken} /></div>}
        {google.connected && <Button variant="secondary" className="mt-3 min-h-9 px-3 py-1.5 text-sm" disabled={busy} onClick={() => void disconnectGoogle()}>Disconnect Google</Button>}
      </>}
    </SectionCard>
    <SectionCard title="Help & support">
      <p className="text-sm text-muted">For help with your account, roles or mentorship, contact your platform administrator. Updates about your requests appear in Notifications.</p>
    </SectionCard>
    {onSignOut && <Button variant="secondary" className="justify-self-start" onClick={onSignOut}><Icon name="logout" className="mr-1.5 size-4" />Sign out</Button>}
  </section>
}
