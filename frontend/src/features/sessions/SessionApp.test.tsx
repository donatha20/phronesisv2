import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SessionApp } from './SessionApp'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const mentee = { id: 'mentee-1', role: 'mentee' as const }
const participant = { id: 'mentor-1', display_name: 'Mentor One', role: 'mentor' as const }
const session = { id: 'session-1', start_at: '2027-01-20T09:00:00+03:00', duration_minutes: 60, format: 'online' as const, location: '', meeting_link: '', status: 'scheduled' as const, other_participant_id: participant.id, other_participant_name: participant.display_name, mentor_id: participant.id, mentor_name: participant.display_name, mentee_id: mentee.id, mentee_name: 'Mentee One', agenda: '', shared_notes: [{ id: 'note-1', author_id: participant.id, author_name: participant.display_name, shared_text: 'Shared by mentor', updated_at: '' }], my_private_note: 'Private journal', proposed_start_at: null, proposed_duration_minutes: null, proposed_format: '', proposed_location: '', proposed_meeting_link: '', proposed_by_id: null, completed_at: null }

describe('mentorship sessions', () => {
  it('loads assigned participants and schedules a session without fabricated meetings', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    let booked = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input); calls.push({ url, init })
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.endsWith('/sessions/?range=upcoming')) return response(page(booked ? [session] : []))
      if (url.endsWith('/sessions/') && init?.method === 'POST') { booked = true; return response(session, 201) }
      if (url.endsWith('/sessions/session-1/')) return response(session)
      if (url.endsWith('/sessions/session-1/notes/')) return response({ private_text: 'Private journal', my_shared_text: 'Shared follow-up', shared_notes: [{ id: 'note-1', author_id: 'mentor-1', author_name: 'Mentor One', shared_text: 'Shared by mentor', updated_at: '' }] })
      if (url.endsWith('/sessions/session-1/action-items/')) return response([])
      if (url.endsWith('/growth/goals/')) return response(page([]))
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionApp user={mentee} csrfToken="csrf" />)
    expect(await screen.findByText('No upcoming sessions are scheduled.')).toBeTruthy()
    // The form opens over the page; booking closes it and leaves the member on the list.
    expect(screen.queryByLabelText('Date and time (East Africa Time)')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    expect(screen.getByRole('dialog', { name: 'Schedule a session' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Date and time (East Africa Time)'), { target: { value: '2027-01-20T12:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Schedule session' }))
    expect((await screen.findByRole('status')).textContent).toContain('Session scheduled.')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'View Details' }))
    expect(await screen.findByRole('heading', { name: 'Session with Mentor One' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Agenda' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }))
    expect((await screen.findByLabelText('My private notes') as HTMLTextAreaElement).value).toBe('Private journal')
    expect(screen.getByText('Shared by mentor')).toBeTruthy()
    await waitFor(() => expect(calls.some(({ url, init }) => url.endsWith('/sessions/') && init?.method === 'POST')).toBe(true))
    const payload = JSON.parse(String(calls.find(({ url, init }) => url.endsWith('/sessions/') && init?.method === 'POST')?.init?.body))
    expect(payload).toMatchObject({ other_participant_id: 'mentor-1', start_at: '2027-01-20T12:00', format: 'online' })
  })

  it('does not invent sessions or allow scheduling without an active assignment', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/sessions/participants/') ? response({ results: [] }) : response(page([])))
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionApp user={mentee} csrfToken="csrf" />)
    expect(await screen.findByText('Session scheduling becomes available once you are connected with a mentor. Mentees can find one under Mentorship.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Schedule session' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Past' }))
    expect(await screen.findByText('Completed or cancelled sessions will appear here.')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/sessions/?range=past'))).toBe(true)
  })

  it('rechecks session permissions when opened from a notification link', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.endsWith('/sessions/?range=upcoming')) return response(page([session]))
      if (url.endsWith('/sessions/session-1/')) return response(session)
      if (url.endsWith('/sessions/session-1/notes/')) return response({ private_text: '', my_shared_text: '', shared_notes: [] })
      if (url.endsWith('/sessions/session-1/action-items/')) return response([])
      if (url.endsWith('/growth/goals/')) return response(page([]))
      return response({}, 404)
    })
    const onInitialOpened = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionApp user={mentee} csrfToken="csrf" initialSessionId="session-1" onInitialSessionOpened={onInitialOpened} />)
    expect(await screen.findByRole('heading', { name: 'Session with Mentor One' })).toBeTruthy()
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/sessions/session-1/'))).toBe(true)
    expect(onInitialOpened).toHaveBeenCalledOnce()
  })

  it('does not expose a notification target after assignment access has been revoked', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [] })
      if (url.endsWith('/sessions/?range=upcoming')) return response(page([]))
      if (url.endsWith('/sessions/session-1/')) return { ok: false, status: 404, json: async () => ({}) }
      return response({})
    }))
    render(<SessionApp user={mentee} csrfToken="csrf" initialSessionId="session-1" onInitialSessionOpened={() => undefined} />)
    expect(await screen.findByText('This session is no longer available to your account.')).toBeTruthy()
  })
})

