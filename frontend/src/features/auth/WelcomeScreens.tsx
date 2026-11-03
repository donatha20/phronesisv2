type WelcomeScreensProps = {
  onGetStarted: () => void
  onSignIn: () => void
}

export function CrossMark({ className = '' }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 48 64" className={className} fill="none">
    <path d="M22 2h5v22h17v5H27v29h-5V29H5v-5h17V2Z" fill="currentColor" />
    <path d="M14 8h3v13h10v3H17v17h-3V24H4v-3h10V8Z" fill="currentColor" opacity=".72" />
  </svg>
}

function MountainScene({ onboarding = false }: { onboarding?: boolean }) {
  return <svg aria-hidden="true" className="absolute inset-0 size-full" viewBox="0 0 420 850" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id={onboarding ? 'welcome-sky' : 'splash-sky'} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor={onboarding ? '#71887e' : '#0b5145'} />
        <stop offset=".52" stopColor={onboarding ? '#213e38' : '#073b35'} />
        <stop offset="1" stopColor="#052f2d" />
      </linearGradient>
      <linearGradient id={onboarding ? 'welcome-hill' : 'splash-hill'} x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#67856d" /><stop offset="1" stopColor="#123e35" />
      </linearGradient>
    </defs>
    <path fill={`url(#${onboarding ? 'welcome-sky' : 'splash-sky'})`} d="M0 0h420v850H0z" />
    <circle cx="320" cy="182" r="112" fill="#e5cf88" opacity=".12" />
    <path d="m0 437 76-91 44 52 105-147 54 73 47-48 94 92v482H0V437Z" fill="#1c4941" opacity=".82" />
    <path d="m0 522 75-76 53 51 102-119 60 88 60-48 70 65v367H0V522Z" fill="#0e3e35" />
    <path d="m0 615 93-84 49 43 91-83 67 54 60-42 60 52v295H0V615Z" fill={`url(#${onboarding ? 'welcome-hill' : 'splash-hill'})`} />
    <path d="M0 696c64-37 113-46 177-26 58 18 103 13 156-13 30-15 59-19 87-15v208H0V696Z" fill="#07362f" />
    <path d="M0 764c94-33 173-25 241 6 59 27 117 29 179 2v78H0v-86Z" fill="#052f2d" />
    {onboarding && <g fill="#061e1b">
      <circle cx="324" cy="410" r="5" /><path d="m319 415 10 1 6 33h-21l5-34Z" />
      <path d="m320 447-8 25h4l8-19 6 19h4l-5-25h-9Z" />
    </g>}
  </svg>
}

export function SplashScreen() {
  return <section aria-label="Phronesis splash screen" className="welcome-screen splash-screen relative isolate flex min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden px-7 py-12 text-center text-white">
    <MountainScene />
    <div className="absolute inset-0 bg-gradient-to-b from-[#063c35]/20 via-transparent to-[#032923]/35" />
    <div className="relative z-10 flex flex-col items-center">
      <CrossMark className="splash-cross mb-5 h-16 w-12 text-[#e5ce86]" />
      <h1 className="font-serif text-[2.5rem] font-normal tracking-[.11em] sm:text-5xl">PHRONESIS</h1>
      <p className="mt-2 text-sm font-medium leading-6 text-white/90">Christian Mentorship &amp;<br />Discipleship Platform</p>
    </div>
    <p className="absolute bottom-[8vh] z-10 font-serif text-sm leading-6 tracking-wide text-white/90">Growing in wisdom.<br />Walking in purpose.<br />Living in Christ.</p>
    <span className="absolute bottom-3 z-10 h-1 w-32 rounded-full bg-white/75" />
  </section>
}

export function OnboardingScreen({ onGetStarted, onSignIn }: WelcomeScreensProps) {
  return <section aria-labelledby="onboarding-title" className="welcome-screen onboarding-screen relative isolate flex min-h-[100svh] w-full flex-col justify-end overflow-hidden px-7 pb-[max(3rem,env(safe-area-inset-bottom))] pt-10 text-white sm:px-10">
    <MountainScene onboarding />
    <div className="absolute inset-0 bg-gradient-to-b from-[#062b27]/5 via-[#062b27]/10 to-[#031e1b]/95" />
    <div className="absolute right-7 top-8 z-10 h-1 w-10 rounded-full bg-white/40" />
    <div className="relative z-10 mx-auto w-full max-w-md">
      <p className="text-sm font-medium text-white/75">Welcome to</p>
      <h1 id="onboarding-title" className="mt-1 font-serif text-4xl font-medium tracking-wide sm:text-5xl">PHRONESIS</h1>
      <p className="mt-4 max-w-xs text-base leading-7 text-white/90">Your journey of faith, growth and purpose starts here.</p>
      <button className="mt-8 inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[#e5ce86] px-6 py-4 text-base font-semibold text-[#173c32] shadow-lg shadow-black/20 transition hover:bg-[#f0dfa7] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f4e3a6]" onClick={onGetStarted}>
        Get Started <span aria-hidden="true">→</span>
      </button>
      <button className="mx-auto mt-4 block min-h-11 rounded-md px-4 text-sm font-medium text-white/90 underline decoration-white/50 underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={onSignIn}>I already have an account</button>
    </div>
    <span className="absolute bottom-3 left-1/2 z-10 h-1 w-32 -translate-x-1/2 rounded-full bg-white/75" />
  </section>
}
