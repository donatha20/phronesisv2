import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ProgressPage } from './ProgressPage'
import { plural } from '../../lib/format'
import type { ReadingProgress } from '../../lib/api'

afterEach(cleanup)
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(new Date())
const progress = (stats: Partial<ReadingProgress['stats']>): ReadingProgress => ({ count: 0, next: null, previous: null, results: [], stats: { totalCompletions: 1, currentStreakDays: 0, longestStreakDays: 1, lastCompletedDate: null, ...stats } }) as ReadingProgress

describe('plurals', () => {
  it('uses the singular only for exactly one', () => {
    expect(plural(1, 'day')).toBe('1 day')
    expect(plural(0, 'day')).toBe('0 days')
    expect(plural(2, 'day')).toBe('2 days')
    expect(plural(2, 'story', 'stories')).toBe('2 stories')
  })
})

describe('reading progress', () => {
  it('puts the streak first, with correct wording and a next step', () => {
    render(<ProgressPage progress={progress({ currentStreakDays: 1, longestStreakDays: 1, lastCompletedDate: '2020-01-01' })} />)
    expect(screen.getAllByText('1 day')).toHaveLength(2)
    expect(screen.getByText('Read today to keep your streak going.')).toBeTruthy()
  })

  it('says when today is done, and invites a new streak when there is none', () => {
    const { unmount } = render(<ProgressPage progress={progress({ currentStreakDays: 3, lastCompletedDate: today })} />)
    expect(screen.getByText('Today’s reading is done.')).toBeTruthy()
    unmount()
    render(<ProgressPage progress={progress({ currentStreakDays: 0 })} />)
    expect(screen.getByText('Read today’s devotion to start a new streak.')).toBeTruthy()
    expect(screen.getByText('Completed readings')).toBeTruthy()
    expect(screen.getByText('Completed readings will appear here.')).toBeTruthy()
  })
})
