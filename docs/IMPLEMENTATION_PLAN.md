# Implementation plan

## Stage 1 — Workspace and architecture

Completed: confirmed an empty workspace and selected React/TypeScript/Vite, Django REST Framework, PostgreSQL, and a manifest-only PWA foundation.

## Stage 2 — Project foundation

Completed: frontend shell and design tokens, PWA metadata, Django API skeleton, PostgreSQL environment configuration, CORS restrictions, health endpoint, baseline tests, and documentation.

Verification on 2026-10-28: frontend installation, type check, component test, and production build passed. Backend install, system check, health test, and migration-state check passed. The local PostgreSQL endpoint required a password that had not been configured, so production-database migration could not run.

## Stage 3 — Authentication and onboarding

Implemented: custom UUID account model; public email/password registration, login, email verification, and password reset; Google OAuth/OIDC code flow with state, nonce, PKCE, `google-auth` token verification and verified-email checks; database-backed sessions; CSRF-protected auth operations; self-profile completion; approved mentee onboarding; rejected/disabled states; admin-only elevated-role assignment and controlled first-admin provisioning; and frontend sign-in/account-state screens. Production SMTP, rate limiting, live Google OAuth, and PostgreSQL migration application remain operational prerequisites.

Automated verification uses test fixtures and explicitly selected `config.test_settings` with a temporary in-memory SQLite test database. Run `backend/.venv/Scripts/python.exe backend/manage.py test apps.accounts apps.core --settings=config.test_settings`. PostgreSQL remains the application's configured runtime database; its migrations have not been exercised in this environment.

Verification on 2026-10-28: frontend type check, six UI tests, and production build passed. Backend default/test-settings system checks passed, 24 account/core tests passed, the migration-state check reported no changes, and `pip check` found no dependency conflicts.

Acceptance still pending outside automated checks: configure Google OAuth consent/client settings for the intended public audience; configure authenticated production email delivery and ingress rate limits; configure PostgreSQL; complete real Google and email-registration browser flows; verify production HTTPS, same-site cookies, exact CORS/CSRF origins, callback URL, proxy log redaction, and PostgreSQL migrations.

## Stage 4 - Daily devotionals and personal reflections

Implemented: published devotional reader, previous devotional list, curator/administrator draft management, private per-user reflection create/update/delete/history, idempotent reading completion, and personal completion history with application-local streak summaries. Backend permissions, content visibility, uniqueness constraints, CSRF, no-store response headers, and automated tests are in place. No seed content is included. See `ARCHITECTURE.md` and `SECURITY_AND_PRIVACY.md`.

Verification on 2026-10-28: frontend install reported up to date with zero audit vulnerabilities; TypeScript check, 11 frontend tests, and production build passed. Backend requirements were already satisfied in the isolated virtual environment; `pip check` passed; Django system check passed; 44 account/core/devotional tests passed; and `makemigrations --check --dry-run` found no changes. PostgreSQL migration planning was blocked because the local server at `127.0.0.1:5432` requires a password that is not configured. The test database is explicitly in-memory SQLite and does not substitute for PostgreSQL validation.

Next core stages: privacy-controlled prayer, broader mentorship workflows, resources, and personal discipleship plans. Each feature needs server-side authorization and privacy tests before its UI is available.

## Stage 5 - Personal growth goals and mentor accountability

Implemented: five-sphere goal management, milestone create/edit/delete and mentee completion, progress history, overview and overdue status, explicit administrator-managed mentor assignments, assignment-scoped mentor reviews, append-only feedback and milestone sign-off records. Administrators manage assignment records without access to growth content. Curators receive no growth access. See `ARCHITECTURE.md` and `SECURITY_AND_PRIVACY.md`.

Verification on 2026-10-28: 59 backend account/core/devotional/growth tests passed; Django system check and migration-state check passed; `pip check` found no dependency conflicts. Frontend dependency installation reported up to date, TypeScript check, 15 tests, and production build passed. PostgreSQL migration planning remains blocked until the local database password is configured.

## Stage 6B - Prayer and intercession

Implemented: private owner prayer history with status, visibility and date filters; mentee sharing with the current assigned mentor; explicit community sharing for approved mentees/mentors; owner answer/testimony and archive actions; community intercession support; metadata-only audit events; no-store API responses; responsive prayer UI and permission/lifecycle tests. No sample prayer data is seeded. The user confirmed the prayer migration applied to the development PostgreSQL database; automated tests continue to use isolated SQLite.

Verification on 2026-10-28: Django system check passed; all 64 backend tests passed under `config.test_settings`; `makemigrations --check --dry-run` reported no changes; `pip check` found no broken requirements; frontend TypeScript check passed, all 17 tests passed, and the production build passed. PostgreSQL service was running and port 5432 reachable, but the process had no configured password and `psql` was unavailable; the user later confirmed running the prayer migration.

## Stage 6 - Administration and production readiness

Plan: add moderation and minimized audit records; review deployment, monitoring, backups, accessibility, rate limiting, and security. Add end-to-end browser tests once stable user flows and credentials are available.

## Stage 7 - Mentorship sessions and meeting notes

Implemented: assignment-backed session scheduling/history; time-zone aware date entry/display and overlap checks; accept/decline rescheduling; cancellation and completion; shared agenda; author-only private and participant-shared notes; follow-up action items linked only to the mentee's existing goals; metadata-only audit records; responsive session dashboard and no-store API responses. Assignment revocation immediately removes both participants' API access while stored records remain. No notifications, generated links, conferencing, exports, or administrator session-content route are provided.

