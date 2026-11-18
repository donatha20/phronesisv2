import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from './components/Button'
import { Card } from './components/Card'
import { PageContainer } from './components/PageContainer'
import { TextField } from './components/FormFields'
import { API_BASE_URL, ApiError, apiRequest } from './lib/api'
import { DevotionalsApp } from './features/devotionals/DevotionalsApp'
import { OnboardingScreen, SplashScreen } from './features/auth/WelcomeScreens'
import { AuthPage, type AuthMode } from './features/auth/AuthPage'
import { PublicPage, publicPaths, type PublicPath } from './features/public/PublicPages'
import { m } from 'motion/react'

const googleStartUrl = `${API_BASE_URL}/auth/google/start/`

type AccountStatus = 'pending' | 'approved' | 'rejected' | 'disabled' | null
type UserRole = 'mentee' | 'mentor' | 'curator' | 'administrator'

type SessionUser = {
  id: string
  email: string
  display_name: string
  role: UserRole
  account_status: Exclude<AccountStatus, null>
}

type SessionState = {
  authenticated: boolean
  accountStatus: AccountStatus
  googleSignInAvailable: boolean
  user?: SessionUser
}

type CsrfResponse = { csrfToken: string }

function authErrorFromLocation() {
  const params = new URLSearchParams(window.location.search)
  const value = params.get('auth_error')
  if (value) window.history.replaceState({}, document.title, window.location.pathname)
  if (value === 'sign_in_cancelled') return 'Sign-in was cancelled. You can try again when you are ready.'
  if (value === 'sign_in_failed') return 'We could not complete sign-in. Please try again or contact your platform administrator.'
  return ''
}

