import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DevotionPage } from './DevotionPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(new Date())
const devotional = {
  id: 'daily-1', title: 'Walking in Wisdom', publication_date: today, scripture_reference: 'James 1:5', theme: 'Wisdom', life_sphere: 'personal_growth',
  estimated_reading_minutes: 5, scripture_text: 'If any of you lacks wisdom, let him ask.', memory_verse: 'Be strong and courageous.', memory_verse_reference: 'Joshua 1:9',
  body: 'Wisdom begins with asking.', reflection_questions: [], practical_application: 'Ask God for wisdom today.', elder_commentary: 'Wisdom grows in quiet obedience.',
  author_name: 'Pastor James', is_completed: false, is_saved: false,
}
const older = { ...devotional, id: 'old-1', title: 'An Older Reading', publication_date: '2020-01-06' }

function stub(extra: (url: string, init?: RequestInit) => unknown = () => undefined) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const custom = extra(url, init)
    if (custom !== undefined) return response(custom)
    if (url.endsWith('/devotionals/daily/')) return response(devotional)
    if (url.includes('/progress/')) return response({ ...page([]), stats: { totalCompletions: 4, currentStreakDays: 3, longestStreakDays: 5, lastCompletedDate: today } })
    if (url.endsWith('/reflection/')) return response({ reflection: null })
    if (url.endsWith('/save/')) return response({ is_saved: true })
    return response(page([]))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('devotion page', () => {
  it('shows today with the memory verse, elder commentary and streak', async () => {
    stub()
    render(<DevotionPage csrfToken="csrf" />)
    expect(await screen.findByRole('heading', { name: 'Walking in Wisdom' })).toBeTruthy()
    expect(screen.getByText('Be strong and courageous.')).toBeTruthy()
    expect(screen.getByText('Wisdom grows in quiet obedience.')).toBeTruthy()
    expect(await screen.findByText('3-day streak')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Today' }).getAttribute('aria-selected')).toBe('true')
  })

  it('saves the reading with the CSRF token and reflects the pressed state', async () => {
    const fetchMock = stub()
    render(<DevotionPage csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeTruthy()
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/devotionals/daily-1/save/'))
    expect(call?.[1]?.method).toBe('PUT')
    expect(new Headers(call?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('moves between tabs with the arrow keys and lists only this week', async () => {
    stub((url) => url.endsWith('/devotionals/') ? page([devotional, older]) : undefined)
    render(<DevotionPage csrfToken="csrf" />)
    fireEvent.keyDown(await screen.findByRole('tab', { name: 'Today' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'This Week' }).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('Walking in Wisdom')).toBeTruthy()
    expect(screen.queryByText('An Older Reading')).toBeNull()
  })

  it('opens a saved devotional and a reflection from their lists', async () => {
    stub((url) => {
      if (url.endsWith('/devotionals/saved/')) return page([older])
      if (url.endsWith('/reflections/')) return page([{ id: 'r1', devotional_id: 'old-1', devotional_title: 'An Older Reading', publication_date: older.publication_date, text: 'A private thought.', created_at: '', updated_at: '' }])
      if (url.endsWith('/devotionals/old-1/')) return older
      return undefined
    })
    render(<DevotionPage csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Saved' }))
    fireEvent.click(await screen.findByRole('button', { name: /An Older Reading/ }))
    expect(await screen.findByRole('heading', { name: 'An Older Reading' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'My Reflections' }))
    expect(await screen.findByText('A private thought.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /An Older Reading/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Back to Devotionals' })).toBeTruthy())
  })

  it('shows an empty state when nothing is saved', async () => {
    stub()
    render(<DevotionPage csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Saved' }))
    expect(await screen.findByText('No saved devotionals')).toBeTruthy()
  })
})
