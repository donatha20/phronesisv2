import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SessionRoom } from './SessionRoom'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const base = {
  id: 's1', status: 'scheduled', start_at: new Date().toISOString(), duration_minutes: 60, meeting_link: 'https://meet.google.com/abc', scripture_focus: 'Psalm 23',
  room_scripture: 'The Lord is my shepherd.', room_started_at: null as string | null, room_ended_at: null as string | null, agenda: 'Pray together', my_shared_text: '',
  shared_notes: [{ author_name: 'Pastor James', shared_text: 'Rest in green pastures.', updated_at: '' }],
  action_items: [{ id: 'a1', description: 'Read Psalm 23 daily', growth_goal_id: null, growth_goal_title: null, follow_up_date: null, is_completed: false, completed_at: null, creator_name: 'Pastor James', created_at: '', updated_at: '' }],
}

describe('session room', () => {
  it('shows the shared passage, the other participant’s live notes and starts the timer', async () => {
    let state = { ...base }
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') { state = { ...state, room_started_at: new Date().toISOString() }; return response(state) }
      return response(state)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionRoom sessionId="s1" otherName="Pastor James" csrfToken="csrf" onExit={vi.fn()} />)
    expect(((await screen.findByLabelText('Passage we are reading')) as HTMLTextAreaElement).value).toBe('The Lord is my shepherd.')
    expect(screen.getByText('Rest in green pastures.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Join Meet' }).getAttribute('href')).toBe('https://meet.google.com/abc')
    fireEvent.click(screen.getByRole('button', { name: 'Start session' }))
    expect(await screen.findByRole('button', { name: 'End session' })).toBeTruthy()
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ timer: 'start' })
    expect(new Headers(patch?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('saves my shared notes shortly after typing without the refresh overwriting them', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => init?.method === 'PATCH'
      ? response({ ...base, my_shared_text: JSON.parse(String(init.body)).shared_text })
      : response(base))
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionRoom sessionId="s1" otherName="Pastor James" csrfToken="csrf" onExit={vi.fn()} />)
    const note = await screen.findByLabelText('My shared notes') as HTMLTextAreaElement
    fireEvent.change(note, { target: { value: 'I will trust Him this week.' } })
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true), { timeout: 3000 })
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ shared_text: 'I will trust Him this week.' })
    expect(note.value).toBe('I will trust Him this week.')
  })

  it('is read-only after the session has finished', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({ ...base, status: 'completed', room_started_at: new Date(Date.now() - 3000000).toISOString(), room_ended_at: new Date().toISOString(), my_shared_text: 'My summary' })))
    render(<SessionRoom sessionId="s1" otherName="Pastor James" csrfToken="csrf" onExit={vi.fn()} />)
    expect(await screen.findByText('My summary')).toBeTruthy()
    expect(screen.queryByLabelText('My shared notes')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start session' })).toBeNull()
    expect(screen.getByLabelText('Elapsed time').textContent).toBe('50:00')
  })
})