Verification on 2026-10-28: all 72 backend tests passed with explicit test-only SQLite; Django system check, migration consistency, and `pip check` passed. Frontend type check passed, all 19 tests passed, frontend dependencies are installed, and the production build passed. PostgreSQL session migrations `mentorship_sessions.0001`–`0003` have not been applied to PostgreSQL. The PostgreSQL service was running and port 5432 reachable, but this process had no password and `psql` was unavailable. The user should run the documented migrate command from `backend/` to verify those migrations on the development database.

## Later

Live counselling rooms, advanced Meet/Calendar automation, Drive exports, streaming, cohorts, and advanced offline support are deferred.

## Stage 8 - Notifications and reminders

Implemented: recipient-scoped notification inbox and unread count; mark-one/read-all operations; fixed privacy-safe copy and metadata audit records; deduplicated notifications for session invitations, reschedule requests and decisions, cancellation, action-item changes, supported growth feedback/sign-off events, mentor-only prayer sharing, and community prayer support; idempotent upcoming-session reminder command with a configurable 1–168 hour window (default 24); authenticated navigation indicator, responsive inbox, and protected resource deep links that recheck permissions. No email, SMS, push, or background worker is configured.

Verification on 2026-10-28: backend system check passed; 80 backend tests passed using explicit test-only SQLite; migration consistency check reported no model changes; `pip check` found no broken requirements. Frontend TypeScript check passed, all 24 tests passed, and the production build passed. `git diff --check` passed. PostgreSQL was running and TCP port 5432 reachable, but no database credentials were configured in this process and `psql` was unavailable; no PostgreSQL connection or migration was attempted. PostgreSQL status for the prior session migrations `mentorship_sessions.0001`–`0003` remains as reported in Stage 7 (unapplied); notifications migration `notifications.0001` is also pending PostgreSQL review/application. No PostgreSQL-backed test was run.

Manual follow-up: configure the intended development PostgreSQL connection securely, inspect `showmigrations` output, apply pending migrations without resetting data, and verify the final migration state. Schedule `create_session_reminders` with Windows Task Scheduler or another trusted scheduler using the documented backend virtual environment and configuration. No automatic reminder execution is active until scheduled.

## Stage 9 - Curator Studio and publishing workflow

Implemented: extended the existing devotional model and management APIs with theme, the five life spheres, reading time, practical application, lifecycle timestamps and status history; built a responsive Curator Studio with draft editing, content filters, preview, and reader integration. Curators can manage their own drafts and returned content, submit for review, and archive their own published work. Administrators review submissions in a dedicated Content Review screen and can atomically approve and publish them for mentees, or return them with a note. Published content is visible on or after its publication date. Generic review outcome notifications link to protected Studio detail. Public reader routes and search filters expose published items only. Creator-supplied Scripture references are not verified and the application supplies no Bible quotations.

Verification on 2026-10-29: Django system check passed; all 83 backend tests passed under explicit test-only SQLite; `makemigrations --check --dry-run` reported no changes; `pip check` found no dependency conflicts. Frontend TypeScript check passed, all 25 tests passed, and the production build passed. The PostgreSQL service is running and port 5432 is reachable, but this process has no database connection variables/password and `psql` is unavailable. No connection or migration was attempted. `devotionals.0002`, `notifications.0002`, and the previously reported mentorship-session migrations `0001`–`0003` and `notifications.0001` remain unverified/pending PostgreSQL inspection. Automated SQLite tests are not PostgreSQL verification.


## Current readiness notes (Stages 10-12)

Stage 10 implemented account governance, last-administrator protection, live administrative summaries, mentor assignment controls, and metadata-only governance audit events. The operator-provided PostgreSQL output showed `accounts.0002_governanceauditevent` applied and no pending migrations. This audit environment has no PostgreSQL credentials, so that database status was not independently rechecked.

Stage 11 reviewed cross-feature coverage and added integration assertions for pending-to-approved mentor access and administrator-created assignment access/revocation. Automated suites pass, but there is no browser automation available in this environment; Google OAuth tests mock provider verification.

Stage 12 readiness audit: runtime `DJANGO_DEBUG` now defaults off and requires a configured secret unless local debug is explicitly enabled; test-only settings opt into local debug explicitly. The manifest/icon theme metadata is aligned with the frontend palette. There is no service worker/offline cache or scheduler, the health endpoint is liveness-only, and production backup/restore and TLS/proxy operations remain deployment responsibilities. `check --deploy` still reports missing HSTS configuration. See `README.md` and `SECURITY_AND_PRIVACY.md` for setup and limitations.

## Stage 0 (roadmap) - Baseline

Forward planning now lives in `ROADMAP.md`. Baseline fixes before the first commit:
- `GET /growth/mentee/mentor/` returned an empty body instead of JSON `null` when a mentee had no active mentor, so the Growth page failed for unassigned mentees. It now returns `null`.
- Two settings tests cleared `DJANGO_DEBUG` and related variables, but the developer's local `.env` refilled them, so the tests failed on any machine with a `.env`. They now set empty values, which `.env` loading does not override.
- `CuratorStudio` called `errText` with a missing argument, which broke `npm run build` (the `check` script does not use the build tsconfig). The list-load error now has its own message.

Verification on 2026-11-03: all 116 backend tests passed under `config.test_settings`; Django system check, `makemigrations --check` and `pip check` passed. Frontend type check, all 38 tests and the production build passed. On the development PostgreSQL database, `notifications.0003` was pending; `sqlmigrate` showed it is a no-op (choice changes only), it was applied, and `migrate --plan` now reports no planned operations.

## Stage 13a (roadmap) - Design shell

