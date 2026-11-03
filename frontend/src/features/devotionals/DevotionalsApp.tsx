import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, formatPublicationDate, type Completion, type Devotional, type InAppNotification, type MentorshipSession, type Page, type ReadingProgress, type Reflection } from '../../lib/api'
import { navigationFor, roleLabels, type Role, type Tab } from '../../lib/navigation'
import { AccountMenu } from '../../components/AccountMenu'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Icon } from '../../components/Icon'
import { PageContainer } from '../../components/PageContainer'
import { PageHeader } from '../../components/PageHeader'
import { ProgressRing } from '../../components/ProgressRing'
import { SectionCard, TextAction } from '../../components/SectionCard'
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
import { AdminMentorVerification, MenteeMentorship, MentorMentorship } from '../mentorship/MentorshipApp'

type User = { id: string; display_name: string; role: Role }
type Props = { user: User; csrfToken: string; onSignOut?: () => void }
const timeZone = 'Africa/Dar_es_Salaam'
const lifeSpheres = [
  ['personal_growth', 'Personal Growth & Spiritual Disciplines'], ['calling', 'Academia, Career & Calling'],
  ['relationships', 'Relationships, Marriage & Family'], ['stewardship', 'Finances & Biblical Stewardship'],
  ['wellbeing', 'Physical Wellbeing & Temple Health'],
]
const dashboardSpheres = [
  { key: 'personal_spiritual', label: 'Spiritual Growth', color: 'text-brand-bright' },
  { key: 'academia_career', label: 'Academia & Calling', color: 'text-amber-600' },
  { key: 'relationships_family', label: 'Relationships & Family', color: 'text-rose-600' },
  { key: 'finances_stewardship', label: 'Finances & Stewardship', color: 'text-lime-700' },
  { key: 'physical_wellbeing', label: 'Physical Wellbeing', color: 'text-violet-600' },
]

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone }).format(new Date()))
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}
const firstNameOf = (user: User) => user.display_name.trim().split(/\s+/)[0] || 'there'

function RoleDashboardHeader({ user, unreadCount, onNotifications, onSignOut }: { user: User; unreadCount: number; onNotifications: () => void; onSignOut?: () => void }) {
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 8)
  useEffect(() => {
    const updateScrollState = () => setScrolled(window.scrollY > 8)
    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])
  const roleHeader = {
    mentee: { title: `${greeting()}, ${firstNameOf(user)}`, subtitle: 'Grow · Learn · Serve' },
    mentor: { title: `Welcome, ${user.display_name}`, subtitle: 'Mentor · Guide · Pray' },
    curator: { title: `Hi, ${firstNameOf(user)}`, subtitle: 'Create · Teach · Inspire' },
    administrator: { title: 'Admin Panel', subtitle: 'Manage · Secure · Support' },
  }[user.role]
  return <div className="mobile-dashboard-header-inner" data-scrolled={scrolled}>
    <a className="dashboard-header-brand" href="/" aria-label="Phronesis dashboard home"><span aria-hidden="true">✝</span><strong>Phronesis</strong></a>
    <div className="mobile-dashboard-identity">
      <span className="mobile-dashboard-greeting"><strong>{roleHeader.title}</strong><small>{roleHeader.subtitle}</small></span>
      <button className="mobile-dashboard-notifications" aria-label={unreadCount > 0 ? `Open notifications, ${unreadCount} unread` : 'Open notifications'} onClick={onNotifications}>
        <Icon name="bell" />{unreadCount > 0 && <span className="notification-dot" aria-hidden="true" />}
      </button>
      <AccountMenu displayName={user.display_name} roleLabel={roleLabels[user.role]} onSignOut={onSignOut} />
    </div>
  </div>
}

type DashboardGoal = { life_sphere: string; status: string; milestone_count?: number; completed_milestone_count?: number }

