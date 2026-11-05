import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useState } from 'react'
import { StepForm } from './StepForm'
import { Toaster, notify } from './Feedback'
import { ActivityFeed } from './ActivityFeed'
import { usePersistentState } from '../lib/persist'

afterEach(cleanup)

function Harness({ stepped = true }: { stepped?: boolean }) {
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  return <form onSubmit={(event) => event.preventDefault()}>
    <StepForm stepped={stepped} label="New item" steps={[
      { title: 'Basics', content: <label>Title<input required value={title} onChange={(event) => setTitle(event.target.value)} /></label> },
      { title: 'More', content: <label>Notes<input value={notes} onChange={(event) => setNotes(event.target.value)} /></label> },
    ]} footer={<button type="submit">Save item</button>} />
  </form>
}

describe('step-by-step forms', () => {
  it('checks each step before moving on and keeps what was typed when going back', () => {
    render(<Harness />)
    expect(screen.getByText('Step 1 of 2 ·')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save item' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 1 of 2 ·')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Psalm study' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save item' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect((screen.getByRole('textbox', { name: 'Title' }) as HTMLInputElement).value).toBe('Psalm study')
  })

  it('shows every section with jump links when editing', () => {
    render(<Harness stepped={false} />)
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'More' }).getAttribute('href')).toContain('#form-section-')
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  })
})

describe('feedback, activity and remembered tabs', () => {
  it('shows and announces a confirmation', async () => {
    render(<Toaster />)
    act(() => notify('Notes saved.'))
    expect(screen.getAllByText('Notes saved.')).toHaveLength(2)
    act(() => notify('Prayer answered', { celebrate: true, announce: false }))
    expect(screen.getAllByText('Prayer answered')).toHaveLength(1)
    expect(document.querySelector('.toast-celebrate')).toBeTruthy()
  })

  it('reads activity as sentences and flags only failures', () => {
    render(<ActivityFeed rows={[
      { id: '1', created_at: new Date().toISOString(), summary: 'Grace verified mentor Ruth', kind: 'verify', outcome: 'success' },
      { id: '2', created_at: new Date().toISOString(), summary: 'Sign-in blocked', kind: 'other', outcome: 'failed' },
    ]} />)
    expect(screen.getByText('Grace verified mentor Ruth')).toBeTruthy()
    expect(screen.getAllByText('Failed')).toHaveLength(1)
    expect(screen.getAllByText('Just now')).toHaveLength(2)
  })

  it('remembers a tab choice for the session and ignores unknown values', () => {
    const first = renderHook(() => usePersistentState('test-view', 'a', ['a', 'b'] as const))
    act(() => first.result.current[1]('b'))
    first.unmount()
    expect(renderHook(() => usePersistentState('test-view', 'a', ['a', 'b'] as const)).result.current[0]).toBe('b')
    window.sessionStorage.setItem('phronesis:test-view', 'z')
    expect(renderHook(() => usePersistentState('test-view', 'a', ['a', 'b'] as const)).result.current[0]).toBe('a')
  })
})