Implemented: the large-screen design's app shell for all four roles. A white sidebar with line icons from 1024px, and a bottom bar with a "More" menu below that; previously mentees between 640px and 1023px had no navigation. A desktop top bar with the notification bell (unread dot) and an account menu that holds Sign out. One per-role navigation definition (`lib/navigation.ts`) replaces three separately maintained lists and the duplicate top tab bar. Shared components: `Icon`, `ProgressRing`, `StatTile`, `SectionCard`, `EmptyState`, `AccountMenu`. The mentee dashboard follows the design: greeting hero with the daily memory verse, today's devotion with a date tile, progress rings for the five spheres (decision D9), next mentor session, and active prayer count. Mentor, curator and administrator dashboards use the shared components with the same data as before; the administrator "User roles" tile, which always showed 4, is replaced by pending approvals with a link to review accounts. Removed 57 lines of unused CSS from the earlier shell.

Verification on 2026-11-03: frontend type check, all 45 tests (7 new: per-role navigation, account menu sign-out, dashboard figures, administrator tiles) and the production build passed. Rendered each role at 1440px, the mentee view at 820px, and at a true 390px phone width (inside an iframe, because headless Edge will not go below 492px) using a temporary preview page with a faked API; no database or accounts were touched, and the preview files were removed. No backend changes.

## Stage 13 (roadmap) - Mentor directory and matching

Implemented: new `apps.mentorship` app with mentor profiles, weekly availability and mentorship requests (see `ARCHITECTURE.md`). Mentees browse verified mentors by sphere and send one request at a time; the requested mentor accepts or declines (decision D3), and acceptance creates the existing `MentorAssignment` in one locked transaction with a governance audit event, so all assignment-backed features open at once. Requests expire after 7 days by default (D4), with an idempotent `expire_mentorship_requests` command. Administrators verify profiles in a new Mentor Verification screen. Three generic notification kinds cover received, accepted and declined requests; withdrawal, decision and expiry invalidate the mentor's request notification. Sessions gain an optional Scripture focus (FR-4.1), and the mentee's booking form offers the mentor's usual times. Navigation adds Mentorship for mentees and mentors and Mentor Verification for administrators.

Verification on 2026-11-03: all 133 backend tests passed under `config.test_settings` (17 new: directory visibility and filtering, profile validation, the full request–accept–assignment flow, one-pending and active-mentor conflicts, participant-only access, decision rights, decline, withdrawal, expiry and the command, account recheck at acceptance, audited verification, assigned-mentor availability, and Scripture focus); `manage.py check` and `makemigrations --check` passed. Frontend type check, all 50 tests (5 new) and the production build passed. The three new screens were rendered at 1280px with a temporary faked-API preview, which was then removed. On the development PostgreSQL database, the plan showed only additive changes (three new tables, one new empty-default column, no-op notification choices); `mentorship.0001`, `mentorship_sessions.0004` and `notifications.0004` were applied and `migrate --plan` reports nothing pending.

Fix on 2026-11-03: approved mentor accounts without a directory profile never reached the verification queue, so the directory stayed empty even though mentors were approved under Users & Roles. Mentor Verification now lists every approved, active mentor account; verifying one without a profile creates it and lists them by name. Mentor dashboards prompt mentors to create or review their profile. Backend 134 tests and frontend 51 tests passed; no migration was needed.

## Stage 14a (roadmap) - Devotion page

Implemented: a Devotion page from the mentee design with keyboard-accessible tabs (new shared `Tabs` component) for Today, This Week, Saved and My Reflections, a hero with a Save toggle, the memory verse, elder commentary, completion with the current streak, and the private reflection. The filtered archive of past devotionals is reached from This Week. Backend adds private saved devotionals (`SavedDevotional`, save/unsave and saved-list routes, `is_saved` on published responses) and an `elder_commentary` field edited in the Studio. Mentors may author devotionals through the existing review workflow (FR-2.3) and get a Write Devotions item. The reader moved out of the shell into `DevotionPage.tsx`; the dashboard's Read Devotion now opens this page. Decision D8 (no community feed in v1) adopted as default.

Verification on 2026-11-03: all 138 backend tests passed (4 new: private save/unsave, unpublished items excluded, commentary published, mentor authoring without approval rights); `check` and `makemigrations --check` passed. Frontend type check, all 58 tests (5 new) and the production build passed. The page was rendered at 1200px and a true 390px width with a temporary faked-API preview, then removed; two phone fixes followed (tab sizing, title clear of the Save button). On the development PostgreSQL database, `devotionals.0003` (one empty-default column and one new table) was applied after reviewing its SQL; nothing is pending.

## Stage 14b (roadmap) - Life Spheres

Implemented: the mentee Life Spheres page from the design. The overview has goal stat tiles, one row per sphere with icon, description, goal count, progress bar and percentage, a mentor card (linking to Mentorship when unconnected), and recent activity. A sphere view lists its goals with progress, Scripture anchor, status and target or overdue date, and creates goals with that sphere preselected. Goal detail shows progress, status, target date and Scripture anchor, milestones as a checklist with mentor sign-off badges, progress history, and mentor feedback. The overview API computes sphere progress (D9) and a titles-only recent-activity feed; the dashboard uses the same values. Mentor review and administrator assignment screens keep their behaviour, with updated wording now that mentees can request mentors.

Verification on 2026-11-03: all 139 backend tests passed (1 new: D9 percentages including archived and milestone-free goals, own-records-only activity without note text); `check` and `makemigrations --check` passed. Frontend type check, all 59 tests (growth tests updated to the sphere → goal flow and checkbox milestones; 1 new for the mentor link and activity) and the production build passed. The overview, sphere and goal screens were rendered with a temporary faked-API preview, then removed; the preview caught a goal-card layout bug (an unlayered stylesheet rule overriding Tailwind utilities), fixed with a dedicated class. `growth.0002` (label text only; `sqlmigrate` shows no SQL) was applied to the development database; nothing is pending.

