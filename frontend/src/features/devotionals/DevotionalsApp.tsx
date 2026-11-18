import { useCallback, useEffect, useState } from 'react'
import { m, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { pageEnter, slide } from '../../lib/motion'
import { BottomSheet } from '../../components/Mobile'
import { Toaster } from '../../components/Feedback'
import { ApiError, apiRequest, formatPublicationDate, type Completion, type Devotional, type InAppNotification, type MentorshipSession, type Page, type ReadingProgress } from '../../lib/api'
import { groupLabels, navItemFor, navigationFor, roleLabels, type Role, type Tab } from '../../lib/navigation'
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
import { DevotionPage, messageFor } from './DevotionPage'
import { ProfilePage, SettingsPage, integrationMessages } from '../profile/ProfilePages'
import { LibraryPage } from '../library/LibraryPage'
import { MediaHubPage } from '../media/MediaHubPage'
import { PlayerProvider } from '../media/player'
import { SecurityPage } from '../administration/SecurityPage'
import { AdminMentorVerification, MenteeMentorship, MentorMentorship } from '../mentorship/MentorshipApp'
import { LoadingCard } from '../../components/Skeleton'
import { usePersistentState } from '../../lib/persist'

type User = { id: string; display_name: string; role: Role }
type Props = { user: User; csrfToken: string; onSignOut?: () => void; onProfileChanged?: () => void }
const timeZone = 'Africa/Dar_es_Salaam'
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

function RoleDashboardHeader({ user, title, unreadCount, onNotifications, onNavigate, onSignOut }: { user: User; title: string; unreadCount: number; onNotifications: () => void; onNavigate: (tab: Tab) => void; onSignOut?: () => void }) {
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 8)
  useEffect(() => {
    const updateScrollState = () => setScrolled(window.scrollY > 8)
    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])
  return <div className="mobile-dashboard-header-inner" data-scrolled={scrolled}>
    <a className="dashboard-header-brand" href="/" aria-label="Phronesis dashboard home"><span aria-hidden="true">✝</span><strong>Phronesis</strong></a>
    <div className="mobile-dashboard-identity">
      <span className="mobile-header-title" aria-hidden="true">{title}</span>
      <button className="mobile-dashboard-notifications" aria-label={unreadCount > 0 ? `Open notifications, ${unreadCount} unread` : 'Open notifications'} onClick={onNotifications}>
        <Icon name="bell" />{unreadCount > 0 && <span key={unreadCount} className="notification-dot" aria-hidden="true" />}
      </button>
      <AccountMenu displayName={user.display_name} roleLabel={roleLabels[user.role]} onSignOut={onSignOut} onProfile={() => onNavigate('profile')} onSettings={() => onNavigate('settings')} />
    </div>
  </div>
}

type SphereProgress = { life_sphere: string; percent: number }

