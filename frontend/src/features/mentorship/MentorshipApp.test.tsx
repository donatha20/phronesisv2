import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AdminMentorVerification, MenteeMentorship, MentorMentorship } from './MentorshipApp'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const profile = {
  id: 'profile-1', mentor_id: 'mentor-1', display_name: 'Pastor James', bio: 'Teacher and elder.',
  focus_spheres: ['academia_career'], focus_sphere_labels: ['Academia, Career & Calling'], years_in_ministry: 12,
  availability: [{ weekday: 1, start_time: '16:00:00', end_time: '18:00:00' }],
}
const pendingRequest = { id: 'request-1', mentee_id: 'mentee-1', mentee_name: 'Daniel', mentor_id: 'mentor-1', mentor_name: 'Pastor James', message: 'Please guide me.', status: 'pending', created_at: '2026-11-03T10:00:00Z', expires_at: '2026-11-10T10:00:00Z', decided_at: null }

describe('mentee mentorship', () => {
  it('browses verified mentors by sphere and sends a request', async () => {
    let sent = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/growth/mentee/mentor/')) return response(null)
      if (url.endsWith('/mentorship-requests/') && init?.method === 'POST') { sent = true; return response(pendingRequest, 201) }
      if (url.endsWith('/mentorship-requests/')) return response(page(sent ? [pendingRequest] : []))
      if (url.includes('/mentors/')) return response(page(url.includes('sphere=finances') ? [] : [profile]))
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<MenteeMentorship csrfToken="csrf" onNavigate={vi.fn()} />)
    // The directory loads after the mentor and request checks; allow for a busy test machine.
    expect(await screen.findByRole('heading', { name: 'Pastor James' }, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('Usually available: Tue 16:00–18:00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Finances & Biblical Stewardship' }))
    expect(await screen.findByText('No mentors in this sphere yet')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'All spheres' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Request mentorship' }))
    expect(screen.getByRole('dialog', { name: /Request mentorship from/ })).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Message to Pastor James' }), { target: { value: 'Please guide me.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('heading', { name: 'Request sent' })).toBeTruthy()
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ mentor_id: 'mentor-1', message: 'Please guide me.' })
    expect(new Headers(post?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
    expect(screen.getByRole('button', { name: 'Withdraw request' })).toBeTruthy()
  })

  it('shows the connected mentor instead of the directory', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/growth/mentee/mentor/')
      ? response({ id: 'assignment-1', mentor_id: 'mentor-1', mentor_name: 'Pastor James' })
      : response(page([]))))
    const onNavigate = vi.fn()
    render(<MenteeMentorship csrfToken="csrf" onNavigate={onNavigate} />)
    expect(await screen.findByRole('heading', { name: 'Your mentor' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Find a mentor' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Book a session' }))
    expect(onNavigate).toHaveBeenCalledWith('sessions')
  })
})

describe('mentor mentorship', () => {
  it('accepts a pending request and saves the directory profile', async () => {
    let answered = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/accept/')) { answered = true; return response({ ...pendingRequest, status: 'accepted' }) }
      if (url.endsWith('/mentorship-requests/')) return response(page(answered ? [] : [pendingRequest]))
      if (url.endsWith('/mentor/profile/') && init?.method === 'PUT') return response({ ...profile, ...JSON.parse(String(init.body)), focus_sphere_labels: [], accepting_requests: true, is_verified: false, verified_at: null })
      if (url.endsWith('/mentor/profile/')) return response({ ...profile, id: null, bio: '', focus_spheres: [], focus_sphere_labels: [], years_in_ministry: null, availability: [], accepting_requests: true, is_verified: false, verified_at: null })
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<MentorMentorship csrfToken="csrf" />)
    expect(await screen.findByText('Please guide me.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect((await screen.findByRole('status')).textContent).toContain("You are now Daniel's mentor")
    expect(await screen.findByText('No pending requests')).toBeTruthy()

    fireEvent.change(screen.getByRole('textbox', { name: 'About you' }), { target: { value: 'Elder for students.' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Academia, Career & Calling' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add available time' }))
    fireEvent.change(screen.getByLabelText('Day for available time 1'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true))
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ bio: 'Elder for students.', focus_spheres: ['academia_career'], years_in_ministry: null, accepting_requests: true, availability: [{ weekday: 3, start_time: '16:00', end_time: '17:00' }] })
    expect((await screen.findByRole('status')).textContent).toContain('An administrator will verify it')
  })
})

describe('administrator mentor verification', () => {
  it('lists profiles awaiting verification and verifies one', async () => {
    const admin = { ...profile, email: 'james@example.org', has_profile: false, accepting_requests: true, is_verified: false, verified_at: null }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => String(input).endsWith('/verify/')
      ? response({ ...admin, is_verified: JSON.parse(String(init?.body)).verified })
      : response(page([admin])))
    vi.stubGlobal('fetch', fetchMock)
    render(<AdminMentorVerification csrfToken="csrf" />)
    expect(await screen.findByText('james@example.org')).toBeTruthy()
    expect(screen.getByText(/No directory profile yet/)).toBeTruthy()
    expect(String(fetchMock.mock.calls[0][0])).toContain('/admin/mentor-profiles/?verified=false')
    fireEvent.click(screen.getByRole('button', { name: 'Verify mentor' }))
    expect((await screen.findByRole('status')).textContent).toContain('Pastor James is verified')
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/admin/mentor-profiles/mentor-1/verify/'))).toBe(true)
  })
})

describe('mentor availability editing', () => {
  const ownProfile = { ...profile, availability: [], accepting_requests: true, is_verified: true, verified_at: null }
  function setup() {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/mentorship-requests/')) return response(page([]))
      if (init?.method === 'PUT') return response({ ...ownProfile, ...JSON.parse(String(init.body)) })
      return response(ownProfile)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<MentorMentorship csrfToken="csrf" />)
    return fetchMock
  }

  it('moves the end time forward when the start passes it', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Add available time' }))
    fireEvent.change(screen.getByLabelText('Start of available time 1'), { target: { value: '18:30' } })
    expect((screen.getByLabelText('End of available time 1') as HTMLInputElement).value).toBe('19:30')
  })

  it('names the day and does not send when an end time is before its start', async () => {
    const fetchMock = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Add available time' }))
    fireEvent.change(screen.getByLabelText('Day for available time 1'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('End of available time 1'), { target: { value: '15:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Tuesday: the end time must be after the start time.')
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })
})