function App() {
  const [session, setSession] = useState<SessionState | null>(null)
  const [csrfToken, setCsrfToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState(authErrorFromLocation)
  const [notice, setNotice] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [confirmation, setConfirmation] = useState('')
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [verificationToken, setVerificationToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('verify_email') ?? '')
  const [resetUid, setResetUid] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('reset_uid') ?? '')
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('reset_token') ?? '')
  const [welcomeStage, setWelcomeStage] = useState<'splash' | 'onboarding' | 'auth'>('splash')

  function changeAuthMode(mode: AuthMode) {
    setAuthMode(mode)
    setError('')
    setNotice('')
  }

  const refreshSession = useCallback(async () => {
    const csrf = await apiRequest<CsrfResponse>('/auth/csrf/')
    setCsrfToken(csrf.csrfToken)
    const next = await apiRequest<SessionState>('/auth/session/')
    setSession(next)
    setName(next.user?.display_name ?? '')
  }, [])

  useEffect(() => {
    if (verificationToken || resetUid || resetToken) window.history.replaceState({}, document.title, window.location.pathname)
    let mounted = true
    void refreshSession()
      .catch(() => {
        if (mounted) setError('Phronesis could not reach the sign-in service. Please try again shortly.')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => { mounted = false }
  }, [refreshSession])

  useEffect(() => {
    if (loading) return
    if (error || verificationToken || resetUid || resetToken) {
      setWelcomeStage('auth')
      return
    }
    if (session?.authenticated || welcomeStage !== 'splash') return
    const timer = window.setTimeout(() => setWelcomeStage('onboarding'), 1800)
    return () => window.clearTimeout(timer)
  }, [loading, error, verificationToken, resetUid, resetToken, session?.authenticated, welcomeStage])

  async function submitPasswordAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError('')
    setNotice('')
    try {
      if (authMode === 'register') {
        if (password !== confirmation) {
          setError('The passwords do not match.')
          return
        }
        await apiRequest('/auth/register/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, display_name: name, password, confirmation }),
        }, csrfToken)
        setPassword('')
        setConfirmation('')
        setAuthMode('login')
        setNotice('Your account has been created. Sign in to continue.')
      } else if (authMode === 'forgot') {
        await apiRequest('/auth/password/reset/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        }, csrfToken)
        setNotice('If an eligible account uses that email, password reset instructions will be sent.')
      } else {
        await apiRequest('/auth/login/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, remember_me: rememberMe }),
        }, csrfToken)
        await refreshSession()
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) { setError(cause.message); return }
      setError(authMode === 'register'
        ? cause instanceof ApiError ? cause.message : 'We could not complete registration. Check the details and try again.'
        : authMode === 'forgot'
          ? 'We could not process that request. Please try again shortly.'
          : 'We could not sign you in. Check your details, verify your email, or try Google sign-in.')
    } finally {
      setWorking(false)
    }
  }

  async function verifyAddress() {
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    setWorking(true)
    setError('')
    try {
      await apiRequest('/auth/email/verify/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verificationToken, password, confirmation }),
      }, csrfToken)
      setVerificationToken('')
      setPassword('')
      setConfirmation('')
      await refreshSession()
    } catch {
      setError('This verification link is invalid or expired. Register again to request a fresh link.')
    } finally {
      setWorking(false)
    }
  }

  async function confirmPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    setWorking(true)
    setError('')
    try {
      await apiRequest('/auth/password/reset/confirm/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: resetUid, token: resetToken, password }),
      }, csrfToken)
      setPassword('')
      setConfirmation('')
      setResetUid('')
      setResetToken('')
      setAuthMode('login')
      setNotice('Your password has been updated. You can sign in now.')
    } catch {
      setError('We could not reset your password. The link may be expired, or the password may not meet the requirements.')
    } finally {
      setWorking(false)
    }
  }

  async function signOut() {
    setWorking(true)
    setError('')
    try {
      const csrf = csrfToken || (await apiRequest<CsrfResponse>('/auth/csrf/')).csrfToken
      await apiRequest<void>('/auth/logout/', {
        method: 'POST',
      }, csrf)
      await refreshSession()
    } catch {
      setError('We could not sign you out. Refresh the page and try again.')
    } finally {
      setWorking(false)
    }
  }

  async function completeProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError('')
    try {
      const response = await apiRequest<SessionUser>('/profile/', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: name.trim() }),
      }, csrfToken)
      setSession((current) => current ? { ...current, user: { ...response, account_status: current.accountStatus ?? 'approved' } } : current)
    } catch {
      try {
        await refreshSession()
      } catch {
        // Keep the current screen and display the generic recovery message below.
      }
      setError('Your session may have expired, or the profile could not be saved. Please sign in again and retry.')
    } finally {
      setWorking(false)
    }
  }

  const approvedUser = session?.authenticated && session.accountStatus === 'approved' ? session.user : undefined
  const showIntro = !session?.authenticated && session?.accountStatus !== 'rejected' && session?.accountStatus !== 'disabled' && !error && !verificationToken && !resetUid && !resetToken && (loading || welcomeStage === 'splash' || welcomeStage === 'onboarding')
  const showAuthPage = !session?.authenticated && welcomeStage === 'auth' && !verificationToken && !resetUid && !resetToken && !(error && !session)

  // About, Privacy and Terms are public pages, reachable signed in or not (Google's review links to them).
  const publicPath = publicPaths.find((path) => window.location.pathname.replace(/\/$/, '') === path) as PublicPath | undefined
  if (publicPath) return <PublicPage path={publicPath} />

  return (
    <div className={`${showIntro ? 'min-h-screen bg-[#052f2d]' : 'app-surface min-h-screen text-ink'} ${approvedUser ? 'pb-28 lg:pb-0' :showIntro || showAuthPage ? '' : 'pb-8 sm:pb-0'}`}>
      {!showIntro && !showAuthPage && (!approvedUser || !approvedUser.display_name.trim()) && <header className="site-header sticky top-0 z-20 border-b border-ink/10 bg-white/95 backdrop-blur-xl">
        <PageContainer className="flex min-h-[4.5rem] items-center justify-between gap-4 py-2">
          <a className="flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink" href="/" aria-label="Phronesis home">
            <span className="brand-mark grid size-10 place-items-center rounded-2xl text-lg font-semibold text-ink">P</span>
            <span className="text-lg font-semibold tracking-tight">Phronesis</span>
          </a>
          {approvedUser && <Button disabled={working} onClick={signOut}>Sign out</Button>}
        </PageContainer>
      </header>}

      <main>
        {showIntro && welcomeStage === 'splash' ? <SplashScreen /> : showIntro && welcomeStage === 'onboarding' ? <m.div key="onboarding" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }}><OnboardingScreen onGetStarted={() => { changeAuthMode('register'); setWelcomeStage('auth') }} onSignIn={() => { changeAuthMode('login'); setWelcomeStage('auth') }} /></m.div> : <PageContainer className={`${showAuthPage ? 'auth-page-container' : approvedUser?.display_name.trim() ? 'dashboard-root min-h-screen max-w-none px-0 py-0' : 'grid grid-cols-1 min-h-[calc(100svh-5rem)] place-items-center py-4 sm:py-14 lg:py-16'}`}>
          <div className="w-full min-w-0">
            {loading ? (
              <Card className="p-8 text-center" aria-live="polite">
                <p className="text-muted">Checking your sign-in status…</p>
              </Card>
            ) : error && !session ? (
              <Card className="p-8 text-center">
                <h1 className="text-2xl font-semibold">Sign-in service unavailable</h1>
                <p className="mt-3 text-muted">{error}</p>
                <Button className="mt-6" onClick={() => window.location.reload()}>Try again</Button>
              </Card>
            ) : verificationToken ? (
              <Card className="mx-auto max-w-xl p-7 sm:p-10" aria-labelledby="verify-email-title">
                <p className="eyebrow text-sm font-semibold uppercase">Email verification</p>
                <h1 id="verify-email-title" className="mt-3 text-3xl font-semibold">Verify your email</h1>
                <p className="mt-4 leading-7 text-muted">Confirm your email and choose a password to activate your mentee account.</p>
                <div className="mt-5 grid gap-4">
                  <TextField id="verify-password" label="Create password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} />
                  <TextField id="verify-confirmation" label="Confirm password" type="password" autoComplete="new-password" minLength={12} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                </div>
                {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
                <Button className="mt-6 w-full" disabled={working || !password || !confirmation} onClick={() => void verifyAddress()}>{working ? 'Verifying…' : 'Verify email and continue'}</Button>
              </Card>
            ) : resetUid && resetToken ? (
              <Card className="mx-auto max-w-xl p-7 sm:p-10" aria-labelledby="reset-password-title">
                <p className="eyebrow text-sm font-semibold uppercase">Account recovery</p>
                <h1 id="reset-password-title" className="mt-3 text-3xl font-semibold">Choose a new password</h1>
                <form className="mt-6 grid gap-4" onSubmit={(event) => void confirmPasswordReset(event)}>
                  <TextField id="reset-password" label="New password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} />
                  <TextField id="reset-confirmation" label="Confirm password" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                  {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
                  <Button type="submit" disabled={working}>{working ? 'Updating…' : 'Update password'}</Button>
                </form>
              </Card>
            ) : session?.authenticated && session.accountStatus === 'pending' ? (
              <Card className="p-8 sm:p-10" aria-labelledby="pending-title">
                <p className="eyebrow text-sm font-semibold uppercase">Welcome to Phronesis</p>
                <h1 id="pending-title" className="mt-3 text-3xl font-semibold">Your account is awaiting approval</h1>
                <p className="mt-4 leading-7 text-muted">A platform administrator must review this account before these member features become available.</p>
                <p className="mt-3 text-sm text-muted">You can return later to check your status.</p>
                {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
                <Button className="mt-6" disabled={working} onClick={signOut}>Sign out</Button>
              </Card>
            ) : session?.accountStatus === 'rejected' || session?.accountStatus === 'disabled' ? (
              <Card className="p-8 sm:p-10" aria-labelledby="unavailable-title">
                <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-ink">Phronesis account</p>
                <h1 id="unavailable-title" className="mt-3 text-3xl font-semibold">Account access is unavailable</h1>
                <p className="mt-4 leading-7 text-muted">This account cannot access the platform at this time. Please contact your platform administrator for help.</p>
                {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
                <Button className="mt-6" disabled={working} onClick={signOut}>Return to sign in</Button>
              </Card>
            ) : approvedUser ? (
              approvedUser.display_name.trim() ? (
                <DevotionalsApp user={approvedUser} csrfToken={csrfToken} onSignOut={() => void signOut()} onProfileChanged={() => void refreshSession()} />
              ) : (
                <Card className="p-8 sm:p-10">
                  <p className="eyebrow text-sm font-semibold uppercase">Profile completion</p>
                  <h1 className="mt-3 text-3xl font-semibold">What should we call you?</h1>
                  <p className="mt-3 text-muted">Your account is approved. Add a display name to finish setting up your profile.</p>
                  <form className="mt-7 grid gap-5" onSubmit={completeProfile}>
                    <TextField id="display-name" label="Display name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required maxLength={255} />
                    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
                    <Button type="submit" disabled={working || !name.trim()}>{working ? 'Saving…' : 'Save profile'}</Button>
                  </form>
                </Card>
              )
            ) : (
              <div className="auth-wrap mx-auto w-full min-w-0 max-w-md">
                <AuthPage
                  mode={authMode}
                  name={name}
                  email={email}
                  password={password}
                  confirmation={confirmation}
                  rememberMe={rememberMe}
                  working={working}
                  error={error}
                  notice={notice}
                  googleSignInAvailable={session?.googleSignInAvailable ?? false}
                  googleStartUrl={googleStartUrl}
                  onNameChange={setName}
                  onEmailChange={setEmail}
                  onPasswordChange={setPassword}
                  onConfirmationChange={setConfirmation}
                  onRememberMeChange={setRememberMe}
                  onModeChange={changeAuthMode}
                  onSubmit={(event) => void submitPasswordAuth(event)}
                />
              </div>
            )}
          </div>
        </PageContainer>}
      </main>
      {!showIntro && !showAuthPage && (!approvedUser || !approvedUser.display_name.trim()) && <footer className="border-t border-ink/10 bg-white/80 py-6 text-center text-sm text-muted">
        <PageContainer>© {new Date().getFullYear()} Phronesis · Growing in faith and wisdom.</PageContainer>
      </footer>}
    </div>
  )
}

export default App
