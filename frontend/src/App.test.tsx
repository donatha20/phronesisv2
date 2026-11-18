import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function jsonResponse(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}

function mockSession(session: Record<string, unknown>, profileResponse?: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/auth/csrf/')) return jsonResponse({ csrfToken: 'test-csrf-token' })
    if (url.endsWith('/auth/session/')) return jsonResponse(session)
    if (url.endsWith('/profile/') && init?.method === 'PATCH') return jsonResponse(profileResponse ?? {})
    if (url.endsWith('/auth/logout/')) return jsonResponse(null, 204)
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('authentication and onboarding screens', () => {
  async function continueFromOnboarding() {
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }, { timeout: 3000 }))
  }

  async function enterSignIn() {
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }, { timeout: 3000 }))
  }

  it('opens registration from the welcome screen’s Create an account', async () => {
    mockSession({ authenticated: false, accountStatus: null, googleSignInAvailable: false })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Create an account' }, { timeout: 3000 }))
    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Full name' })).toBeTruthy()
  })

  it('offers email registration when Google is not configured without inventing a signed-in user', async () => {
    mockSession({ authenticated: false, accountStatus: null, googleSignInAvailable: false })

    render(<App />)

    await continueFromOnboarding()
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Email address' })).toBeTruthy()
    expect(screen.getByLabelText('Remember me')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign Up' })).toBeTruthy()
    expect(screen.getByText('Google sign-in is not configured yet. Email sign-in is available.')).toBeTruthy()
    expect(screen.queryByText(/Welcome, [A-Z]/)).toBeNull()
  })

  it('registers a mentee with one form and keeps the success message on the auth page', async () => {
    const fetchMock = mockSession({ authenticated: false, accountStatus: null, googleSignInAvailable: false })
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return jsonResponse({ csrfToken: 'test-csrf-token' })
      if (url.endsWith('/auth/session/')) return jsonResponse({ authenticated: false, accountStatus: null, googleSignInAvailable: false })
      if (url.endsWith('/auth/register/')) return jsonResponse({ detail: 'Account created.' }, 201)
      return jsonResponse({}, 404)
    })
    render(<App />)
    await continueFromOnboarding()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign Up' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Full name' }), { target: { value: 'A Mentee' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'mentee@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'A long secure passphrase 2026!' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'A long secure passphrase 2026!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }))
    expect((await screen.findByRole('status')).textContent).toContain('Your account has been created. Sign in to continue.')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/auth/register/',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ email: 'mentee@example.test', display_name: 'A Mentee', password: 'A long secure passphrase 2026!', confirmation: 'A long secure passphrase 2026!' }) }),
    ))
  })

  it('shows the pending approval state returned by the backend', async () => {
    mockSession({
      authenticated: true,
      accountStatus: 'pending',
      googleSignInAvailable: true,
      user: { id: 'uuid', email: 'member@example.org', display_name: 'A Member', role: 'mentee', account_status: 'pending' },
    })

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Your account is awaiting approval' })).toBeTruthy()
    expect(screen.getByText(/administrator must review this account/)).toBeTruthy()
  })

  it.each(['rejected', 'disabled'])('shows a limited access message for %s accounts', async (accountStatus) => {
    mockSession({ authenticated: false, accountStatus, googleSignInAvailable: true })

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Account access is unavailable' })).toBeTruthy()
    expect(screen.getByText(/contact your platform administrator/)).toBeTruthy()
  })

  it('offers the configured Google backend flow without embedding a client secret', async () => {
    mockSession({ authenticated: false, accountStatus: null, googleSignInAvailable: true })

    render(<App />)

    await enterSignIn()
    const button = await screen.findByRole('link', { name: 'Continue with Google' })
    expect(button.getAttribute('href')).toBe('http://localhost:8000/api/v1/auth/google/start/')
    expect(document.body.textContent).not.toContain('server-only-secret')
  })

  it('keeps callback failures generic and removes OAuth query parameters from the page URL', async () => {
    window.history.replaceState({}, document.title, '/?auth_error=sign_in_failed&code=never-display-this')
    mockSession({ authenticated: false, accountStatus: null, googleSignInAvailable: true })

    render(<App />)

    expect((await screen.findByRole('alert')).textContent).toContain('We could not complete sign-in. Please try again or contact your platform administrator.')
    expect(window.location.search).toBe('')
    expect(document.body.textContent).not.toContain('never-display-this')
  })

  it('lets an approved user complete only their editable profile field', async () => {
    const session = {
      authenticated: true,
      accountStatus: 'approved',
      googleSignInAvailable: true,
      user: { id: 'uuid', email: 'member@example.org', display_name: '', role: 'mentee', account_status: 'approved' },
    }
    const fetchMock = mockSession(session, {
      id: 'uuid', email: 'member@example.org', display_name: 'A Member', role: 'mentee', account_status: 'approved',
    })

    render(<App />)

    const field = await screen.findByRole('textbox', { name: 'Display name' })
    fireEvent.change(field, { target: { value: 'A Member' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(await screen.findByRole('heading', { name: 'Your 5 Life Spheres Progress' })).toBeTruthy()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/profile/',
      expect.objectContaining({ method: 'PATCH' }),
    ))
    const profileCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/profile/'))
    expect(new Headers(profileCall?.[1]?.headers).get('X-CSRFToken')).toBe('test-csrf-token')
  })
})

describe('production readiness', () => {
  it('shows the server message when sign-in attempts are rate limited', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return jsonResponse({ csrfToken: 'test-csrf-token' })
      if (url.endsWith('/auth/session/')) return jsonResponse({ authenticated: false, accountStatus: null, googleSignInAvailable: false })
      if (url.endsWith('/auth/login/')) return jsonResponse({ detail: 'Too many attempts. Please wait a few minutes and try again.' }, 429)
      return jsonResponse({}, 404)
    }))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }, { timeout: 3000 }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Email address' }), { target: { value: 'person@example.org' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'not the password' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign In' }).at(-1)!)
    expect((await screen.findByRole('alert')).textContent).toContain('Too many attempts')
  })

  it('offers keyboard users a skip link to the main content', async () => {
    mockSession({ authenticated: true, accountStatus: 'approved', googleSignInAvailable: true, user: { id: 'u', email: 'm@example.org', display_name: 'Member', role: 'mentee', account_status: 'approved' } })
    render(<App />)
    const skip = await screen.findByRole('link', { name: 'Skip to main content' })
    expect(skip.getAttribute('href')).toBe('#main-content')
    expect(document.getElementById('main-content')).toBeTruthy()
  })
})
