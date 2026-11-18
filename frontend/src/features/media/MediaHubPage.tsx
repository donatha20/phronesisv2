import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, type Page } from '../../lib/api'
import type { Role } from '../../lib/navigation'
import { Button } from '../../components/Button'
import { StepForm } from '../../components/StepForm'
import { EmptyState } from '../../components/EmptyState'
import { TextAreaField, TextField } from '../../components/FormFields'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { SectionCard } from '../../components/SectionCard'
import { PlayIcon, usePlayer, type Episode } from './player'
import { LoadingCard } from '../../components/Skeleton'
import { FormDialog } from '../../components/Mobile'

type Series = { id: string; title: string; description: string; episode_count: number }
type Filter = '' | 'podcast' | 'video' | 'sermon' | 'series' | 'saved'
const filters: [Filter, string][] = [['', 'All'], ['podcast', 'Podcasts'], ['video', 'Videos'], ['sermon', 'Sermons'], ['series', 'Series'], ['saved', 'Saved']]
const json = (body: unknown) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const errorText = (error: unknown) => error instanceof ApiError ? error.message : 'We could not complete that request. Please try again.'
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const meta = (episode: Episode) => [episode.category_label, episode.duration_minutes ? `${episode.duration_minutes} min` : '', episode.kind === 'video' ? 'Video' : ''].filter(Boolean).join(' · ')

function EpisodeCard({ episode, onOpen }: { episode: Episode; onOpen: () => void }) {
  return <button className="media-card text-left" onClick={onOpen} aria-label={`Open ${episode.title}`}>
    <span className={`media-thumb media-thumb-${episode.category}`} aria-hidden="true"><PlayIcon /></span>
    <span className="mt-2 block font-semibold leading-snug">{episode.title}</span>
    <span className="block text-xs text-muted">{meta(episode)}</span>
  </button>
}

function EpisodeDetail({ episode, csrfToken, onBack, onChanged }: { episode: Episode; csrfToken: string; onBack: () => void; onChanged: (episode: Episode) => void }) {
  const { play, nowPlaying } = usePlayer()
  const [error, setError] = useState('')
  async function toggleSave() {
    setError('')
    try { await apiRequest(`/media/episodes/${episode.id}/save/`, { method: episode.is_saved ? 'DELETE' : 'PUT' }, csrfToken); onChanged({ ...episode, is_saved: !episode.is_saved }) } catch (cause) { setError(errorText(cause)) }
  }
  const playing = nowPlaying?.id === episode.id
  return <div className="grid gap-5">
    <Button variant="secondary" className="justify-self-start" onClick={onBack}>Back to Media Hub</Button>
    <section className="devotion-hero" aria-labelledby={`episode-${episode.id}`}>
      <div className="devotion-art absolute inset-0" aria-hidden="true"><span className="devotion-art-hill devotion-art-hill-one" /><span className="devotion-art-hill devotion-art-hill-two" /></div>
      <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#f2d985]">{episode.series_title ? `${episode.series_title}${episode.episode_number ? ` · Episode ${episode.episode_number}` : ''}` : episode.category_label}</p>
      <h2 id={`episode-${episode.id}`} className="mt-2 pr-20 text-2xl font-semibold text-white sm:text-3xl">{episode.title}</h2>
      <p className="mt-1 text-white/85">{[episode.host, episode.scripture_focus].filter(Boolean).join(' · ')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => play(episode)} disabled={playing}>{playing ? 'Playing below' : episode.position_seconds ? `Resume at ${clock(episode.position_seconds)}` : `Play ${episode.kind === 'video' ? 'video' : 'episode'}`}</Button>
        <button className="devotion-save static" aria-pressed={episode.is_saved} onClick={() => void toggleSave()}><Icon name="book" className="size-4" />{episode.is_saved ? 'Saved' : 'Save'}</button>
      </div>
    </section>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,.6fr)]">
      <div className="grid content-start gap-5">
        {episode.summary && <SectionCard title="Summary"><p className="whitespace-pre-wrap leading-7">{episode.summary}</p></SectionCard>}
        {episode.study_outline && <SectionCard title="Study outline"><p className="whitespace-pre-wrap leading-7">{episode.study_outline}</p></SectionCard>}
        {episode.show_notes && <SectionCard title="Show notes"><p className="whitespace-pre-wrap leading-7">{episode.show_notes}</p></SectionCard>}
      </div>
      <div className="grid content-start gap-5">
        {episode.scripture_references && <SectionCard title="Scripture cross-references"><p className="scripture whitespace-pre-wrap leading-7">{episode.scripture_references}</p></SectionCard>}
        {episode.discussion_guide_url && <SectionCard title="Discussion guide"><a className="session-join min-h-10 px-4 text-sm" href={episode.discussion_guide_url} target="_blank" rel="noreferrer">Download discussion guide</a></SectionCard>}
      </div>
    </div>
  </div>
}

