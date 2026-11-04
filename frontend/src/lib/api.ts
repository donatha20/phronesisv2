export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(readonly status: number, message = `API request failed (${status})`) {
    super(message)
    this.name = 'ApiError'
  }
}

function apiErrorMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined
  const fields = payload as Record<string, unknown>
  if (typeof fields.detail === 'string') return fields.detail
  // Nested serializer errors (e.g. one item in a list) arrive as objects; collect their text too.
  const collect = (value: unknown): string[] => typeof value === 'string' ? [value]
    : Array.isArray(value) ? value.flatMap(collect)
      : value && typeof value === 'object' ? Object.values(value).flatMap(collect) : []
  const messages = Object.entries(fields).flatMap(([field, value]) => collect(value).map((error) => `${field}: ${error}`))
  return messages.length ? messages.join(' ') : undefined
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, csrfToken?: string): Promise<T> {
  const headers = new Headers(init.headers)
  if (csrfToken) headers.set('X-CSRFToken', csrfToken)
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    cache: 'no-store',
    ...init,
    headers,
  })
  if (!response.ok) {
    let message = `API request failed (${response.status})`
    try {
      message = apiErrorMessage(await response.json()) ?? message
    } catch { /* Use the generic response when the body is not JSON. */ }
    throw new ApiError(response.status, message)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export type Page<T> = {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export type Devotional = {
  id: string
  title: string
  publication_date: string
  scripture_reference: string
  theme: string
  life_sphere: string
  estimated_reading_minutes: number | null
  scripture_text: string
  memory_verse: string
  memory_verse_reference: string
  body: string
  practical_application: string
  reflection_questions: string[]
  author_name: string
  is_completed: boolean
  is_saved?: boolean
  elder_commentary?: string
}

export type Reflection = {
  id: string
  devotional_id: string
  devotional_title: string
  publication_date: string
  text: string
  created_at: string
  updated_at: string
}

export type Completion = {
  id: string
  devotional: {
    id: string
    title: string
    publication_date: string
    scripture_reference: string
  }
  completed_at: string
}

export type ReadingStats = {
  totalCompletions: number
  currentStreakDays: number
  longestStreakDays: number
  lastCompletedDate: string | null
}

export type ReadingProgress = Page<Completion> & { stats: ReadingStats }

export type SessionParticipant = { id: string; display_name: string; role: 'mentee' | 'mentor' }
export type SessionActionItem = { id: string; description: string; growth_goal_id: string | null; growth_goal_title: string | null; follow_up_date: string | null; is_completed: boolean; completed_at: string | null; creator_name: string; created_at: string; updated_at: string }
export type SessionSharedNote = { id: string; author_id: string; author_name: string; shared_text: string; updated_at: string }
export type InAppNotification = {
  id: string
  kind: string
  title: string
  message: string
  target_type: 'session' | 'prayer' | 'growth_goal' | 'devotional' | 'assignment' | 'mentor_request'
  target_id: string | null
  created_at: string
  read_at: string | null
  is_read: boolean
}
export type MentorshipSession = {
  id: string; start_at: string; duration_minutes: number; format: 'in_person' | 'online' | 'phone'; location: string; meeting_link: string; scripture_focus?: string; calendar_sync?: '' | 'synced' | 'not_connected' | 'failed'; status: 'scheduled' | 'reschedule_pending' | 'cancelled' | 'completed'; other_participant_id: string; other_participant_name: string; mentor_id?: string; mentor_name?: string; mentee_id?: string; mentee_name?: string; agenda?: string; shared_notes?: SessionSharedNote[]; my_private_note?: string; proposed_start_at?: string | null; proposed_duration_minutes?: number | null; proposed_format?: 'in_person' | 'online' | 'phone' | ''; proposed_location?: string; proposed_meeting_link?: string; proposed_by_id?: string | null; completed_at?: string | null
}

export type AvailabilitySlot = { weekday: number; start_time: string; end_time: string }
export type MentorDirectoryProfile = {
  id: string; mentor_id: string; display_name: string; bio: string; focus_spheres: string[]; focus_sphere_labels: string[]
  years_in_ministry: number | null; availability: AvailabilitySlot[]
}
export type OwnMentorProfile = MentorDirectoryProfile & { id: string | null; accepting_requests: boolean; is_verified: boolean; verified_at: string | null }
export type AdminMentorProfile = Omit<MentorDirectoryProfile, 'id'> & { id: string | null; email: string; has_profile: boolean; accepting_requests: boolean; is_verified: boolean; verified_at: string | null }
export type MentorshipRequest = {
  id: string; mentee_id: string; mentee_name: string; mentor_id: string; mentor_name: string; message: string
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired'; created_at: string; expires_at: string; decided_at: string | null
}
export type MentorAvailability = { mentor_id: string; display_name: string; availability: AvailabilitySlot[] }

const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** "Tue 16:00–18:00" from a weekly slot (weekday 0 is Monday). */
export function formatSlot(slot: AvailabilitySlot) {
  return `${weekdayNames[slot.weekday]} ${slot.start_time.slice(0, 5)}–${slot.end_time.slice(0, 5)}`
}

export type ManagedDevotional = Omit<Devotional, 'is_completed' | 'is_saved'> & {
  status: 'draft' | 'submitted_for_review' | 'returned_for_revision' | 'approved' | 'published' | 'archived'
  submitted_at: string | null; reviewed_at: string | null; reviewed_by: string | null; review_note: string
  published_at: string | null; archived_at: string | null
}

export function formatPublicationDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'long',
    timeZone: 'Africa/Dar_es_Salaam',
  }).format(new Date(Date.UTC(year, month - 1, day, 9)))
}
