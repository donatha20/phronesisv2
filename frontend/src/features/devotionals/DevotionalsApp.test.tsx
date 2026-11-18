import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DevotionalsApp } from './DevotionalsApp'
import { CuratorStudio } from './CuratorStudio'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const devotional = {
  id: 'daily-1', title: 'A Quiet Beginning', publication_date: '2026-10-28', scripture_reference: 'Psalm 1:1',
  theme: 'Stillness', life_sphere: 'personal_growth', estimated_reading_minutes: 5, scripture_text: '', memory_verse: '', memory_verse_reference: '', body: 'Take time to reflect.', reflection_questions: ['What stood out?'], practical_application: 'Make a little space today.',
  author_name: 'Content editor', is_completed: false,
}
const user = { id: 'reader-id', display_name: 'A Reader', role: 'mentee' as const }
function response(data: unknown, status = 200) { return { ok: status >= 200 && status < 300, status, json: async () => data } }

describe('daily devotionals', () => {
  it.each(['mentee', 'mentor', 'curator', 'administrator'] as const)('uses the light shared header for %s screens', async (role) => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/devotionals/daily/')) return response({}, 404)
      if (String(input).endsWith('/admin/overview/')) return response({ members_by_role: { mentee: 0, mentor: 0, curator: 0, administrator: 1 }, accounts_by_status: { pending: 0, approved: 1, rejected: 0, disabled: 0 }, pending_approvals: 0, content_awaiting_review: 0, active_mentor_assignments: 0, recent_actions: [] })
      return response({ results: [], stats: { totalCompletions: 0, currentStreakDays: 0, longestStreakDays: 0, lastCompletedDate: null } })
    }))
    render(<DevotionalsApp user={{ ...user, role }} csrfToken="csrf-value" />)
    const shell = document.querySelector('.mobile-dashboard-shell')
    expect(shell).toBeTruthy()
    const mobileHeader = shell?.querySelector('.mobile-dashboard-header')
    expect(mobileHeader).toBeTruthy()
    // No greeting or tagline in the bar: it holds a compact page title (shown once scrolled), the bell and the account menu.
    expect(mobileHeader?.querySelector('.mobile-header-title')?.textContent).toBe('Home')
    expect(mobileHeader?.textContent).not.toMatch(/Grow · Learn · Serve|Mentor · Guide · Pray|Welcome,/)
    expect(mobileHeader?.querySelector('button[aria-label^="Open notifications"]')).toBeTruthy()
    expect(shell?.querySelector('.mobile-dashboard-surface')).toBeTruthy()
    expect(mobileHeader?.querySelector('.mobile-dashboard-status')).toBeNull()
    expect(mobileHeader?.textContent).not.toMatch(/\b\d{1,2}:\d{2}\b/)
  })

  it('renders published content and keeps authoring controls hidden for a mentee', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/devotionals/daily/') ? response(devotional) : response({ reflection: null }))
    vi.stubGlobal('fetch', fetchMock)
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    expect(await screen.findByRole('heading', { name: 'A Quiet Beginning' }, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Your 5 Life Spheres Progress' })).toBeTruthy()
    expect(screen.queryByText('Weekly reading')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Read Devotion' }))
    expect(await screen.findByText('Take time to reflect.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Curator Studio' })).toBeNull()
    expect(screen.getByText(/Only you can view this reflection/)).toBeTruthy()
  })

  it('saves a reflection with the CSRF token and supports completion', async () => {
    const existingReflection = { id: 'reflection-1', devotional_id: devotional.id, devotional_title: devotional.title, publication_date: devotional.publication_date, text: 'An earlier note', created_at: '', updated_at: '' }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/devotionals/daily/')) return response(devotional)
      if (url.endsWith('/reflection/') && init?.method === 'PUT') return response({ reflection: { ...existingReflection, text: 'A private note' } })
      if (url.endsWith('/complete/')) return response({ id: 'complete-1' }, 201)
      return response({ reflection: existingReflection })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Read Devotion' }))
    const reflection = await screen.findByRole('textbox', { name: 'Reflection notes' })
    await waitFor(() => expect((reflection as HTMLTextAreaElement).value).toBe('An earlier note'))
    fireEvent.change(reflection, { target: { value: 'A private note' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/reflection/'), expect.objectContaining({ method: 'PUT' })))
    const reflectionCall = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/reflection/') && init?.method === 'PUT')
    expect(new Headers(reflectionCall?.[1]?.headers).get('X-CSRFToken')).toBe('csrf-value')
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }))
    expect(await screen.findByRole('button', { name: 'Reading completed' })).toBeTruthy()
  })

  it('shows an error when the devotional service is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({}, 503)))
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    expect((await screen.findByRole('alert')).textContent).toContain('We could not load or save this information.')
  })

  it('shows personal completion totals and streaks from the progress API', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/devotionals/daily/')) return response({}, 404)
      if (String(input).endsWith('/progress/')) return response({ count: 0, next: null, previous: null, results: [], stats: { totalCompletions: 3, currentStreakDays: 2, longestStreakDays: 4, lastCompletedDate: '2026-10-28' } })
      return response({ reflection: null })
    }))
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    fireEvent.click(screen.getByRole('button', { name: 'Devotionals' }))
    fireEvent.click(await screen.findByRole('button', { name: 'My progress' }))
    expect(await screen.findByText('3')).toBeTruthy()
    expect(screen.getByText('2 days')).toBeTruthy()
    expect(screen.getByText('4 days')).toBeTruthy()
  })

  it('shows content authoring only to a curator', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/devotionals/daily/')) return response({}, 404)
      if (String(input).includes('/devotionals/manage/')) return response({ count: 0, next: null, previous: null, results: [] })
      return response({ reflection: null })
    }))
    render(<DevotionalsApp user={{ ...user, role: 'curator' }} csrfToken="csrf-value" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Curator Studio' }))
    expect(await screen.findByRole('heading', { name: 'Create devotional draft' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New draft' })).toBeTruthy()
  })

  it('explains that a Scripture reference is required before review submission', async () => {
    let draft: Record<string, unknown> | null = null
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/devotionals/manage/') && init?.method === 'POST') {
        draft = {
          ...devotional, id: 'draft-needs-reference', title: 'A draft without a reference', scripture_reference: '',
          status: 'draft', submitted_at: null, reviewed_at: null, reviewed_by: null,
          review_note: '', published_at: null, archived_at: null, ...JSON.parse(String(init.body)),
        }
        return response(draft, 201)
      }
      if (url.includes('/devotionals/manage/')) return response({ count: draft ? 1 : 0, next: null, previous: null, results: draft ? [draft] : [] })
      return response({})
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<CuratorStudio csrfToken="csrf-value" />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'A draft without a reference' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Theme' }), { target: { value: 'Practice' } })
    fireEvent.change(screen.getByLabelText('Life sphere'), { target: { value: 'calling' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Devotional reading' }), { target: { value: 'A devotional reading.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Practical application' }), { target: { value: 'Choose a next step.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect((await screen.findByRole('status')).textContent).toContain('Draft saved.')
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Complete these fields before submitting for review: Scripture reference.')
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/submit/') && init?.method === 'POST')).toBe(false)
  })

  it('saves the latest draft edits before submitting for review', async () => {
    let draft: Record<string, unknown> | null = null
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/devotionals/manage/') && init?.method === 'POST') {
        draft = { ...devotional, id: 'draft-submit', status: 'draft', reflection_questions: [], ...JSON.parse(String(init.body)) }
        return response(draft, 201)
      }
      if (url.endsWith('/devotionals/manage/draft-submit/') && init?.method === 'PATCH') {
        draft = { ...draft, ...JSON.parse(String(init.body)) }
        return response(draft)
      }
      if (url.endsWith('/devotionals/manage/draft-submit/submit/') && init?.method === 'POST') {
        draft = { ...draft, status: 'submitted_for_review' }
        return response(draft)
      }
      if (url.includes('/devotionals/manage/')) {
        return response({ count: draft ? 1 : 0, next: null, previous: null, results: draft ? [draft] : [] })
      }
      return response({})
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<CuratorStudio csrfToken="csrf-value" />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'First title' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Theme' }), { target: { value: 'Practice' } })
    fireEvent.change(screen.getByLabelText('Life sphere'), { target: { value: 'calling' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Scripture reference' }), { target: { value: 'Psalm 1:1' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Devotional reading' }), { target: { value: 'A devotional reading.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Practical application' }), { target: { value: 'Choose a next step.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect((await screen.findByRole('status')).textContent).toContain('Draft saved.')
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Updated before review' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    expect((await screen.findByRole('status')).textContent).toContain('Status updated: Submitted for review.')

    const patchIndex = fetchMock.mock.calls.findIndex(([url, init]) => String(url).endsWith('/draft-submit/') && init?.method === 'PATCH')
    const submitIndex = fetchMock.mock.calls.findIndex(([url, init]) => String(url).endsWith('/draft-submit/submit/') && init?.method === 'POST')
    expect(patchIndex).toBeGreaterThan(-1)
    expect(submitIndex).toBeGreaterThan(patchIndex)
    expect(JSON.parse(String(fetchMock.mock.calls[patchIndex][1]?.body)).title).toBe('Updated before review')
  })

  it('lets administrators review and publish submitted content for mentees', async () => {
    const submission = {
      ...devotional, id: 'submission-1', author_name: 'A Curator', status: 'submitted_for_review',
      submitted_at: '2026-10-28T09:00:00Z', reviewed_at: null, reviewed_by: null, review_note: '',
      published_at: null, archived_at: null,
    }
    let approved = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/admin/overview/')) return response({ members_by_role: {}, accounts_by_status: {}, pending_approvals: 0, content_awaiting_review: 1, active_mentor_assignments: 0, recent_actions: [] })
      if (url.endsWith('/devotionals/manage/?status=submitted_for_review')) {
        return approved
          ? response({ count: 0, next: null, previous: null, results: [] })
          : response({ count: 1, next: null, previous: null, results: [submission] })
      }
      if (url.endsWith('/devotionals/manage/submission-1/approve-and-publish/') && init?.method === 'POST') {
        approved = true
        return response({ ...submission, status: 'published', published_at: '2026-10-28T11:00:00Z' })
      }
      return response({ unread_count: 0 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<DevotionalsApp user={{ ...user, role: 'administrator' }} csrfToken="csrf-value" />)
    fireEvent.click(await screen.findByRole('button', { name: /Content awaiting review/ }))
    expect(await screen.findByRole('heading', { name: 'Content Moderation' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: /A Curator/ })).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: /A Curator/ }))
    expect(await screen.findByRole('heading', { name: 'A Quiet Beginning' }, { timeout: 3000 })).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: 'Approve & publish for mentees' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/devotionals/manage/submission-1/approve-and-publish/'),
      expect.objectContaining({ method: 'POST' }),
    ))
    const approvalCall = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/submission-1/approve-and-publish/') && init?.method === 'POST')
    expect(new Headers(approvalCall?.[1]?.headers).get('X-CSRFToken')).toBe('csrf-value')
    expect((await screen.findByRole('status')).textContent).toContain('is published. Mentees can read it on or after')
  })

  it('opens an approved devotional from the curator dashboard so its author can publish it', async () => {
    const approved = {
      ...devotional, status: 'approved', submitted_at: '2026-10-28T09:00:00Z', reviewed_at: '2026-10-28T10:00:00Z',
      reviewed_by: 'admin-id', review_note: '', published_at: null, archived_at: null,
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/devotionals/daily/')) return response({}, 404)
      if (url.includes('/devotionals/manage/approved-1/publish/') && init?.method === 'POST') return response({ ...approved, status: 'published', published_at: '2026-10-28T11:00:00Z' })
      if (url.endsWith('/devotionals/manage/approved-1/')) return response({ ...approved, id: 'approved-1' })
      if (url.includes('/devotionals/manage/')) return response({ count: 1, next: null, previous: null, results: [{ ...approved, id: 'approved-1' }] })
      return response({ unread_count: 0 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<DevotionalsApp user={{ ...user, role: 'curator' }} csrfToken="csrf-value" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    expect(await screen.findByRole('heading', { name: 'Edit devotional' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Publish devotional' }))
    expect((await screen.findByRole('status')).textContent).toContain('Status updated: Published.')
    const publishCall = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/approved-1/publish/') && init?.method === 'POST')
    expect(publishCall).toBeTruthy()
    expect(new Headers(publishCall?.[1]?.headers).get('X-CSRFToken')).toBe('csrf-value')
  })

  it('creates a structured draft from the curator studio without publishing it', async () => {
    const saved = { ...devotional, id: 'draft-1', title: 'Working title', status: 'draft', review_note: '', submitted_at: null, reviewed_at: null, reviewed_by: null, published_at: null, archived_at: null }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/devotionals/daily/')) return response({}, 404)
      if (url.endsWith('/devotionals/manage/') && init?.method === 'POST') return response({ ...saved, ...JSON.parse(String(init.body)) }, 201)
      if (url.includes('/devotionals/manage/')) return response({ count: 0, next: null, previous: null, results: [] })
      return response({ unread_count: 0 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<DevotionalsApp user={{ ...user, role: 'curator' }} csrfToken="csrf-value" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Curator Studio' }))
    fireEvent.click(await screen.findByRole('button', { name: 'New draft' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Working title' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Theme' }), { target: { value: 'Steady practice' } })
    fireEvent.change(screen.getByLabelText('Life sphere'), { target: { value: 'calling' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Scripture reference' }), { target: { value: 'Psalm 1:1' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Devotional reading' }), { target: { value: 'A creator-written reading.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Practical application' }), { target: { value: 'Choose one action.' } })
    expect(screen.getByRole('button', { name: 'Step 3: Reflection and application' }).getAttribute('aria-current')).toBe('step')
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect((await screen.findByRole('status')).textContent).toContain('Draft saved.')
    const createCall = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/devotionals/manage/') && init?.method === 'POST')
    const body = JSON.parse(String(createCall?.[1]?.body))
    expect(body.life_sphere).toBe('calling')
    expect(body.status).toBe('draft')
  })
})

describe('design shell', () => {
  const emptyPage = { count: 0, next: null, previous: null, results: [] }
  function sidebarLabels() {
    return Array.from(document.querySelectorAll('.dashboard-sidebar nav button')).map((item) => item.textContent)
  }

  it.each([
    ['mentee', ['Dashboard', 'Devotionals', 'Life Spheres', 'Prayer Vault', 'Mentorship', 'Resources']],
    ['mentor', ['Dashboard', 'My Mentees', 'Sessions', 'Prayer Vault', 'Devotionals', 'Resources']],
    ['curator', ['Dashboard', 'Curator Studio', 'Resources', 'Devotionals', 'Prayer Vault']],
    ['administrator', ['Dashboard', 'Users & Roles', 'Mentor Verification', 'Assignments', 'Content Moderation', 'Security & Audit', 'Member view']],
  ] as const)('shows only the %s destinations in the sidebar', (role, expected) => {
    vi.stubGlobal('fetch', vi.fn(async () => response(emptyPage)))
    render(<DevotionalsApp user={{ ...user, role }} csrfToken="csrf-value" />)
    expect(sidebarLabels()).toEqual(expected)
  })

  it('lists sub-pages under the open destination and keeps it highlighted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(emptyPage)))
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    expect(screen.queryByRole('button', { name: 'Library' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Resources' }))
    const library = await screen.findByRole('button', { name: 'Library' })
    expect(screen.getByRole('button', { name: 'Media Hub' }).getAttribute('aria-current')).toBe('page')
    fireEvent.click(library)
    expect(library.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('button', { name: 'Resources' }).getAttribute('data-open')).toBe('true')
  })

  it('folds the administrator member pages under Member view', () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(emptyPage)))
    render(<DevotionalsApp user={{ ...user, role: 'administrator' }} csrfToken="csrf-value" />)
    const toggle = screen.getByRole('button', { name: 'Member view' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(sidebarLabels()).toEqual(['Dashboard', 'Users & Roles', 'Mentor Verification', 'Assignments', 'Content Moderation', 'Security & Audit', 'Member view', 'Devotionals', 'Resources', 'Prayer Vault'])
  })

  it('asks a curator to schedule a devotional when none is published for today', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/devotionals/daily/') ? response({}, 404) : response(emptyPage)))
    render(<DevotionalsApp user={{ ...user, role: 'curator' }} csrfToken="csrf-value" />)
    expect(await screen.findByText('No devotional is published for today')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Schedule one' }))
    expect(await screen.findByRole('heading', { name: 'Create devotional draft' })).toBeTruthy()
  })

  it('offers a way back from Settings to the page you came from', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/profile/')
      ? response({ id: 'reader-id', email: 'reader@example.org', display_name: 'A Reader', role: 'mentee', date_joined: '2026-01-01T00:00:00Z', google_linked: false, has_password: true })
      : response(emptyPage)))
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    fireEvent.click(screen.getByRole('button', { name: 'Prayer Vault' }))
    fireEvent.click(screen.getByRole('button', { name: 'Account menu for A Reader' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Prayer Vault' }))
    expect(await screen.findByRole('heading', { name: 'Prayer Vault' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull()
  })

  it('signs out from the account menu', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(emptyPage)))
    const onSignOut = vi.fn()
    render(<DevotionalsApp user={user} csrfToken="csrf-value" onSignOut={onSignOut} />)
    expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Account menu for A Reader' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it('builds the mentee dashboard from growth overview, sessions and prayers', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/devotionals/daily/')) return response(devotional)
      if (url.includes('/growth/overview/')) return response({ by_sphere: [{ life_sphere: 'personal_spiritual', percent: 25 }, { life_sphere: 'physical_wellbeing', percent: 0 }] })
      if (url.includes('/prayers/')) return response({ ...emptyPage, count: 2 })
      return response(emptyPage)
    }))
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    expect(await screen.findByRole('img', { name: 'Spiritual Growth: 25%' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Physical Wellbeing: 0%' })).toBeTruthy()
    expect(await screen.findByText('2 active requests')).toBeTruthy()
    expect(screen.getByText('No session scheduled yet.')).toBeTruthy()
  })

  it('prompts a mentor without a directory profile to create one', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/mentor/profile/')
      ? response({ id: null, mentor_id: 'reader-id', display_name: 'A Reader', bio: '', focus_spheres: [], focus_sphere_labels: [], years_in_ministry: null, availability: [], accepting_requests: true, is_verified: false, verified_at: null })
      : response(emptyPage)))
    render(<DevotionalsApp user={{ ...user, role: 'mentor' }} csrfToken="csrf-value" />)
    expect(await screen.findByText('Help mentees find you')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Create profile' }))
    expect(await screen.findByRole('heading', { name: 'Directory profile' })).toBeTruthy()
  })

  it('shows measurable administrator figures instead of the fixed role count', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/admin/overview/')
      ? response({ members_by_role: { mentee: 3, mentor: 1, curator: 0, administrator: 1 }, accounts_by_status: { pending: 2, approved: 5, rejected: 0, disabled: 0 }, pending_approvals: 2, content_awaiting_review: 0, active_mentor_assignments: 1, recent_actions: [] })
      : response(emptyPage)))
    render(<DevotionalsApp user={{ ...user, role: 'administrator' }} csrfToken="csrf-value" />)
    expect(await screen.findByText('Pending approvals')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Security' })).toBeNull()
    expect(screen.queryByText('User roles')).toBeNull()
    expect(screen.getByRole('button', { name: /Pending approvals/ })).toBeTruthy()
    expect(screen.queryByText('Total users')).toBeNull()
  })

  it('shows encryption coverage and the development-key warning to administrators', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/admin/security/encryption/')) return response({ algorithm: 'AES-256-GCM', active_key_id: 'dev', key_ids: ['dev'], development_key: true, fields: [{ field: 'prayers.PrayerRequest.body', plaintext_rows: 0, active_key_rows: 3, older_key_rows: 0 }] })
      if (url.endsWith('/admin/overview/')) return response({ members_by_role: { mentee: 0, mentor: 0, curator: 0, administrator: 1 }, accounts_by_status: { approved: 1 }, pending_approvals: 0, content_awaiting_review: 0, active_mentor_assignments: 0, recent_actions: [] })
      return response(emptyPage)
    }))
    render(<DevotionalsApp user={{ ...user, role: 'administrator' }} csrfToken="csrf-value" />)
    expect(await screen.findByRole('heading', { name: 'Security' })).toBeTruthy()
    expect(screen.getByText('AES-256-GCM')).toBeTruthy()
    expect(screen.getByRole('note').textContent).toContain('development key')
  })

  it('opens Settings with a readable message after returning from Google', async () => {
    window.history.replaceState({}, '', '/?integration_error=account_mismatch')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/profile/')
      ? response({ id: 'reader-id', email: 'reader@example.org', display_name: 'A Reader', role: 'mentee', date_joined: '2026-01-01T00:00:00Z', google_linked: true, has_password: false })
      : response(emptyPage)))
    render(<DevotionalsApp user={user} csrfToken="csrf-value" />)
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('same Google account')
    expect(window.location.search).toBe('')
  })
})

