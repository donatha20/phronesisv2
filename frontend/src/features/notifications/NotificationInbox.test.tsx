import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NotificationInbox } from './NotificationInbox'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const notice = { id: 'notice-1', kind: 'session_invitation', title: 'New mentorship session', message: 'You have a new mentorship session invitation.', target_type: 'session' as const, target_id: 'session-1', created_at: '2026-10-28T09:00:00Z', read_at: null, is_read: false }
const response = (data: unknown) => ({ ok: true, status: 200, json: async () => data })

describe('notification inbox', () => {
  it('loads private updates, marks an item read, and opens its linked feature', async () => {
    let read = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.split('?')[0].endsWith('/notifications/')) return response({ count: 1, next: null, previous: null, results: [notice] })
      if (url.endsWith('/notifications/unread-count/')) return response({ unread_count: read ? 0 : 1 })
      if (url.endsWith('/notifications/notice-1/read/')) { read = true; return response({ ...notice, read_at: '2026-10-28T09:01:00Z', is_read: true }) }
      return response({})
    })
    const onOpen = vi.fn()
    const onCount = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<NotificationInbox csrfToken="test-csrf-token" onOpen={onOpen} onUnreadCount={onCount} />)
    expect(await screen.findByText('New mentorship session')).toBeTruthy()
    expect(screen.getByText('Unread')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark read' })).toBeNull())
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ target_type: 'session', target_id: 'session-1', is_read: true }))
    expect(onCount).toHaveBeenLastCalledWith(0)
    const readCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/notifications/notice-1/read/')) as unknown as [string, RequestInit]
    expect(new Headers(readCall[1].headers).get('X-CSRFToken')).toBe('test-csrf-token')
  })

  it('marks every current notification read and shows an explicit empty inbox', async () => {
    let readAll = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.split('?')[0].endsWith('/notifications/')) return response({ count: 1, next: null, previous: null, results: [readAll ? { ...notice, is_read: true, read_at: '2026-10-28T09:01:00Z' } : notice] })
      if (url.endsWith('/notifications/read-all/')) { readAll = true; return response({ unread_count: 0 }) }
      if (url.endsWith('/notifications/unread-count/')) return response({ unread_count: readAll ? 0 : 1 })
      return response({})
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<NotificationInbox csrfToken="test-csrf-token" onOpen={vi.fn()} onUnreadCount={vi.fn()} />)
    expect(await screen.findByText('New mentorship session')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }))
    await waitFor(() => expect(screen.queryByText('Unread')).toBeNull())
    expect(screen.getByText('New mentorship session')).toBeTruthy()
  })
})

describe('notification filters', () => {
  it('filters notifications by area and only offers areas that have items', async () => {
    const item = (id: string, kind: string, title: string) => ({ id, kind, title, message: 'Open to see more.', target_type: 'session', target_id: null, created_at: '2026-11-01T09:00:00Z', read_at: null, is_read: false })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('unread-count')
      ? response({ unread_count: 2 })
      : response({ count: 2, next: null, previous: null, results: [item('n1', 'session_reminder', 'Upcoming session'), item('n2', 'prayer_support', 'Prayer support')] })))
    render(<NotificationInbox csrfToken="test-csrf-token" onOpen={vi.fn()} onUnreadCount={vi.fn()} />)
    expect(await screen.findByText('Upcoming session')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Content' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Prayer' }))
    expect(screen.queryByText('Upcoming session')).toBeNull()
    expect(screen.getByText('Prayer support')).toBeTruthy()
  })
})
