# Architecture

## Application layout

- `frontend/`: React/TypeScript single-page app built with Vite and Tailwind CSS 4. Authentication/account states live in `src/App.tsx`; approved users enter `src/features/devotionals/DevotionalsApp.tsx`. Shared controls live in `src/components/`, and API request/types/date formatting are in `src/lib/api.ts`.
- `backend/config/`: Django settings and project URLs.
- `backend/apps/accounts/`: custom UUID user model, public email/password registration and login, email verification/password recovery, Google OIDC flow, session endpoints, profile API, administrator role governance, metadata-only audit trail and first-administrator command.
- `backend/apps/core/`: public minimal health endpoint.
- `backend/apps/devotionals/`: devotional content, private reflection and completion models, publication/reader APIs, owner-scoped progress, and curator/admin content management.
- `backend/apps/growth/`: private goals, milestones, progress history, explicit mentor assignments, mentor feedback/sign-off history, owner/assignment scoped APIs, and assignment-only administrator operations.
- `backend/apps/prayers/`: owner-scoped prayer requests, assigned-mentor sharing, explicitly shared community requests, intercession support records, and metadata-only audit events.
- `backend/apps/sessions/`: assignment-scoped mentorship sessions, agendas, author-scoped private/shared notes, action items linked to mentee goals, and metadata-only audit events.
- `backend/apps/notifications/`: recipient-scoped in-app inbox, unread/read operations, safe event copy, notification audit metadata, and idempotent session reminder command.
- `docs/`: product, architecture, security, and staged implementation decisions.

## Google identity flow

The browser navigates to Django's `/api/v1/auth/google/start/`. Django creates cryptographically random `state`, `nonce`, and PKCE verifier values, stores them in the server-side session for up to ten minutes, and redirects to Google's authorization endpoint with an S256 code challenge and only `openid email profile` scopes. The callback URI is fixed by server configuration; there is no caller-controlled return URL.

Google returns an authorization code and state to the Django callback. The backend consumes and compares the session-bound state, exchanges the code with Google's token endpoint using the server-only client secret and PKCE verifier, then calls `google-auth` to verify the Google ID token signature, issuer, audience, and time claims. Application checks also require the expected nonce, verified email, and stable Google `sub`. Public registration accepts any verified Google email by default; Workspace-domain filtering is an explicit optional policy. Tokens are not retained after identity processing.

The Google subject is an optional unique external identity key. The normalized verified email is the unique account/login identifier. Google may link to a password account without a linked Google subject only after Google verifies that exact email; a different existing Google subject is never replaced. New verified Google identities become approved mentees. Administrators alone assign elevated roles.

Email/password registration creates a mentee with an unusable password and an unverified, pending account. A signed, expiring verification link opens a password-creation step; only then does it verify the address, store a Django password hash, and activate mentee access. Password login requires verified email; password reset uses Django's single-use token generator. Public authentication endpoints are CSRF-protected, return no-store responses, and use generic account-existence messages. Local development prints email messages through Django's console backend. Production requires authenticated SMTP configuration and ingress rate limits for public authentication endpoints.

## Browser sessions and API flow

Django's database-backed session framework stores session state on the server. The browser receives a `Secure` cookie in HTTPS deployments, an always-`HttpOnly` cookie, `SameSite=Lax`, and a 12-hour expiry. A login rotates the session/CSRF state; logout invalidates the server-side session. No token is stored in browser storage.

The frontend obtains a CSRF token from `GET /api/v1/auth/csrf/`; that endpoint returns the masked token in a no-store JSON response while the CSRF cookie itself remains HttpOnly. Unsafe API requests send `X-CSRFToken` and cookies via `credentials: include`. CORS allows credentials only for exact origins in `CORS_ALLOWED_ORIGINS`. Frontend and API should be hosted on the same site for Lax cookies.

Routes:

