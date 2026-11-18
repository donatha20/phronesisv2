import type { ReactNode } from 'react'
import { CrossMark } from '../auth/WelcomeScreens'

export type PublicPath = '/about' | '/privacy' | '/terms'
export const publicPaths: PublicPath[] = ['/about', '/privacy', '/terms']

/*
 * DRAFT TEXT: replace every [bracketed] placeholder with your church's details and have someone responsible
 * for data protection review the Privacy and Terms pages before going live or submitting Google's review.
 */
const ORGANISATION = '[Church or ministry name]'
const CONTACT_EMAIL = '[contact email]'
const EFFECTIVE_DATE = '[effective date]'

function PublicShell({ children }: { children: ReactNode }) {
  return <div className="public-page">
    <header className="public-header">
      <a href="/about" className="public-brand flex min-w-0 items-center gap-2.5"><CrossMark className="h-7 w-5 shrink-0" /><span className="font-serif text-xl">Phronesis</span></a>
      <nav aria-label="Public" className="flex items-center gap-1 text-sm font-medium sm:gap-3">
        <a className="public-link" href="/about">About</a>
        <a className="public-link public-link-wide" href="/privacy">Privacy</a>
        <a className="public-cta" href="/">Sign in</a>
      </nav>
    </header>
    <main>{children}</main>
    <footer className="public-footer">
      <p>© {new Date().getFullYear()} {ORGANISATION} · Phronesis</p>
      <nav aria-label="Legal" className="flex gap-4"><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/">Sign in</a></nav>
    </footer>
  </div>
}

const rows = [
  { title: 'Devotions', text: 'A short reading each day, and a private place to reflect.' },
  { title: 'Mentoring', text: 'Meet with a mentor, plan sessions, keep notes together.' },
  { title: 'Prayer', text: 'Private by default. Share only what you choose.' },
]

function AboutPage() {
  return <PublicShell>
    <section className="public-hero">
      <span className="intro-lines" aria-hidden="true" />
      <div className="public-hero-copy">
        <p className="public-ipa"><span>phronesis</span> <i>/frəˈniːsɪs/</i></p>
        <h1>Practical wisdom: knowing what is right, and how to do it.</h1>
        <p className="public-lede">One quiet place for your church’s devotions, mentoring and prayer.</p>
        <a className="intro-primary public-open" href="/">Open Phronesis</a>
      </div>
    </section>
    <section className="public-section" aria-label="What is inside">
      <ul className="public-rows">{rows.map((row) => <li key={row.title}><h2>{row.title}</h2><p>{row.text}</p></li>)}</ul>
    </section>
    <section className="public-section public-note" aria-labelledby="google-title">
      <h2 id="google-title">Google</h2>
      <p>Signing in with Google is optional. If you connect Calendar, Phronesis adds your sessions to it with a Meet link. If you connect Drive, Phronesis only touches files it creates or you choose. Details are in the <a href="/privacy">privacy policy</a>.</p>
    </section>
  </PublicShell>
}

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return <PublicShell>
    <article className="public-section public-legal">
      <p className="public-draft">Draft: {ORGANISATION} must review this page before it is published.</p>
      <h1 className="public-h1">{title}</h1>
      <p className="text-sm text-muted">Effective {EFFECTIVE_DATE}</p>
      {children}
    </article>
  </PublicShell>
}

