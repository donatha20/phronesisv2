import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { ApiError, apiRequest, formatPublicationDate, type Completion, type Devotional, type InAppNotification, type Page, type ReadingProgress, type Reflection } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { PageContainer } from '../../components/PageContainer'
import { PageHeader } from '../../components/PageHeader'
import { MobileDashboardLayout } from '../../components/MobileDashboardLayout'
import { DashboardSidebar, type DashboardSidebarItem } from '../../components/DashboardSidebar'
import { TextAreaField } from '../../components/FormFields'
import { GrowthApp } from '../growth/GrowthApp'
import { PrayerApp } from '../prayers/PrayerApp'
import { SessionApp } from '../sessions/SessionApp'
import { NotificationInbox } from '../notifications/NotificationInbox'
import { CuratorStudio } from './CuratorStudio'
import { AdminGovernance } from '../administration/AdminGovernance'
import { AdminContentReview } from '../administration/AdminContentReview'
import { AdminDashboard } from '../administration/AdminDashboard'
import { CuratorDashboard } from './CuratorDashboard'
import { MentorDashboard } from '../sessions/MentorDashboard'

type User = { id: string; display_name: string; role: 'mentee' | 'mentor' | 'curator' | 'administrator' }
type Props = { user: User; csrfToken: string; onSignOut?: () => void }
type Tab = 'today' | 'previous' | 'progress' | 'manage' | 'growth' | 'prayers' | 'sessions' | 'notifications' | 'administration'
type MobileIcon = 'today' | 'prayers' | 'sessions' | 'growth' | 'manage' | 'more'
const canManage = (role: User['role']) => role === 'curator' || role === 'administrator'
const lifeSpheres = [
  ['personal_growth', 'Personal Growth & Spiritual Disciplines'], ['calling', 'Academia, Career & Calling'],
  ['relationships', 'Relationships, Marriage & Family'], ['stewardship', 'Finances & Biblical Stewardship'],
  ['wellbeing', 'Physical Wellbeing & Temple Health'],
]
const dashboardSpheres = [
  { key: 'personal_spiritual', label: 'Spiritual', color: 'text-brand' },
  { key: 'academia_career', label: 'Career', color: 'text-sky-700' },
  { key: 'relationships_family', label: 'Family', color: 'text-rose-600' },
  { key: 'finances_stewardship', label: 'Finance', color: 'text-lime-700' },
  { key: 'physical_wellbeing', label: 'Health', color: 'text-emerald-700' },
]

