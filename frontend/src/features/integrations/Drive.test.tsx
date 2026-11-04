import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DriveFiles, ExportToDriveButton } from './Drive'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const file = { id: 'f1', name: 'Romans notes.pdf', mime_type: 'application/pdf', modified_time: '2026-11-04T09:00:00Z', size: 2048, web_view_link: 'https://drive.google.com/file/d/f1' }

describe('drive', () => {
  it('exports a document and links to it', async () => {
    const fetchMock = vi.fn(async () => response({ id: 'doc', name: 'Growth plan', web_view_link: 'https://docs.google.com/document/d/doc' }, 201))
    vi.stubGlobal('fetch', fetchMock)
    render(<ExportToDriveButton path="/integrations/google/drive/export/growth-plan/" csrfToken="csrf" />)
    fireEvent.click(screen.getByRole('button', { name: /Export to Drive/ }))
    expect((await screen.findByRole('link', { name: 'Open in Google Drive' })).getAttribute('href')).toBe('https://docs.google.com/document/d/doc')
    expect(new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get('X-CSRFToken')).toBe('csrf')
  })

  it('explains when Drive is not connected', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({ detail: 'Connect Google Drive in Settings first.', code: 'drive_not_connected' }, 409)))
    render(<ExportToDriveButton path="/x/" csrfToken="csrf" />)
    fireEvent.click(screen.getByRole('button', { name: /Export to Drive/ }))
    expect((await screen.findByRole('alert')).textContent).toContain('Connect Google Drive in Settings')
  })

  it('lists, uploads and deletes files only after confirmation', async () => {
    let listed = [file]
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') { listed = []; return { ok: true, status: 204, json: async () => undefined } }
      if (init?.method === 'POST') return response({ id: 'f2', name: 'new.pdf', web_view_link: '' }, 201)
      return response({ files: listed })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<DriveFiles csrfToken="csrf" />)
    expect(await screen.findByText('Romans notes.pdf')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Upload study notes'), { target: { files: [new File(['%PDF'], 'new.pdf', { type: 'application/pdf' })] } })
    expect((await screen.findByRole('status')).textContent).toContain('new.pdf was uploaded')
    const upload = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(upload?.[1]?.body).toBeInstanceOf(FormData)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Romans notes.pdf' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getByText('Your Phronesis folder is empty')).toBeTruthy())
    expect(String(fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')?.[0])).toContain('/integrations/google/drive/files/f1/')
  })
})