- `GET /api/v1/auth/google/start/`, `GET /api/v1/auth/google/callback/`: OIDC sign-in.
- `POST /api/v1/auth/register/`, `POST /api/v1/auth/login/`: email/password registration and sign-in.
- `POST /api/v1/auth/email/verify/`: consume a signed email-verification token.
- `POST /api/v1/auth/password/reset/`, `POST /api/v1/auth/password/reset/confirm/`: request and consume password recovery.
- `GET /api/v1/auth/csrf/`, `GET /api/v1/auth/session/`, `POST /api/v1/auth/logout/`: CSRF bootstrap and own session/onboarding status.
- `GET/PATCH /api/v1/profile/`: approved user's own profile; only `display_name` can be changed.
- `GET /api/v1/admin/accounts/?status={pending|approved|rejected|disabled}`, `POST /api/v1/admin/accounts/{uuid}/decision/`: administrator-only account review and role/status changes. The list without a filter includes all accounts.
- `GET /api/v1/admin/overview/`: administrator-only live counts and recent metadata-only governance actions. It does not include private prayer text, reflections, or session notes.
- `GET/POST /api/v1/admin/mentor-assignments/`, `POST /api/v1/admin/mentor-assignments/{uuid}/revoke/`: administrator-only assignment management; creation validates approved, active roles and revocation immediately removes assignment-scoped access.
- `GET /api/v1/growth/mentee/mentor/`: mentee's current active mentor assignment, or `null` when no mentor is assigned.

Account and assignment changes create `GovernanceAuditEvent` records containing actor, action, target type and UUID, timestamp, outcome, and a small allowlisted metadata object (role/status transition or participant IDs). Audit records are readable only through the administrator overview. The account decision endpoint locks active administrator rows and rejects a change that would remove the last approved, active platform administrator.
- `GET /api/v1/health/`: public availability response only.

DRF uses session authentication and requires an approved, active user by default. The session endpoint is a deliberate exception for anonymous and pending status. New verified mentees are active immediately; pending status is used while password registrations verify their address and for any legacy/admin-reviewed pending account. Rejected and disabled users receive no authenticated session.

## Data

The custom `accounts.User` is configured before its first migration. It stores a UUID, optional unique Google `sub`, unique email, email-verification status, Django password hash, display name, optional picture URL, role, account status, active/staff flags, and creation/last-login timestamps. The normal database is always PostgreSQL, configured by `POSTGRES_*`; no runtime SQLite fallback exists. `config.test_settings` is an explicit test-only configuration using in-memory SQLite.

## Devotionals and progress (Stage 4)

`Devotional` stores plain-text Scripture/devotional content and curator-authored reflection questions. Only published content dated on or before the application-local date is readable. A partial unique constraint allows at most one published item per date. Curators see/manage their own authored records; administrators manage all records. Approved active users can read content and access their own reflections/completions.

API routes under `/api/v1/`:

- `GET /devotionals/`, `/devotionals/daily/`, `/devotionals/previous/`, `/devotionals/{uuid}/`: published reading content.
- `GET/POST /devotionals/manage/`, `GET/PATCH /devotionals/manage/{uuid}/`, and `POST /devotionals/manage/{uuid}/publish|archive/`: curator/administrator authoring workflow.
- `GET/PUT/DELETE /devotionals/{uuid}/reflection/` and `GET /reflections/`: one private reflection per member and own reflection history.
- `POST /devotionals/{uuid}/complete/` and `GET /progress/`: idempotent completion and own completion history/stats.

Completion streak dates use `TIME_ZONE`. A current streak remains active if the most recent completion was today or yesterday; a gap of a full missed day resets it. API responses are marked private/no-store. The frontend does not cache API responses, and no service worker is enabled. No devotional content is seeded.

## Personal growth and mentor accountability (Stage 5)

`Goal` is owned by one mentee and uses one of five stable sphere keys: `personal_spiritual`, `academia_career`, `relationships_family`, `finances_stewardship`, or `physical_wellbeing`. Display labels use the five product categories. Goals can be active, completed, paused, or archived. Milestones belong to a goal; mentees separately set their own `is_completed` state and completion timestamp. Progress updates are append-only records by the goal owner. Mentor feedback and milestone sign-offs are separate append-only records and never change mentee milestone completion.

