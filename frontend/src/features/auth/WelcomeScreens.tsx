import { useRef, useState, type ReactNode } from 'react'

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

/** Tall scene for phones: mountains under a soft sun, a small walker on the ridge. */
function PortraitScene({ walker }: { walker: boolean }) {
  return <svg aria-hidden="true" className="intro-scene intro-scene-portrait" viewBox="0 0 420 850" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="portrait-sky" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#0b5145" /><stop offset=".55" stopColor="#073b35" /><stop offset="1" stopColor="#052f2d" /></linearGradient>
      <linearGradient id="portrait-hill" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#67856d" /><stop offset="1" stopColor="#123e35" /></linearGradient>
      <radialGradient id="portrait-sun"><stop stopColor="#f1dc98" stopOpacity=".5" /><stop offset="1" stopColor="#f1dc98" stopOpacity="0" /></radialGradient>
    </defs>
    <path fill="url(#portrait-sky)" d="M0 0h420v850H0z" />
    <circle cx="300" cy="230" r="150" fill="url(#portrait-sun)" />
    <path d="m0 437 76-91 44 52 105-147 54 73 47-48 94 92v482H0V437Z" fill="#1c4941" opacity=".82" />
    <path d="m0 522 75-76 53 51 102-119 60 88 60-48 70 65v367H0V522Z" fill="#0e3e35" />
    <path d="m0 615 93-84 49 43 91-83 67 54 60-42 60 52v295H0V615Z" fill="url(#portrait-hill)" />
    <path d="M0 696c64-37 113-46 177-26 58 18 103 13 156-13 30-15 59-19 87-15v208H0V696Z" fill="#07362f" />
    <path d="M0 764c94-33 173-25 241 6 59 27 117 29 179 2v78H0v-86Z" fill="#052f2d" />
    {/* A slim figure walking up the ridge toward the light. */}
    {walker && <g fill="#061e1b"><circle cx="322" cy="503" r="3.2" /><path d="M319.6 507.5h4.8l2.2 13.5h-9.2Z" /><path d="m318.2 520.5-3.6 11h2.2l3.8-8.6 2.6 8.6h2.2l-2.6-11Z" /></g>}
  </svg>
}

/** Wide scene for tablets and desktops: the same mountains, drawn for a landscape frame. */
function WideScene() {
  return <svg aria-hidden="true" className="intro-scene intro-scene-wide" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice">
    <defs>
      <linearGradient id="wide-sky" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#0d5649" /><stop offset=".6" stopColor="#073b35" /><stop offset="1" stopColor="#052f2d" /></linearGradient>
      <linearGradient id="wide-hill" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#5f7f68" /><stop offset="1" stopColor="#123e35" /></linearGradient>
      <radialGradient id="wide-sun"><stop stopColor="#f1dc98" stopOpacity=".42" /><stop offset="1" stopColor="#f1dc98" stopOpacity="0" /></radialGradient>
    </defs>
    <path fill="url(#wide-sky)" d="M0 0h1440v900H0z" />
    <circle cx="1040" cy="330" r="260" fill="url(#wide-sun)" />
    <path d="M0 560 180 400l120 70 220-170 120 80 140-60 200 120 180-110 140 90 140-60v540H0Z" fill="#1c4941" opacity=".82" />
    <path d="M0 640 160 540l140 60 180-130 160 120 180-70 180 90 180-90 260 100v280H0Z" fill="#0e3e35" />
    <path d="M0 730 200 640l140 50 180-90 180 80 180-60 200 80 180-60 180 60v200H0Z" fill="url(#wide-hill)" />
    <path d="M0 800c240-40 420-30 640-10s460-10 800-30v140H0Z" fill="#07362f" />
    <path d="M0 850c300-30 600-20 900 0 250 16 400 0 540-10v60H0Z" fill="#052f2d" />
  </svg>
}

export function IntroScene({ walker = false }: { walker?: boolean }) {
  return <><PortraitScene walker={walker} /><WideScene /><span className="intro-scene-shade" aria-hidden="true" /></>
}

const features = [
  { title: 'Daily devotions', text: 'Scripture, reflection and application each day, with a private journal.' },
  { title: 'Grow in five life spheres', text: 'Faith, calling, relationships, stewardship and wellbeing, with goals you can track.' },
  { title: 'Walk with a mentor', text: 'Find a mentor, book sessions, pray together and meet on Google Meet.' },
]

