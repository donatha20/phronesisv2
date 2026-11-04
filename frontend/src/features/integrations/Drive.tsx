import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, apiRequest } from '../../lib/api'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'

type SavedFile = { id: string; name: string; web_view_link: string }
export type DriveFile = { id: string; name: string; mime_type: string; modified_time: string; size: number | null; web_view_link: string }
const shortDate = (value: string) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(value))
const errorText = (error: unknown) => error instanceof ApiError ? error.message : 'Google Drive could not complete that request. Please try again.'

/** Saves a document to the member's Phronesis folder in Drive and offers a link to open it. */
export function ExportToDriveButton({ path, csrfToken, label = 'Export to Drive' }: { path: string; csrfToken: string; label?: string }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SavedFile | null>(null)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true); setError(''); setResult(null)
    try { setResult(await apiRequest<SavedFile>(path, { method: 'POST' }, csrfToken)) } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <div className="grid justify-items-start gap-1.5">
    <Button variant="secondary" disabled={busy} onClick={() => void run()}><Icon name="book" className="mr-1.5 size-4" />{busy ? 'Saving to Drive…' : label}</Button>
    {result && <p role="status" className="text-sm text-brand">Saved to your Phronesis folder. {result.web_view_link && <a className="font-semibold underline" href={result.web_view_link} target="_blank" rel="noreferrer">Open in Google Drive</a>}</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
  </div>
}

/** FR-7.2/7.4: the files Phronesis can see in the member's Drive — only those in their Phronesis folder. */
export function DriveFiles({ csrfToken }: { csrfToken: string }) {
  const [files, setFiles] = useState<DriveFile[] | null>(null)
  const [folderName, setFolderName] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const load = useCallback(async () => {
    try { setFiles((await apiRequest<{ files: DriveFile[] }>('/integrations/google/drive/files/')).files) } catch (cause) { setError(errorText(cause)); setFiles([]) }
  }, [])
  useEffect(() => { void load() }, [load])
  async function run(work: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setNotice('')
    try { await work(); setNotice(success); await load() } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  function upload(file: File | undefined) {
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    void run(() => apiRequest('/integrations/google/drive/files/', { method: 'POST', body: form }, csrfToken), `${file.name} was uploaded.`)
    if (input.current) input.current.value = ''
  }
  function newFolder(event: FormEvent) {
    event.preventDefault()
    void run(async () => { await apiRequest('/integrations/google/drive/files/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder_name: folderName }) }, csrfToken); setFolderName('') }, 'Folder created.')
  }
  return <div className="grid gap-3">
    <div className="flex flex-wrap items-end gap-2">
      <label className="session-join min-h-9 cursor-pointer px-3 text-sm"><Icon name="plus" className="size-4" />Upload study notes<input ref={input} type="file" className="sr-only" accept=".pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg" disabled={busy} onChange={(event) => upload(event.target.files?.[0])} /></label>
      <form className="flex flex-wrap items-center gap-2" onSubmit={newFolder}><input aria-label="New folder name" className="min-h-9 rounded-lg border px-3 text-sm" placeholder="New folder name" maxLength={255} value={folderName} onChange={(e) => setFolderName(e.target.value)} /><Button type="submit" variant="secondary" className="min-h-9 px-3 py-1.5 text-sm" disabled={busy || !folderName.trim()}>Create folder</Button></form>
    </div>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}{notice && <p role="status" className="text-sm text-brand">{notice}</p>}
    {files === null ? <p className="text-sm text-muted" aria-live="polite">Loading your Phronesis folder…</p>
      : files.length ? <ul className="divide-y divide-ink/10 rounded-xl border border-ink/10">{files.map((file) => <li key={file.id} className="flex flex-wrap items-center gap-3 p-3">
        <Icon name={file.mime_type === 'application/vnd.google-apps.folder' ? 'layers' : 'book'} className="size-4 text-brand" />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{file.name}</span><span className="block text-xs text-muted">Updated {shortDate(file.modified_time)}</span></span>
        {file.web_view_link && <a className="text-sm font-semibold text-brand hover:underline" href={file.web_view_link} target="_blank" rel="noreferrer">Open</a>}
        {confirming === file.id
          ? <span className="flex items-center gap-2 text-sm"><span className="text-red-800">Delete from Drive?</span><Button variant="destructive" className="min-h-8 px-3 py-1 text-xs" disabled={busy} onClick={() => { setConfirming(null); void run(() => apiRequest(`/integrations/google/drive/files/${encodeURIComponent(file.id)}/`, { method: 'DELETE' }, csrfToken), `${file.name} was deleted.`) }}>Delete</Button><Button variant="tertiary" className="min-h-8 px-3 py-1 text-xs" onClick={() => setConfirming(null)}>Keep</Button></span>
          : <button className="text-sm font-semibold text-red-800 hover:underline" aria-label={`Delete ${file.name}`} onClick={() => setConfirming(file.id)}>Delete</button>}
      </li>)}</ul> : <EmptyState icon="book" title="Your Phronesis folder is empty" message="Exports and uploads appear here. Phronesis cannot see the rest of your Drive." />}
  </div>
}