There was no assignment system before Stage 5. `MentorAssignment` is an explicit admin-managed relationship. Only approved, active users with mentor/mentee roles can be assigned. A database partial unique constraint permits one active mentor per mentee; administrators revoke an assignment before creating a replacement. Changing an assigned account's role or disabling/rejecting it automatically revokes its active assignments. Both participants receive a generic notification when assigned; opening it leads to Growth, where mentors see assigned mentees and mentees see their assigned mentor. Mentor access always checks a current active assignment, so revocation removes access immediately. Administrators manage assignments through a minimal assignment API and do not receive goal, milestone, progress note, or feedback content through an administrative growth endpoint. Curators have no growth feature access.

API routes under `/api/v1/`:

- `GET/POST /growth/goals/`, `GET/PATCH /growth/goals/{uuid}/`, `GET /growth/overview/`: current mentee's goals and sphere summary.
- `GET/POST /growth/goals/{uuid}/milestones/`, `GET/PATCH/DELETE /growth/goals/{uuid}/milestones/{uuid}/`: owner-only milestone management.
- `GET/POST /growth/goals/{uuid}/updates/`: owner-only append-only progress history.
- `GET /growth/mentor/mentees/`, `GET /growth/mentor/mentees/{mentee_uuid}/goals/`, `GET /growth/mentor/mentees/{mentee_uuid}/goals/{goal_uuid}/`: assigned-mentee review.
- `POST /growth/mentor/mentees/{mentee_uuid}/goals/{goal_uuid}/feedback/` and `POST /growth/mentor/mentees/{mentee_uuid}/goals/{goal_uuid}/milestones/{milestone_uuid}/signoffs/`: assigned mentor feedback and distinct sign-off events.
- `GET/POST /admin/mentor-assignments/`, `POST /admin/mentor-assignments/{uuid}/revoke/`: administrator assignment control only.

Growth API responses are private/no-store. Growth endpoints use the existing session authentication and CSRF enforcement. Application date comparisons use `TIME_ZONE` (`Africa/Dar_es_Salaam` by default) for overdue goals. Tests use isolated in-memory SQLite only; the runtime configuration remains PostgreSQL.

## Prayer and intercession (Stage 6B)

`PrayerRequest` belongs to one owner and has `private`, `mentor_only`, or `community` visibility and `active`, `answered`, or `archived` lifecycle status. Only the owner can create, edit, answer, or archive a request. A mentee can select mentor-only sharing; only their current active assigned mentor can then read it. Mentees and mentors may explicitly share a request to the community. Approved mentees and mentors can read those community requests and register a unique support action; community records are never implicitly created or shared. Curators and administrators have no prayer content bypass.

Owner list filters accept status, visibility, date_from, and date_to. Mentor and community list routes support status/date filters. The API is `/api/v1/prayers/`, `/api/v1/prayers/mentor/`, `/api/v1/prayers/community/`, `/api/v1/prayers/{uuid}/`, `/answer/`, `/archive/`, and `/api/v1/prayers/community/{uuid}/pray/`. Prayer responses use private/no-store headers and browser requests use `cache: no-store`. `PrayerAuditEvent` records actor/action/time and a request foreign key, never title, body, or testimony. Automated tests use explicit SQLite test settings. The user confirmed the prayer migration was applied to the development PostgreSQL database; database-backed prayer tests were not run here.

## Mentorship sessions (Stage 7)

`MentorshipSession` references the existing `growth.MentorAssignment`; the session API never creates or edits assignments. Only approved active mentors and mentees can use it. They schedule against an existing assignment, enter a time in `Africa/Dar_es_Salaam`, choose a 15–240 minute duration and in-person/online/phone format, and optionally supply a location or their own meeting link. The API rejects past times and overlapping active sessions. Booking and reschedule acceptance lock participant rows before checking overlaps, serializing bookings for shared participants on PostgreSQL. A reschedule proposal reserves both the existing and proposed slots until accepted or declined. Only the other participant may respond. Either participant may cancel; either may mark a past scheduled session completed. Invalid or repeated state transitions return conflict responses.

API routes under `/api/v1/`:

- `GET /sessions/participants/`: current active assigned counterpart(s) for scheduling.
- `GET/POST /sessions/`: upcoming/past/all list and schedule against an existing assignment.
- `GET /sessions/{uuid}/`: detail for the current assigned participant.
- `PATCH /sessions/{uuid}/agenda/`: shared agenda.
- `GET/PUT /sessions/{uuid}/notes/`: caller's own private and shared notes; private text is never returned to the other participant.
- `POST /sessions/{uuid}/reschedule/`, `PATCH /sessions/{uuid}/reschedule/` with `accept` or `decline`.
- `POST /sessions/{uuid}/cancel/`, `POST /sessions/{uuid}/complete/`.
- `GET/POST /sessions/{uuid}/action-items/`, `PATCH/DELETE /sessions/{uuid}/action-items/{item_uuid}/`, and `POST /sessions/{uuid}/action-items/{item_uuid}/complete/`.

Session content is available only while its underlying mentor assignment is active and both accounts remain approved and active. Revocation blocks both participants' API access to session content; rows remain stored for history retention. Administrators have no session API or Django admin view for this data. A session note has separate private and shared text fields; serializers expose private text only to its author. Shared agenda and notes are visible to both assigned participants. Action-item goal links must point to a goal owned by the session mentee; either participant can mark an item complete, but only its creator can edit/delete it. Audits record only session reference, actor, action, and timestamp. No prayer, devotional, or reflection content is copied into sessions.

Session responses are private/no-store and browser fetches use `cache: no-store`. No exports, video conferencing, or automatic meeting-link generation are implemented. Private notes are plaintext in the application database; application-role administrators have no content API, but database operators with direct privileges remain a deployment trust boundary. Define retention, deletion, and operational access controls before production. Migrations `mentorship_sessions.0001`–`0003` are generated and passed isolated SQLite tests; they have not yet been applied or verified against PostgreSQL.

## Notifications and reminders (Stage 8)

`Notification` records belong to one recipient. The inbox exposes only static, application-controlled title/message text, a protected target type/UUID, and created/read timestamps. It never accepts user-written notification copy. Audit events store notification reference, actor, action, and time; no prayer, note, feedback, or action-item text is included. Notifications are created within the transaction for the underlying event and use unique dedupe keys. Stale session reminders and session/prayer/assignment links invalidated by cancellation, rescheduling, assignment revocation, or changed prayer access are hidden from the inbox. Opening an assignment notification leads to Growth; session/prayer/growth targets fetch their ordinary API, which rechecks current permissions.

Supported events are session invitation, reschedule proposal and response, cancellation, action-item changes, upcoming reminder, mentor feedback, milestone sign-off, explicitly mentor-shared prayer, and community prayer support. Session events notify the other participant or proposal author as appropriate; feedback/sign-off notify the mentee; prayer updates notify only the assigned mentor for `mentor_only` or the request owner for community intercession. Private prayers produce no mentor/community notification. No message, email, SMS, push, analytics, or external notification provider is configured.

API routes under `/api/v1/`:

- `GET /notifications/` (supports `unread_only=true|false`) and `GET /notifications/unread-count/`.
- `PATCH /notifications/{uuid}/read/` and `POST /notifications/read-all/`.

Every notification API requires an approved active user, scopes rows to that recipient, and returns `private, no-store`. The frontend fetches with `cache: no-store` and provides an accessible unread indicator/inbox. There is no notification delete or administrator content endpoint.

Session reminders are in-app inbox rows only. `SESSION_REMINDER_WINDOW_HOURS` defaults to 24 and must be an integer from 1 to 168. A scheduled task can invoke `create_session_reminders` hourly; each run selects scheduled sessions from now through the inclusive configured horizon and uses a unique key derived from session, scheduled start time, and recipient. Retrying a run does not duplicate reminders. `--dry-run` reports due-session and recipient counts without creating rows. Windows Task Scheduler setup: set program to `D:\DONA\phronesis\backend\.venv\Scripts\python.exe`, arguments to `manage.py create_session_reminders`, and **Start in** to `D:\DONA\phronesis\backend`; configure the task account's PostgreSQL environment securely. For a manual check, from `D:\DONA\phronesis\backend` run `\.venv\Scripts\python.exe manage.py create_session_reminders --dry-run`. No scheduler has been installed or run automatically.

