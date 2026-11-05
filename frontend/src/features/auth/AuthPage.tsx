import type { FormEvent } from 'react'
import { Button } from '../../components/Button'
import { TextField } from '../../components/FormFields'
import { BrandPanel, CrossMark } from './WelcomeScreens'

export type AuthMode = 'login' | 'register' | 'forgot'

type AuthPageProps = {
  mode: AuthMode
  name: string
  email: string
  password: string
  confirmation: string
  rememberMe: boolean
  working: boolean
  error: string
  notice: string
  googleSignInAvailable: boolean
  googleStartUrl: string
  onNameChange: (value: string) => void
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onConfirmationChange: (value: string) => void
  onRememberMeChange: (value: boolean) => void
  onModeChange: (mode: AuthMode) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function AuthPage({
  mode, name, email, password, confirmation, rememberMe, working, error, notice, googleSignInAvailable,
  googleStartUrl, onNameChange, onEmailChange, onPasswordChange, onConfirmationChange, onRememberMeChange,
  onModeChange, onSubmit,
}: AuthPageProps) {
  const isLogin = mode === 'login'
  const isRegister = mode === 'register'

  // Large screens: the brand panel on the left, the form on the right. Phones: the form alone.
  return <div className="auth-split"><BrandPanel className="auth-brand" /><section className="auth-entry-screen mx-auto flex min-h-[calc(100svh-2rem)] w-full max-w-sm flex-col justify-center px-2 py-8 text-center" aria-labelledby="auth-page-title">
    <div className="auth-logo mb-8 flex flex-col items-center">
      <CrossMark className="mb-2 h-12 w-9 text-brand" />
      <p className="font-serif text-2xl tracking-[.13em] text-brand">PHRONESIS</p>
      <p className="mt-1 text-xs leading-5 text-muted">Christian Mentorship &amp;<br />Discipleship Platform</p>
    </div>

    <h1 id="auth-page-title" className="text-[1.7rem] font-semibold tracking-tight">
      {isLogin ? 'Sign in to Phronesis' : isRegister ? 'Create your account' : 'Forgot password?'}
    </h1>
    <p className="mt-1 text-sm text-muted">
      {isLogin ? 'Continue your journey of faith, growth, and mentorship.' : isRegister ? 'Begin your journey of faith, growth, and mentorship.' : 'Enter your email and we’ll send a link to reset your password.'}
    </p>

    {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-left text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mt-5 rounded-xl border border-brand/20 bg-brand-soft p-3 text-left text-sm text-ink">{notice}</p>}

    {isLogin && <div className="mt-7 grid gap-4">
      {googleSignInAvailable
        ? <a className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full border border-[#d9dfdb] bg-white px-5 py-3 text-sm font-semibold text-ink shadow-sm transition hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" href={googleStartUrl}><span aria-hidden="true" className="font-bold text-[#4285f4]">G</span>Continue with Google</a>
        : <><button type="button" disabled className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full border border-[#d9dfdb] bg-white px-5 py-3 text-sm font-semibold text-muted opacity-75"><span aria-hidden="true" className="font-bold text-[#4285f4]">G</span>Continue with Google</button><p className="-mt-1 text-center text-xs text-muted">Google sign-in is not configured yet. Email sign-in is available.</p></>}
      <div className="auth-divider flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-[#e5eae4]" />or continue with email<span className="h-px flex-1 bg-[#e5eae4]" /></div>
    </div>}

    <form className={`${isLogin ? 'mt-4' : 'mt-7'} grid gap-4 text-left`} onSubmit={onSubmit}>
      {isRegister && <TextField id="register-name" label="Full name" autoComplete="name" maxLength={255} required value={name} onChange={(event) => onNameChange(event.target.value)} />}
      <TextField id="auth-email" label="Email address" type="email" autoComplete="email" placeholder="you@example.com" required value={email} onChange={(event) => onEmailChange(event.target.value)} />
      {isLogin && <TextField id="auth-password" label="Password" type="password" autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => onPasswordChange(event.target.value)} />}
      {isRegister && <>
        <TextField id="register-password" label="Password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(event) => onPasswordChange(event.target.value)} />
        <TextField id="register-confirmation" label="Confirm password" type="password" autoComplete="new-password" minLength={12} required value={confirmation} onChange={(event) => onConfirmationChange(event.target.value)} />
      </>}
      {isLogin && <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-muted"><input type="checkbox" className="size-4 accent-[#064e3b]" checked={rememberMe} onChange={(event) => onRememberMeChange(event.target.checked)} />Remember me</label>
        <button type="button" className="min-h-9 font-medium text-brand hover:text-brand-bright" onClick={() => onModeChange('forgot')}>Forgot password?</button>
      </div>}
      <Button type="submit" className="w-full rounded-full" disabled={working}>{working ? isLogin ? 'Signing in…' : isRegister ? 'Please wait…' : 'Sending…' : isLogin ? 'Sign In' : isRegister ? 'Sign Up' : 'Send reset link'}</Button>
    </form>

    {isRegister && <p className="mt-4 text-xs leading-5 text-muted">New accounts start as mentees. Use an email address with a valid mail domain.</p>}
    {isLogin && <p className="mt-5 text-sm text-muted">Don&apos;t have an account? <button className="font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:text-brand-bright" onClick={() => onModeChange('register')}>Sign Up</button></p>}
    {isRegister && <p className="mt-4 text-sm text-muted">Already have an account? <button className="font-semibold text-brand underline underline-offset-4" onClick={() => onModeChange('login')}>Sign In</button></p>}
    {mode === 'forgot' && <button className="mt-5 min-h-10 text-sm font-medium text-brand underline underline-offset-4" onClick={() => onModeChange('login')}>Back to sign in</button>}
    <nav aria-label="Legal" className="auth-legal"><a href="/about">About Phronesis</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
  </section></div>
}