function NewEpisode({ csrfToken, series, onSaved, onCancel }: { csrfToken: string; series: Series[]; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ title: '', kind: 'audio', category: 'podcast', media_url: '', host: '', scripture_focus: '', summary: '', study_outline: '', show_notes: '', scripture_references: '', discussion_guide_url: '', duration_minutes: '', series_id: '', episode_number: '' })
  const [newSeries, setNewSeries] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value })
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      let seriesId = form.series_id || null
      if (newSeries.trim()) seriesId = (await apiRequest<Series>('/media/series/', { method: 'POST', ...json({ title: newSeries.trim() }) }, csrfToken)).id
      await apiRequest('/media/episodes/', { method: 'POST', ...json({ ...form, series_id: seriesId, duration_minutes: form.duration_minutes ? Number(form.duration_minutes) : null, episode_number: form.episode_number ? Number(form.episode_number) : null }) }, csrfToken)
      onSaved()
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <FormDialog title="Publish an episode" description="Link to an MP3 or MP4 file on a secure https:// address. It is published straight away." onClose={onCancel}>
    <form className="grid gap-4" onSubmit={save}>
      <StepForm stepped onCancel={onCancel} label="New episode" steps={[
        { title: 'The recording', content: <>
      <TextField id="episode-title" label="Title" required maxLength={200} value={form.title} onChange={set('title')} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="grid gap-1.5 text-sm font-medium">Type<select className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.kind} onChange={set('kind')}><option value="audio">Audio</option><option value="video">Video</option></select></label>
        <label className="grid gap-1.5 text-sm font-medium">Category<select className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.category} onChange={set('category')}><option value="podcast">Podcast</option><option value="sermon">Sermon</option><option value="teaching">Teaching</option></select></label>
        <TextField id="episode-duration" label="Length (minutes)" type="number" min={1} max={600} value={form.duration_minutes} onChange={set('duration_minutes')} />
      </div>
      <TextField id="episode-url" label="Media file address" type="url" required placeholder="https://…/episode.mp3" value={form.media_url} onChange={set('media_url')} />
        </> },
        { title: 'Details and series', content: <>
      <div className="grid gap-4 sm:grid-cols-2"><TextField id="episode-host" label="Host" maxLength={200} value={form.host} onChange={set('host')} /><TextField id="episode-scripture" label="Scripture focus" maxLength={255} value={form.scripture_focus} onChange={set('scripture_focus')} /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="grid gap-1.5 text-sm font-medium">Series<select className="min-h-11 rounded-lg border border-muted bg-white px-3" value={form.series_id} onChange={set('series_id')}><option value="">No series</option>{series.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <TextField id="episode-new-series" label="…or start a new series" maxLength={200} value={newSeries} onChange={(e) => setNewSeries(e.target.value)} />
        <TextField id="episode-number" label="Episode number" type="number" min={1} value={form.episode_number} onChange={set('episode_number')} />
      </div>
      <TextAreaField id="episode-summary" label="Summary" rows={2} maxLength={3000} value={form.summary} onChange={set('summary')} />
        </> },
        { title: 'Study materials', content: <>
      <TextAreaField id="episode-outline" label="Study outline" rows={3} maxLength={20000} value={form.study_outline} onChange={set('study_outline')} />
      <TextAreaField id="episode-notes" label="Show notes" rows={3} maxLength={20000} value={form.show_notes} onChange={set('show_notes')} />
      <TextAreaField id="episode-references" label="Scripture cross-references" rows={2} maxLength={5000} value={form.scripture_references} onChange={set('scripture_references')} />
      <TextField id="episode-guide" label="Discussion guide address" type="url" placeholder="https://…/guide.pdf" value={form.discussion_guide_url} onChange={set('discussion_guide_url')} />
        </> }
      ]} footer={<>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? 'Publishing…' : 'Publish episode'}</Button><Button variant="secondary" onClick={onCancel}>Cancel</Button></div>
      </>} />
    </form>
  </FormDialog>
}

