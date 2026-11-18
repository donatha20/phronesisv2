import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ProfilePage, SettingsPage } from './ProfilePages'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const profile = { id: 'u1', email: 'daniel@example.org', display_name: 'Daniel Mwangi', role: 'mentee', date_joined: '2026-01-15T09:00:00Z', google_linked: true, has_password: true }
const journey = { member_since: profile.date_joined, devotions_last_30_days: 12, devotions_total: 40, current_streak_days: 12, longest_streak_days: 20, active_goals: 3, completed_goals: 2, milestones_completed: 9, sessions_completed: 7, prayers_active: 4, prayers_answered: 5 }

function stub(extra: (url: string, init?: RequestInit) => unknown = () => undefined) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const custom = extra(url, init)
    if (custom !== undefined) return response(custom)
    if (url.endsWith('/profile/journey/')) return response(journey)
    if (url.endsWith('/profile/')) return response(profile)
    return response({})
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('profile and settings', () => {
  it('shows the member’s own journey figures without navigation shortcuts', async () => {
    stub()
    render(<ProfilePage csrfToken="csrf" />)
    expect(await screen.findByRole('heading', { name: 'Daniel Mwangi' })).toBeTruthy()
    expect(screen.getByText(/Mentee · Member since/)).toBeTruthy()
    expect(await screen.findByText('Day streak')).toBeTruthy()
    expect(screen.getByText('Longest 20 days')).toBeTruthy()
    // The profile is for who you are; the sidebar and account menu are the ways to move around.
    expect(screen.queryByRole('button', { name: /Open Life Spheres|Settings|Mentorship|Sessions completed/ })).toBeNull()
  })

  it('edits the display name and tells the shell to refresh', async () => {
    const fetchMock = stub((url, init) => url.endsWith('/profile/') && init?.method === 'PATCH' ? { ...profile, display_name: JSON.parse(String(init.body)).display_name } : undefined)
    const onProfileChanged = vi.fn()
    render(<ProfilePage csrfToken="csrf" onProfileChanged={onProfileChanged} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Display name' }), { target: { value: 'Daniel M.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    expect(await screen.findByRole('heading', { name: 'Daniel M.' })).toBeTruthy()
    expect(onProfileChanged).toHaveBeenCalledOnce()
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(new Headers(patch?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('shows sign-in methods, sends a reset link, and says when Google is not configured', async () => {
    const fetchMock = stub()
    render(<SettingsPage csrfToken="csrf" onSignOut={vi.fn()} />)
    expect(await screen.findByText('Google account: linked')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Email me a password reset link' }))
    expect((await screen.findByRole('status')).textContent).toContain('daniel@example.org')
    const reset = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/password/reset/'))
    expect(JSON.parse(String(reset?.[1]?.body))).toEqual({ email: 'daniel@example.org' })
    expect(screen.getByText('Google connections are not set up on this server yet.')).toBeTruthy()
  })

  it('offers no password reset to a Google-only account', async () => {
    stub((url) => url.endsWith('/profile/') ? { ...profile, has_password: false } : undefined)
    render(<SettingsPage csrfToken="csrf" />)
    expect(await screen.findByText('Password: not set (you sign in with Google)')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Email me a password reset link' })).toBeNull()
  })

  it('connects Google services on demand and disconnects with the CSRF token', async () => {
    let connected = true
    const fetchMock = stub((url, init) => {
      if (url.endsWith('/integrations/google/disconnect/') && init?.method === 'POST') { connected = false; return { available: true, connected: false, google_email: null, services: [], connected_at: null } }
      if (url.endsWith('/integrations/google/')) return connected ? { available: true, connected: true, google_email: 'daniel@gmail.com', services: ['calendar'], connected_at: '2026-11-04T09:00:00Z' } : { available: true, connected: false, google_email: null, services: [], connected_at: null }
      return undefined
    })
    render(<SettingsPage csrfToken="csrf" />)
    expect(await screen.findByText(/Connected as daniel@gmail.com/)).toBeTruthy()
    expect(screen.getAllByText('Connected')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Connect Drive' }).getAttribute('href')).toMatch(/\/integrations\/google\/connect\/\?service=drive$/)
    expect(screen.queryByRole('link', { name: 'Connect Calendar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }))
    expect((await screen.findByRole('status')).textContent).toContain('disconnected')
    expect(screen.getByRole('link', { name: 'Connect Calendar' })).toBeTruthy()
    const post = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/integrations/google/disconnect/'))
    expect(new Headers(post?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('shows the outcome passed back from Google', async () => {
    stub()
    render(<SettingsPage csrfToken="csrf" initialNotice="Use the same Google account as your Phronesis sign-in email, then try again." />)
    expect((await screen.findByRole('status')).textContent).toContain('same Google account')
  })
})
