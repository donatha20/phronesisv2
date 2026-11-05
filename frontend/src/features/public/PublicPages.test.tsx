import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PublicPage } from './PublicPages'
import { OnboardingScreen } from '../auth/WelcomeScreens'

afterEach(cleanup)

describe('public pages', () => {
  it('describes Phronesis and how it uses Google on the about page', () => {
    render(<PublicPage path="/about" />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Christian mentorship')
    expect(screen.getByRole('heading', { name: 'How Phronesis uses Google' })).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Privacy' })[0].getAttribute('href')).toBe('/privacy')
  })

  it('states the Google scopes and the Limited Use commitment in the privacy policy', () => {
    render(<PublicPage path="/privacy" />)
    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy()
    expect(document.body.textContent).toContain('calendar.events')
    expect(document.body.textContent).toContain('drive.file')
    expect(document.body.textContent).toContain('Limited Use')
    expect(screen.getByText(/must review this page/)).toBeTruthy()
  })

  it('renders the terms of use', () => {
    render(<PublicPage path="/terms" />)
    expect(screen.getByRole('heading', { name: 'Terms of Use' })).toBeTruthy()
  })
})

describe('onboarding', () => {
  it('offers three slides, skip and both entry buttons', () => {
    const onSignIn = vi.fn()
    const onGetStarted = vi.fn()
    render(<OnboardingScreen onGetStarted={onGetStarted} onSignIn={onSignIn} />)
    expect(screen.getAllByRole('group', { name: /of 3/ })).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Show slide 1' }).getAttribute('aria-current')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    fireEvent.click(screen.getByRole('button', { name: 'Get Started' }))
    expect(onSignIn).toHaveBeenCalledOnce()
    expect(onGetStarted).toHaveBeenCalledOnce()
  })
})
