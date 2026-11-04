import { useEffect, useState } from 'react'
import { apiRequest, type MentorshipSession, type OwnMentorProfile, type Page } from '../../lib/api'
import { Button } from '../../components/Button'
import { initialsOf } from '../../components/AccountMenu'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { Icon, type IconName } from '../../components/Icon'
import { SectionCard, TextAction } from '../../components/SectionCard'
import { StatTile } from '../../components/StatTile'

type Assignment = { id: string; mentee_id: string; mentee_name: string }
type Summary = { mentees: number; upcoming: number; requests: number; prayers: number }

function sessionTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))
}

export function MentorDashboard({ onNavigate, onOpenSession }: { onNavigate: (tab: 'growth' | 'sessions' | 'prayers' | 'mentorship' | 'manage') => void; onOpenSession: (id: string) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [sessions, setSessions] = useState<MentorshipSession[]>([])
  const [profile, setProfile] = useState<OwnMentorProfile | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void Promise.all([
      apiRequest<Page<Assignment>>('/growth/mentor/mentees/?page_size=1'),
      apiRequest<Page<MentorshipSession>>('/sessions/?range=upcoming&page_size=5'),
      apiRequest<Page<unknown>>('/mentorship-requests/?status=pending&page_size=1'),
      apiRequest<Page<unknown>>('/prayers/mentor/?status=active&page_size=1'),
    ]).then(([mentees, upcoming, requests, prayers]) => {
      if (!active) return
      setSessions(upcoming.results)
      setSummary({ mentees: mentees.count, upcoming: upcoming.count, requests: requests.count, prayers: prayers.count })
    }).catch(() => { if (active) setError('Your mentorship overview could not be loaded. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    void apiRequest<OwnMentorProfile>('/mentor/profile/').then((own) => { if (active) setProfile(own) }).catch(() => undefined)
    return () => { active = false }
  }, [])

  const actions: { label: string; icon: IconName; tab: 'growth' | 'sessions' | 'prayers' | 'manage' }[] = [
    { label: 'View Mentees', icon: 'users', tab: 'growth' },
    { label: 'Schedule Session', icon: 'calendar', tab: 'sessions' },
    { label: 'Intercede in Prayer', icon: 'heart', tab: 'prayers' },
    { label: 'Write a Devotion', icon: 'edit', tab: 'manage' },
  ]
  return <section className="grid gap-5" aria-label="Mentor dashboard">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {profile && (!profile.id || !profile.is_verified) && <Card className="flex flex-wrap items-center justify-between gap-3 border-accent/40 bg-accent-soft p-4">
      <div className="min-w-0"><p className="font-semibold">{profile.id ? 'Your directory profile is awaiting verification' : 'Help mentees find you'}</p><p className="text-sm text-muted">{profile.id ? 'An administrator will verify it before mentees can request you.' : 'Add a short bio, your focus spheres and the times you are usually available.'}</p></div>
      <Button className="min-h-10 px-4 py-2 text-sm" onClick={() => onNavigate('mentorship')}>{profile.id ? 'Review profile' : 'Create profile'}</Button>
    </Card>}
    {loading && !summary ? <Card className="p-6" aria-live="polite">Loading your mentorship overview…</Card> : summary && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon="users" label="Assigned Mentees" value={summary.mentees} />
        <StatTile icon="calendar" label="Upcoming Sessions" value={summary.upcoming} />
        <StatTile icon="users" label="New Requests" value={summary.requests} action={summary.requests > 0 ? <p className="mt-2"><TextAction onClick={() => onNavigate('mentorship')}>Respond</TextAction></p> : undefined} />
        <StatTile icon="heart" label="Prayers Shared" value={summary.prayers} hint="Active mentee requests" action={summary.prayers > 0 ? <p className="mt-2"><TextAction onClick={() => onNavigate('prayers')}>Intercede</TextAction></p> : undefined} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,.8fr)]">
        <SectionCard title="Upcoming Sessions" description="Your next scheduled conversations." action={<TextAction onClick={() => onNavigate('sessions')}>View all</TextAction>}>
          {sessions.length ? <ul className="divide-y divide-ink/10">{sessions.slice(0, 4).map((session) => <li key={session.id} className="flex items-center gap-3 py-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand" aria-hidden="true">{initialsOf(session.other_participant_name)}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{session.other_participant_name}</strong><small className="block truncate text-muted">{sessionTime(session.start_at)} · {session.duration_minutes} min · {session.format.replace('_', ' ')}</small></span><button className="rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-bright" onClick={() => onOpenSession(session.id)}>Open</button></li>)}</ul>
            : <EmptyState icon="calendar" title="No upcoming sessions" message="Sessions you schedule with your mentees will appear here." />}
        </SectionCard>
        <SectionCard title="Quick Actions" description="Go directly to your mentoring work.">
          <div className="grid gap-2">{actions.map((action) => <button key={action.label} className="flex min-h-12 items-center gap-3 rounded-xl border border-ink/10 p-3 text-left text-sm font-medium hover:bg-brand-soft" onClick={() => onNavigate(action.tab)}><span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand"><Icon name={action.icon} className="size-4" /></span>{action.label}<Icon name="chevron-right" className="ml-auto size-4 text-muted" /></button>)}</div>
        </SectionCard>
      </div>
    </>}
  </section>
}
