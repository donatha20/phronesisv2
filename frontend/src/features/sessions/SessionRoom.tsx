import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type SessionActionItem } from '../../lib/api'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { TextAreaField, TextField } from '../../components/FormFields'
import { Icon } from '../../components/Icon'
import { BackLink } from '../../components/BackLink'

type RoomState = {
  id: string; status: string; start_at: string; duration_minutes: number; meeting_link: string; scripture_focus: string; room_scripture: string
  room_started_at: string | null; room_ended_at: string | null; agenda: string; my_shared_text: string
  shared_notes: { author_name: string; shared_text: string; updated_at: string }[]; action_items: SessionActionItem[]
}
export const ROOM_POLL_MS = 5000
const SAVE_DELAY_MS = 1200
const json = (body: unknown) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const clock = (ms: number) => { const total = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}` }

/** FR-4.4: shared Scripture, session timer, live counsel notes and action items beside the Meet call. */
export function SessionRoom({ sessionId, otherName, csrfToken, onExit }: { sessionId: string; otherName: string; csrfToken: string; onExit: () => void }) {
  const [room, setRoom] = useState<RoomState | null>(null)
  const [scripture, setScripture] = useState('')
  const [note, setNote] = useState('')
  const [newItem, setNewItem] = useState('')
  const [now, setNow] = useState(Date.now())
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const editing = useRef({ scripture: false, note: false })
  const timers = useRef<Record<string, number>>({})

  const apply = useCallback((state: RoomState) => {
    setRoom(state)
    // Never overwrite what the member is typing with an older copy from the server.
    if (!editing.current.scripture) setScripture(state.room_scripture)
    if (!editing.current.note) setNote(state.my_shared_text)
  }, [])
  const refresh = useCallback(() => apiRequest<RoomState>(`/sessions/${sessionId}/room/`).then(apply).catch((cause) => setError(cause instanceof ApiError && cause.status === 404 ? 'This session is no longer available to you.' : 'The room could not refresh. Retrying…')), [sessionId, apply])
  useEffect(() => { void refresh(); const poll = window.setInterval(() => void refresh(), ROOM_POLL_MS); return () => window.clearInterval(poll) }, [refresh])
  useEffect(() => { const tick = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(tick) }, [])
  useEffect(() => () => Object.values(timers.current).forEach((id) => window.clearTimeout(id)), [])

  async function patch(body: Record<string, unknown>, label = '') {
    setError('')
    if (label) setSaving(label)
    try { apply(await apiRequest<RoomState>(`/sessions/${sessionId}/room/`, { method: 'PATCH', ...json(body) }, csrfToken)) }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Your change could not be saved. Please try again.') }
    finally { setSaving('') }
  }
  function queue(field: 'scripture' | 'note', value: string) {
    editing.current[field] = true
    window.clearTimeout(timers.current[field])
    timers.current[field] = window.setTimeout(() => {
      void patch(field === 'scripture' ? { room_scripture: value } : { shared_text: value }, 'Saving…').finally(() => { editing.current[field] = false })
    }, SAVE_DELAY_MS)
  }
  async function itemAction(path: string, method: string, body: unknown) {
    setError('')
    try { await apiRequest(path, { method, ...json(body) }, csrfToken); await refresh() } catch (cause) { setError(cause instanceof ApiError ? cause.message : 'The action item could not be saved.') }
  }
  function addItem(event: FormEvent) {
    event.preventDefault()
    void itemAction(`/sessions/${sessionId}/action-items/`, 'POST', { description: newItem, growth_goal_id: null, follow_up_date: null }).then(() => setNewItem(''))
  }

  if (!room) return <Card className="p-6" aria-live="polite">{error || 'Opening the session room…'}</Card>
  const finished = room.status === 'cancelled' || room.status === 'completed'
  const started = room.room_started_at ? new Date(room.room_started_at).getTime() : null
  const ended = room.room_ended_at ? new Date(room.room_ended_at).getTime() : null
  const elapsed = started ? (ended ?? now) - started : 0
  const remaining = room.duration_minutes * 60000 - elapsed
  const link = /^https:\/\//i.test(room.meeting_link) ? room.meeting_link : ''
  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-3">
      <BackLink to="Session" onClick={onExit} />
      <h2 className="text-xl font-semibold">Session room with {otherName}</h2>
      <span className="ml-auto text-xs text-muted" aria-live="polite">{saving || 'Updates every few seconds'}</span>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,.7fr)]">
      <div className="grid content-start gap-4">
        <Card className="p-5">
          <div className="flex flex-wrap items-center gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">Session timer</p>
              <p className="text-3xl font-semibold tabular-nums" aria-label="Elapsed time">{clock(elapsed)}</p>
              <p className="text-sm text-muted">{started ? (ended ? `Ended · ${room.duration_minutes} min planned` : remaining >= 0 ? `${clock(remaining)} left of ${room.duration_minutes} min` : `${clock(-remaining)} over time`) : `${room.duration_minutes} minutes planned`}</p></div>
            <div className="ml-auto flex flex-wrap gap-2">
              {link && <a className="session-join min-h-11 px-5" href={link} target="_blank" rel="noreferrer"><Icon name="video" className="size-4" />Join Meet</a>}
              {!finished && !started && <Button onClick={() => void patch({ timer: 'start' })}>Start session</Button>}
              {!finished && started && !ended && <Button variant="secondary" onClick={() => void patch({ timer: 'end' })}>End session</Button>}
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="section-title">Shared Scripture{room.scripture_focus ? ` · ${room.scripture_focus}` : ''}</h3>
          {finished ? <p className="scripture mt-3 whitespace-pre-wrap text-lg leading-relaxed">{scripture || 'No passage was shared.'}</p>
            : <TextAreaField id="room-scripture" label="Passage we are reading" hint="Paste or type the passage; both of you see it." rows={5} maxLength={10000} className="scripture text-lg" value={scripture} onChange={(e) => { setScripture(e.target.value); queue('scripture', e.target.value) }} />}
        </Card>
        <Card className="p-5">
          <h3 className="section-title">Live counsel notes</h3>
          {room.shared_notes.map((item) => <div key={item.author_name} className="mt-3 rounded-xl bg-brand-soft p-3"><p className="text-xs font-semibold text-brand">{item.author_name}</p><p className="mt-1 whitespace-pre-wrap text-sm">{item.shared_text}</p></div>)}
          {finished ? <p className="mt-3 whitespace-pre-wrap text-sm">{note}</p>
            : <div className="mt-3"><TextAreaField id="room-note" label="My shared notes" hint={`${otherName} sees these as you type. Private notes stay on the session page.`} rows={6} maxLength={10000} value={note} onChange={(e) => { setNote(e.target.value); queue('note', e.target.value) }} /></div>}
        </Card>
      </div>
      <div className="grid content-start gap-4">
        {room.agenda && <Card className="p-5"><h3 className="section-title">Agenda</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{room.agenda}</p></Card>}
        <Card className="p-5">
          <h3 className="section-title">Action items</h3>
          {room.action_items.length ? <ul className="mt-3 grid gap-2">{room.action_items.map((item) => <li key={item.id}><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={item.is_completed} disabled={finished && room.status === 'cancelled'} onChange={(e) => void itemAction(`/sessions/${sessionId}/action-items/${item.id}/complete/`, 'POST', { is_completed: e.target.checked })} /><span className={item.is_completed ? 'text-muted line-through' : ''}>{item.description}</span></label></li>)}</ul>
            : <p className="mt-2 text-sm text-muted">Commitments you agree on appear here.</p>}
          {room.status !== 'cancelled' && <form className="mt-3 grid gap-2" onSubmit={addItem}><TextField id="room-action" label="New action item" required maxLength={1000} value={newItem} onChange={(e) => setNewItem(e.target.value)} /><Button type="submit" variant="secondary" className="justify-self-start min-h-9 px-3 py-1.5 text-sm" disabled={!newItem.trim()}>Add</Button></form>}
        </Card>
      </div>
    </div>
  </div>
}
