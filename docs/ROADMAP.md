# Phronesis roadmap

This is the forward plan from the current state (Stages 1–12 complete) to a delivered platform that meets the *System Requirements Specification v1.0* and the large-screen mentee designs. `IMPLEMENTATION_PLAN.md` remains the record of what each finished stage delivered and how it was verified; this file says what comes next and in what order.

Status keys: ⬜ not started · 🟨 in progress · ✅ done

## How we work

- **One stage at a time, one branch per stage** (`stage-13-mentor-matching`, …), merged into `main` when its done-when checks pass.
- **Each stage ships backend, frontend and tests together.** No stage is done while a screen calls an API that doesn't exist or an API has no screen.
- **No fake numbers.** Every dashboard figure comes from a real API and has an empty state for a new user.
- **Privacy rules from `SECURITY_AND_PRIVACY.md` apply to every new feature:** metadata-only audit, generic notification copy, no-store responses for private data, assignment-scoped access.
- **At the end of each stage:** backend tests and `manage.py check` pass, `makemigrations --check` is clean, frontend type check, tests and build pass, migrations are reviewed against PostgreSQL, and `IMPLEMENTATION_PLAN.md` and `README.md` are updated.
- **New SRS deviations go in the decision log below**, not silently into code.

## Decision log

| # | Decision | Status |
|---|---|---|
| D1 | Sign-in stays server-side (Django sessions, Google OIDC) instead of Firebase with client-side tokens (FR-1.1). Update the SRS. | Agreed in principle |
| D2 | No free persona switching (FR-1.3). Admins get a read-only role access matrix; testers use demo accounts. | Implemented in 22 |
| D3 | The mentor accepts or declines mentorship requests; admins can still assign or revoke directly. | Implemented in 13 (default; owner can still change) |
| D4 | Pending mentorship requests expire after 7 days (`MENTORSHIP_REQUEST_EXPIRY_DAYS`, 1–30). | Implemented in 13 (default; owner can still change) |
| D5 | Google Drive uses the `drive.file` scope plus the Google Picker, not full-Drive browsing (avoids Google's restricted-scope security assessment). | Proposed |
| D6 | Video calls use Google Meet; the in-app "session room" is a companion panel, not our own video calling. | Proposed |
| D7 | Media is hosted elsewhere and referenced by URL; Phronesis does not store audio or video files. | Proposed |
| D8 | The community social feed (posts, likes, groups) and direct chat ("Message") are out of scope for v1 and moved to the backlog. | Default adopted (owner can still change) |
| D9 | Sphere progress % = completed milestones ÷ total milestones across that sphere's non-archived goals (completed goals ÷ goals when none have milestones). | Implemented in 13a |
| D10 | Scripture text is only published within publisher permission or from public-domain translations (e.g. KJV, WEB). | Proposed |
| D11 | Mentor "Success Rate", curator "Views" and admin "Uptime" tiles are replaced by measurable figures until analytics or monitoring exists. | Implemented in 13a and 22 |

## Dependency map

```mermaid
flowchart LR
  S0[0 Baseline] --> S1[13a Design shell]
  S1 --> S13[13 Mentor matching]
  S13 --> S14[14 Mentee experience]
  S0 --> GV[Google app verification<br/>runs in parallel]
  S14 --> S15[15 Encryption]
  S15 --> S16[16 Google connection]
  GV --> S16
  S16 --> S17[17 Calendar + Meet]
  S16 --> S18[18 Drive]
  S18 --> S19[19 Library + cohorts]
  S19 --> S20[20 Media hub]
  S17 --> S21[21 Session room]
  S20 --> S22[22 Role dashboards + governance]
  S21 --> S22
  S22 --> S23[23 Production readiness]
  S23 --> S24[24 Pilot launch]
```

## Phase A — Foundation

### 🟨 Stage 0 — Baseline and housekeeping
Progress 2026-11-03: baseline committed on `main`; development PostgreSQL migrations verified with nothing pending; full test suites passing. Remaining: Google verification request (owner action) and decisions D3, D4, D8.

- Make the first git commit of the current work and set up `main` as the default branch.
- Confirm all migrations are applied on the development PostgreSQL database (`showmigrations`, `migrate --plan`).
- Start the Google Cloud OAuth consent-screen verification for Calendar and `drive.file`. It can take weeks, so it runs alongside Phases A–B.
- Confirm decisions D3, D4 and D8.

**Done when:** a clean commit exists, the migration state has been verified, and the verification request has been submitted.

### ✅ Stage 13a — Design shell
Build the shared look from the mentee designs once, so every later stage reuses it:
- App shell: sidebar, top bar with notifications and profile menu, page header.
- Icons, progress ring, stat tile, section card and empty state. Tabs and filter chips move to Stage 14, where the pages that use them are built.
- Restyle the existing dashboard and navigation for all four roles using real data that already exists.

Done 2026-11-03 on `stage-13a-design-shell`; see `IMPLEMENTATION_PLAN.md`.

**Done when:** every existing page renders inside the new shell on desktop and phone widths and existing tests pass.

## Phase B — Core discipleship journey

### ✅ Stage 13 — Mentor directory and matching
SRS: FR-8.1, FR-8.2, FR-4.1 (scripture focus), UC-ME04
- `MentorProfile` (bio, focus spheres, years in ministry, verified flag, accepting requests) and `AvailabilitySlot`.
- `MentorshipRequest`: the mentee requests, the mentor accepts or declines (D3), requests expire (D4). Accepting creates the existing `MentorAssignment` in the same transaction.
- Admin mentor verification queue; governance audit events; notifications for requests and decisions.
- `scripture_focus` on sessions; the mentee books a session from the mentor's available times.
- Screens: Find a Mentor, the Mentorship page's "no mentor yet" and "request pending" states, mentor profile editor, mentor requests list, admin verification queue.

**Done when:** a new mentee can find a verified mentor, request them, be accepted, and book a session without any admin action.

Done 2026-11-03 on `stage-13-mentor-matching`; see `IMPLEMENTATION_PLAN.md`.

### ✅ Stage 14 — Complete the mentee experience
Delivered in five parts: ✅ 14a Devotion (2026-11-03) · ✅ 14b Life Spheres (2026-11-03) · ✅ 14c Prayer Vault (2026-11-04) · ✅ 14d Profile & Settings (2026-11-04) · ✅ 14e Sessions and Notifications (2026-11-04).

SRS: FR-2.1–2.3, FR-3.2–3.3, FR-5.1–5.3, UC-ME01–03, UC-MR01, UC-MR04
- Shared tabs and filter chips components.
- Devotion: mark complete, streak on the devotion page, memory verse, Saved devotions, an elder commentary field; mentors may author devotions through the existing review flow.
- Life Spheres: progress % (D9), goal detail and editor with milestones, scripture anchor and target date.
- Prayer Vault: a new-prayer form with a clear privacy choice, privacy shown on every card, mark answered with testimony, and confidential mentor encouragement comments.
- Profile (My Journey) with real counts; Settings page (account, privacy, preferences; Integrations placeholder until Stage 16).
- Restyle Devotion, Life Spheres, Prayer Vault, Sessions, Notifications to the designs.

**Done when:** all 12 mentee design screens are implemented with real data, except Media Hub and Library (Phase D).

## Phase C — Security and Google Workspace

### ✅ Stage 15 — Encryption foundation
SRS: FR-9.1, FR-5.1 ("Private (Encrypted)")
- Field-level AES-256-GCM encryption with versioned keys from the environment, and a key-rotation command.
- Encrypt private prayer content and, later, stored Google tokens.
- Admin security view showing the encryption key status, never the key itself.

**Done when:** private prayers are unreadable in the database, readable through the API by their owner only, and rotation is tested.

Done 2026-11-04 on `stage-15-encryption`. Scope widened to all prayer text, encouragements, reflections and session notes; Google token encryption follows in Stage 16 on the same field.

### ✅ Stage 16 — Google account connection
SRS: FR-1.2
- Incremental authorisation: request Calendar or Drive scopes only when a feature first needs them.
- Encrypted refresh-token storage, token refresh, disconnect and revoke.
- Settings → Integrations shows each service's connected status.

**Done when:** a user can connect and disconnect Calendar and Drive separately, and revoking at Google is handled gracefully.

Built and tested 2026-11-04 on `stage-16-google-connection` with Google's endpoints simulated. A live end-to-end connection still needs the owner's Google Cloud setup (APIs enabled, scopes on the consent screen, second redirect URI) and is not yet verified.

### ✅ Stage 17 — Calendar and Meet
SRS: FR-4.2, FR-4.3, UC-GW02, UC-GW03, UC-MR03
- Booking, rescheduling and cancelling a session updates a Google Calendar event with a Meet link, reminders and attendees.
- One-click instant Meet room for urgent prayer.
- "Join Session" uses the generated link.

**Done when:** booking in Phronesis produces a calendar invite with a working Meet link for both participants.

Built and tested 2026-11-04 on `stage-17-calendar-meet` with the Calendar API simulated. A live invite and Meet link still need the owner's Google Cloud setup from Stage 16.

### ✅ Stage 18 — Drive exports and picker
SRS: FR-3.4, FR-4.5, FR-7.3, FR-7.4, UC-GW01, UC-MR02
- Export a 5 Life Spheres growth plan and session minutes as formatted documents to Drive.
- Pick Drive files with the Google Picker (D5); create folders and upload study notes, with delete confirmation.
- Exports are recorded in the audit log.

**Done when:** a mentee exports their growth plan and a mentor exports session minutes, and both appear in their Drive.

Built and tested 2026-11-04 with the Drive API simulated. The Google Picker for choosing existing Drive files moves to Stage 19, where the Library uses it.

## Phase D — Content

### ✅ Stage 19 — Resource library and cohorts
SRS: FR-7.1, FR-7.3, UC-CU02, UC-MR05, UC-ME06
- `Cohort` and membership; access tiers Open Public, Registered Disciples, Elders Only and Enrolled Cohort, enforced on the backend.
- Resources from uploaded files or Drive links, with sphere metadata, categories, search and bookmarks.
- Curator and mentor publishing goes through the existing review workflow.

**Done when:** each tier is only visible to the right people, and the Library design screen is implemented.

Done 2026-11-04 on `stage-19-library`. Simplified from the plan: Library items publish immediately (authors are already trusted roles) with administrator moderation through reports, rather than the devotional review queue. Drive calls are tested with the API simulated.

### ✅ Stage 20 — Media hub
SRS: FR-6.1–6.3, UC-CU01, UC-CU03, UC-ME06
- Episodes (audio or video URL, host, category, scripture focus, show notes, study outline, discussion guide) and series.
- Player with 0.75×–2.0× speed and seeking, plus a mini-player that keeps playing while you move between pages.
- Curator upload and series management with review.

**Done when:** the Media Hub design screen and player work, and a curator can publish an episode into a series.

Done 2026-11-04 on `stage-20-media-hub`. Episodes publish immediately (UC-CU01) rather than through review.

## Phase E — Live sessions, roles and governance

### ✅ Stage 21 — Session room
SRS: FR-4.4, UC-ME05
- A companion panel next to Meet: shared scripture, session timer, live shared notes, and action items. The live sync method is decided at the start of this stage.

**Done when:** both participants see the same notes and action items update during a session.

Done 2026-11-04 on `stage-21-session-room`; live sync is 5-second polling.

### ✅ Stage 22 — Role dashboards and governance
SRS: FR-9.2, UC-AD01–03, mentor, curator and admin dashboards
- Mentor, curator and admin dashboards with real, measurable figures (D11), plus their inner screens.
- One append-only security audit log covering access changes, exports and profile updates, with an admin Security tab.
- Content moderation: remove flagged items, manage library tier entitlements.
- Read-only admin "view as role" (D2).

**Done when:** every SRS use case for mentor, curator and admin is reachable from its dashboard.

Done 2026-11-04 on `stage-22-governance`. The audit log keeps the existing per-feature audit tables and makes the governance log (which now carries exports, connections, publications and profile updates) the single append-only security trail.

## Phase F — Launch

### 🟨 Stage 23 — Production readiness
Code side done 2026-11-04 (rate limits, shared cache, logging, scheduler command, skip link, `check --deploy` clean apart from optional HSTS flags, deployment checklist). Remaining for the owner: hosting, domain and TLS, SMTP, scheduled job, backups and monitoring — see `SETUP_GUIDE.md`. Browser end-to-end tests are not set up because no browser automation tool is installed in this environment.

- Hosting, domain, TLS, HSTS, static files, SMTP; ingress rate limits on authentication routes.
- Scheduler for session reminders and request expiry; backups with a tested restore; monitoring and log redaction.
- End-to-end browser tests of the main journeys for each role; accessibility review; `check --deploy` clean.

### ⬜ Stage 24 — Pilot launch
- Pilot with a small group of mentors and mentees from one church; collect feedback; fix issues; update the SRS with every agreed deviation.

## Backlog (after v1)
Community social feed and groups (needs a moderation design) · direct chat · achievements and badges · email or push notifications · offline mode · analytics (views, engagement) with a privacy review.

## Requirement traceability

| SRS | Stage | | SRS | Stage |
|---|---|---|---|---|
| FR-1.1 | ✅ done (D1) | | FR-5.1 | ✅ partial → 14, 15 |
| FR-1.2 | 16 | | FR-5.2–5.3 | ✅ done → 14 |
| FR-1.3 | 22 (D2) | | FR-6.1–6.3 | 20 |
| FR-2.1–2.2 | ✅ done → 14 | | FR-7.1 | 19 |
| FR-2.3 | 14 | | FR-7.2–7.4 | 18 (D5), 19 |
| FR-3.1–3.3 | ✅ done → 14 | | FR-8.1–8.2 | 13 |
| FR-3.4 | 18 | | FR-9.1 | 15 |
| FR-4.1 | ✅ partial → 13 | | FR-9.2 | 22 |
| FR-4.2–4.3 | 17 | | | |
| FR-4.4 | 21 | | | |
| FR-4.5 | 18 | | | |
