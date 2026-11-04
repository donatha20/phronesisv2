import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BottomSheet, ResponsiveSheet } from './Mobile'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const asPhone = (phone: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))

describe('phone building blocks', () => {
  it('opens a bottom sheet as a dialog and closes it with Escape or the backdrop', () => {
    const onClose = vi.fn()
    render(<BottomSheet open title="More" onClose={onClose}><button>Settings</button></BottomSheet>)
    expect(screen.getByRole('dialog', { name: 'More' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('shows a form inline on large screens and in a sheet on phones', () => {
    asPhone(false)
    const { unmount } = render(<ResponsiveSheet open title="New session" onClose={() => undefined}><p>Form</p></ResponsiveSheet>)
    expect(screen.getByText('Form')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    asPhone(true)
    render(<ResponsiveSheet open title="New session" onClose={() => undefined}><p>Form</p></ResponsiveSheet>)
    expect(screen.getByRole('dialog', { name: 'New session' }).textContent).toContain('Form')
  })
})