/** D9: completed milestones ÷ milestones across a sphere's non-archived goals; completed goals ÷ goals when none have milestones. */
function spherePercent(goals: DashboardGoal[], sphere: string) {
  const items = goals.filter((goal) => goal.life_sphere === sphere && goal.status !== 'archived')
  if (!items.length) return 0
  const milestoneTotal = items.reduce((sum, goal) => sum + (goal.milestone_count ?? 0), 0)
  if (milestoneTotal) return Math.round(items.reduce((sum, goal) => sum + (goal.completed_milestone_count ?? 0), 0) * 100 / milestoneTotal)
  return Math.round(items.filter((goal) => goal.status === 'completed').length * 100 / items.length)
}

function MenteeDashboard({ user, daily, onRead, onNavigate }: {
  user: User; daily: Devotional | null; onRead: () => void; onNavigate: (tab: Tab) => void
}) {
  const [goals, setGoals] = useState<DashboardGoal[]>([])
  const [nextSession, setNextSession] = useState<MentorshipSession | null>(null)
  const [activePrayers, setActivePrayers] = useState<number | null>(null)
  useEffect(() => {
    let active = true
    void Promise.allSettled([
      apiRequest<Page<DashboardGoal>>('/growth/goals/?page_size=50'),
      apiRequest<Page<MentorshipSession>>('/sessions/?range=upcoming&page_size=1'),
      apiRequest<Page<unknown>>('/prayers/?status=active&page_size=1'),
    ]).then(([goalResult, sessionResult, prayerResult]) => {
      if (!active) return
      if (goalResult.status === 'fulfilled') setGoals(goalResult.value.results ?? [])
      if (sessionResult.status === 'fulfilled') setNextSession(sessionResult.value.results?.[0] ?? null)
      if (prayerResult.status === 'fulfilled') setActivePrayers(prayerResult.value.count)
    })
    return () => { active = false }
  }, [])

  const today = new Date()
  const dayTile = {
    weekday: new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone }).format(today),
    date: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone }).format(today),
  }
  const sessionWhen = nextSession && new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(nextSession.start_at))
  return <section className="mentee-dashboard grid gap-5" aria-label="Mentee dashboard">
    <div className="mentee-hero">
      <div className="devotion-art absolute inset-0" aria-hidden="true"><span className="devotion-art-cross">✝</span><span className="devotion-art-hill devotion-art-hill-one" /><span className="devotion-art-hill devotion-art-hill-two" /></div>
      <div className="sr-only lg:not-sr-only">
        <h1 className="text-2xl font-semibold tracking-tight text-white">{greeting()}, {firstNameOf(user)}</h1>
        <p className="mt-1 text-sm text-white/80">Your growth journey continues.</p>
        {daily?.memory_verse && <p className="scripture mt-1 text-sm italic text-white/85">{daily.memory_verse}{daily.memory_verse_reference ? ` — ${daily.memory_verse_reference}` : ''}</p>}
      </div>
      <article className="mentee-today-card">
        <div className="min-w-0">
          <p className="eyebrow text-xs font-semibold uppercase">Today’s Devotion</p>
          {daily
            ? <><h2 className="mt-1.5 text-xl font-semibold leading-snug">{daily.title}</h2><p className="mt-1 text-sm text-muted">{daily.scripture_reference || 'A moment to reflect on Scripture'}</p></>
            : <><h2 className="mt-1.5 text-xl font-semibold">Make room for the Word</h2><p className="mt-1 text-sm text-muted">Today’s devotional will appear here once it is published.</p></>}
          <Button className="mt-4 min-h-10 px-4 py-2 text-sm" onClick={onRead} disabled={!daily}>Read Devotion <Icon name="chevron-right" className="ml-1 size-4" /></Button>
        </div>
        <div className="mentee-date-tile" aria-hidden="true"><span>{dayTile.weekday}</span><strong>{dayTile.date}</strong></div>
      </article>
    </div>

    <SectionCard title="Your 5 Life Spheres Progress" headingId="spheres-heading" action={<TextAction onClick={() => onNavigate('growth')}>View goals</TextAction>}>
      <div className="grid grid-cols-5 gap-1 sm:gap-3">{dashboardSpheres.map(({ key, label, color }) => <button key={key} className="flex min-w-0 flex-col items-center gap-2 rounded-xl py-2 text-center hover:bg-canvas" onClick={() => onNavigate('growth')}>
        <ProgressRing value={spherePercent(goals, key)} label={label} size={56} className={color} />
        <span className="text-[.65rem] font-medium leading-tight text-ink sm:text-xs">{label}</span>
      </button>)}</div>
    </SectionCard>

    <div className="grid gap-4 sm:grid-cols-2">
      <button className="dashboard-link-card" onClick={() => onNavigate('sessions')}>
        <span className="dashboard-link-card-icon bg-accent-soft text-accent-ink"><Icon name="calendar" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Next Mentor Session</span>
          {nextSession
            ? <><span className="mt-0.5 block text-sm text-ink">{sessionWhen}</span><span className="block truncate text-xs text-muted">with {nextSession.other_participant_name}</span></>
            : <span className="mt-0.5 block text-xs text-muted">No session scheduled yet.</span>}
        </span>
        <Icon name="chevron-right" className="size-4 text-muted" />
      </button>
      <button className="dashboard-link-card" onClick={() => onNavigate('prayers')}>
        <span className="dashboard-link-card-icon bg-orange-50 text-orange-600"><Icon name="heart" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Prayer Focus</span>
          <span className="mt-0.5 block text-sm text-ink">{activePrayers === null ? 'Your prayer requests' : `${activePrayers} active ${activePrayers === 1 ? 'request' : 'requests'}`}</span>
          <span className="block text-xs text-muted">Continue praying</span>
        </span>
        <Icon name="chevron-right" className="size-4 text-muted" />
      </button>
    </div>
  </section>
}

