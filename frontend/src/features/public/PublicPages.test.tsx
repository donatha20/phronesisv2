import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PublicPage } from './PublicPages'
import { OnboardingScreen } from '../auth/WelcomeScreens'

afterEach(cleanup)

describe('public pages', () => {
  it('describes Phronesis and how it uses Google on the about page', () => {
    render(<PublicPage path="/about" />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Practical wisdom')
    expect(screen.getByRole('heading', { name: 'Google' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open Phronesis' }).getAttribute('href')).toBe('/')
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
  it('has one screen with two clear choices and almost no text', () => {
    const onSignIn = vi.fn()
    const onGetStarted = vi.fn()
    render(<OnboardingScreen onGetStarted={onGetStarted} onSignIn={onSignIn} />)
    expect(screen.getAllByRole('button')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(onSignIn).toHaveBeenCalledOnce()
    expect(onGetStarted).toHaveBeenCalledOnce()
  })
})