Notification migration `notifications.0001` has passed test-only SQLite migration/tests, but PostgreSQL migration status was not checkable in this environment because this process had no DB credentials.

## Curator Studio and devotional review (Stage 9)

The existing `Devotional` model and `/devotionals/manage/` API are extended; no duplicate content model or reader API was introduced. Draft records include a theme, one of the five `Devotional.LifeSphere` values, optional 1–60 minute estimate, Scripture reference, creator-supplied reading, up to ten reflection questions, and practical application. Scripture references are not externally verified, and quoted text is never generated by the application.

The lifecycle is `draft` → `submitted_for_review` → `approved` → `published`, with an administrator able to move submitted content to `returned_for_revision`; a creator can edit and resubmit returned work. In the administrator Content Review screen, `Approve & publish for mentees` transitions a submission directly to `published` in one atomic action. Content is visible to mentees on or after its publication date. A curator may edit only their own draft/returned items and archive their own published item. An administrator may review/publish submitted work and manage all records. Author, status, review metadata, and timestamps are server-controlled; each transition is recorded in `DevotionalStatusEvent`. The existing role model has no reviewer role, so review and publication are administrator-only.

`GET /api/v1/devotionals/manage/?status=<status>` lists the caller's content (all content for administrators); `POST /api/v1/devotionals/manage/{uuid}/submit|approve|approve-and-publish|return|publish|archive/` performs state transitions. `approve-and-publish` is administrator-only and atomically records review and publication; return accepts an optional note of up to 1000 characters. Existing publication validation and the one-published-per-date constraint continue to apply. Published reader lists support `life_sphere` and case-insensitive `theme` filters. All non-published states remain excluded from the public list, detail, daily, and previous-reading APIs. Management and reader responses use private/no-store headers.

Approval, return, and publication create generic in-app notifications to the creator, linking back to the permission-checked Studio item. No content text is copied to notification copy. The Studio, review, and reader changes use existing authentication, CSRF, approval, and cache-control behavior. Migration `devotionals.0002` adds fields and status history; `notifications.0002` adds review notification kinds. These migrations have only been checked with test-only SQLite; PostgreSQL remains unverified because credentials and `psql` are unavailable in this environment.

## Security audit and governance (Stage 22)

`GovernanceAuditEvent` is the append-only security audit log (FR-9.2). The model refuses `save()` on existing rows and `delete()`, and its queryset refuses bulk `update()` and `delete()`; migration `accounts.0004` adds a PostgreSQL trigger that rejects `DELETE` and any `UPDATE` except the database clearing `actor_id` when an account is deleted (so audit rows survive account deletion, anonymised). Profile updates are now audited with the changed field names only. `GET /api/v1/admin/audit/` lists the trail newest first with `action` (prefix), `actor` (name or email), `from` and `to` filters and pages of 50; `GET /api/v1/admin/security/google/` reports how many members granted each Google scope (counts only). The administrator Security & Audit page combines encryption coverage, Google access, the audit log and a role access matrix derived from the same navigation definitions the app uses (decision D2: a read-only view instead of persona switching). Mentor dashboards show pending mentorship requests and active mentee prayer requests; curator dashboards show their devotionals, items in review, media episodes and Library resources (`mine=1` on the media and Library lists).

## Live session room (Stage 21)

Decision D6: the room is a companion panel beside Google Meet, not in-app video. `GET /api/v1/sessions/{uuid}/room/` returns one compact state for current participants: time, duration, Meet link, Scripture focus, the shared passage (`room_scripture`), timer (`room_started_at`, `room_ended_at`), agenda, the caller's shared note, the other participant's shared notes (never private notes) and action items. `PATCH` saves the passage, the caller's shared note, or `timer: start|end` (each once, audited), and is refused for completed or cancelled sessions. Live sync is polling: the frontend refreshes every 5 seconds, saves the member's typing 1.2 seconds after they pause, and never overwrites text they are editing with an older server copy. Note edits through the room are audited at most once per 10 minutes per author to keep the audit trail meaningful. No WebSocket or background service is needed.

