# Project blueprint

## Current implementation status (Stage 8)

The repository implements the project foundation, Google-based account onboarding, daily devotionals/private reflections, personal growth goals, privacy-scoped prayer requests, assignment-based mentorship sessions, and recipient-scoped in-app notifications with a scheduled reminder command. Sessions reuse active mentor assignments and preserve records while revocation removes API access. The app has no seeded users, devotional content, fabricated progress, sample meetings, or fake notifications. See `ARCHITECTURE.md` for routes and `SECURITY_AND_PRIVACY.md` for privacy boundaries.

## Vision

Phronesis is a Christian Mentorship & Discipleship Platform for spiritual growth, everyday development, and meaningful relationships with mentors. The product direction is a calm, welcoming, responsive installable web app that gives equal weight to discipleship and personal development.

## Roles and planned capabilities

- **Mentee / Young Believer:** devotionals, reflections, goals, consent-based prayer requests, assigned mentorship sessions, relevant private notifications, and authorised resources.
- **Mentor / Senior Elder:** assigned mentee information, feedback, sessions and action items, relevant private notifications, and authorised intercession.
- **Curator / Media Creator:** permitted devotional and learning content creation and publishing.
- **Platform Administrator:** user approval, role assignment, moderation, access policy, and security audit review.

New registrations become mentees after verified email ownership (Google OIDC or email confirmation). Administrators assign mentor, curator, and platform-administrator roles; mentor access additionally requires an active assignment. Devotional access, mentee growth records, explicitly assigned mentor review, curator devotional authoring, administrator assignment controls, scoped prayer, assigned mentorship sessions, and in-app notifications are implemented; other listed capabilities remain planned.

## Product areas planned

Privacy-tiered prayer; assigned mentorship sessions; in-app notifications and command-driven reminders (implemented in Stage 8); broader mentorship matching; tiered learning resources; administrative moderation and auditing.

## Design principles

The light theme standard uses warm orange `#FF6422` for primary actions, soft blue `#729BE6` for secondary highlights, warm cream `#FFF9F3` for the canvas, white `#FFFFFF` for surfaces, charcoal `#263238` for primary text, and muted gray `#59636A` for supporting text. The frontend exposes these as semantic Tailwind design tokens in `frontend/src/styles.css`; legacy color-token names remain aliases for existing components. Inter is used for interface text and DM Serif Text for Scripture passages. The shell is responsive, keyboard navigable, and designed with visible focus indicators. Sign-in is enabled only when backend configuration is complete. No sample user data is shown.

## Implemented now

- React, TypeScript, Vite, Tailwind CSS 4 foundation.
- Responsive welcome page and shared Button, Card, PageContainer, TextField, and TextAreaField components, with a Vitest/React Testing Library component test.
- Web app manifest and metadata. No service worker or offline caching is enabled.
- Google OIDC server flow, verified Google subject/email, and server-side browser sessions.
- Pending, approved, rejected, and disabled account states, self-profile completion, admin-controlled role/status endpoints, and operator-only initial administrator provisioning.
- CSRF-protected session endpoints, exact-origin credentialed CORS, no-store account responses, and frontend sign-in/onboarding states.
- Django REST Framework API with a public `/api/v1/health/` endpoint and protected account APIs.
- Daily devotional reading, private reflections, reading completion and curator/admin devotional authoring.
- Five-sphere personal growth goals, owner-managed milestones and progress, explicit administrator-managed mentor assignments, assigned mentor review, feedback, and separate milestone sign-off history.
- Privacy-scoped prayer requests, assigned-mentor and explicit community sharing, community intercession, answered/archive lifecycle and metadata-only audit records.
- Assignment-backed mentorship sessions, time conflict checks, rescheduling/cancellation/completion, shared agendas, private/shared notes, and action items linked to mentee goals.
- Recipient-scoped in-app notification inbox/read state, fixed privacy-safe event copy, metadata-only notification audits, and idempotent command-generated session reminders.
- Curator Studio extends the existing devotional model with five-sphere/theme metadata, preview, creator-owned drafts, administrator review/return/approval/publication, archival, status history, reader filters, and generic review notifications.
- PostgreSQL-only runtime database configuration; isolated SQLite test settings are available only when explicitly selected.

## Not implemented

Live Google OAuth and browser-level production workflows were not independently verified in this environment; the latest operator-provided migration listing showed the existing PostgreSQL migrations applied, but each deployment target must be checked. Full production deployment, backup/recovery, operational scheduling, and end-to-end deployment checks remain outstanding. The reminder management command must be scheduled operationally; no task runner or external delivery channel is configured. Application administrators have no session content API, but direct database operators remain a trust boundary for plaintext private notes.