function messageFor(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Your account cannot make this change.'
  if (error instanceof ApiError && error.status === 404) return 'This devotional is not available.'
  return 'We could not load or save this information. Please try again.'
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
  const navigation = navigationFor(user.role)
  const unreadBadge = unreadCount > 99 ? '99+' : String(unreadCount)
  const sidebarItems: DashboardSidebarItem[] = navigation.map(({ key, label, icon }) => ({ key, label, icon, ...(key === 'notifications' && unreadCount > 0 ? { badge: unreadBadge } : {}) }))
  const mobilePrimaryTabs = navigation.filter((item) => item.mobile)
  const mobileMoreTabs = navigation.filter((item) => !item.mobile)
  const isMoreTabCurrent = mobileMoreTabs.some(({ key }) => key === tab)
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
    } else if (notification.target_type === 'mentor_request') {
      setTab('mentorship')
    } else if (notification.target_type === 'devotional' && notification.target_id) {
      setLinkedDevotionalId(notification.target_id); setTab('manage')
    }
    void refreshUnreadCount()
  }
  const pageHeading = selected ? null : tab === 'today'
    ? user.role === 'mentor' ? { title: 'Mentor Dashboard', description: 'Keep up with your mentees, sessions, and follow-up work.' }
      : user.role === 'curator' ? { title: 'Curator Dashboard', description: 'Create, review, and keep track of your devotional content.' }
        : null
    : tab === 'previous'
      ? { title: 'Previous Devotionals', description: 'Return to recent readings and continue reflecting on Scripture.' }
      : tab === 'progress'
        ? { title: 'My Progress', description: 'Review your reading rhythm and the steps you have completed.' }
        : null
  return <div className={`dashboard-app has-sidebar ${user.role}-dashboard-app`}>
    <DashboardSidebar roleLabel={roleLabels[user.role]} activeKey={tab} items={sidebarItems} onNavigate={(key) => selectTab(key as Tab)} />
    <MobileDashboardLayout header={<RoleDashboardHeader user={user} unreadCount={unreadCount} onNotifications={() => selectTab('notifications')} onSignOut={onSignOut} />}>
    <PageContainer className="app-content sidebar-dashboard-content pb-4 pt-4 sm:pb-7 sm:pt-5">
    {pageHeading && <PageHeader level={1} title={pageHeading.title} description={pageHeading.description} className="mb-5" />}
    <nav aria-label="Mobile main navigation" className="dashboard-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 shadow-[0_-4px_16px_rgba(41,41,41,0.08)] backdrop-blur lg:hidden" onKeyDown={(event) => { if (event.key === 'Escape') setMoreOpen(false) }}>
      <div id="mobile-more-menu" className={`${moreOpen ? 'grid' : 'hidden'} absolute bottom-full left-4 right-4 mb-2 max-h-[60vh] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-ink/10 bg-white p-2 shadow-xl`}>
        {moreOpen && mobileMoreTabs.map(({ key, label, icon }) => <button key={key} aria-label={key === 'notifications' && unreadCount > 0 ? `${label}, ${unreadCount} unread` : label} aria-current={tab === key ? 'page' : undefined} className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-ink ${tab === key ? 'bg-brand text-white' : 'text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => selectTab(key)}><Icon name={icon} className="size-4 shrink-0" /><span className="flex-1 truncate">{label}</span>{key === 'notifications' && unreadCount > 0 && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">{unreadBadge}</span>}</button>)}
      </div>
      <div className={`mx-auto grid max-w-3xl items-stretch gap-1 px-2 pb-1 pt-2 ${mobilePrimaryTabs.length === 3 ? 'grid-cols-4' : 'grid-cols-5'}`}>
        {mobilePrimaryTabs.map(({ key, label, shortLabel, icon }) => <button key={key} aria-current={tab === key ? 'page' : undefined} title={label} className={`flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-[0.65rem] font-medium leading-tight transition focus-visible:outline-2 focus-visible:outline-ink ${tab === key ? 'border-brand bg-brand text-white shadow-sm' : 'border-transparent text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => selectTab(key)}><Icon name={icon} /><span className="max-w-full truncate">{shortLabel ?? label}</span></button>)}
        <button aria-label={unreadCount > 0 && mobileMoreTabs.some(({ key }) => key === 'notifications') ? `More, ${unreadCount} unread notifications` : 'More destinations'} aria-current={isMoreTabCurrent ? 'page' : undefined} aria-expanded={moreOpen} aria-controls="mobile-more-menu" className={`flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-[0.65rem] font-medium leading-tight transition focus-visible:outline-2 focus-visible:outline-ink ${isMoreTabCurrent ? 'border-brand bg-brand text-white' : 'border-transparent text-muted hover:bg-brand-soft hover:text-brand'}`} onClick={() => setMoreOpen((open) => !open)}><Icon name="more" /><span>More</span></button>
      </div>
    </nav>
    {error && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900">{error}</p>}
    {tab === 'today' && user.role === 'mentee' && (selected
      ? <DevotionalReader devotional={selected} csrfToken={csrfToken} onCompleted={() => { void refresh() }} onBack={() => setSelected(null)} />
      : <MenteeDashboard user={user} daily={daily} onRead={() => { if (daily) setSelected(daily) }} onNavigate={selectTab} />)}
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
    {tab === 'mentorship' && user.role === 'mentee' && <MenteeMentorship csrfToken={csrfToken} onNavigate={selectTab} />}
    {tab === 'mentorship' && user.role === 'mentor' && <MentorMentorship csrfToken={csrfToken} />}
    {tab === 'mentorship' && user.role === 'administrator' && <AdminMentorVerification csrfToken={csrfToken} />}
    </PageContainer>
    </MobileDashboardLayout>
  </div>
}
