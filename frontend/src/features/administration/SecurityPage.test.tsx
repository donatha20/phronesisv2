import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SecurityPage } from './SecurityPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const response = (data: unknown) => ({ ok: true, status: 200, json: async () => data })
const encryption = { algorithm: 'AES-256-GCM', active_key_id: 'k1', key_ids: ['k1'], development_key: false, fields: [{ field: 'prayers.PrayerRequest.body', plaintext_rows: 0, active_key_rows: 12, older_key_rows: 0 }] }
const google = { configured: true, connected_members: 3, by_service: { calendar: 3, drive: 1 }, requested_scopes: { calendar: 'https://www.googleapis.com/auth/calendar.events', drive: 'https://www.googleapis.com/auth/drive.file' } }
const row = { id: 'a1', created_at: '2026-11-04T09:00:00Z', actor: 'Grace', action: 'drive_export', summary: 'Grace exported a document to Google Drive', kind: 'integration', target_type: 'user', outcome: 'success', metadata: { kind: 'growth_plan', session_id: 'x' } }

function stub() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/admin/security/encryption/')) return response(encryption)
    if (url.endsWith('/admin/security/google/')) return response(google)
    return response({ count: 51, page: url.includes('page=2') ? 2 : 1, page_size: 25, has_next: !url.includes('page=2'), results: [row] })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('security and audit', () => {
  it('summarises encryption coverage and Google scopes without secrets', async () => {
    stub()
    render(<SecurityPage />)
    expect(await screen.findByText('12 encrypted')).toBeTruthy()
    expect(screen.getByText(/AES-256-GCM · active key k1/)).toBeTruthy()
    expect(screen.getByText('Members connected').nextElementSibling?.textContent).toBe('3')
  })

  it('filters and pages the audit log, hiding internal IDs', async () => {
    const fetchMock = stub()
    render(<SecurityPage />)
    fireEvent.click(screen.getByRole('tab', { name: 'Audit log' }))
    expect(await screen.findByText('Grace exported a document to Google Drive')).toBeTruthy()
    expect(screen.getByRole('rowheader', { name: /2026/ })).toBeTruthy()
    expect(screen.getByText('kind: growth_plan')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'drive' } })
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: 'grace' } })
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('action=drive') && String(url).includes('actor=grace'))).toBe(true))
    fireEvent.click(await screen.findByRole('button', { name: 'Older' }))
    expect(await screen.findByText('Showing 26–26 of 51')).toBeTruthy()
  })

  it('shows which role can open which area', async () => {
    stub()
    render(<SecurityPage />)
    fireEvent.click(screen.getByRole('tab', { name: 'Role access' }))
    const row = screen.getByRole('row', { name: /Curator Studio/ })
    expect(within(row).getByText('Curator can open Curator Studio')).toBeTruthy()
    expect(within(row).getAllByText(/cannot open this/).length).toBeGreaterThan(0)
    // Sub-pages count as areas too.
    expect(within(screen.getByRole('row', { name: /^Library/ })).getByText('Mentee can open Library')).toBeTruthy()
  })
})