function PrivacyPage() {
  return <LegalPage title="Privacy Policy">
    <p className="public-p">Phronesis is operated by {ORGANISATION} for its members. This policy explains what information the platform keeps, why, who can see it, and the choices you have. Questions: {CONTACT_EMAIL}.</p>
    <h2 className="public-h3">Information we keep</h2>
    <ul className="public-list">
      <li><strong>Account details:</strong> your name, email address, role (mentee, mentor, curator or administrator) and account status. If you sign in with Google we receive your name, email address and Google account identifier.</li>
      <li><strong>What you write:</strong> prayer requests, devotional reflections, growth goals and progress, session agendas, notes and action items, and mentor encouragement.</li>
      <li><strong>Mentorship records:</strong> mentor requests and assignments, session times and status.</li>
      <li><strong>Security records:</strong> a log of sign-ins and administrative actions (who did what and when, never the content you wrote), and temporary counters that slow down repeated failed sign-ins.</li>
    </ul>
    <h2 className="public-h3">How it is protected</h2>
    <p className="public-p">Prayers, reflections, encouragement and session notes are encrypted in the database. Connections use HTTPS. Sign-in uses a secure session cookie and a security token cookie; we use no advertising or tracking cookies and no third-party analytics.</p>
    <h2 className="public-h3">Who can see what</h2>
    <ul className="public-list">
      <li>Private prayers, reflections and private notes are visible only to you.</li>
      <li>Your assigned mentor sees what you choose to share with them, your growth goals and your shared session notes.</li>
      <li>Administrators manage accounts, roles and content review. They see account and audit information, not your private writing.</li>
      <li>We do not sell your information or share it with anyone outside {ORGANISATION}, except the service providers that host the platform and send its emails.</li>
    </ul>
    <h2 className="public-h3">Google services</h2>
    <p className="public-p">Connecting Google is optional and you can disconnect at any time in Settings. With <strong>Google Calendar</strong> (calendar.events) Phronesis creates, updates and cancels events for your mentorship sessions, including Google Meet links. With <strong>Google Drive</strong> (drive.file) Phronesis can only access files it creates for you, such as exported growth plans or session minutes, and files you pick yourself. Phronesis does not read your other calendar events or Drive files.</p>
    <p className="public-p">Phronesis’s use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. Google access tokens are stored encrypted and are used only to provide the features you turned on.</p>
    <h2 className="public-h3">How long we keep it</h2>
    <p className="public-p">We keep your information while your account is active. Ask us to close your account and we will delete or anonymise your personal information within [number] days, except security records we must keep for [period].</p>
    <h2 className="public-h3">Your choices</h2>
    <ul className="public-list">
      <li>Update your name and password in your profile and settings.</li>
      <li>Export your growth plan and session minutes to your own Google Drive.</li>
      <li>Ask for a copy of your information, a correction, or deletion by writing to {CONTACT_EMAIL}.</li>
    </ul>
    <h2 className="public-h3">Changes</h2>
    <p className="public-p">We will post any change to this policy here and tell members about important changes in the app.</p>
  </LegalPage>
}

function TermsPage() {
  return <LegalPage title="Terms of Use">
    <p className="public-p">These terms apply to everyone who uses Phronesis, operated by {ORGANISATION}. By creating an account you agree to them.</p>
    <h2 className="public-h3">Who may use Phronesis</h2>
    <p className="public-p">Phronesis is for members of {ORGANISATION} and people invited by it. An administrator approves new accounts and may decline, suspend or close an account.</p>
    <h2 className="public-h3">Using it well</h2>
    <ul className="public-list">
      <li>Keep your password private and tell us if you think someone else has used your account.</li>
      <li>Treat others with honesty and respect. Do not share what someone told you in confidence without their consent.</li>
      <li>Do not upload anything unlawful, harmful or that you have no right to share.</li>
    </ul>
    <h2 className="public-h3">Mentorship is pastoral support, not professional advice</h2>
    <p className="public-p">Mentors are volunteers. Their guidance does not replace medical, psychological, legal or financial advice. If you or someone else is in danger, contact local emergency services.</p>
    <h2 className="public-h3">Content</h2>
    <p className="public-p">You keep ownership of what you write. You allow {ORGANISATION} to store and show it to the people you share it with. Devotionals, media and library materials remain the property of their authors.</p>
    <h2 className="public-h3">Availability and changes</h2>
    <p className="public-p">We aim to keep Phronesis available but cannot promise it will always be uninterrupted. We may change these terms and will post changes here.</p>
    <h2 className="public-h3">Contact</h2>
    <p className="public-p">{CONTACT_EMAIL}</p>
  </LegalPage>
}

export function PublicPage({ path }: { path: PublicPath }) {
  if (path === '/privacy') return <PrivacyPage />
  if (path === '/terms') return <TermsPage />
  return <AboutPage />
}