function RoleDashboardHeader({ user, onNotifications, onSignOut }: { user: User; onNotifications: () => void; onSignOut?: () => void }) {
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 8)
  useEffect(() => {
    const updateScrollState = () => setScrolled(window.scrollY > 8)
    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Africa/Dar_es_Salaam' }).format(new Date()))
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Welcome' : 'Good evening'
  const firstName = user.display_name.trim().split(/\s+/)[0] || 'there'
  const roleHeader = {
    mentee: { title: `${greeting}, ${firstName}`, subtitle: 'Grow · Learn · Serve', avatar: firstName.slice(0, 1) },
    mentor: { title: `Welcome, ${user.display_name}`, subtitle: 'Mentor · Guide · Pray', avatar: user.display_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('') },
    curator: { title: `Hi, ${firstName}`, subtitle: 'Create · Teach · Inspire', avatar: user.display_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('') },
    administrator: { title: 'Admin Panel', subtitle: 'Manage · Secure · Support', avatar: '✝' },
  }[user.role]
  return <div className="mobile-dashboard-header-inner" data-scrolled={scrolled}>
    <a className="dashboard-header-brand" href="/" aria-label="Phronesis dashboard home"><span aria-hidden="true">✝</span><strong>Phronesis</strong></a>
    <div className="mobile-dashboard-identity">
      <span className={`mobile-dashboard-avatar ${user.role === 'administrator' ? 'mobile-dashboard-avatar-admin' : ''}`} aria-hidden="true">{roleHeader.avatar.toUpperCase()}</span>
      <span className="mobile-dashboard-greeting"><strong>{roleHeader.title}</strong><small>{roleHeader.subtitle}</small></span>
      <button className="mobile-dashboard-notifications" aria-label="Open notifications" onClick={onNotifications}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
      </button>
      {onSignOut && <button className="dashboard-header-signout" aria-label="Sign out" title="Sign out" onClick={onSignOut}>Sign out</button>}
    </div>
  </div>
}

type DashboardGoal = { life_sphere: string; status: string; milestone_count?: number; completed_milestone_count?: number }
type DashboardSession = { id: string; start_at: string; status: string; other_participant_name: string }
type DashboardPrayer = { id: string; title: string; created_at: string }

function MenteeDashboard({ daily, onRead, onNavigate }: {
  daily: Devotional | null; onRead: () => void; onNavigate: (tab: Tab) => void
}) {
  const [progress, setProgress] = useState<ReadingProgress | null>(null)
  const [goals, setGoals] = useState<DashboardGoal[]>([])
  const [sessions, setSessions] = useState<DashboardSession[]>([])
  const [prayers, setPrayers] = useState<DashboardPrayer[]>([])
  useEffect(() => {
    let active = true
    void Promise.allSettled([
      apiRequest<ReadingProgress>('/progress/'),
      apiRequest<Page<DashboardGoal>>('/growth/goals/'),
      apiRequest<Page<DashboardSession>>('/sessions/'),
      apiRequest<Page<DashboardPrayer>>('/prayers/'),
    ]).then((results) => {
      if (!active) return
      if (results[0].status === 'fulfilled') setProgress(results[0].value)
      if (results[1].status === 'fulfilled') setGoals(results[1].value.results ?? [])
      if (results[2].status === 'fulfilled') setSessions(results[2].value.results ?? [])
      if (results[3].status === 'fulfilled') setPrayers(results[3].value.results ?? [])
    })
    return () => { active = false }
  }, [])

  const weekStart = new Date()
  weekStart.setHours(0, 0, 0, 0)
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  const readingsThisWeek = progress?.results?.filter((item) => new Date(item.completed_at) >= weekStart).length ?? 0
  const upcomingSessions = (sessions ?? []).filter((item) => item.status === 'scheduled' && new Date(item.start_at) >= new Date()).sort((a, b) => a.start_at.localeCompare(b.start_at))
  const activeGoals = goals.filter((goal) => goal.status === 'active')
  const activity = [
    ...((progress?.results ?? []).slice(0, 2).map((item) => ({ label: `Completed ${item.devotional.title}`, date: item.completed_at, icon: '✓' }))),
    ...(prayers.slice(0, 1).map((item) => ({ label: `Prayer added: ${item.title}`, date: item.created_at, icon: '♡' }))),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
  const percentFor = (key: string) => {
    const items = goals.filter((goal) => goal.life_sphere === key)
    if (!items.length) return 0
    const milestoneTotal = items.reduce((sum, goal) => sum + (goal.milestone_count ?? 0), 0)
    if (milestoneTotal) return Math.round(items.reduce((sum, goal) => sum + (goal.completed_milestone_count ?? 0), 0) * 100 / milestoneTotal)
    return Math.round(items.filter((goal) => goal.status === 'completed').length * 100 / items.length)
  }
  const overallProgress = Math.round(dashboardSpheres.reduce((total, sphere) => total + percentFor(sphere.key), 0) / dashboardSpheres.length)
  return <section className="mentee-dashboard grid gap-5 sm:gap-6" aria-label="Mentee dashboard">
    <div className="mentee-dashboard-devotion grid">
      <article className="mentee-devotion-card relative flex min-h-[13rem] flex-col justify-between overflow-hidden rounded-[1.35rem] p-5 text-white sm:min-h-[14rem] sm:p-6">
        <div className="relative z-10 max-w-lg"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#f2d985]">Today’s Devotion</p>
          {daily ? <><h2 className="mt-2 text-xl font-semibold leading-snug sm:text-2xl">{daily.title}</h2><p className="mt-1 text-sm text-white/80">{daily.scripture_reference || 'A moment to reflect on Scripture'}</p>{daily.scripture_text && <p className="mt-2 line-clamp-2 text-sm leading-5 text-white/85">{daily.scripture_text}</p>}</> : <><h2 className="mt-2 text-xl font-semibold">Make room for the Word</h2><p className="mt-1 text-sm text-white/80">Your next devotional will appear here.</p></>}
        </div>
        <button className="relative z-10 mt-4 min-h-10 w-fit rounded-full bg-[#f0d17c] px-5 text-sm font-semibold text-[#173d32] transition hover:bg-[#f7df9b]" onClick={onRead} disabled={!daily}>Read Today</button>
        <div className="devotion-art absolute inset-0" aria-hidden="true"><span className="devotion-art-cross">✝</span><span className="devotion-art-hill devotion-art-hill-one"/><span className="devotion-art-hill devotion-art-hill-two"/></div>
      </article>

    </div>

    <article className="mentee-desktop-progress rounded-[1.35rem] border border-ink/10 bg-white p-5 shadow-sm" aria-label={`Overall growth progress: ${overallProgress}%`}>
      <h2 className="text-sm font-semibold text-muted">Your Progress</h2>
      <div className="mt-4 flex flex-col items-center gap-3"><div className="mentee-progress-ring" style={{ '--progress': `${overallProgress}%` } as CSSProperties}><span>{overallProgress}<small>%</small></span></div><p className="text-xs font-medium text-muted">Overall Growth</p></div>
    </article>

    <section className="mentee-spheres rounded-[1.35rem] border border-ink/10 bg-white px-4 py-4 shadow-sm sm:px-5" aria-labelledby="spheres-heading">
      <div className="flex items-end justify-between gap-3"><div><h2 id="spheres-heading" className="text-base font-semibold">Your Life Spheres</h2><p className="mt-0.5 text-xs text-muted">Small steps across every part of life</p></div><button className="text-xs font-semibold text-brand" onClick={() => onNavigate('growth')}>View goals</button></div>
      <div className="mt-4 grid grid-cols-5 gap-2">{dashboardSpheres.map(({ key, label, color }) => {
        const percent = percentFor(key)
        return <button key={key} className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl py-1 text-center hover:bg-canvas" onClick={() => onNavigate('growth')} aria-label={`${label}, ${percent}% progress`}>
          <span className={`sphere-ring ${color}`} style={{ '--progress': `${percent}%` } as CSSProperties}><span>{percent}%</span></span><span className="text-[.65rem] font-medium leading-tight text-ink sm:text-xs">{label}</span>
        </button>
      })}</div>
    </section>

    <section className="mentee-quick-actions" aria-labelledby="quick-actions-heading"><div className="mb-3 flex items-center justify-between"><h2 id="quick-actions-heading" className="text-base font-semibold">Quick Actions</h2></div>
      <div className="grid grid-cols-4 gap-2.5 sm:gap-3">{[
        { label: 'Devotion', tab: 'today' as const, icon: '▤', tone: 'text-orange-600 bg-orange-50' },
        { label: 'Prayer Vault', tab: 'prayers' as const, icon: '♧', tone: 'text-teal-700 bg-teal-50' },
        { label: 'Mentorship', tab: 'growth' as const, icon: '♙', tone: 'text-amber-700 bg-amber-50' },
        { label: 'Sessions', tab: 'sessions' as const, icon: '▦', tone: 'text-blue-700 bg-blue-50' },
      ].map((item) => <button key={item.label} className="flex min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-2xl border border-ink/10 bg-white p-2 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md" onClick={() => item.tab === 'today' ? onRead() : onNavigate(item.tab)}><span className={`grid size-9 place-items-center rounded-xl text-lg ${item.tone}`}>{item.icon}</span><span className="text-[.68rem] font-semibold leading-tight sm:text-xs">{item.label}</span></button>)}</div>
    </section>

    <div className="mentee-dashboard-summary grid gap-4 sm:grid-cols-2">
      <article className="mentee-week-card rounded-[1.35rem] border border-ink/10 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">This Week</h2><span className="text-xs text-muted">Your rhythm</span></div><div className="mt-3 grid grid-cols-2 gap-2">{[
        ['Devotion', readingsThisWeek, 'today'], ['Prayer', prayers.length, 'prayers'], ['Sessions', upcomingSessions.length, 'sessions'], ['Goals', activeGoals.length, 'growth'],
      ].map(([label, value, tab]) => <div key={label} className="mentee-week-stat"><button className="mentee-week-mobile block w-full rounded-xl bg-[#f7faf8] px-3 py-2.5 text-left hover:bg-brand-soft" onClick={() => onNavigate(tab as Tab)}><span className="block text-xs text-muted">{label}</span><span className="mt-0.5 block text-lg font-semibold text-brand">{value}</span></button><div className="mentee-week-desktop rounded-xl bg-[#f7faf8] px-3 py-2.5"><span className="block text-xs text-muted">{label}</span><span className="mt-0.5 block text-lg font-semibold text-brand">{label === 'Devotion' ? `${value}/7` : value}</span></div></div>)}</div></article>
      <article className="rounded-[1.35rem] border border-ink/10 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">Recent Activity</h2><span className="text-xs text-muted">Your journey</span></div>{activity.length ? <ul className="mt-3 space-y-2.5">{activity.map((item) => <li key={`${item.icon}-${item.date}`} className="flex items-center gap-2.5"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-bold text-emerald-700">{item.icon}</span><div className="min-w-0"><p className="truncate text-xs font-medium">{item.label}</p><p className="text-[.65rem] text-muted">{new Date(item.date).toLocaleDateString()}</p></div></li>)}</ul> : <p className="mt-4 text-sm text-muted">Your completed devotionals and prayers will appear here.</p>}</article>
    </div>
    {upcomingSessions[0] && <button className="mentee-upcoming-session flex items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-white p-4 text-left shadow-sm" onClick={() => onNavigate('sessions')}><span><span className="block text-xs font-semibold text-brand">Upcoming session</span><span className="mt-1 block text-sm font-medium">With {upcomingSessions[0].other_participant_name}</span><span className="mt-0.5 block text-xs text-muted">{new Date(upcomingSessions[0].start_at).toLocaleString()}</span></span><span className="text-brand">›</span></button>}
  </section>
}

function messageFor(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Your account cannot make this change.'
  if (error instanceof ApiError && error.status === 404) return 'This devotional is not available.'
  return 'We could not load or save this information. Please try again.'
}

function MobileNavIcon({ name }: { name: MobileIcon }) {
  return <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {name === 'today' && <><path d="m3 10 9-7 9 7" /><path d="M5 9.5V21h14V9.5M9 21v-7h6v7" /></>}
    {name === 'prayers' && <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />}
    {name === 'sessions' && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>}
    {name === 'growth' && <><path d="M12 21v-8" /><path d="M12 17c-4 0-7-3-7-7 4 0 7 3 7 7ZM12 14c0-4 3-7 7-7 0 4-3 7-7 7Z" /></>}
    {name === 'manage' && <><path d="m14 6 4 4M4 20l4-.8L19.4 7.8a2.1 2.1 0 0 0-3-3L5 16.2 4 20Z" /><path d="M13 20h7" /></>}
    {name === 'more' && <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>}
  </svg>
}

function DevotionalReader({ devotional, csrfToken, onCompleted, onBack }: { devotional: Devotional; csrfToken: string; onCompleted: () => void; onBack?: () => void }) {
  const [reflection, setReflection] = useState<Reflection | null>(null)
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(devotional.is_completed)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    apiRequest<{ reflection: Reflection | null }>(`/devotionals/${devotional.id}/reflection/`)
      .then(({ reflection: result }) => { if (active) { setReflection(result); setDraft(result?.text ?? '') } })
      .catch((cause) => { if (active && !(cause instanceof ApiError && cause.status === 404)) setError(messageFor(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [devotional.id])

  async function saveReflection(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError('')
    try {
      const { reflection: result } = await apiRequest<{ reflection: Reflection }>(`/devotionals/${devotional.id}/reflection/`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: draft }),
      }, csrfToken)
      setReflection(result)
    } catch (cause) { setError(messageFor(cause)) } finally { setSaving(false) }
  }

  async function deleteReflection() {
    setSaving(true); setError('')
    try {
      await apiRequest<void>(`/devotionals/${devotional.id}/reflection/`, { method: 'DELETE' }, csrfToken)
      setReflection(null); setDraft('')
    } catch (cause) { setError(messageFor(cause)) } finally { setSaving(false) }
  }

  async function markComplete() {
    setSaving(true); setError('')
    try {
      await apiRequest(`/devotionals/${devotional.id}/complete/`, { method: 'POST' }, csrfToken)
      setDone(true); onCompleted()
    } catch (cause) { setError(messageFor(cause)) } finally { setSaving(false) }
  }

  return <div className="grid gap-5">
    {onBack && <Button className="justify-self-start" onClick={onBack}>Back to previous devotionals</Button>}
    <Card variant="featured" className="p-6 sm:p-9">
      <p className="text-sm font-medium text-accent-ink">{formatPublicationDate(devotional.publication_date)}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight">{devotional.title}</h2>
      {(devotional.life_sphere || devotional.theme || devotional.estimated_reading_minutes) && <p className="mt-3 text-sm text-muted">{lifeSpheres.find(([value]) => value === devotional.life_sphere)?.[1] ?? devotional.life_sphere.replaceAll('_', ' ')}{devotional.theme ? ` · ${devotional.theme}` : ''}{devotional.estimated_reading_minutes ? ` · ${devotional.estimated_reading_minutes} min read` : ''}</p>}
      {devotional.scripture_reference && <p className="mt-5 font-medium">{devotional.scripture_reference}</p>}
      {devotional.scripture_text && <blockquote className="scripture mt-2 border-l-2 border-accent pl-4 text-xl leading-relaxed">{devotional.scripture_text}</blockquote>}
      {devotional.memory_verse && <section className="mt-6 rounded-xl bg-canvas p-4"><h3 className="text-sm font-semibold uppercase tracking-wide">Memory verse{devotional.memory_verse_reference ? ` · ${devotional.memory_verse_reference}` : ''}</h3><p className="scripture mt-2 text-lg leading-relaxed">{devotional.memory_verse}</p></section>}
      <div className="reading-content mt-7 whitespace-pre-wrap leading-8">{devotional.body}</div>
      {devotional.reflection_questions.length > 0 && <section className="mt-8"><h3 className="text-lg font-semibold">For reflection</h3><ol className="mt-3 list-decimal space-y-2 pl-6 leading-7">{devotional.reflection_questions.map((question, index) => <li key={`${index}-${question}`}>{question}</li>)}</ol></section>}
      {devotional.practical_application && <section className="mt-8 rounded-xl bg-canvas p-5"><h3 className="text-lg font-semibold">Practical application</h3><p className="mt-2 whitespace-pre-wrap leading-7">{devotional.practical_application}</p></section>}
      <div className="mt-8 border-t border-ink/10 pt-5">
        <Button disabled={saving || done} onClick={markComplete}>{done ? 'Reading completed' : 'Mark as read'}</Button>
      </div>
    </Card>
    <Card className="p-6 sm:p-8">
      <h2 className="text-xl font-semibold">Your private reflection</h2>
      <p className="mt-2 text-sm leading-6 text-muted">Only you can view this reflection. It is not shared with mentors or content curators.</p>
      {loading ? <p className="mt-5 text-muted" aria-live="polite">Loading your reflection…</p> : <form className="mt-5 grid gap-4" onSubmit={saveReflection}>
        <TextAreaField id={`reflection-${devotional.id}`} label="Reflection notes" hint="Write at your own pace. You can edit or delete this later." value={draft} onChange={(event) => setDraft(event.target.value)} rows={6} maxLength={10000} />
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-3"><Button type="submit" disabled={saving || !draft.trim()}>{saving ? 'Saving…' : reflection ? 'Save changes' : 'Save reflection'}</Button>{reflection && <Button variant="destructive" disabled={saving} onClick={deleteReflection}>Delete reflection</Button>}</div>
      </form>}
    </Card>
  </div>
}

export function DevotionalsApp({ user, csrfToken, onSignOut }: Props) {
  const [tab, setTab] = useState<Tab>('today')
  const [moreOpen, setMoreOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [linkedSessionId, setLinkedSessionId] = useState<string | null>(null)
  const [linkedPrayer, setLinkedPrayer] = useState<{ id: string; kind: string } | null>(null)
  const [linkedDevotionalId, setLinkedDevotionalId] = useState<string | null>(null)
  const [daily, setDaily] = useState<Devotional | null>(null)
  const [previous, setPrevious] = useState<Devotional[]>([])
  const [lifeSphereFilter, setLifeSphereFilter] = useState('')
  const [themeFilter, setThemeFilter] = useState('')
  const [progress, setProgress] = useState<ReadingProgress | null>(null)
  const [selected, setSelected] = useState<Devotional | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refreshUnreadCount = useCallback(async () => {
    try { const result = await apiRequest<{ unread_count: number }>('/notifications/unread-count/'); setUnreadCount(result.unread_count) }
    catch { /* The inbox reports an actionable error when opened. */ }
  }, [])
  useEffect(() => { void refreshUnreadCount() }, [refreshUnreadCount])
  const refresh = useCallback(async () => {
    setError(''); setLoading(true)
    try {
      const today = await apiRequest<Devotional>('/devotionals/daily/')
      setDaily(today)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) setDaily(null)
      else setError(messageFor(cause))
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { if (!['administrator', 'curator', 'mentor'].includes(user.role)) void refresh() }, [refresh, user.role])
  useEffect(() => {
    if (tab === 'previous') {
      const params = new URLSearchParams()
      if (lifeSphereFilter) params.set('life_sphere', lifeSphereFilter)
      if (themeFilter.trim()) params.set('theme', themeFilter.trim())
      void apiRequest<Page<Devotional>>(`/devotionals/previous/${params.size ? `?${params}` : ''}`).then((p) => setPrevious(p.results)).catch((cause) => setError(messageFor(cause)))
    }
    if (tab === 'progress') void apiRequest<ReadingProgress>('/progress/').then(setProgress).catch((cause) => setError(messageFor(cause)))
  }, [tab, lifeSphereFilter, themeFilter])
  const tabs: { key: Tab; label: string }[] = [{ key: 'today', label: ['administrator', 'curator', 'mentor'].includes(user.role) ? 'Dashboard' : 'Today' }, { key: 'previous', label: 'Previous devotionals' }, { key: 'progress', label: 'My progress' }, { key: 'prayers', label: 'Prayer' }, ...(['mentee', 'mentor'].includes(user.role) ? [{ key: 'sessions' as const, label: 'Sessions' }] : []), ...(user.role !== 'curator' ? [{ key: 'growth' as const, label: user.role === 'mentor' ? 'Mentor review' : user.role === 'administrator' ? 'Assignments' : 'Personal growth' }] : []), ...(canManage(user.role) ? [{ key: 'manage' as const, label: user.role === 'administrator' ? 'Content Moderation' : 'Curator Studio' }] : []), ...(user.role === 'administrator' ? [{ key: 'administration' as const, label: 'Administration' }] : []), { key: 'notifications', label: 'Notifications' }]
  const mobilePrimaryKeys: Tab[] = user.role === 'mentee' || user.role === 'mentor'
    ? ['today', 'prayers', 'sessions', 'growth']
    : user.role === 'curator'
      ? ['today', 'prayers', 'manage']
      : ['today', 'prayers', 'growth', 'manage']
  const mobilePrimaryTabs = tabs.filter(({ key }) => mobilePrimaryKeys.includes(key))
  const mobileMoreTabs = tabs.filter(({ key }) => !mobilePrimaryKeys.includes(key))
  const isMoreTabCurrent = mobileMoreTabs.some(({ key }) => key === tab)
  const menteeNavLabel: Partial<Record<Tab, string>> = { today: 'Home', previous: 'Devotion', progress: 'Progress', growth: 'Life Spheres', prayers: 'Prayer Vault', sessions: 'Sessions', notifications: 'Notifications' }
  const menteeNavIcon: Partial<Record<Tab, string>> = { today: '⌂', previous: '▤', progress: '◉', growth: '✧', prayers: '♧', sessions: '▦', notifications: '♧' }
  const sidebarItems: DashboardSidebarItem[] = user.role === 'mentee'
    ? tabs.map(({ key, label }) => ({ key, label: menteeNavLabel[key] ?? label, icon: menteeNavIcon[key] ?? '•', ...(key === 'notifications' && unreadCount > 0 ? { badge: unreadCount > 99 ? '99+' : String(unreadCount) } : {}) }))
    : user.role === 'administrator'
      ? [
          { key: 'today', label: 'Dashboard', icon: '▦' },
          { key: 'administration', label: 'Users & Roles', icon: '♟' },
          { key: 'manage', label: 'Content Moderation', icon: '▣' },
          { key: 'growth', label: 'Assignments', icon: '◇' },
          { key: 'progress', label: 'Reading Progress', icon: '◉' },
          { key: 'previous', label: 'Devotionals', icon: '▤' },
          { key: 'prayers', label: 'Prayer', icon: '♧' },
          { key: 'notifications', label: 'Notifications', icon: '♧', ...(unreadCount > 0 ? { badge: unreadCount > 99 ? '99+' : String(unreadCount) } : {}) },
        ]
      : user.role === 'curator'
        ? [
            { key: 'today', label: 'Dashboard', icon: '▦' },
            { key: 'manage', label: 'Content Studio', icon: '▣' },
            { key: 'previous', label: 'Devotionals', icon: '▤' },
            { key: 'progress', label: 'Reading Progress', icon: '◉' },
            { key: 'prayers', label: 'Prayer', icon: '♧' },
            { key: 'notifications', label: 'Notifications', icon: '♧', ...(unreadCount > 0 ? { badge: unreadCount > 99 ? '99+' : String(unreadCount) } : {}) },
          ]
        : user.role === 'mentor'
          ? [
              { key: 'today', label: 'Dashboard', icon: '▦' },
              { key: 'growth', label: 'Mentees', icon: '♙' },
              { key: 'sessions', label: 'Sessions', icon: '▦' },
              { key: 'previous', label: 'Devotionals', icon: '▤' },
              { key: 'progress', label: 'Reading Progress', icon: '◉' },
              { key: 'prayers', label: 'Prayer', icon: '♧' },
              { key: 'notifications', label: 'Notifications', icon: '♧', ...(unreadCount > 0 ? { badge: unreadCount > 99 ? '99+' : String(unreadCount) } : {}) },
            ]
      : []
  const hasSidebar = ['mentee', 'administrator', 'curator', 'mentor'].includes(user.role)
  function selectTab(key: Tab) {
    setTab(key); setSelected(null); setError(''); setMoreOpen(false); void refreshUnreadCount()
  }
  function openNotification(notification: InAppNotification) {
    setError('')
    if (notification.target_type === 'session' && notification.target_id) {
      setLinkedSessionId(notification.target_id); setTab('sessions')
    } else if (notification.target_type === 'prayer' && notification.target_id) {
      setLinkedPrayer({ id: notification.target_id, kind: notification.kind }); setTab('prayers')
    } else if (notification.target_type === 'growth_goal') {
      setTab('growth')
    } else if (notification.target_type === 'assignment') {
      setTab('growth')
    } else if (notification.target_type === 'devotional' && notification.target_id) {
      setLinkedDevotionalId(notification.target_id); setTab('manage')
    }
    void refreshUnreadCount()
  }
  const pageHeading = selected ? null : tab === 'today'
    ? user.role === 'administrator' ? null
      : user.role === 'mentee' ? { title: 'Your Dashboard', description: 'Grow steadily through Scripture, reflection, and supportive mentorship.' }
        : user.role === 'mentor' ? { title: 'Mentor Dashboard', description: 'Keep up with your mentees, sessions, and follow-up work.' }
          : user.role === 'curator' ? { title: 'Curator Dashboard', description: 'Create, review, and keep track of your devotional content.' }
            : { title: 'Daily Devotion', description: 'Make space for Scripture, reflection, and steady growth.' }
    : tab === 'previous'
      ? { title: 'Previous Devotionals', description: 'Return to recent readings and continue reflecting on Scripture.' }
      : tab === 'progress'
        ? { title: 'My Progress', description: 'Review your reading rhythm and the steps you have completed.' }
        : null
  return <div className={`dashboard-app ${hasSidebar ? 'has-sidebar' : ''} ${user.role === 'mentee' ? 'mentee-dashboard-app' : ''} ${user.role === 'administrator' ? 'administrator-dashboard-app' : ''} ${user.role === 'curator' ? 'curator-dashboard-app' : ''} ${user.role === 'mentor' ? 'mentor-dashboard-app' : ''}`}>
    {hasSidebar && <DashboardSidebar caption={user.role === 'administrator' ? 'PLATFORM' : user.role === 'curator' ? 'CONTENT' : user.role === 'mentor' ? 'MENTOR WORKSPACE' : 'WORKSPACE'} displayName={user.display_name} roleLabel={user.role === 'administrator' ? 'Administrator' : user.role === 'curator' ? 'Curator' : user.role === 'mentor' ? 'Mentor' : 'Mentee'} activeKey={tab} items={sidebarItems} onNavigate={(key) => selectTab(key as Tab)} onSignOut={onSignOut} />}
    <MobileDashboardLayout header={<RoleDashboardHeader user={user} onNotifications={() => selectTab('notifications')} onSignOut={onSignOut} />}>
    <PageContainer className={`app-content pb-4 pt-4 sm:pb-7 sm:pt-5 ${hasSidebar ? 'sidebar-dashboard-content' : ''} ${user.role === 'mentee' ? 'mentee-dashboard-content' : ''}`}>
    {user.role !== 'mentee' && <nav aria-label="Main navigation" className="dashboard-nav mb-5 hidden flex-wrap items-center gap-1 rounded-2xl border border-ink/5 bg-white p-2 shadow-sm sm:mb-6 sm:flex">{tabs.map(({ key, label }) => <button key={key} aria-label={key === 'notifications' && unreadCount > 0 ? `${label}, ${unreadCount} unread` : label} aria-current={tab === key ? 'page' : undefined} className={`relative flex min-h-10 items-center rounded-xl px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-ink ${tab === key ? 'bg-brand text-white shadow-sm' : 'text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => selectTab(key)}>{label}{key === 'notifications' && unreadCount > 0 && <span className={`ml-2 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold ${tab === key ? 'bg-accent-soft text-accent-ink' : 'bg-accent-soft text-accent-ink'}`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>)}</nav>}
    {pageHeading && <PageHeader level={1} title={pageHeading.title} description={pageHeading.description} className={`mb-5 ${tab === 'today' ? 'dashboard-home-page-heading' : ''}`} />}
    <nav aria-label="Mobile main navigation" className="dashboard-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 shadow-[0_-4px_16px_rgba(41,41,41,0.08)] backdrop-blur sm:hidden" onKeyDown={(event) => { if (event.key === 'Escape') setMoreOpen(false) }}>
      <div id="mobile-more-menu" className={`${moreOpen ? 'grid' : 'hidden'} absolute bottom-full left-4 right-4 mb-2 max-h-[60vh] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-ink/10 bg-white p-2 shadow-xl`}>
        {moreOpen && mobileMoreTabs.map(({ key, label }) => <button key={key} aria-label={key === 'notifications' && unreadCount > 0 ? `${label}, ${unreadCount} unread` : label} aria-current={tab === key ? 'page' : undefined} className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-ink ${tab === key ? 'bg-brand text-white' : 'text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => selectTab(key)}>{label}{key === 'notifications' && unreadCount > 0 && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>)}
      </div>
      <div className={`mx-auto grid max-w-7xl items-stretch gap-1 px-2 pb-1 pt-2 ${mobilePrimaryTabs.length === 3 ? 'grid-cols-4' : 'grid-cols-5'}`}>
        {mobilePrimaryTabs.map(({ key, label }) => {
          const icon: MobileIcon = key === 'growth' ? 'growth' : key === 'manage' ? 'manage' : key === 'sessions' ? 'sessions' : key === 'prayers' ? 'prayers' : 'today'
          const shortLabel = user.role === 'mentee' ? menteeNavLabel[key] ?? label : key === 'growth' ? user.role === 'administrator' ? 'Assign' : user.role === 'mentor' ? 'Review' : 'Growth' : key === 'manage' ? 'Studio' : label
          return <button key={key} aria-label={key === 'manage' ? shortLabel : label} aria-current={tab === key ? 'page' : undefined} className={`flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-[0.65rem] font-medium leading-tight transition focus-visible:outline-2 focus-visible:outline-ink ${tab === key ? 'border-brand bg-brand text-white shadow-sm' : 'border-transparent text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => selectTab(key)}><MobileNavIcon name={icon} /><span className="max-w-full truncate">{shortLabel}</span></button>
        })}
        <button aria-label={unreadCount > 0 && mobileMoreTabs.some(({ key }) => key === 'notifications') ? `More, ${unreadCount} unread notifications` : 'More destinations'} aria-current={isMoreTabCurrent ? 'page' : undefined} aria-expanded={moreOpen} aria-controls="mobile-more-menu" className={`flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-[0.65rem] font-medium leading-tight transition focus-visible:outline-2 focus-visible:outline-ink ${isMoreTabCurrent ? 'border-brand bg-brand text-white' : 'border-transparent text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => setMoreOpen((open) => !open)}><MobileNavIcon name="more" /><span>More</span></button>
      </div>
    </nav>
    {error && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900">{error}</p>}
    {tab === 'today' && user.role === 'mentee' && (selected
      ? <DevotionalReader devotional={selected} csrfToken={csrfToken} onCompleted={() => { void refresh() }} onBack={() => setSelected(null)} />
      : <MenteeDashboard daily={daily} onRead={() => { if (daily) setSelected(daily) }} onNavigate={selectTab} />)}
    {tab === 'today' && user.role === 'mentor' && <MentorDashboard onNavigate={selectTab} onOpenSession={(id) => { setLinkedSessionId(id); selectTab('sessions') }} />}
    {tab === 'today' && user.role === 'administrator' && <AdminDashboard onNavigate={selectTab} />}
    {tab === 'today' && user.role === 'curator' && <CuratorDashboard onOpenContent={(itemId) => { setLinkedDevotionalId(itemId ?? null); selectTab('manage') }} />}
    {tab === 'today' && user.role !== 'mentee' && !['administrator', 'curator', 'mentor'].includes(user.role) && (loading
      ? <Card className="p-7" aria-live="polite">Loading today’s devotional…</Card>
      : daily
        ? <DevotionalReader devotional={daily} csrfToken={csrfToken} onCompleted={() => void refresh()} />
        : <Card className="p-7"><h2 className="text-xl font-semibold">Today’s devotional is not available yet</h2><p className="mt-2 text-muted">Please check again later.</p></Card>)}
    {tab === 'previous' && (selected
      ? <DevotionalReader devotional={selected} csrfToken={csrfToken} onCompleted={() => { void refresh() }} onBack={() => setSelected(null)} />
      : <section aria-labelledby="previous-title">
        <h2 id="previous-title" className="sr-only">Previous devotionals</h2>
        <div className="mb-5 grid gap-4 rounded-xl bg-white p-4 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-medium" htmlFor="reader-sphere-filter">Filter by life sphere<select id="reader-sphere-filter" className="min-h-11 rounded-lg border border-muted bg-white px-3" value={lifeSphereFilter} onChange={(event) => setLifeSphereFilter(event.target.value)}><option value="">All life spheres</option>{lifeSpheres.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="grid gap-1.5 text-sm font-medium" htmlFor="reader-theme-filter">Filter by theme<input id="reader-theme-filter" className="min-h-11 rounded-lg border border-muted bg-white px-3" maxLength={120} value={themeFilter} onChange={(event) => setThemeFilter(event.target.value)} /></label></div>
        {previous.length
          ? <ul className="grid gap-4 sm:grid-cols-2">{previous.map((item) => <li key={item.id}>
            <Card className="h-full p-5"><p className="text-sm text-accent-ink">{formatPublicationDate(item.publication_date)}</p>
              <h3 className="mt-2 text-xl font-semibold">{item.title}</h3><p className="mt-2 text-sm text-muted">{item.scripture_reference}</p>
              <Button className="mt-5" onClick={() => { void apiRequest<Devotional>(`/devotionals/${item.id}/`).then(setSelected).catch((cause) => setError(messageFor(cause))) }}>Read devotional</Button>
            </Card>
          </li>)}</ul>
          : <Card className="p-7">No previous devotionals are available yet.</Card>}
      </section>)}
    {tab === 'progress' && <section aria-labelledby="progress-title"><h2 id="progress-title" className="sr-only">My reading progress</h2>{!progress ? <Card className="p-7" aria-live="polite">Loading your progress…</Card> : <><div className="grid gap-4 sm:grid-cols-3"><Card className="p-5"><p className="text-sm text-muted">Completed readings</p><p className="mt-2 text-3xl font-semibold">{progress.stats.totalCompletions}</p></Card><Card className="p-5"><p className="text-sm text-muted">Current streak</p><p className="mt-2 text-3xl font-semibold">{progress.stats.currentStreakDays} days</p></Card><Card className="p-5"><p className="text-sm text-muted">Longest streak</p><p className="mt-2 text-3xl font-semibold">{progress.stats.longestStreakDays} days</p></Card></div><p className="mt-4 text-sm text-muted">A current streak continues when you have completed a reading today or yesterday. A missed full day resets it.</p><Card className="mt-5 p-5"><h3 className="text-lg font-semibold">Reading history</h3>{progress.results.length ? <ul className="mt-3 divide-y divide-ink/10">{progress.results.map((entry: Completion) => <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-3"><span>{entry.devotional.title}</span><span className="text-sm text-muted">{formatPublicationDate(entry.devotional.publication_date)}</span></li>)}</ul> : <p className="mt-3 text-muted">Completed readings will appear here.</p>}</Card></>}</section>}
    {tab === 'manage' && user.role === 'curator' && <CuratorStudio csrfToken={csrfToken} initialItemId={linkedDevotionalId} onInitialItemOpened={() => setLinkedDevotionalId(null)} />}
    {tab === 'manage' && user.role === 'administrator' && <AdminContentReview csrfToken={csrfToken} />}
    {tab === 'growth' && user.role !== 'curator' && <GrowthApp user={user} csrfToken={csrfToken} />}
    {tab === 'prayers' && <PrayerApp user={user} csrfToken={csrfToken} initialPrayer={linkedPrayer} onInitialPrayerOpened={() => setLinkedPrayer(null)} />}
    {tab === 'sessions' && (user.role === 'mentee' || user.role === 'mentor') && <SessionApp user={{ id: user.id, role: user.role as 'mentee' | 'mentor' }} csrfToken={csrfToken} initialSessionId={linkedSessionId} onInitialSessionOpened={() => setLinkedSessionId(null)} />}
    {tab === 'notifications' && <NotificationInbox onOpen={openNotification} onUnreadCount={setUnreadCount} />}
    {tab === 'administration' && user.role === 'administrator' && <AdminGovernance csrfToken={csrfToken} />}
    </PageContainer>
    </MobileDashboardLayout>
  </div>
}