## Media Hub (Stage 20)

`apps.media` stores `Series` and `Episode` records that link to externally hosted HTTPS audio or video files (decision D7; no media is stored). Episodes carry host, category (podcast, sermon, teaching), Scripture focus, summary, show notes, study outline, cross-references, an HTTPS discussion-guide link, duration, series and episode number. Curators and administrators publish immediately (UC-CU01, FR-6.3); authors or administrators edit or remove. Approved members list and filter (`q`, `category`, `kind`, `series` in episode order, `saved`), bookmark (`PUT|DELETE …/save/`) and save a per-member resume point (`PUT …/progress/`). The frontend keeps one shared player in a `PlayerProvider` at the shell level, so playback continues while the member changes pages (FR-6.1); it offers 0.75×–2.0× speed and native seeking, resumes from the saved point, and saves the position every 15 seconds, on pause, on end and on close.

## Resource Library and cohorts (Stage 19)

`apps.library` adds `Resource` (category, optional life sphere, access tier, optional cohort, web-link or Drive source, author, published/removed), `Cohort` and `CohortMembership`, private `SavedResource` bookmarks and `ResourceFlag` reports. `library.services.tier_filter` is the single visibility rule (FR-7.1): visitors who are not approved members see Open Public; members also see Registered Disciples and their own resources; mentors also see Elders Only; Enrolled Cohort resources are visible to cohort members and the cohort leader; administrators see everything. Every list, detail, save and flag route applies it. `GET /api/v1/library/resources/` (no login needed; `q`, `category`, `sphere`, `tier`, `saved`) and `POST` (curators, mentors, administrators); `GET|PATCH|DELETE /api/v1/library/resources/{uuid}/` (author or administrator; delete marks removed); `PUT|DELETE …/save/`; `POST …/flag/` (one open report per member). Mentors publish to cohorts they lead and enrol only their assigned mentees; administrators manage all cohorts (`/api/v1/library/cohorts/`, `…/{uuid}/members/`). `GET /api/v1/admin/library/flags/` and `POST …/{uuid}/resolve/` with keep or remove resolve every open report on the resource (UC-AD03). Drive resources are read with the author's `drive.file` access (`file_metadata`) and may optionally be shared "anyone with the link" (`share_with_link`); `GET /api/v1/integrations/google/drive/picker-token/` hands the browser a short-lived `drive.file` token for the Google Picker, which is enabled only when `VITE_GOOGLE_API_KEY` and `VITE_GOOGLE_APP_ID` are set. Publishing, removal, flag outcomes and cohort changes are audited.

## Google Drive (Stage 18)

`apps.integrations.drive` works with the `drive.file` scope only, so Phronesis sees files it created or that the member picks, never the rest of their Drive. Everything goes into a per-member "Phronesis" folder (`GoogleConnection.drive_folder_id`), recreated if the member trashes it. Routes: `POST /api/v1/integrations/google/drive/export/growth-plan/` (mentee; FR-3.4) and `POST /api/v1/integrations/google/drive/export/sessions/{uuid}/` (current participants; FR-4.5) create Google Docs converted from plain text; `GET|POST /api/v1/integrations/google/drive/files/` lists the folder and uploads a file (PDF, Word, PowerPoint, text, Markdown, PNG, JPEG; 10 MB) or creates a sub-folder (FR-7.2, FR-7.4); `DELETE /api/v1/integrations/google/drive/files/{id}/` deletes only items whose parent is the member's folder. Session minutes contain both participants' shared notes and only the exporter's own private note. Drive not connected returns 409 with code `drive_not_connected`. Exports, uploads, folder creation and deletion write governance audit events naming the kind only. Picking arbitrary Drive files for the Library uses the Google Picker in Stage 19.

## Google Calendar and Meet (Stage 17)

