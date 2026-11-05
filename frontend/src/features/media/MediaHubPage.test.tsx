import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MediaHubPage } from './MediaHubPage'
import { PlayerProvider, type Episode } from './player'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const response = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const episode: Episode = {
  id: 'e1', title: 'The Power of Prayer', kind: 'audio', kind_label: 'Audio', category: 'podcast', category_label: 'Podcast', media_url: 'https://cdn.example.org/prayer.mp3',
  host: 'Pastor James', scripture_focus: 'Matthew 6:6', summary: 'Prayer in secret.', show_notes: 'Links mentioned.', study_outline: '1. Pray\n2. Listen', scripture_references: 'Luke 11:1-13',
  discussion_guide_url: 'https://cdn.example.org/guide.pdf', duration_minutes: 24, series_id: null, series_title: null, episode_number: null, is_saved: false, position_seconds: 125, can_manage: false, created_at: '2026-11-04T09:00:00Z',
}

function stub() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/progress/')) return response({ position_seconds: JSON.parse(String(init?.body)).position_seconds })
    if (url.endsWith('/media/series/')) return response([])
    if (url.endsWith('/media/episodes/e1/')) return response(episode)
    return response(page([episode]))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('media hub', () => {
  it('filters episodes and shows study material on the episode page', async () => {
    const fetchMock = stub()
    render(<PlayerProvider csrfToken="csrf"><MediaHubPage role="mentee" csrfToken="csrf" /></PlayerProvider>)
    expect(await screen.findByText('Podcast · 24 min')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /New episode/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Videos' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('kind=video'))).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Open The Power of Prayer' }))
    expect(await screen.findByRole('heading', { name: 'The Power of Prayer' })).toBeTruthy()
    expect(screen.getByText(/1\. Pray/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Download discussion guide' }).getAttribute('href')).toBe('https://cdn.example.org/guide.pdf')
    expect(screen.getByRole('button', { name: 'Resume at 2:05' })).toBeTruthy()
  })

  it('plays in a mini-player that keeps going when the page changes and saves the position', async () => {
    const fetchMock = stub()
    const view = render(<PlayerProvider csrfToken="csrf"><MediaHubPage role="mentee" csrfToken="csrf" /></PlayerProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Open The Power of Prayer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Resume at 2:05' }))
    const player = await screen.findByRole('complementary', { name: 'Now playing: The Power of Prayer' })
    const audio = player.querySelector('audio') as HTMLAudioElement
    expect(audio.getAttribute('src')).toBe('https://cdn.example.org/prayer.mp3')
    fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '1.5' } })
    expect(audio.playbackRate).toBe(1.5)
    view.rerender(<PlayerProvider csrfToken="csrf"><p>Another page</p></PlayerProvider>)
    expect(screen.getByRole('complementary', { name: 'Now playing: The Power of Prayer' })).toBeTruthy()
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 300 })
    fireEvent.pause(audio)
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/media/episodes/e1/progress/'))).toBe(true))
    const save = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/progress/'))
    expect(JSON.parse(String(save?.[1]?.body))).toEqual({ position_seconds: 300 })
    expect(new Headers(save?.[1]?.headers).get('X-CSRFToken')).toBe('csrf')
    fireEvent.click(screen.getByRole('button', { name: 'Close player' }))
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('lets a curator publish an episode into a new series', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/media/series/') && init?.method === 'POST') return response({ id: 's1', title: 'Kingdom Mindset', description: '', episode_count: 0 }, 201)
      if (url.endsWith('/media/series/')) return response([])
      if (url.endsWith('/media/episodes/') && init?.method === 'POST') return response(episode, 201)
      return response(page([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<PlayerProvider csrfToken="csrf"><MediaHubPage role="curator" csrfToken="csrf" /></PlayerProvider>)
    fireEvent.click(await screen.findByRole('button', { name: /New episode/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Seek First' } })
    fireEvent.change(screen.getByLabelText('Media file address'), { target: { value: 'https://cdn.example.org/k1.mp3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByRole('textbox', { name: '…or start a new series' }), { target: { value: 'Kingdom Mindset' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Publish episode' }))
    expect((await screen.findByRole('status')).textContent).toContain('Episode published')
    const post = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/media/episodes/') && init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ title: 'Seek First', series_id: 's1', media_url: 'https://cdn.example.org/k1.mp3' })
  })
})
