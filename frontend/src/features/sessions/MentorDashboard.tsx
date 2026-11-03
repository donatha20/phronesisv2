import { useEffect, useState } from 'react'
import { apiRequest, type MentorshipSession, type Page } from '../../lib/api'
import { Card } from '../../components/Card'

type Assignment = { id: string; mentee_id: string; mentee_name: string }
type Summary = { mentees: number; upcoming: number; pending: number; completed: number }

function sessionTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))
}

export function MentorDashboard({ onNavigate, onOpenSession }: { onNavigate: (tab: 'growth' | 'sessions' | 'notifications') => void; onOpenSession: (id: string) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [sessions, setSessions] = useState<MentorshipSession[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void Promise.all([
      apiRequest<Page<Assignment>>('/growth/mentor/mentees/?page_size=1'),
      apiRequest<Page<MentorshipSession>>('/sessions/?range=upcoming&page_size=5'),
      apiRequest<Page<MentorshipSession>>('/sessions/?status=reschedule_pending&page_size=1'),
      apiRequest<Page<MentorshipSession>>('/sessions/?status=completed&page_size=1'),
    ]).then(([mentees, upcoming, pending, completed]) => {
      if (!active) return
      setSessions(upcoming.results)
      setSummary({ mentees: mentees.count, upcoming: upcoming.count, pending: pending.count, completed: completed.count })
    }).catch(() => { if (active) setError('Your mentorship overview could not be loaded. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return <section className="grid gap-5" aria-label="Mentor dashboard">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    {loading && !summary ? <Card className="p-6" aria-live="polite">Loading your mentorship overview…</Card> : summary && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Assigned Mentees', summary.mentees], ['Upcoming Sessions', summary.upcoming], ['Reschedules Pending', summary.pending], ['Completed Sessions', summary.completed],
        ].map(([label, value]) => <Card key={label} className="dashboard-stat-card p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold text-brand">{value}</p></Card>)}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,.8fr)]">
        <Card className="p-5"><div><h2 className="text-lg font-semibold">Upcoming Sessions</h2><p className="mt-1 text-sm text-muted">Your next scheduled conversations.</p></div>
          {sessions.length ? <ul className="mt-4 divide-y divide-ink/10">{sessions.slice(0, 4).map((session) => <li key={session.id} className="flex items-center gap-3 py-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand" aria-hidden="true">{session.other_participant_name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{session.other_participant_name}</strong><small className="block truncate text-muted">{sessionTime(session.start_at)} · {session.duration_minutes} min · {session.format.replace('_', ' ')}</small></span><button className="rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-bright" onClick={() => onOpenSession(session.id)}>Open</button></li>)}</ul> : <p className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">No upcoming sessions are scheduled.</p>}
        </Card>
        <Card className="p-5"><h2 className="text-lg font-semibold">Quick Actions</h2><p className="mt-1 text-sm text-muted">Go directly to your mentoring work.</p><div className="mt-4 grid gap-2"><button className="flex min-h-12 items-center gap-3 rounded-xl border border-ink/10 p-3 text-left text-sm font-medium hover:bg-brand-soft" onClick={() => onNavigate('growth')}><span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand" aria-hidden="true">♙</span>View Mentees</button><button className="flex min-h-12 items-center gap-3 rounded-xl border border-ink/10 p-3 text-left text-sm font-medium hover:bg-brand-soft" onClick={() => onNavigate('sessions')}><span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand" aria-hidden="true">▦</span>Schedule Session</button></div></Card>
      </div>
    </>}
  </section>
}