`apps.integrations.calendar` mirrors sessions to Google Calendar after the database transaction commits (`transaction.on_commit`), so a rolled-back change never reaches Google. Booking creates the event on the mentor's primary calendar if their Calendar connection works, otherwise the mentee's; the other participant is the only attendee and Google sends the invitation (`sendUpdates=all`). Online sessions without a manual link request a Meet conference (`conferenceDataVersion=1`), and the returned `hangoutLink` becomes the session's `meeting_link`. An accepted reschedule patches start and end (an event deleted in Google is recreated), and cancellation deletes the event. Events carry a fixed title and description, times, a 30-minute popup reminder and, for in-person sessions, the location; never agendas, notes, prayer text or Scripture focus. New session fields `calendar_event_id`, `calendar_owner` and `calendar_sync` (`synced`, `not_connected`, `failed`) record the outcome; Calendar failures never block a session. `POST /api/v1/sessions/instant-meet/` with `other_participant_id` requires the caller's Calendar connection (409 otherwise), creates a 30-minute online session starting now on the caller's calendar, returns it with its Meet link and notifies the other participant; if Google returns no link the session is cancelled and 502 returned. An accepted reschedule keeps an existing Meet link when the proposal leaves the link blank and the session stays online.

## Google Workspace connection (Stage 16)

`apps.integrations` adds incremental authorization separate from sign-in. `GET /api/v1/integrations/google/connect/?service=calendar|drive` (browser navigation, approved members) stores state, nonce, PKCE verifier, the member's ID and requested services in the session and redirects to Google with `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, `login_hint` and only the requested scopes (`calendar.events`, `drive.file`). `GET /api/v1/integrations/google/callback/` (registered as `GOOGLE_INTEGRATION_REDIRECT_URI`) requires the same signed-in member and a matching one-time state, exchanges the code, verifies the ID token (issuer, audience, expiry, nonce, verified email) and requires the Google account to be the member's own: their linked Google `sub`, or for password accounts their verified email. `GoogleConnection` stores the Google `sub` (unique, so one Google account backs one member), email, granted scopes and encrypted refresh and access tokens. Outcomes return to the frontend as fixed codes only (`?integration=connected|partial`, `?integration_error=<category>`). `GET /api/v1/integrations/google/` reports availability, connected services and email; `POST /api/v1/integrations/google/disconnect/` revokes the refresh token at Google (best effort) and deletes the record. Both connect and disconnect write governance audit events with service names only. `google.access_token_for(user, service)` returns a cached token or refreshes it; an `invalid_grant` refresh deletes the dead grant and raises `NotConnected`. Calendar, Meet and Drive features using it follow in Stages 17–18.

## Field encryption (Stage 15)

`apps.core.encryption.EncryptedTextField` encrypts in `get_prep_value` and decrypts in `from_db_value`; values without the `enc:v1:` prefix are read as legacy plaintext and encrypted on the next write. Migrations `devotionals.0004`, `mentorship_sessions.0005` and `prayers.0003` change the affected columns to `text` and re-write existing rows through the field with `update()` (timestamps untouched); their reverse writes plaintext back with raw SQL before the column reverts. `rotate_encryption_keys` re-writes every encrypted column with the active key; `--check` and `encryption_report()` count values per key with SQL `LIKE` on the prefix without reading plaintext. Settings validate key IDs, base64 and 32-byte length at first use, and refuse missing or development keys when debug is off.

## Profile and settings (Stage 14d)

`GET /api/v1/profile/journey/` returns the caller's own counts only (devotions in the last 30 days and in total, current and longest streak, active and completed goals, completed milestones, completed sessions as mentee or mentor, active and answered prayers) with private/no-store headers; no text is included. `GET|PATCH /api/v1/profile/` now also reports `google_linked` and `has_password`. Settings offers a password reset email only to accounts with a password, explains visibility rules, and lists Google Workspace integrations as not yet available until Stages 16–18.

## Prayer Vault intercession (Stage 14c)

An assigned mentor can now respond to a mentee's mentor-only request: `POST|DELETE /api/v1/prayers/mentor/{uuid}/pray/` records "Praying with you" (FR-5.3) as a `PrayerSupport`, and `POST /api/v1/prayers/mentor/{uuid}/encouragements/` stores a confidential `PrayerEncouragement` (UC-MR04, up to 2000 characters). Both use the same visibility rule as the mentor list (active assignment, approved active mentee, mentor-only, active or answered), so revocation closes them immediately. Encouragements are returned to the owner (all of them) and to the mentor who wrote them (their own only); serializers are split so community viewers never receive them. The owner's list and detail include `support_count`. A generic `prayer_encouragement` notification is sent; note text never enters notification copy. Audit gains an `encouraged` action. Private requests are not yet encrypted (Stage 15), so the interface labels them "Private — only you can see it" and makes no encryption claim.

