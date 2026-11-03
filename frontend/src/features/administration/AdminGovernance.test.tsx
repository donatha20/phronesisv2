import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AdminGovernance } from './AdminGovernance'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const overview = {
  members_by_role: { mentee: 2, mentor: 1, curator: 0, administrator: 1 },
  accounts_by_status: { pending: 1, approved: 3, rejected: 0, disabled: 0 },
  pending_approvals: 1, content_awaiting_review: 2, active_mentor_assignments: 1, recent_actions: [],
}
const account = { id: 'pending-id', email: 'member@example.test', display_name: 'Member', role: 'mentee', account_status: 'pending', date_joined: '2026-10-01T00:00:00Z' }
function response(data: unknown, status = 200) { return { ok: status >= 200 && status < 300, status, json: async () => data } }

describe('administrator governance', () => {
  it('loads real overview and pending accounts and posts the selected role and decision', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/admin/overview/')) return response(overview)
      if (url.endsWith('/admin/accounts/?status=pending')) return response([account])
      if (url.endsWith('/admin/accounts/pending-id/decision/')) return response({ ...account, role: 'mentor', account_status: 'approved' })
      return response([])
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('confirm', vi.fn(() => true))
    render(<AdminGovernance csrfToken="csrf" />)
    expect(await screen.findByRole('heading', { name: 'Users & Roles' })).toBeTruthy()
    expect(await screen.findByText(/member@example\.test · Joined/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'mentor' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/decision/'), expect.objectContaining({ method: 'POST' })))
    const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/decision/') && init?.method === 'POST')
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ role: 'mentor', account_status: 'approved' })
    expect(new Headers(call?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('does not expose account controls when governance data cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({}, 403)))
    render(<AdminGovernance csrfToken="csrf" />)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })
})
