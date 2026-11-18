import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BottomSheet, FormDialog } from './Mobile'

afterEach(cleanup)

describe('pop-ups', () => {
  it('opens a bottom sheet as a dialog and closes it with Escape or the backdrop', () => {
    const onClose = vi.fn()
    render(<BottomSheet open title="More" onClose={onClose}><button>Settings</button></BottomSheet>)
    expect(screen.getByRole('dialog', { name: 'More' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('keeps a form open when the page behind it is clicked, but closes it with Escape or the close button', () => {
    const onClose = vi.fn()
    render(<FormDialog title="New prayer" description="Private by default." onClose={onClose}><label>Title<input /></label></FormDialog>)
    expect(screen.getByRole('dialog', { name: 'New prayer' }).textContent).toContain('Private by default.')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close New prayer' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