## Stage 14c (roadmap) - Prayer Vault

Implemented: the Prayer Vault from the design with role-specific tabs, a New Prayer panel whose privacy choice is three explicit cards (with a warning when choosing Mentor only without a mentor), a privacy badge, date, support count and mentor encouragement on every card, an inline "How did God answer?" praise report, and an archive toggle. Assigned mentors get "Praying with you" and a confidential encouragement form on mentee requests (FR-5.3, UC-MR04). Backend adds `PrayerEncouragement`, the mentor support and encouragement routes, owner `support_count`, a generic encouragement notification and an `encouraged` audit action, with serializers split so community viewers never receive encouragements.

Verification on 2026-11-04: all 143 backend tests passed (4 new: owner-only and author-only encouragement visibility without note text in notifications, assignment and mentor-only requirements, no encouragements for community viewers, mentor support with immediate revocation); `check` and `makemigrations --check` passed. Frontend type check, all 62 tests (3 new) and the production build passed. The mentee view was rendered with a temporary faked-API preview (Edge needed an isolated profile because the user's Edge was open); the mentor view could not be captured headlessly and is covered by an automated test only. `notifications.0005` (no SQL) and `prayers.0002` (one new table) were applied to the development database; nothing is pending.

## Stage 14d (roadmap) - Profile and Settings

Implemented: a My Profile page (header card with initials, role and member-since date, inline name editing, a growth overview of devotions in 30 days, active goals, completed sessions and streak, plus totals) and a Settings page (display name, email and role, sign-in methods with a password reset email for password accounts, an accurate privacy summary, Google Calendar, Meet and Drive marked "Not available yet", help, and sign out). Both are in every role's navigation and in the account menu; a name change refreshes the session so the shell shows it at once. Backend adds `/profile/journey/` (own counts only) and sign-in method flags on the profile.

Verification on 2026-11-04: all 145 backend tests passed (2 new: own-records-only journey counts across devotions, goals, milestones, sessions and prayers without text; sign-in method flags and authentication); `check` and `makemigrations --check` passed, no migration needed. Frontend type check, all 66 tests (4 new; navigation expectations updated for the two new items) and the production build passed. Both pages were rendered at 1200px with a temporary faked-API preview using headless Chrome (headless Edge stopped writing screenshots), then removed.

## Stage 14e (roadmap) - Sessions and Notifications restyle

Implemented: My Sessions from the design with Upcoming, Past and Requests (reschedule pending) tabs; session cards with a date tile, weekday and time range in East Africa Time, format, Scripture focus, Join Session and View Details. Join Session appears only for a scheduled, not yet finished session whose link is http(s); other links show as text. The booking form opens from New session, or automatically when nothing is scheduled. Session detail gains the same header with a Join Session button and renamed sections (Session agenda; Preparation & session notes; Action items). Notifications gain area filters (All, Sessions, Mentorship, Prayer, Content; only areas with items are offered), an icon per area and an accent for unread items. No backend changes. This completes Stage 14.

Verification on 2026-11-04: frontend type check, all 68 tests (2 new: join-link safety and the Requests tab; notification filtering) and the production build passed; the History tab test now uses Past. Both screens were rendered with a temporary faked-API preview in headless Chrome, which caught unreadable Join Session text (the unlayered `a { color: inherit }` rule overriding Tailwind's `text-white`), fixed with a dedicated `session-join` class; the preview was removed.

## Stage 15 (roadmap) - Encryption foundation

Implemented: AES-256-GCM field encryption (`apps.core.encryption`) with versioned keys from `FIELD_ENCRYPTION_KEYS`, column-bound associated data, legacy plaintext reads, `rotate_encryption_keys` (with `--check`), an administrator status endpoint and Security card that never expose key material, and production startup checks (key required; development key refused). Encrypted: prayer titles, bodies and testimonies, mentor encouragements, reflections, and session private and shared notes. Migrations encrypt existing rows in place and are reversible. The Prayer Vault's Private option and the Settings privacy summary now state that this text is stored encrypted. `cryptography` (already installed through google-auth) is now a direct requirement.

Verification on 2026-11-04: all 152 backend tests passed (7 new: randomised round trip, wrong-column and tamper rejection, ciphertext at rest with plaintext through the API, legacy plaintext encrypted in place, rotation to a new key and failure once the encrypting key is removed, invalid key formats, administrator-only status without key material, and production refusing missing or development keys); every earlier feature test passed with encryption active. Frontend type check, all 69 tests (1 new) and the production build passed. On the development PostgreSQL database `rotate_encryption_keys --check` showed 1 reflection and 2 prayers in plaintext; after applying the three migrations it showed all on the active (development) key with none in plaintext, and the application read them back correctly.

## Stage 16 (roadmap) - Google account connection

Implemented: `apps.integrations` with per-service incremental Google authorization (Calendar, Drive), PKCE and one-time state bound to the signed-in member, nonce-checked ID token verification, an own-account rule (linked Google `sub`, or verified email for password accounts), one Google account per member, encrypted refresh and access tokens, token refresh with automatic clean-up when access is revoked at Google, disconnect with revocation, audit events naming services only, and fixed outcome codes for the callback redirect. Settings → Integrations shows live status with Connect, Connected and Disconnect, and the app opens Settings with a plain message after returning from Google. New setting `GOOGLE_INTEGRATION_REDIRECT_URI` (HTTPS required in production).

Verification on 2026-11-04: all 162 backend tests passed (10 new, with Google's token, ID-token and revoke endpoints mocked: scope and offline parameters, encrypted tokens at rest and no tokens in the API, partial consent, forged state, foreign account, wrong nonce, Google account already in use, password-account email match, token reuse, refresh and revoked-grant clean-up, disconnect with revocation and audit, authentication required, unconfigured server); `check` and `makemigrations --check` passed. Frontend type check, all 72 tests (3 new) and the production build passed. `integrations.0001` (one new table) was applied to the development database. Not verified: a live connection against Google, which requires the owner's Google Cloud configuration.

## Stage 17 (roadmap) - Google Calendar and Meet

Implemented: after-commit Calendar sync for sessions (create with a Meet conference for online sessions, patch on accepted reschedule with recreation if the event was deleted in Google, delete on cancel), organiser selection (mentor's calendar first, then mentee's), privacy-minimal event bodies, a recorded `calendar_sync` outcome shown on session cards and detail, Instant Meet (FR-4.3, UC-MR03) for an immediate 30-minute call, and a fix that keeps a generated Meet link through a reschedule whose proposal leaves the link blank.

Verification on 2026-11-04: all 168 backend tests passed (6 new, with the Calendar API mocked and after-commit callbacks executed: private event body with Meet on the mentor's calendar, mentee fallback with location and no conference, booking without Calendar and when Google fails, reschedule patch keeping the Meet link and cancel delete, recreation after a 404, Instant Meet requiring Calendar, returning a link, notifying, cancelling on failure and refusing non-participants); existing session tests are unaffected because they do not run after-commit callbacks. Frontend type check, all 75 tests (3 new) and the production build passed. `mentorship_sessions.0006` (three empty-default columns and an index) was applied to the development database. Not verified: a live Calendar invite and Meet link, which require the owner's Google Cloud setup.

## Stage 18 (roadmap) - Google Drive

Implemented: `drive.file` integration with a per-member Phronesis folder; growth plan and session minutes exports as Google Docs (FR-3.4, FR-4.5); listing, upload with type and size limits, sub-folder creation and folder-restricted deletion (FR-7.2, FR-7.4); audit events for each. Frontend adds Export to Drive buttons on Life Spheres and session detail and a Phronesis folder manager with confirmed delete in Settings.

Verification on 2026-11-04: all 174 backend tests passed (6 new, Drive API mocked: export needs Drive and creates a Doc in a new folder with only the owner's goals, minutes include shared notes and only the exporter's private note and refuse non-participants, trashed folder recreated, upload type check and listing query, delete refused outside the folder, sub-folder parent); `check` and `makemigrations --check` passed. Frontend type check, all 78 tests (3 new) and the production build passed. `integrations.0002` (one empty-default column) was applied to the development database. Not verified: live Drive calls.

## Stage 19 (roadmap) - Resource Library and cohorts

Implemented: `apps.library` with resources in five categories and four server-enforced access tiers, cohorts with leader and members, private bookmarks, member reports and administrator moderation; publishing from web links, the Phronesis Drive folder, or the Google Picker (optional, browser key and project number); optional "anyone with the link" Drive sharing; audit events for publishing, removal, moderation and cohort changes. Frontend adds the Library page from the design (search, category chips, saved filter, tier badges, file type and size), Add resource with tier cards and source choice, Cohorts for mentors and administrators, and Moderation for administrators, plus a Library item in every role's navigation.

Verification on 2026-11-04: all 181 backend tests passed (7 new: tier visibility for visitors, members, cohort members, mentors and administrators; search, category and saved filters; author-only publishing with cohort-leader restriction and URL validation; Drive metadata and link sharing with the API mocked; author and administrator edit or remove; report, moderation and removal; cohort enrolment limits); `check` and `makemigrations --check` passed. Frontend type check, all 83 tests (5 new) and the production build passed. `library.0001` (new tables only) was applied to the development database. Not verified: the live Google Picker and Drive calls.

## Stage 20 (roadmap) - Media Hub

Implemented: `apps.media` with series, episodes linking to HTTPS media, study material and discussion guides, curator and administrator publishing, bookmarks and per-member resume positions; the Media Hub page from the design (filter chips, episode cards, series view, episode page with study outline, show notes, cross-references and guide download, curator publishing form with inline new series); and a shell-level mini-player with speed control that persists across pages and saves progress.

Verification on 2026-11-04: all 186 backend tests passed (5 new: curator-only publishing with study material, HTTPS-only links, filters with series order, saved and per-member progress, author or administrator changes, approved members only); `check` and `makemigrations --check` passed. Frontend type check, all 86 tests (3 new: filters and episode page, mini-player persistence across page changes with speed and saved position, curator publishing into a new series) and the production build passed. `media.0001` (new tables only) was applied to the development database. Not verified: playback of real media files in a browser.

## Stage 21 (roadmap) - Live session room

Implemented: a session room endpoint (compact state, shared passage, shared-note autosave, timer start and end) with read-only finished sessions and throttled note audit, and a Session Room screen opened from session detail with Join Meet, timer (elapsed, remaining or over time), shared Scripture, live counsel notes, agenda and action items, refreshed by polling.

Verification on 2026-11-04: all 190 backend tests passed (4 new: shared passage and notes visible to both without private notes, note audit at most once per interval, timer once-only start and end with invalid values refused, finished sessions read-only and non-participants refused); `check` and `makemigrations --check` passed. Frontend type check, all 89 tests (3 new: live view and timer start, debounced note save not overwritten by refresh, read-only finished room) and the production build passed. `mentorship_sessions.0007` (three empty or null columns, audit choices) was applied to the development database.

## Stage 22 (roadmap) - Role dashboards and governance

Implemented: an append-only security audit log (model and queryset guards plus a PostgreSQL trigger), profile-update auditing, an administrator audit log API with filters and paging, a Google access summary, the Security & Audit page (encryption, Google access, audit log, role access matrix) in the administrator navigation, mentor dashboard figures for mentorship requests and shared prayers with a Write a Devotion action, and curator dashboard figures for devotionals, items in review, media episodes and Library resources. A timing-sensitive mentorship frontend test got a longer first wait after failing once under load.

Verification on 2026-11-04: all 195 backend tests passed (5 new: audit edits, deletes and bulk changes refused; account deletion keeps anonymised audit; profile updates audited once with field names; audit log filters, dates and administrator-only access; Google summary counts without identities); `check` and `makemigrations --check` passed. On the development PostgreSQL database `accounts.0004` was applied and raw SQL `UPDATE` and `DELETE` on an audit row were both refused by the trigger (run inside a rolled-back transaction; the row was unchanged). Frontend type check, all 92 tests (3 new) and the production build passed.

## Stage 23 (roadmap) - Production readiness (code side)

Implemented: fixed-window rate limits per address and per email (hashed) on login, registration, verification, password reset and Google sign-in start, returning 429 with Retry-After; a database cache in production for shared counters; a trusted-proxy switch for forwarded addresses; structured logging without request bodies; `run_scheduled_jobs`; the frontend shows rate-limit messages and offers a skip link to the main content; a production deployment checklist in `OPERATIONS.md`.

Verification on 2026-11-04: all 200 backend tests passed (5 new: per-email and per-address login limits with Retry-After, per-email reset limit, switch-off, scheduled jobs command); `check`, `makemigrations --check` and `pip check` passed. `check --deploy` with production-style settings (made-up HTTPS hosts, generated secret and encryption keys, SMTP values) reported only `security.W005` and `security.W021`, the optional HSTS subdomain and preload flags. Frontend type check, all 94 tests (2 new) and the production build passed. Not done: hosting, TLS, backups, monitoring and browser end-to-end tests, which need the owner's environment.

## UI simplification pass (after Stage 23)

Implemented: role sidebars cut to 5–7 destinations (Notifications, Profile and Settings live only in the header bell and account menu); related pages appear as sub-items beneath their destination (Resources > Media Hub, Library; Mentorship > Sessions, My mentor; Devotionals > Readings, progress, Write for mentors); curator personal pages under a "Personal" heading and administrator member pages folded under "Member view"; the phone "More" menu lists every sub-page. Session detail keeps one main action (Join Session, otherwise Open session room) with reschedule and cancel in a "More session actions" menu and Agenda / Notes / Action items as tabs. Mentor, curator and administrator dashboards show three clickable tiles each; the curator dashboard flags a day with no published devotional; the mentee Today card offers past devotions when none is published; the Calendar hint on sessions opens Settings. Settings uses a gear icon, optional Google connect links are secondary, and page titles match sidebar names.

Verification on 2026-11-04: type check, production build and all 99 frontend tests passed (5 new: sidebar sub-pages, folded member view, curator schedule prompt, session action menu, Calendar hint). Screenshots checked at desktop width for every role and at phone width for the mentee dashboard, More menu and session detail.

## Motion pass

Implemented with Motion 12.43.0 (`motion` package, pinned): shared timings in `frontend/src/lib/motion.ts`; the animation engine loads lazily after start-up (LazyMotion), and `MotionConfig reducedMotion="user"` plus the CSS reduced-motion rule turn movement off for viewers who ask for it. Phase 1: sliding highlight in the sidebar, every tab row and the phone bar; pages, session views and tab panels fade and rise in; cards and lists arrive in a short stagger; hover lift and button press. Phase 2: progress rings fill, dashboard figures count up once, menus, sidebar groups and the reschedule form open smoothly, checked action items and completed readings get a small celebration. Phase 3: section panels fade up once as they scroll into view, the Today artwork drifts slower than the page, the mini-player rises in, the bell dot pulses on new notifications, read notifications soften, answered prayers glow.

Verification on 2026-11-04: type check, production build and all 102 frontend tests passed (3 new). Tests run with animations skipped. In real-time Chrome captures nothing was left invisible after animations finished, and frame captures show the tab highlight gliding across several frames. Start-up download grew by about 21 KB compressed, with 26 KB more loaded afterwards.

## Phone layout pass

Implemented: phones get their own arrangement rather than a squeezed desktop. Slimmer header; dashboard figures in one row of three small tiles; session list as compact two-line rows (tap the row to open, Join as an icon); each page's create action floats above the bottom bar (`PageHeader fab`); session detail actions sit in a sticky bar above the navigation; Instant Meet and the New session form open as bottom sheets (`ResponsiveSheet`); the More menu is a bottom sheet with large rows plus profile, settings and sign out; the mentee dashboard adds a Join strip when a session starts within the hour and a row of quick actions (Pray, Reflect, Book session, My goals); media series scroll sideways.

Verification on 2026-11-04: type check, production build and all 104 frontend tests passed (2 new). Real-time screenshots at 390 px width checked the mentee dashboard, session list, session detail, mentor dashboard and More sheet.

## Light phone header

Implemented: below the desktop layout the dark green header bar and the overlapping white sheet are gone. The header now matches the page background and holds only the bell and account menu; once the page scrolls it becomes a frosted bar with a compact page title. Each page keeps its own large title; on Home the mentee sees the date and greeting as the large title, and the Today card is the one richly coloured element. The phone bar marks the current tab with a soft light-green pill, the mentor dashboard Open buttons are tonal, and the browser theme colour matches the page.

Verification on 2026-11-05: type check, production build and all 104 frontend tests passed. Real-time screenshots at 390 px checked mentee home (top and scrolled), sessions and the mentor dashboard.

## Intro, sign-in and public pages

Implemented: one clean cross mark used everywhere, including a new green-and-gold browser icon (the old orange "P" template icon is gone); the imitation phone status and home-indicator bars are removed. Phones keep the full-screen scene, with the welcome screen now three swipeable slides (dots and Skip); tablets and desktops use a landscape scene; desktops show a split screen (brand panel with motto and features on the left, welcome or sign-in on the right). The splash fades into the welcome screen. New public pages `/about`, `/privacy` and `/terms`; Privacy and Terms are drafts with placeholders for the church to complete, and the privacy text states the Google scopes and the Limited Use commitment needed for Google's review.

Verification on 2026-11-05: type check, production build and all 108 frontend tests passed (4 new). Real-time screenshots at 390, 820 and 1440 px checked the splash, welcome, sign-in and About pages.

## Connected-experience pass

Implemented: step-by-step forms (`StepForm`) for the three long create forms (new devotional, new episode, new library resource) with a named progress bar, per-step browser validation, Back that keeps every value, Cancel on every step, and every section visible with jump links when editing. The short goal form and the always-edited mentor profile stay single forms. A shared confirmation (`notify`, `Toaster`) with a self-drawing tick replaces the far-away notices in session detail, and celebrates booked sessions, devotionals sent for review or published, answered prayers, completed milestones and finished readings; instructional notices stay beside the content they explain. Loading cards became placeholder shapes. The open page and each page's tab are remembered for the browser session (view names only, never typed text, which is deliberately not stored on the device), and a newly opened page starts at the top. The splash cross draws itself on first open. Admin activity: the overview returns only the five latest important or failed events, each as a plain sentence (`apps.accounts.activity`), with View all leading to Security & Audit, whose table is grouped by day with "Showing x–y of n" paging (25 per page). Role access now counts sub-pages such as Library and My mentor. Dashboard lists show at most five items. The Curator Studio Preview button was invisible (white on white) and is fixed.

Verification on 2026-11-05: all 202 backend tests (2 new) and all 113 frontend tests (8 new) passed; type check, production build and `makemigrations --check` passed. Screenshots checked the admin dashboard, the audit table (desktop and phone), the stepped devotional form (desktop and phone), confirmations and loading placeholders.

## Users & Roles redesign

Implemented: status tabs with live counts (Pending, Approved, Declined, Disabled, All) instead of a dropdown, remembered for the session; a search box for name or email; each account as a row with initials, name, email and join date, a coloured status badge, the role choice beside the person and one main action (Approve for pending, declined or disabled accounts; Save role only when an approved member's role is changed), with Decline and Disable in a "⋯" menu. Decisions are confirmed in a panel (a centred dialog on desktop, a bottom sheet on phones) that states the effect in plain words, including that changing an approved member's role or access ends their active mentor assignments, as the server does; the browser's confirm box is gone. Results show as a confirmation message. The bottom card lists only the five latest account decisions as sentences, with View all leading to Security & Audit.

Verification on 2026-11-05: type check, production build and all frontend tests passed (1 new). Screenshots checked the pending and approved tabs and the confirm panel at desktop and phone widths.

## Dashboard type scale

Implemented: page titles reduced from 36 px to 28 px on larger screens and 24 px on phones, with normal letter spacing; one-line page descriptions at 15 px; card titles 17–18 px; the small capitals labels above titles removed, since the sidebar already shows the location; in-page headings brought below the page title (assignment lists, content review, session detail). Page titles now match the sidebar: Admin Dashboard and Content Moderation. Page headers are not sticky; once a page scrolls, the top bar shows a compact page title on desktop as it already did on phones. Security & Audit filters sit two to a row on phones under a one-line note.

Verification on 2026-11-05: type check, production build and all frontend tests passed. Screenshots checked Security & Audit (desktop top and scrolled, phone) and the admin dashboard.

## Uniform pages, pop-up forms and a lean profile

Implemented: every dashboard page uses one width again (the per-page wide and narrow widths were removed, so profile, devotions and progress match the rest, for all roles). Create and edit forms open as one shared pop-up (`FormDialog`/`BottomSheet`): a centred dialog over a blurred page on large screens and a bottom sheet on phones. Clicking the dimmed page does not close a form, so nothing typed is lost; Escape, the close button and Cancel do. Converted: New prayer (and edit), New or edit goal, Add resource (stepped), New episode (stepped), Schedule a session, Instant Meet, Request mentorship, and the administrator's Create an assignment. Saving closes the pop-up and leaves the member on the same page with the list refreshed; errors appear inside the pop-up, not behind it. Booking or starting a session no longer jumps into its detail page; the session is on the list with its Join link. The Profile page shows identity, name editing and progress figures only: the Open Life Spheres, Mentorship and Settings buttons and the clickable tiles were removed, since the sidebar and account menu already provide them. Curator Studio keeps its own two-pane editor, and small inline forms inside a record (milestones, encouragement, answering a prayer) stay inline.

Verification on 2026-11-18: type check, production build and all 114 frontend tests passed (tests updated to the new flows, plus new assertions that the prayer, session and mentor request forms are dialogs). Screenshots checked the prayer and Add resource pop-ups at desktop and phone width, and the Profile page.

## Mentee dashboard hero

Implemented: the white "Today's Devotion" box inside the green banner is gone. The date moved into the gold label ("Today's Devotion · Wed 18 Nov"), and the title, Scripture reference and button sit directly on the banner in light text with a gold button, over a soft dark gradient that keeps the text readable against the artwork. On phones the faint cross moved to the corner so it no longer sits behind the title. The round quick-action shortcuts are now hidden on large screens as intended (an earlier style rule had been overriding the hide setting).

Verification on 2026-11-18: type check, production build and all 114 frontend tests passed. Screenshots checked desktop and phone, with and without a published devotional.

## Phone stat tiles, Progress page and small fixes

Implemented: one shared tile grid (`StatGrid`) used by the mentor, curator and administrator dashboards, Profile, Life Spheres and Reading progress, so numbers show as compact tiles (three across, or two across for two or four tiles) instead of tall full-width boxes on phones. Reading progress now leads with a streak card (the streak, and a next step: today done, keep it going, or start a new streak), then the totals, the history and a one-line note. Counts are worded correctly ("1 day", "1 milestone") through a shared `plural` helper. The Profile identity card lets the Edit button wrap beneath the name on narrow screens. Bottom bar labels no longer truncate at 360 px: a global `button { font: inherit }` rule outranks Tailwind size classes on buttons, so those labels are sized in their own rule (the same cause may be shrinking or enlarging other button text; worth a separate audit before changing it globally). The old green gradient tint in the page background was removed.

Verification on 2026-11-18: type check, production build and all 117 frontend tests passed (3 new). Measured at 360 px: no sideways overflow on Progress, Today or Life Spheres, and no truncated bottom bar labels. Screenshots checked Progress, Profile, Life Spheres and the mentor and administrator dashboards on phone, and Progress and the administrator dashboard on desktop.

## Life Spheres list

Implemented: the five spheres are compact rows (about 64 px instead of about 160 px) with an icon, the short name (Spiritual Growth, Academia & Calling, Relationships & Family, Finances & Stewardship, Physical Wellbeing, the same names as the dashboard rings), the goal count and a coloured progress ring; the description and the thin bar were dropped because the ring shows the same information. Names wrap rather than truncate and the arrow is hidden on phones. Full names remain on each sphere's own page and in screen-reader labels. Each sphere carries its ring colour as a literal class, because dynamically built class names are not generated by Tailwind.

Verification on 2026-11-18: type check, production build and all 117 frontend tests passed. Screenshots checked the list at 360 px and on desktop.

## Back arrows

Implemented: one shared back link (`BackLink`, an arrow and the name of the place you return to, with an accessible name "Back to …") replaces the differently styled back buttons. It is used for a sphere's own page and a goal (Life Spheres), a devotion reading (Devotionals), a media episode and an opened series (Media Hub), a session and its room (Sessions), and for Profile, Settings and Notifications, which open from the header and now return to the page the member came from. Master-detail screens that show both panes together (administrator content review, the mentor's mentee goals) and the in-place forms and pop-ups have no drill-down to go back from, so they keep their existing close and cancel controls.

Verification on 2026-11-18: type check, production build and all 118 frontend tests passed (1 new, 1 extended). Screenshots checked a sphere's page and a session on a 360 px phone, and Settings on desktop.

## Phone edges

Implemented: on phones (below 640 px) the page margin is 12 px instead of 16 px, the avatar is pulled in line with it, the bottom bar's first and last buttons start and end at the same margin, and cards use 16 px of side padding instead of 20 to 28 px. Measured at 360 px and 390 px: the title, the cards and the first bottom bar button all start at 12 px, and the avatar, the cards and the last bottom bar button all end 12 px from the right edge, with no sideways overflow. Larger screens and the public pages are unchanged (the margin is set only inside the dashboard). The Home ring labels were reduced slightly so two long names do not touch.

Verification on 2026-11-18: type check, production build and all 118 frontend tests passed. Screenshots checked Progress, Life Spheres, Settings and Home at 360 px.

## Outer wrapper padding (the real cause of the inset content)

The signed-in app's outer container was built from the shared page container, whose side padding (16 px on phones, up to 40 px on large screens) and 1280 px width limit were not overridden, because the conflicting utility classes lost to the shared ones. The dashboard inside it already sets its own margins, so content sat about 16 px further in than the full-width top bar and bottom bar on phones (28 px from the edge versus 12 px), and about 32-40 px further from the sidebar on large screens. A single rule (`.dashboard-root { max-width: none; padding: 0 }`) now removes both; the dashboard's own 12 px (phone) and 32 px (desktop) margins and 1280 px maximum width remain. This was missed earlier because the dashboard was measured on its own, without this wrapper; measurements are now taken in the full app.

Verification on 2026-11-18: type check, production build and all 118 frontend tests passed. Measured in the full app at 365 px: title and cards start at 12 px; cards, profile icon and the last bottom bar button end at the same right edge (353 px); no sideways overflow. At 1366 px and 1920 px the cards start 32 px after the sidebar.

## Minimal landing screens

Implemented: the splash, welcome, sign-in and About pages were redesigned to say less and look deliberate rather than generated. The mountain scene, glowing sun, walking figure, three swipeable marketing slides, feature bullets, "How it works" steps and six feature cards are gone. The look is flat deep green with two thin gold hairlines that cross off-centre (placed so they never touch text), one serif wordmark, and a single dictionary-style line explaining the name: "phronesis /frəˈniːsɪs/ Practical wisdom: knowing what is right, and how to do it." The welcome screen has two choices: Sign in, and Create an account (which now opens registration; before, both led to sign-in). Sign-in loses its taglines and paragraph (just the mark, "Sign in", Google, email and password). The About page is a hero with that line and one button, three plain rows (Devotions, Mentoring, Prayer), and a short Google note that keeps the explanation Google's review needs. Privacy and Terms are unchanged, placeholders included.

Verification on 2026-11-18: type check, production build and all 119 frontend tests passed (tests updated to the new wording, plus one new for Create an account). Screenshots checked each screen at phone and desktop widths.

## Landing screens: no lines, centred on small screens

Implemented: the thin gold hairlines were removed from the splash, welcome and About screens. On screens below 1024 px the welcome screen and the About hero are centred (text and buttons); on large screens they stay left-aligned beside the sign-in side. Sign-in was already centred.

Verification on 2026-11-18: type check, production build, all 119 frontend tests and all 202 backend tests passed.
