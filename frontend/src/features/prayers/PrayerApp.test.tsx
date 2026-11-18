import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PrayerApp } from './PrayerApp'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const prayer = { id: 'prayer-1', title: 'Wisdom for this week', body: 'Help me make a wise decision.', visibility: 'mentor_only', status: 'active', testimony: '', answered_at: null, created_at: '2026-10-28T09:00:00Z', support_count: 1, encouragements: [{ id: 'e1', author_name: 'Pastor James', text: 'Standing with you.', created_at: '2026-10-29T09:00:00Z' }] }

describe('prayer requests', () => {
  it('creates an owner request using the selected visibility and shows no fabricated entries', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/prayers/') && init?.method === 'POST') return response({ id: 'prayer-1', ...JSON.parse(String(init.body)), status: 'active', testimony: '', answered_at: null, created_at: '2026-10-28' }, 201)
      if (url.endsWith('/growth/mentee/mentor/')) return response(null)
      if (url.includes('/prayers/')) return response(page([]))
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<PrayerApp user={{ role: 'mentee' }} csrfToken="csrf" />)
    expect(await screen.findByText('No prayer requests match these filters.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New Prayer' }))
    // The form is a pop-up over the page, not a different page.
    expect(screen.getByRole('dialog', { name: 'New prayer request' })).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Wisdom for this week' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Prayer request' }), { target: { value: 'Help me make a wise decision.' } })
    expect((screen.getByRole('radio', { name: /Private/ }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Mentor only/ }))
    expect(screen.getByText(/not connected with a mentor yet/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save prayer' }))
    expect((await screen.findByRole('status')).textContent).toContain('Prayer request saved.')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Prayer Vault' })).toBeTruthy()
    const post = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/prayers/') && init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ title: 'Wisdom for this week', body: 'Help me make a wise decision.', visibility: 'mentor_only' })
  })

  it('shows privacy, prayer support and mentor encouragement on the owner card', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('/prayers/') ? response(page([prayer])) : response(null)))
    render(<PrayerApp user={{ role: 'mentee' }} csrfToken="csrf" />)
    expect(await screen.findByText('Wisdom for this week')).toBeTruthy()
    expect(screen.getByText('Mentor only')).toBeTruthy()
    expect(screen.getByText('1 praying with you')).toBeTruthy()
    expect(screen.getByText('Standing with you.')).toBeTruthy()
  })

  it('records an answered prayer with an optional praise report', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => String(input).includes('/prayers/') ? response(page([prayer])) : response(null))
    vi.stubGlobal('fetch', fetchMock)
    render(<PrayerApp user={{ role: 'mentee' }} csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mark answered' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'How did God answer?' }), { target: { value: 'A clear door opened.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark answered' }))
    expect((await screen.findByRole('status')).textContent).toContain('Marked as answered')
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/prayers/prayer-1/answer/'))
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ testimony: 'A clear door opened.' })
  })

  it('lets an assigned mentor pray with and confidentially encourage a mentee', async () => {
    const menteeRequest = { ...prayer, mentee_name: 'Daniel', has_prayed: false, support_count: 0, encouragements: [] }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/encouragements/')) return response({ id: 'e2', author_name: 'Pastor James', text: JSON.parse(String(init?.body)).text, created_at: '' }, 201)
      if (url.endsWith('/pray/')) return response({ support_count: 1, has_prayed: true })
      if (url.endsWith('/prayers/mentor/')) return response(page([menteeRequest]))
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<PrayerApp user={{ role: 'mentor' }} csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Mentee Requests' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Praying with you' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/prayers/mentor/prayer-1/pray/') && init?.method === 'POST')).toBe(true))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write encouragement' }), { target: { value: 'God is faithful.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send encouragement' }))
    expect((await screen.findByRole('status')).textContent).toContain('Only your mentee can read it')
    const post = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/prayers/mentor/prayer-1/encouragements/'))
    expect(new Headers(post?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('does not expose community sharing or mentor review to non-mentee and non-mentor roles', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(page([]))))
    render(<PrayerApp user={{ role: 'curator' }} csrfToken="csrf" />)
    expect(await screen.findByText('No prayer requests match these filters.')).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Community' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Mentee Requests' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New Prayer' }))
    expect(screen.queryByRole('radio', { name: /Community intercession/ })).toBeNull()
    expect(screen.queryByRole('radio', { name: /Mentor only/ })).toBeNull()
  })

  it('rechecks prayer access when opened from a notification link', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/prayers/shared-id/')) return response({}, 404)
      return response(page([]))
    }))
    render(<PrayerApp user={{ role: 'mentor' }} csrfToken="csrf" initialPrayer={{ id: 'shared-id', kind: 'prayer_mentor_shared' }} onInitialPrayerOpened={() => undefined} />)
    expect(await screen.findByText('This prayer request is no longer available to your account.')).toBeTruthy()
    expect(screen.queryByText('Sensitive prayer details')).toBeNull()
  })
})
