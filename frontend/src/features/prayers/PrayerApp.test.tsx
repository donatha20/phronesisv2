import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PrayerApp } from './PrayerApp'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })

describe('prayer requests', () => {
  it('creates an owner request using the selected visibility and shows no fabricated entries', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/prayers/') && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body))
        return response({ id: 'prayer-1', ...payload, status: 'active', testimony: '', answered_at: null, created_at: '2026-10-28' }, 201)
      }
      if (String(input).endsWith('/prayers/')) return response(page([]))
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<PrayerApp user={{ role: 'mentee' }} csrfToken="csrf" />)
    expect(await screen.findByText('No prayer requests match these filters.')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Wisdom for this week' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Prayer request' }), { target: { value: 'Help me make a wise decision.' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Who can see this?' }), { target: { value: 'mentor_only' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save prayer' }))
    expect((await screen.findByRole('status')).textContent).toContain('Prayer request saved.')
    const post = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/prayers/') && init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ title: 'Wisdom for this week', body: 'Help me make a wise decision.', visibility: 'mentor_only' })
  })

  it('does not expose community sharing or mentor review to non-mentee and non-mentor roles', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(page([]))))
    render(<PrayerApp user={{ role: 'curator' }} csrfToken="csrf" />)
    expect(await screen.findByText('No prayer requests match these filters.')).toBeTruthy()
    expect(screen.queryByRole('option', { name: 'Community intercession' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Community' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mentee requests' })).toBeNull()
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