function MenteeDashboard({ user, daily, onRead, onNavigate }: {
  user: User; daily: Devotional | null; onRead: () => void; onNavigate: (tab: Tab) => void
}) {
  const [sphereProgress, setSphereProgress] = useState<SphereProgress[]>([])
  const [nextSession, setNextSession] = useState<MentorshipSession | null>(null)
  const [activePrayers, setActivePrayers] = useState<number | null>(null)
  useEffect(() => {
    let active = true
    void Promise.allSettled([
      apiRequest<{ by_sphere: SphereProgress[] }>('/growth/overview/'),
      apiRequest<Page<MentorshipSession>>('/sessions/?range=upcoming&page_size=1'),
      apiRequest<Page<unknown>>('/prayers/?status=active&page_size=1'),
    ]).then(([overviewResult, sessionResult, prayerResult]) => {
      if (!active) return
      if (overviewResult.status === 'fulfilled') setSphereProgress(overviewResult.value.by_sphere ?? [])
      if (sessionResult.status === 'fulfilled') setNextSession(sessionResult.value.results?.[0] ?? null)
      if (prayerResult.status === 'fulfilled') setActivePrayers(prayerResult.value.count)
    })
    return () => { active = false }
  }, [])

  const reduceMotion = useReducedMotion()
  const { scrollY } = useScroll()
  const artDrift = useTransform(scrollY, [0, 400], [0, reduceMotion ? 0 : 56])
  const today = new Date()
  const dayTile = {
    weekday: new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone }).format(today),
    date: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone }).format(today),
  }
  const startsSoon = nextSession && /^https?:\/\//i.test(nextSession.meeting_link) && new Date(nextSession.start_at).getTime() - Date.now() < 3600000
  const quickActions: { label: string; icon: 'heart' | 'book' | 'calendar' | 'layers'; tab: Tab }[] = [
    { label: 'Pray', icon: 'heart', tab: 'prayers' }, { label: 'Reflect', icon: 'book', tab: 'devotion' }, { label: 'Book session', icon: 'calendar', tab: 'sessions' }, { label: 'My goals', icon: 'layers', tab: 'growth' },
  ]
  const sessionWhen = nextSession && new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(nextSession.start_at))
  const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(today)
  return <section className="mentee-dashboard stagger grid gap-5" aria-label="Mentee dashboard">
    <div className="phone-greeting lg:hidden"><p>{longDate}</p><h1>{greeting()}, {firstNameOf(user)}</h1></div>
    <div className="mentee-hero">
      <m.div style={{ y: artDrift }} className="devotion-art absolute inset-0" aria-hidden="true"><span className="devotion-art-cross">✝</span><span className="devotion-art-hill devotion-art-hill-one" /><span className="devotion-art-hill devotion-art-hill-two" /></m.div>
      <div className="hidden lg:block">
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
          <Button className="mt-4 min-h-10 px-4 py-2 text-sm" onClick={onRead}>{daily ? 'Read Devotion' : 'Browse past devotions'} <Icon name="chevron-right" className="ml-1 size-4" /></Button>
        </div>
        <div className="mentee-date-tile" aria-hidden="true"><span>{dayTile.weekday}</span><strong>{dayTile.date}</strong></div>
      </article>
    </div>

    {startsSoon && nextSession && <a className="session-join min-h-12 px-5" href={nextSession.meeting_link} target="_blank" rel="noreferrer"><Icon name="video" className="size-4" />Join session with {nextSession.other_participant_name} · {sessionWhen}</a>}
    <nav aria-label="Quick actions" className="quick-actions lg:hidden">{quickActions.map((action) => <button key={action.label} type="button" onClick={() => onNavigate(action.tab)}><span><Icon name={action.icon} /></span>{action.label}</button>)}</nav>

    <SectionCard title="Your 5 Life Spheres Progress" headingId="spheres-heading" action={<TextAction onClick={() => onNavigate('growth')}>View goals</TextAction>}>
      <div className="grid grid-cols-5 gap-1 sm:gap-3">{dashboardSpheres.map(({ key, label, color }) => <button key={key} className="flex min-w-0 flex-col items-center gap-2 rounded-xl py-2 text-center hover:bg-canvas" onClick={() => onNavigate('growth')}>
        <ProgressRing value={sphereProgress.find((item) => item.life_sphere === key)?.percent ?? 0} label={label} size={56} className={color} />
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

export function DevotionalsApp({ user, csrfToken, onSignOut, onProfileChanged }: Props) {
  // A Google connection attempt returns here with a fixed outcome code; show it on Settings and clean the URL.
  const [integrationNotice] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const outcome = params.get('integration') ?? params.get('integration_error')
    if (!outcome) return ''
    window.history.replaceState({}, document.title, window.location.pathname)
    return integrationMessages[outcome] ?? 'Google could not be connected. Please try again.'
  })
  const allowedTabs = [...navigationFor(user.role).flatMap((item) => [item.key, ...(item.sections ?? []).map((section) => section.key)]), 'profile', 'settings', 'notifications'] as Tab[]
  const [tab, setTab] = usePersistentState<Tab>(`page:${user.id}`, 'today', allowedTabs)
  // Returning from Google always opens Settings, where the outcome is shown.
  const [arrivedFromGoogle] = useState(() => Boolean(integrationNotice))
  useEffect(() => { if (arrivedFromGoogle) setTab('settings') }, [arrivedFromGoogle, setTab])
  const [moreOpen, setMoreOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [linkedSessionId, setLinkedSessionId] = useState<string | null>(null)
  const [linkedPrayer, setLinkedPrayer] = useState<{ id: string; kind: string } | null>(null)
  const [linkedDevotionalId, setLinkedDevotionalId] = useState<string | null>(null)
  const [daily, setDaily] = useState<Devotional | null>(null)
  const [progress, setProgress] = useState<ReadingProgress | null>(null)
  const [error, setError] = useState('')
  const refreshUnreadCount = useCallback(async () => {
    try { const result = await apiRequest<{ unread_count: number }>('/notifications/unread-count/'); setUnreadCount(result.unread_count) }
    catch { /* The inbox reports an actionable error when opened. */ }
  }, [])
  useEffect(() => { void refreshUnreadCount() }, [refreshUnreadCount])
  const refresh = useCallback(async () => {
    setError('')
    try {
      const today = await apiRequest<Devotional>('/devotionals/daily/')
      setDaily(today)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) setDaily(null)
      else setError(messageFor(cause))
    }
  }, [])
  useEffect(() => { if (!['administrator', 'curator', 'mentor'].includes(user.role)) void refresh() }, [refresh, user.role])
  useEffect(() => {
    if (tab === 'progress') void apiRequest<ReadingProgress>('/progress/').then(setProgress).catch((cause) => setError(messageFor(cause)))
  }, [tab])
  const navigation = navigationFor(user.role)
  // Sub-pages (e.g. Library under Resources) keep their destination highlighted in the phone bar.
  const activeKey = navItemFor(user.role, tab)?.key ?? tab
  const sidebarItems: DashboardSidebarItem[] = navigation.map(({ key, label, icon, group, sections }) => ({ key, label, icon, group, children: sections }))
  const mobilePrimaryTabs = navigation.filter((item) => item.mobile)
  // "More" holds the destinations not in the bar plus every sub-page, which has no other entry on a phone.
  const mobileMoreTabs = navigation.flatMap((item) => [
    ...(item.mobile ? [] : [item]),
    ...(item.sections ?? []).filter((section) => section.key !== item.key).map((section) => ({ key: section.key, label: section.label, icon: item.icon })),
  ])
  const isMoreTabCurrent = mobileMoreTabs.some(({ key }) => key === activeKey || key === tab)
  const closeMore = useCallback(() => setMoreOpen(false), [])
  // Tables get more room; reading and settings pages keep a comfortable line length. Everything else uses the standard width.
  const wideTabs: Tab[] = user.role === 'administrator' ? ['administration', 'security', 'manage', 'mentorship', 'growth'] : []
  const contentWidth = wideTabs.includes(tab) ? 'wide' : (['devotion', 'progress', 'profile', 'settings'] as Tab[]).includes(tab) ? 'reading' : 'standard'
  const ownerItem = navItemFor(user.role, tab)
  const headerTitle = ({ today: 'Home', profile: 'My profile', settings: 'Settings', notifications: 'Notifications' } as Partial<Record<Tab, string>>)[tab]
    ?? ownerItem?.sections?.find((section) => section.key === tab && section.key !== ownerItem.key)?.label ?? ownerItem?.label ?? ''
  function selectTab(key: Tab) {
    if (key !== tab) { try { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }) } catch { /* Not available in every environment. */ } }
    setTab(key); setError(''); setMoreOpen(false); void refreshUnreadCount()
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
  const pageHeading = tab === 'today'
    ? user.role === 'mentor' ? { title: 'Mentor Dashboard', description: 'Your mentees, sessions and follow-up.' }
      : user.role === 'curator' ? { title: 'Curator Dashboard', description: 'Your devotionals, media and library.' }
        : null
    : tab === 'progress'
        ? { title: 'My Progress', description: 'Your reading rhythm and completed readings.' }
        : null
  return <PlayerProvider csrfToken={csrfToken}><div className={`dashboard-app has-sidebar ${user.role}-dashboard-app`}>
    <a href="#main-content" className="skip-link">Skip to main content</a>
    <Toaster />
    <DashboardSidebar roleLabel={roleLabels[user.role]} activeKey={tab} items={sidebarItems} groupLabels={groupLabels} collapsible={['member']} onNavigate={(key) => selectTab(key as Tab)} />
    <MobileDashboardLayout header={<RoleDashboardHeader user={user} title={headerTitle} unreadCount={unreadCount} onNotifications={() => selectTab('notifications')} onNavigate={selectTab} onSignOut={onSignOut} />}>
    <PageContainer id="main-content" tabIndex={-1} data-width={contentWidth} className="app-content sidebar-dashboard-content pb-4 pt-4 focus:outline-none sm:pb-7 sm:pt-5">
    {pageHeading && <PageHeader level={1} title={pageHeading.title} description={pageHeading.description} className="mb-5" />}
    <nav aria-label="Mobile main navigation" className="dashboard-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 shadow-[0_-4px_16px_rgba(41,41,41,0.08)] backdrop-blur lg:hidden" onKeyDown={(event) => { if (event.key === 'Escape') setMoreOpen(false) }}>
      <BottomSheet open={moreOpen} title="More" onClose={closeMore}>
        <div id="mobile-more-menu" className="sheet-list">
          {mobileMoreTabs.map(({ key, label, icon }) => <button key={key} type="button" aria-current={tab === key || activeKey === key ? 'page' : undefined} onClick={() => selectTab(key)}><Icon name={icon} className="size-5 shrink-0" /><span className="flex-1 truncate">{label}</span><Icon name="chevron-right" className="size-4 text-muted" /></button>)}
          <hr />
          <button type="button" aria-current={tab === 'profile' ? 'page' : undefined} onClick={() => selectTab('profile')}><Icon name="user" className="size-5 shrink-0" /><span className="flex-1">My profile</span><Icon name="chevron-right" className="size-4 text-muted" /></button>
          <button type="button" aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => selectTab('settings')}><Icon name="settings" className="size-5 shrink-0" /><span className="flex-1">Settings</span><Icon name="chevron-right" className="size-4 text-muted" /></button>
          {onSignOut && <button type="button" onClick={() => { closeMore(); onSignOut() }}><Icon name="logout" className="size-5 shrink-0" /><span className="flex-1">Sign out</span></button>}
        </div>
      </BottomSheet>
      <div className={`mx-auto grid max-w-3xl items-stretch gap-1 px-2 pb-1 pt-2 ${mobilePrimaryTabs.length === 3 ? 'grid-cols-4' : 'grid-cols-5'}`}>
        {mobilePrimaryTabs.map(({ key, label, shortLabel, icon }) => <button key={key} aria-current={activeKey === key ? 'page' : undefined} title={label} className={`flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-[0.65rem] font-medium leading-tight transition focus-visible:outline-2 focus-visible:outline-ink relative isolate ${activeKey === key ? 'border-transparent font-semibold text-brand' : 'border-transparent text-muted hover:text-brand'}`} onClick={() => selectTab(key)}>{activeKey === key && <m.span layoutId="mobile-nav-pill" className="nav-pill nav-pill-soft" transition={slide} aria-hidden="true" />}<Icon name={icon} /><span className="max-w-full truncate">{shortLabel ?? label}</span></button>)}
        <button aria-label="More destinations" aria-current={isMoreTabCurrent ? 'page' : undefined} aria-expanded={moreOpen} aria-controls="mobile-more-menu" className={`flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-[0.65rem] font-medium leading-tight transition focus-visible:outline-2 focus-visible:outline-ink relative isolate ${isMoreTabCurrent ? 'border-transparent font-semibold text-brand' : 'border-transparent text-muted hover:text-brand'}`} onClick={() => setMoreOpen((open) => !open)}>{isMoreTabCurrent && <m.span layoutId="mobile-nav-pill" className="nav-pill nav-pill-soft" transition={slide} aria-hidden="true" />}<Icon name="more" /><span>More</span></button>
      </div>
    </nav>
    {error && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900">{error}</p>}
    <m.div key={tab} {...pageEnter}>
    {tab === 'today' && user.role === 'mentee' && <MenteeDashboard user={user} daily={daily} onRead={() => selectTab('devotion')} onNavigate={selectTab} />}
    {tab === 'today' && user.role === 'mentor' && <MentorDashboard onNavigate={selectTab} onOpenSession={(id) => { setLinkedSessionId(id); selectTab('sessions') }} />}
    {tab === 'today' && user.role === 'administrator' && <AdminDashboard onNavigate={selectTab} />}
    {tab === 'today' && user.role === 'curator' && <CuratorDashboard onNavigate={selectTab} onOpenContent={(itemId) => { setLinkedDevotionalId(itemId ?? null); selectTab('manage') }} />}
    {tab === 'devotion' && <DevotionPage csrfToken={csrfToken} onCompleted={() => void refresh()} />}
    {tab === 'progress' && <section aria-labelledby="progress-title"><h2 id="progress-title" className="sr-only">My reading progress</h2>{!progress ? <LoadingCard label="Loading your progress…" /> : <><div className="grid gap-4 sm:grid-cols-3"><Card className="p-5"><p className="text-sm text-muted">Completed readings</p><p className="mt-2 text-3xl font-semibold">{progress.stats.totalCompletions}</p></Card><Card className="p-5"><p className="text-sm text-muted">Current streak</p><p className="mt-2 text-3xl font-semibold">{progress.stats.currentStreakDays} days</p></Card><Card className="p-5"><p className="text-sm text-muted">Longest streak</p><p className="mt-2 text-3xl font-semibold">{progress.stats.longestStreakDays} days</p></Card></div><p className="mt-4 text-sm text-muted">A current streak continues when you have completed a reading today or yesterday. A missed full day resets it.</p><Card className="mt-5 p-5"><h3 className="text-lg font-semibold">Reading history</h3>{progress.results.length ? <ul className="mt-3 divide-y divide-ink/10">{progress.results.map((entry: Completion) => <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-3"><span>{entry.devotional.title}</span><span className="text-sm text-muted">{formatPublicationDate(entry.devotional.publication_date)}</span></li>)}</ul> : <p className="mt-3 text-muted">Completed readings will appear here.</p>}</Card></>}</section>}
    {tab === 'manage' && (user.role === 'curator' || user.role === 'mentor') && <CuratorStudio csrfToken={csrfToken} initialItemId={linkedDevotionalId} onInitialItemOpened={() => setLinkedDevotionalId(null)} />}
    {tab === 'manage' && user.role === 'administrator' && <AdminContentReview csrfToken={csrfToken} />}
    {tab === 'growth' && user.role !== 'curator' && <GrowthApp user={user} csrfToken={csrfToken} onNavigate={selectTab} />}
    {tab === 'prayers' && <PrayerApp user={user} csrfToken={csrfToken} initialPrayer={linkedPrayer} onInitialPrayerOpened={() => setLinkedPrayer(null)} />}
    {tab === 'sessions' && (user.role === 'mentee' || user.role === 'mentor') && <SessionApp user={{ id: user.id, role: user.role as 'mentee' | 'mentor' }} csrfToken={csrfToken} initialSessionId={linkedSessionId} onInitialSessionOpened={() => setLinkedSessionId(null)} onOpenSettings={() => selectTab('settings')} />}
    {tab === 'security' && user.role === 'administrator' && <SecurityPage />}
    {tab === 'media' && <MediaHubPage role={user.role} csrfToken={csrfToken} />}
    {tab === 'library' && <LibraryPage role={user.role} csrfToken={csrfToken} />}
    {tab === 'profile' && <ProfilePage csrfToken={csrfToken} onNavigate={selectTab} onProfileChanged={onProfileChanged} />}
    {tab === 'settings' && <SettingsPage csrfToken={csrfToken} onSignOut={onSignOut} onProfileChanged={onProfileChanged} initialNotice={integrationNotice} />}
    {tab === 'notifications' && <NotificationInbox csrfToken={csrfToken} onOpen={openNotification} onUnreadCount={setUnreadCount} />}
    {tab === 'administration' && user.role === 'administrator' && <AdminGovernance csrfToken={csrfToken} onViewActivity={() => selectTab('security')} />}
    {tab === 'mentorship' && user.role === 'mentee' && <MenteeMentorship csrfToken={csrfToken} onNavigate={selectTab} />}
    {tab === 'mentorship' && user.role === 'mentor' && <MentorMentorship csrfToken={csrfToken} />}
    {tab === 'mentorship' && user.role === 'administrator' && <AdminMentorVerification csrfToken={csrfToken} />}
    </m.div>
    </PageContainer>
    </MobileDashboardLayout>
  </div></PlayerProvider>
}
