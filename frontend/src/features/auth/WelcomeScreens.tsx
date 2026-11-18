type WelcomeScreensProps = {
  onGetStarted: () => void
  onSignIn: () => void
}

/** The Phronesis cross: one clean mark, drawn once and used everywhere (also the browser icon). */
export function CrossMark({ className = '' }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 40 56" className={className} fill="currentColor">
    <rect x="17" y="0" width="6" height="56" rx="1.5" />
    <rect x="5" y="14" width="30" height="6" rx="1.5" />
  </svg>
}

const PRONUNCIATION = '/frəˈniːsɪs/'
const MEANING = 'Practical wisdom: knowing what is right, and how to do it.'

/** Two thin gold lines crossing off-centre; the only decoration on the intro screens. */
function Lines() {
  return <span className="intro-lines" aria-hidden="true" />
}

/** The brand side of the large-screen layout; on phones it is only the lines behind the welcome screen. */
export function BrandPanel({ className = '' }: { className?: string }) {
  return <aside className={`brand-panel ${className}`} aria-label="About Phronesis">
    <Lines />
    <a href="/about" className="brand-panel-mark"><CrossMark className="h-7 w-5 text-[#e5ce86]" /><span>Phronesis</span></a>
    <p className="brand-panel-quote"><span className="quote-word">phronesis</span><i>{PRONUNCIATION}</i><span className="quote-text">{MEANING}</span></p>
    <nav aria-label="About" className="brand-panel-links"><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
  </aside>
}

export function SplashScreen() {
  return <section aria-label="Phronesis splash screen" className="welcome-screen splash-screen">
    <Lines />
    <div className="splash-center">
      <CrossMark className="splash-cross h-12 w-9 text-[#e5ce86]" />
      <h1 className="wordmark">Phronesis</h1>
      <p className="wordmark-ipa">{PRONUNCIATION}</p>
    </div>
  </section>
}

export function OnboardingScreen({ onGetStarted, onSignIn }: WelcomeScreensProps) {
  return <section aria-labelledby="onboarding-title" className="welcome-screen onboarding-screen intro-split">
    <BrandPanel className="intro-brand" />
    <div className="intro-content">
      <div className="intro-copy">
        <CrossMark className="intro-cross h-9 w-6 text-[#e5ce86]" />
        <h1 id="onboarding-title" className="intro-title"><span className="only-phone wordmark">Phronesis</span><span className="only-desktop">Welcome</span></h1>
        <p className="intro-gloss only-phone"><i>{PRONUNCIATION}</i> {MEANING}</p>
        <button className="intro-primary" onClick={onSignIn}>Sign in</button>
        <button className="intro-secondary" onClick={onGetStarted}>Create an account</button>
      </div>
    </div>
  </section>
}