## Life Spheres progress and activity (Stage 14b)

`GET /api/v1/growth/overview/` now returns, per sphere, `percent` under decision D9 (completed ÷ total milestones across non-archived goals, or completed ÷ all goals when none have milestones), and `recent_activity`: the mentee's latest six events (completed milestones, progress updates, mentor feedback, goal edits) with goal titles and timestamps only; note text is never included. The dashboard rings and the Life Spheres page both read these values. Sphere labels no longer end with a full stop (`growth.0002`, choices only, no SQL).

## Devotion page, saved readings and elder authoring (Stage 14a)

Approved mentors can author devotionals alongside curators (FR-2.3): `IsContentAuthorRole` admits curators, mentors and administrators to `/devotionals/manage/`. Mentors see only their own items and follow the same draft → submit → administrator review workflow; approval and publication remain administrator-only. Devotionals gain an optional `elder_commentary` (10,000 characters) shown with the reading. `SavedDevotional` is a private per-reader bookmark: `PUT|DELETE /api/v1/devotionals/{uuid}/save/` (only published, released items can be saved) and `GET /api/v1/devotionals/saved/`, which lists saved items that are still published, most recently saved first. Published responses include `is_saved` for the caller. The reader's Devotion page groups Today, This Week (Monday onward, East Africa Time), Saved and My Reflections, with the filtered archive reachable from This Week.

## Mentor directory and matching (Stage 13)

The `apps.mentorship` app adds a mentor-owned `MentorProfile` (bio, up to five focus spheres from `growth.LifeSphere`, years in ministry, accepting flag, verification state), weekly `AvailabilitySlot` rows (weekday 0 = Monday, East Africa Time), and `MentorshipRequest`. The directory lists only verified profiles that accept requests and belong to an approved, active mentor; it omits email.

A mentee may hold one pending request (database constraint) and none while an active assignment exists. The requested mentor accepts or declines; the mentee may withdraw. Acceptance runs in one transaction with a row lock on the request: it validates and creates the existing `MentorAssignment` (so account status and the one-active-mentor constraint are rechecked at decision time), links it to the request, and records `mentor_assignment_created` with `source: mentorship_request` in the governance audit. All growth, session and prayer access then follows the existing assignment rules; administrators can still assign and revoke directly. Pending requests expire after `MENTORSHIP_REQUEST_EXPIRY_DAYS` (default 7, allowed 1–30): an expired request cannot be accepted, reads as `expired`, and is marked by the lists or by `expire_mentorship_requests`. Request messages are visible only to the two participants and never copied into notifications.

Routes: `GET /api/v1/mentors/?sphere=`; mentor `GET|PUT /api/v1/mentor/profile/` (PUT replaces availability, at most 21 slots); `GET|POST /api/v1/mentorship-requests/` (mentees see sent, mentors received); `POST /api/v1/mentorship-requests/{uuid}/accept|decline/` (requested mentor) and `/withdraw/` (requesting mentee); mentee `GET /api/v1/mentee/mentor-availability/` (assigned mentor's slots, or `null`); administrator `GET /api/v1/admin/mentor-profiles/?verified=`, which lists every approved, active mentor account (with `has_profile`, so mentors who have not written a profile can still be verified), and `POST /api/v1/admin/mentor-profiles/{mentor user uuid}/verify/` with `{"verified": bool}`, which creates an empty profile when needed and is audited as `mentor_profile_verified|unverified`. All responses are private/no-store. Sessions gain an optional `scripture_focus` (255 characters) set at booking.

## Not yet implemented

Media, resources, and broader member dashboard features are not implemented. The PWA manifest exists, but no service worker/cache is enabled. Public Google sign-in remains configuration-dependent and must be tested against the selected Google consent-screen audience and deployment configuration.
