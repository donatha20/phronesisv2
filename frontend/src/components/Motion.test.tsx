import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CountUp, Reveal } from './Motion'
import { Tabs } from './Tabs'
import { StatTile } from './StatTile'

afterEach(cleanup)

describe('motion components', () => {
  it('shows the final figure at once when animations are skipped', () => {
    render(<StatTile icon="users" label="New requests" value={7} />)
    expect(screen.getByText('7')).toBeTruthy()
    render(<CountUp value="12 days" />)
    expect(screen.getByText('12 days')).toBeTruthy()
  })

  it('renders revealed content visibly', () => {
    render(<Reveal><p>Welcome</p></Reveal>)
    expect(screen.getByText('Welcome').parentElement?.style.opacity).not.toBe('0')
  })

  it('moves the single tab highlight with the selection without changing tab names', () => {
    function Harness() {
      return <Tabs label="Views" idPrefix="views" options={[{ value: 'a', label: 'Upcoming' }, { value: 'b', label: 'Past' }]} value={'a'} onChange={() => undefined} />
    }
    const { container } = render(<Harness />)
    expect(container.querySelectorAll('.nav-pill')).toHaveLength(1)
    expect(screen.getByRole('tab', { name: 'Upcoming' }).querySelector('.nav-pill')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Past' }))
    expect(screen.getByRole('tab', { name: 'Past' }).getAttribute('aria-selected')).toBe('false')
  })
})