/** FR-6: podcasts, video teachings and sermons, with series, study material and the shared mini-player. */
export function MediaHubPage({ role, csrfToken }: { role: Role; csrfToken: string }) {
  const canPublish = role === 'curator' || role === 'administrator'
  const [filter, setFilter] = useState<Filter>('')
  const [episodes, setEpisodes] = useState<Episode[] | null>(null)
  const [series, setSeries] = useState<Series[]>([])
  const [openSeries, setOpenSeries] = useState<Series | null>(null)
  const [selected, setSelected] = useState<Episode | null>(null)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    const params = new URLSearchParams()
    if (filter === 'podcast' || filter === 'sermon') params.set('category', filter)
    if (filter === 'video') params.set('kind', 'video')
    if (filter === 'saved') params.set('saved', '1')
    if (openSeries) params.set('series', openSeries.id)
    try { setEpisodes((await apiRequest<Page<Episode>>(`/media/episodes/${params.size ? `?${params}` : ''}`)).results) } catch { setEpisodes([]) }
  }, [filter, openSeries])
  const loadSeries = useCallback(() => void apiRequest<Series[]>('/media/series/').then(setSeries).catch(() => setSeries([])), [])
  useEffect(() => { void load() }, [load])
  useEffect(() => { loadSeries() }, [loadSeries])
  async function open(id: string) { setSelected(await apiRequest<Episode>(`/media/episodes/${id}/`)) }

  if (selected) return <EpisodeDetail episode={selected} csrfToken={csrfToken} onBack={() => { setSelected(null); void load() }} onChanged={setSelected} />
  return <section className="grid gap-5" aria-labelledby="media-title">
    <PageHeader fab level={1} headingId="media-title" title={openSeries ? openSeries.title : 'Media Hub'} description={openSeries ? openSeries.description || `${openSeries.episode_count} episodes` : 'Podcasts, video teachings and sermons.'} action={canPublish ? <Button onClick={() => { setAdding(true); setNotice('') }}><Icon name="plus" className="mr-1.5 size-4" />New episode</Button> : undefined} />
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand">{notice}</p>}
    {adding && <NewEpisode csrfToken={csrfToken} series={series} onSaved={() => { setAdding(false); setNotice('Episode published to the Media Hub.'); void load(); loadSeries() }} onCancel={() => setAdding(false)} />}
    {openSeries ? <Button variant="secondary" className="justify-self-start" onClick={() => setOpenSeries(null)}>Back to all media</Button>
      : <div role="group" aria-label="Filter media" className="flex flex-wrap gap-2">{filters.map(([value, label]) => <button key={value} aria-pressed={filter === value} className={`min-h-9 rounded-full border px-3.5 text-sm font-medium ${filter === value ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white hover:bg-brand-soft'}`} onClick={() => setFilter(value)}>{label}</button>)}</div>}
    {filter === 'series' && !openSeries
      ? series.length ? <ul className="swipe-row grid gap-3 sm:grid-cols-2">{series.map((item) => <li key={item.id}><button className="dashboard-link-card" onClick={() => setOpenSeries(item)}><span className="dashboard-link-card-icon bg-accent-soft text-accent-ink"><Icon name="layers" /></span><span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="block text-xs text-muted">{item.episode_count} {item.episode_count === 1 ? 'episode' : 'episodes'}</span></span><Icon name="chevron-right" className="size-4 text-muted" /></button></li>)}</ul> : <EmptyState icon="layers" title="No series yet" />
      : episodes === null ? <LoadingCard label="Loading media…" />
        : episodes.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{episodes.map((episode) => <li key={episode.id}><EpisodeCard episode={episode} onOpen={() => void open(episode.id)} /></li>)}</ul>
          : <EmptyState icon="video" title={filter === 'saved' ? 'No saved episodes' : 'No media yet'} message={filter === 'saved' ? 'Use Save on an episode to keep it here.' : 'Published teachings will appear here.'} />}
  </section>
}