describe('session detail layout', () => {
  it('keeps one main action and moves reschedule and cancel into the menu', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.endsWith('/sessions/session-1/')) return response(session)
      if (url.endsWith('/notes/')) return response({ private_text: '', my_shared_text: '', shared_notes: [] })
      if (url.endsWith('/action-items/')) return response([])
      return response(page([]))
    }))
    render(<SessionApp user={mentee} csrfToken="csrf" initialSessionId="session-1" onInitialSessionOpened={() => undefined} />)
    expect(await screen.findByRole('heading', { name: 'Session with Mentor One' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open session room' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Cancel session' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Request a different time' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More session actions' }))
    expect(screen.getByRole('menuitem', { name: 'Cancel session' })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Request reschedule' }))
    expect(screen.getByRole('heading', { name: 'Request a different time' })).toBeTruthy()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens Settings from the Calendar hint', async () => {
    const onOpenSettings = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.includes('range=upcoming')) return response(page([{ ...session, start_at: new Date(Date.now() + 86400000).toISOString(), calendar_sync: 'not_connected' }]))
      return response(page([]))
    }))
    render(<SessionApp user={mentee} csrfToken="csrf" onOpenSettings={onOpenSettings} />)
    fireEvent.click(await screen.findByRole('button', { name: 'connect Calendar in Settings' }))
    expect(onOpenSettings).toHaveBeenCalledOnce()
  })
})

describe('booking with mentor availability', () => {
  it('fills the time from a mentor slot and sends the scripture focus', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.endsWith('/mentee/mentor-availability/')) return response({ mentor_id: participant.id, display_name: participant.display_name, availability: [{ weekday: 2, start_time: '16:00:00', end_time: '18:00:00' }] })
      if (url.endsWith('/sessions/') && init?.method === 'POST') return response({ ...session, scripture_focus: 'Colossians 3:23' }, 201)
      if (url.includes('/sessions/')) return response(url.includes('range=') ? page([]) : session)
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionApp user={mentee} csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: 'New session' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Wed 16:00–18:00' }))
    const start = (screen.getByLabelText('Date and time (East Africa Time)') as HTMLInputElement).value
    expect(start).toMatch(/T16:00$/)
    expect(new Date(`${start}:00+03:00`).getUTCDay()).toBe(3)
    fireEvent.change(screen.getByRole('textbox', { name: 'Scripture focus (optional)' }), { target: { value: 'Colossians 3:23' } })
    fireEvent.click(screen.getByRole('button', { name: 'Schedule session' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ start_at: start, scripture_focus: 'Colossians 3:23', other_participant_id: participant.id })
  })
})

describe('session list', () => {
  it('offers Join Session only for an upcoming http(s) link and lists reschedule requests', async () => {
    const soon = new Date(Date.now() + 86400000).toISOString()
    const online = { ...session, id: 'join-1', start_at: soon, meeting_link: 'https://meet.example.test/abc', scripture_focus: 'Psalm 23' }
    const unsafe = { ...session, id: 'join-2', start_at: soon, meeting_link: 'javascript:alert(1)' }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.includes('status=reschedule_pending')) return response(page([{ ...online, id: 'pending-1', status: 'reschedule_pending' }]))
      if (url.includes('range=upcoming')) return response(page([online, unsafe]))
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionApp user={mentee} csrfToken="csrf" />)
    const joins = await screen.findAllByRole('link', { name: 'Join Session' })
    expect(joins.map((link) => link.getAttribute('href'))).toEqual(['https://meet.example.test/abc'])
    expect(screen.getByText('Focus: Psalm 23')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Schedule session' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Requests' }))
    expect(await screen.findByText('Reschedule pending')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/sessions/?status=reschedule_pending'))).toBe(true)
  })
})

describe('google calendar and instant meet', () => {
  const soon = () => new Date(Date.now() + 86400000).toISOString()

  it('shows calendar status on session cards', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.includes('range=upcoming')) return response(page([{ ...session, id: 'a', start_at: soon(), calendar_sync: 'synced' }, { ...session, id: 'b', start_at: soon(), calendar_sync: 'not_connected' }]))
      return response(page([]))
    }))
    render(<SessionApp user={mentee} csrfToken="csrf" />)
    expect(await screen.findByText('On Google Calendar')).toBeTruthy()
    expect(screen.getByText(/connect Calendar in Settings/)).toBeTruthy()
  })

  it('starts an instant Meet from a dialog and shows it, with its Join link, on the list', async () => {
    const instant = { ...session, id: 'instant-1', start_at: new Date().toISOString(), duration_minutes: 30, meeting_link: 'https://meet.google.com/now-now-now', calendar_sync: 'synced' }
    let started = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.endsWith('/sessions/instant-meet/') && init?.method === 'POST') { started = true; return response(instant, 201) }
      if (url.includes('range=upcoming')) return response(page(started ? [instant] : []))
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionApp user={{ id: 'mentor-1', role: 'mentor' }} csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Instant Meet' }))
    expect(screen.getByRole('dialog', { name: 'Start an instant Meet' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Start Meet now' }))
    expect((await screen.findByRole('status')).textContent).toContain('Meet room is ready')
    expect((await screen.findByRole('link', { name: 'Join Session' })).getAttribute('href')).toBe('https://meet.google.com/now-now-now')
    expect(screen.queryByRole('dialog')).toBeNull()
    const post = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/sessions/instant-meet/'))
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ other_participant_id: participant.id })
  })

  it('explains when Calendar must be connected first', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/sessions/participants/')) return response({ results: [participant] })
      if (url.endsWith('/sessions/instant-meet/')) return response({ detail: 'Connect Google Calendar in Settings to start an instant Meet.' }, 409)
      return response(page([]))
    }))
    render(<SessionApp user={{ id: 'mentor-1', role: 'mentor' }} csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Instant Meet' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start Meet now' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Connect Google Calendar in Settings')
  })
})
