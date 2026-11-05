import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LibraryPage, type Resource } from './LibraryPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const resource: Resource = {
  id: 'r1', title: 'Discipleship Handbook', description: 'Foundations of following Jesus.', category: 'book', category_label: 'Book', life_sphere: '', tier: 'registered', tier_label: 'Registered Disciples',
  cohort_id: null, cohort_name: null, source: 'drive', url: 'https://drive.google.com/file/d/f/view', file_type: 'application/pdf', file_size: 2516582, author_name: 'Samuel', is_saved: false, can_manage: false, created_at: '2026-11-04T09:00:00Z',
}

describe('library', () => {
  it('lists resources with tier and file details, filters by category and saves', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/save/')) return response({ is_saved: true })
      return response(page([resource]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<LibraryPage role="mentee" csrfToken="csrf" />)
    expect(await screen.findByText('Discipleship Handbook')).toBeTruthy()
    expect(screen.getByText('Registered Disciples')).toBeTruthy()
    expect(screen.getByText(/PDF · 2.4 MB/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Add resource/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Books' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('category=book'))).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('status')).textContent).toContain('Saved to your library')
  })

  it('lets a member report a resource with a reason', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => String(input).endsWith('/flag/') ? response({ detail: 'ok' }, 201) : response(page([resource])))
    vi.stubGlobal('fetch', fetchMock)
    render(<LibraryPage role="mentee" csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Report' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'What is wrong with this resource?' }), { target: { value: 'Broken link' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect((await screen.findByRole('status')).textContent).toContain('An administrator will review it')
    const flag = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/flag/'))
    expect(JSON.parse(String(flag?.[1]?.body))).toEqual({ reason: 'Broken link' })
  })

  it('lets an author publish a web link with a chosen tier', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/library/resources/') && init?.method === 'POST') return response({ ...resource, id: 'r2' }, 201)
      if (url.endsWith('/library/cohorts/')) return response([])
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<LibraryPage role="curator" csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: /Add resource/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Romans overview' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('radio', { name: /Open Public/ }))
    expect(screen.queryByRole('radio', { name: /Enrolled Cohort/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByLabelText('Web address'), { target: { value: 'https://example.org/romans' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publish to Library' }))
    expect((await screen.findByRole('status')).textContent).toContain('Published to the Library')
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ title: 'Romans overview', tier: 'public', source: 'link', url: 'https://example.org/romans', cohort_id: null })
  })

  it('gives administrators a moderation queue', async () => {
    const flag = { id: 'flag-1', resource, reporter_name: 'Daniel', reason: 'Off-topic advertising', created_at: '2026-11-04T09:00:00Z' }
    let open = [flag]
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/resolve/')) { open = []; return response({ outcome: 'removed' }) }
      if (url.includes('/admin/library/flags/')) return response(page(open))
      if (url.endsWith('/library/cohorts/')) return response([])
      return response(page([]))
    }))
    render(<LibraryPage role="administrator" csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Moderation' }))
    expect(await screen.findByText('Off-topic advertising')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove resource' }))
    expect((await screen.findByRole('status')).textContent).toContain('was removed from the Library')
    expect(await screen.findByText('No open reports')).toBeTruthy()
  })

  it('lets a mentor create a cohort and enrol an assigned mentee', async () => {
    let cohorts = [{ id: 'c1', name: 'Kingdom Mindset', description: '', leader_name: 'Pastor James', members: [] as { id: string; display_name: string }[] }]
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/library/cohorts/c1/members/') && init?.method === 'POST') { cohorts = [{ ...cohorts[0], members: [{ id: 'm1', display_name: 'Daniel' }] }]; return response(cohorts[0], 201) }
      if (url.endsWith('/library/cohorts/')) return response(cohorts)
      if (url.endsWith('/growth/mentor/mentees/')) return response(page([{ mentee_id: 'm1', mentee_name: 'Daniel' }]))
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<LibraryPage role="mentor" csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Cohorts' }))
    fireEvent.change(await screen.findByLabelText('Member to add to Kingdom Mindset'), { target: { value: 'm1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('button', { name: 'Remove Daniel from Kingdom Mindset' })).toBeTruthy()
  })
})