/** Left half of the large-screen layout: the scene, the mark, the motto and what Phronesis offers. */
export function BrandPanel({ className = '' }: { className?: string }) {
  return <aside className={`brand-panel ${className}`} aria-label="About Phronesis">
    <IntroScene />
    <div className="brand-panel-copy">
      <div className="flex items-center gap-3"><CrossMark className="h-11 w-8 text-[#e5ce86]" /><span className="font-serif text-2xl tracking-[.14em]">PHRONESIS</span></div>
      <p className="mt-8 max-w-md font-serif text-3xl leading-snug xl:text-4xl">Growing in wisdom. Walking in purpose. Living in Christ.</p>
      <ul className="mt-10 grid max-w-md gap-5">{features.map((feature) => <li key={feature.title} className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#e5ce86]" aria-hidden="true" /><span><strong className="block font-semibold">{feature.title}</strong><span className="text-sm leading-6 text-white/75">{feature.text}</span></span></li>)}</ul>
    </div>
    <nav aria-label="About" className="brand-panel-links"><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
  </aside>
}

export function SplashScreen() {
  return <section aria-label="Phronesis splash screen" className="welcome-screen splash-screen relative isolate flex min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden px-7 py-12 text-center text-white">
    <IntroScene />
    <div className="relative z-10 flex flex-col items-center">
      <CrossMark className="splash-cross mb-6 h-16 w-12 text-[#e5ce86]" />
      <h1 className="font-serif text-[2.5rem] font-normal tracking-[.11em] sm:text-5xl lg:text-6xl">PHRONESIS</h1>
      <p className="mt-3 text-sm font-medium leading-6 text-white/90 sm:text-base">Christian Mentorship &amp; Discipleship Platform</p>
    </div>
    <p className="absolute bottom-[max(8vh,env(safe-area-inset-bottom))] z-10 font-serif text-sm leading-6 tracking-wide text-white/90 sm:text-base">Growing in wisdom.<br />Walking in purpose.<br />Living in Christ.</p>
  </section>
}

type Slide = { eyebrow?: string; title: ReactNode; text: string }
const slides: Slide[] = [
  { eyebrow: 'Welcome to', title: 'PHRONESIS', text: 'Your journey of faith, growth and purpose starts here.' },
  { title: 'Grow a little every day', text: 'Daily devotions with a private journal, and goals across the five spheres of life.' },
  { title: 'Walk with a mentor', text: 'Find a mentor, book sessions, pray together and meet on Google Meet.' },
]

export function OnboardingScreen({ onGetStarted, onSignIn }: WelcomeScreensProps) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const goTo = (next: number) => track.current?.scrollTo({ left: next * track.current.clientWidth, behavior: 'smooth' })
  return <section aria-labelledby="onboarding-title" className="welcome-screen onboarding-screen intro-split">
    <BrandPanel className="intro-brand" />
    <div className="intro-content">
      <button type="button" className="intro-skip" onClick={onSignIn}>Skip</button>
      <div className="intro-copy">
        <h1 id="onboarding-title" className="intro-desktop-title">Welcome to Phronesis</h1>
        <p className="intro-desktop-text">A Christian mentorship and discipleship platform for your church: daily devotions, growth goals and mentors who walk with you.</p>
        {/* Phones: swipe through three short slides. Large screens show the first slide's words in the heading above. */}
        <div ref={track} className="intro-slides" aria-roledescription="carousel" aria-label="What Phronesis offers" onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}>
          {slides.map((slide, position) => <div key={position} className="intro-slide" role="group" aria-roledescription="slide" aria-label={`${position + 1} of ${slides.length}`}>
            {slide.eyebrow && <p className="text-sm font-medium text-white/75">{slide.eyebrow}</p>}
            <p className={position === 0 ? 'mt-1 font-serif text-4xl font-medium tracking-wide sm:text-5xl' : 'font-serif text-3xl font-medium leading-tight sm:text-4xl'}>{slide.title}</p>
            <p className="mt-4 max-w-xs text-base leading-7 text-white/90">{slide.text}</p>
          </div>)}
        </div>
        <div className="intro-dots" role="group" aria-label="Choose a slide">{slides.map((_, position) => <button key={position} type="button" aria-label={`Show slide ${position + 1}`} aria-current={index === position ? 'true' : undefined} onClick={() => goTo(position)} />)}</div>
        <button className="intro-primary" onClick={onGetStarted}>Get Started <span aria-hidden="true">→</span></button>
        <button className="intro-secondary" onClick={onSignIn}>I already have an account</button>
      </div>
    </div>
  </section>
}
