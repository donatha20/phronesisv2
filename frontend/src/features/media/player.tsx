import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { m } from 'motion/react'
import { slide } from '../../lib/motion'
import { apiRequest } from '../../lib/api'
import { Icon } from '../../components/Icon'

export type Episode = {
  id: string; title: string; kind: 'audio' | 'video'; kind_label: string; category: 'podcast' | 'sermon' | 'teaching'; category_label: string
  media_url: string; host: string; scripture_focus: string; summary: string; show_notes: string; study_outline: string; scripture_references: string
  discussion_guide_url: string; duration_minutes: number | null; series_id: string | null; series_title: string | null; episode_number: number | null
  is_saved: boolean; position_seconds: number; can_manage: boolean; created_at: string
}
type PlayerState = { nowPlaying: Episode | null; play: (episode: Episode) => void; stop: () => void }

const PlayerContext = createContext<PlayerState>({ nowPlaying: null, play: () => undefined, stop: () => undefined })
export const usePlayer = () => useContext(PlayerContext)
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]
const SAVE_EVERY_SECONDS = 15

/** Holds the one shared player so playback continues while the member moves between pages (FR-6.1). */
export function PlayerProvider({ csrfToken, children }: { csrfToken: string; children: ReactNode }) {
  const [nowPlaying, setNowPlaying] = useState<Episode | null>(null)
  const play = useCallback((episode: Episode) => setNowPlaying(episode), [])
  const stop = useCallback(() => setNowPlaying(null), [])
  return <PlayerContext.Provider value={{ nowPlaying, play, stop }}>
    {children}
    {nowPlaying && <MiniPlayer key={nowPlaying.id} episode={nowPlaying} csrfToken={csrfToken} onClose={stop} />}
  </PlayerContext.Provider>
}

function MiniPlayer({ episode, csrfToken, onClose }: { episode: Episode; csrfToken: string; onClose: () => void }) {
  const media = useRef<HTMLAudioElement & HTMLVideoElement>(null)
  const lastSaved = useRef(episode.position_seconds)
  const [speed, setSpeed] = useState(1)
  const save = useCallback(() => {
    const position = Math.floor(media.current?.currentTime ?? 0)
    if (Math.abs(position - lastSaved.current) < 1) return
    lastSaved.current = position
    void apiRequest(`/media/episodes/${episode.id}/progress/`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ position_seconds: position }) }, csrfToken).catch(() => undefined)
  }, [episode.id, csrfToken])
  useEffect(() => { if (media.current) media.current.playbackRate = speed }, [speed])
  useEffect(() => () => save(), [save])
  const Element = episode.kind === 'video' ? 'video' : 'audio'
  return <m.aside className="mini-player" aria-label={`Now playing: ${episode.title}`} initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={slide}>
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold">{episode.title}</p>
      <p className="truncate text-xs text-white/70">{[episode.host, episode.series_title].filter(Boolean).join(' · ') || episode.category_label}</p>
      <Element ref={media} className={episode.kind === 'video' ? 'mt-2 aspect-video w-full rounded-lg bg-black' : 'mt-2 w-full'} src={episode.media_url} controls autoPlay preload="metadata"
        onLoadedMetadata={() => { if (media.current && episode.position_seconds) media.current.currentTime = episode.position_seconds; if (media.current) media.current.playbackRate = speed }}
        onTimeUpdate={() => { if ((media.current?.currentTime ?? 0) - lastSaved.current >= SAVE_EVERY_SECONDS) save() }}
        onPause={save} onEnded={save} />
    </div>
    <div className="flex shrink-0 flex-col items-end gap-2">
      <button className="grid size-8 place-items-center rounded-full text-white/80 hover:bg-white/10" aria-label="Close player" onClick={() => { save(); onClose() }}>✕</button>
      <label className="text-xs text-white/80">Speed <select aria-label="Playback speed" className="rounded bg-white/10 px-1 py-0.5 text-white" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{SPEEDS.map((value) => <option key={value} value={value} className="text-ink">{value}×</option>)}</select></label>
    </div>
  </m.aside>
}

export function PlayIcon() {
  return <span className="grid size-12 place-items-center rounded-full bg-white/90 text-brand shadow-lg"><Icon name="video" className="size-5" /></span>
}
