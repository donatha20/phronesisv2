import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { GrowthApp } from './GrowthApp'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const mentee = { id: 'mentee-1', display_name: 'Mentee', role: 'mentee' as const }
const goal = {
  id: 'goal-1', title: 'Build a study routine', description: 'Set aside focused study time.', life_sphere: 'academia_career', life_sphere_label: 'Academia, Career & Calling',
  scripture_reference: '', target_date: '2026-12-01', status: 'active', milestones: [], progress_updates: [], mentor_feedback: [],
}
const overview = { total_goals: 1, active_goals: 1, completed_goals: 0, overdue_goals: 0, by_sphere: [{ life_sphere: goal.life_sphere, label: goal.life_sphere_label, goal_count: 1, percent: 40 }], recent_activity: [] }
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
function response(data: unknown, status = 200) { return { ok: status >= 200 && status < 300, status, json: async () => data } }

describe('personal growth', () => {
  it('loads goal overview and creates a goal without fabricated records', async () => {
    let savedGoal = { ...goal }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/growth/overview/')) return response(overview)
      if (url.endsWith('/growth/mentee/mentor/')) return response(null)
      if (url.includes('/growth/goals/') && init?.method === 'POST') {
        savedGoal = { ...goal, title: JSON.parse(String(init.body)).title }
        return response(savedGoal, 201)
      }
      if (url.endsWith('/growth/goals/goal-1/')) return response(savedGoal)
      if (url.includes('/growth/goals/')) return response(page([]))
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<GrowthApp user={mentee} csrfToken="csrf" />)
    expect(await screen.findByText('Five life spheres')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Academia, Career & Calling: 40%' })).toBeTruthy()
    expect(screen.getByText('Academia & Calling')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Academia, Career & Calling/ }))
    expect(await screen.findByText('No goals here yet')).toBeTruthy()
    // A sphere's page has an arrow back to all the spheres.
    fireEvent.click(screen.getByRole('button', { name: 'Back to Life Spheres' }))
    expect(await screen.findByText('Five life spheres')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Academia, Career & Calling/ }))
    expect(await screen.findByText('No goals here yet')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: /New goal/ })[0])
    expect((screen.getByLabelText('Life sphere') as HTMLSelectElement).value).toBe('academia_career')
    fireEvent.change(screen.getByRole('textbox', { name: 'Goal title' }), { target: { value: 'Build a study routine' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: 'Set aside focused study time.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    // The form was a pop-up: it closes and the member stays on the page they were on.
    expect((await screen.findByRole('status')).textContent).toContain('Goal created')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Academia, Career & Calling' })).toBeTruthy()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/growth/goals/'), expect.objectContaining({ method: 'POST' })))
  })

  it('edits goals, adds milestones and progress updates, and records milestone completion', async () => {
    let currentGoal = { ...goal, milestones: [] as { id: string; title: string; description: string; due_date: string | null; is_completed: boolean; completed_at: string | null; signoffs: [] }[], progress_updates: [] as { id: string; author_name: string; note: string; created_at: string }[] }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/growth/overview/')) return response(overview)
      if (url.endsWith('/growth/mentee/mentor/')) return response(null)
      if (url.includes('/growth/goals/goal-1/milestones/') && init?.method === 'POST') {
        currentGoal.milestones.push({ id: 'milestone-1', title: JSON.parse(String(init.body)).title, description: '', due_date: null, is_completed: false, completed_at: null, signoffs: [] })
        return response(currentGoal.milestones[0], 201)
      }
      if (url.endsWith('/milestones/milestone-1/') && init?.method === 'PATCH') {
        currentGoal.milestones[0].is_completed = JSON.parse(String(init.body)).is_completed
        return response(currentGoal.milestones[0])
      }
      if (url.endsWith('/updates/') && init?.method === 'POST') {
        currentGoal.progress_updates.push({ id: 'update-1', author_name: 'Mentee', note: JSON.parse(String(init.body)).note, created_at: '2026-10-28T09:00:00Z' })
        return response(currentGoal.progress_updates[0], 201)
      }
      if (url.endsWith('/goal-1/') && init?.method === 'PATCH') { currentGoal = { ...currentGoal, ...JSON.parse(String(init.body)) }; return response(currentGoal) }
      if (url.endsWith('/growth/goals/goal-1/')) return response(currentGoal)
      if (url.includes('/growth/goals/')) return response(page([{ ...goal, milestone_count: 0, completed_milestone_count: 0 }]))
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<GrowthApp user={mentee} csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: /Academia, Career & Calling/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open: Build a study routine' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit goal' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Goal title' }), { target: { value: 'A revised study routine' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(await screen.findByRole('heading', { name: 'A revised study routine' })).toBeTruthy()

    fireEvent.change(screen.getByRole('textbox', { name: 'New milestone' }), { target: { value: 'Plan the week' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add milestone' }))
    expect(await screen.findByText('Plan the week')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Plan the week' }))
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Plan the week' }) as HTMLInputElement).checked).toBe(true))
    expect(screen.getByText('1 of 1 milestone')).toBeTruthy()

    fireEvent.change(screen.getByRole('textbox', { name: 'Progress note' }), { target: { value: 'I planned the first week.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Record update' }))
    expect(await screen.findByText('I planned the first week.')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/updates/') && init?.method === 'POST')).toBe(true)
  })

  it('shows the mentor assigned to the mentee by an administrator', async () => {
    const assignment = { id: 'assignment-1', mentor_id: 'mentor-1', mentor_name: 'Assigned Mentor', mentee_id: 'mentee-1', mentee_name: 'Mentee', status: 'active', created_at: '', revoked_at: null }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/growth/overview/')) return response(overview)
      if (url.endsWith('/growth/mentee/mentor/')) return response(assignment)
      if (url.endsWith('/growth/goals/')) return response(page([]))
      return response({}, 404)
    }))
    render(<GrowthApp user={mentee} csrfToken="csrf" />)
    expect(await screen.findByText('Assigned Mentor')).toBeTruthy()
    expect(screen.getByText(/Your mentor can review your goals/)).toBeTruthy()
  })

  it('points a mentee without a mentor to Mentorship and lists recent activity', async () => {
    const onNavigate = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/growth/overview/')) return response({ ...overview, recent_activity: [{ kind: 'milestone_completed', goal_id: 'goal-1', goal_title: goal.title, label: 'Completed milestone: Plan the week', at: '2026-10-28T09:00:00Z' }] })
      if (url.endsWith('/growth/mentee/mentor/')) return response(null)
      if (url.endsWith('/growth/goals/goal-1/')) return response(goal)
      return response(page([]))
    }))
    render(<GrowthApp user={mentee} csrfToken="csrf" onNavigate={onNavigate} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Find a mentor' }))
    expect(onNavigate).toHaveBeenCalledWith('mentorship')
    fireEvent.click(screen.getByRole('button', { name: /Completed milestone: Plan the week/ }))
    expect(await screen.findByRole('heading', { name: 'Build a study routine' })).toBeTruthy()
  })

  it('limits mentor review list to the assigned mentees returned by the API', async () => {
    const assignment = { id: 'assignment-1', mentor_id: 'mentor-1', mentor_name: 'Mentor', mentee_id: 'mentee-1', mentee_name: 'Assigned Mentee', status: 'active', created_at: '', revoked_at: null }
    const reviewedGoal = { ...goal, milestones: [{ id: 'milestone-1', title: 'Review first step', description: '', due_date: null, is_completed: false, completed_at: null, signoffs: [] }], progress_updates: [], mentor_feedback: [{ id: 'feedback-1', mentor_name: 'Mentor', note: 'Good progress.', created_at: '2026-10-28T09:00:00Z' }] }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/growth/mentor/mentees/')) return response(page([assignment]))
      if (url.endsWith('/mentees/mentee-1/goals/')) return response(page([goal]))
      if (url.endsWith('/mentees/mentee-1/goals/goal-1/')) return response(reviewedGoal)
      if (url.endsWith('/feedback/') && init?.method === 'POST') return response({ id: 'feedback-2', mentor_name: 'Mentor', note: 'A new note.' }, 201)
      if (url.endsWith('/signoffs/') && init?.method === 'POST') return response({ id: 'signoff-1', decision: 'approved' }, 201)
      return response({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<GrowthApp user={{ id: 'mentor-1', display_name: 'Mentor', role: 'mentor' }} csrfToken="csrf" />)
    const picker = await screen.findByRole('combobox', { name: 'Choose a mentee' })
    expect((picker as HTMLSelectElement).options).toHaveLength(2)
    expect(screen.queryByText('Unassigned Mentee')).toBeNull()
    fireEvent.change(picker, { target: { value: 'mentee-1' } })
    fireEvent.click(await screen.findByRole('button', { name: /Build a study routine/ }))
    expect(await screen.findByText('Good progress.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sign off' }))
    expect((await screen.findByRole('status')).textContent).toContain('completion status remains their own record')
  })

  it('shows service errors instead of fabricated goals', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({}, 503)))
    render(<GrowthApp user={mentee} csrfToken="csrf" />)
    expect((await screen.findByRole('alert')).textContent).toContain('We could not complete that request.')
  })
})
