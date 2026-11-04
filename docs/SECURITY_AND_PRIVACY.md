# Security and privacy

## Implemented in Stage 3

### Google identity

- The authorization code, state, nonce, and PKCE S256 flow is initiated and completed by Django. State, nonce, and verifier values are random and bound to the same server-side browser session; state is consumed at callback.
- Google ID tokens are verified by the maintained `google-auth` library with the configured client ID as audience. Application checks require an accepted Google issuer, exact audience, unexpired token, matching nonce, verified email, and a stable `sub`. Any verified Google email is accepted by default; Workspace-domain enforcement is an optional deployment restriction.
- The app requests only `openid email profile`, uses online access, and does not store Google access or ID tokens.
- Client credentials are backend-only. Missing client ID, client secret, callback URI, or invalid frontend URL makes Google sign-in unavailable and the start endpoint fail with `503`.
- The callback uses only the configured frontend origin. It accepts no `next` or caller-provided redirect URL.

### Accounts and permission boundaries

- New Google accounts become approved mentees only after Google token and email verification. Email/password registrations start pending and cannot sign in until a signed 24-hour email-verification token is used; verification activates them as mentees. Passwords are stored with Django's password hashers, validated with configured validators, and never logged by application code. Password reset uses Django's token generator. Email and password authentication endpoints explicitly enforce CSRF and return no-store responses.
- Rejected and disabled accounts are inactive. They receive no authenticated session. A one-time notice exposed after a verified callback or an existing session is disabled contains only the account state, not profile data.
- Role and status changes are available only to approved administrator-role users. New accounts cannot choose their role; every registration is a mentee. An administrator must assign mentor, curator, or administrator roles. The fixed `/profile/` endpoint always addresses the current user; email, Google subject, role, account status, and image are read-only there.
- The first administrator is created only by a trusted operator running `provision_platform_admin` for an existing verified account. The first Google sign-in is never automatically elevated.
- The public health route returns only `{"status":"ok"}`.

### Cookies, CSRF, CORS, and caching

- Django's database-backed sessions are server-side. Session cookies are HttpOnly, SameSite Lax, 12 hours, and Secure when debug is off. Logout deletes the server-side session. No auth credentials are placed in local or session storage.
- Unsafe API operations use Django REST Framework session authentication, which enforces CSRF. The frontend gets a masked CSRF token from a no-store bootstrap endpoint and sends it as `X-CSRFToken`; the CSRF cookie remains HttpOnly.
- Credentialed CORS is enabled only for exact configured origins. Wildcard origins are not used. Configure the frontend and API on the same site for Lax cookie behavior.
- Session, profile, admin, CSRF, and OAuth callback responses are marked private/no-store. No service worker caches app API data.
- The app does not log token values or secrets. Production reverse-proxy/access logs must redact OAuth callback query parameters (including authorization code and state) and cookie headers.

## Production configuration

Set a strong private `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=False`, explicit `DJANGO_ALLOWED_HOSTS`, HTTPS `CORS_ALLOWED_ORIGINS`, PostgreSQL credentials, Google OAuth credentials, exact HTTPS callback/front-end URLs, and authenticated SMTP settings for verification and password recovery. Public registration does not require a Workspace allowlist. Keep frontend and API on the same site. Configure TLS and trusted proxy behavior at the deployment layer. `SECURE_HSTS_SECONDS` defaults to zero; configure HSTS only after HTTPS and proxy behavior are validated for the deployment domain. The health endpoint checks application liveness only, not database readiness. Production database backups, retention, and restore verification must be configured operationally. The development fallback key is refused when debug is off. Application-level field encryption covers the columns listed under Field encryption (Stage 15); production refuses to start without `FIELD_ENCRYPTION_KEYS` or with the development key.

Email verification and password-reset tokens are placed in URL fragments so they are not sent in HTTP requests or ordinary proxy access logs. Production ingress must still redact cookies and sensitive request bodies, apply rate limits to registration/login/reset flows, and monitor email delivery failures without logging tokens or passwords. Local development uses Django's console email backend; do not use it in production.

## Devotionals and personal reflections (Stage 4)

- Only approved active users can use reader/reflection/progress APIs. Draft, archived, and future dated content are not returned by public reading endpoints.
- Curators can author/manage only their own content; administrators can manage all content. Backend permissions apply independently of whether the frontend renders its authoring tab.
- A reflection is uniquely scoped to `(user, devotional)`. Reflection retrieval, update, delete, and history queries always filter by the authenticated user. Mentors, curators, and administrators do not receive another user's reflection through these APIs.
- Completion records are similarly unique per member and devotional. Progress counts/history are scoped to the current authenticated user.
- Devotional, reflection, completion, and progress API responses use `private, no-store`; browser requests use `cache: no-store`. No service worker is active. Do not add caching for authentication, reflections, prayer, or other private API data.
- Devotional text fields are rendered as plain text, not HTML. Editors should publish only content they have rights to use, including the selected Scripture translation. No seed/demo content is presented as real content.
- Reflections are sensitive personal data. Production operators still need appropriate access controls, retention/deletion policy, backups, transport/storage protection, operational access logging minimization, and incident handling before launch.

## Personal growth and mentor accountability (Stage 5)

- Goal, milestone, and progress-history endpoints require an approved, active mentee role and scope records to the current user. Submitted owner/author identifiers are read-only or ignored; nested identifiers are checked against the owner's queryset.
- Mentor review requires an approved, active mentor role and a current explicit `MentorAssignment` for the exact mentee on each request. A role pairing alone grants no access. Revoking the assignment immediately blocks review, feedback, and sign-off endpoints.
- Administrators can list/create/revoke assignments only. Assignment list responses contain assignment IDs and participant display names, not growth records. There is no administrator growth-content endpoint. Curators receive no growth access.
- One active mentor per mentee is enforced by a database partial unique constraint. Assignment creation validates approved/active statuses and mentor/mentee roles. An administrator must revoke the existing relationship before assigning a replacement.
- Progress updates, mentor feedback, and milestone sign-offs are append-only histories. A mentor sign-off is not the mentee's completion action and never updates `Milestone.is_completed` or `completed_at`.
- Goal, milestone, and note responses use private/no-store headers; frontend fetches use `cache: no-store`. No goal data is written to browser storage, logs, analytics, or a service worker by this feature.
- Goal and progress content may include highly personal information. Define retention, access review, incident response, storage protection, and operational logging controls before production use.

## Test limitations

Unit and permission tests run only when explicitly called with `config.test_settings`, which uses an isolated in-memory SQLite database. Production/development settings continue to use PostgreSQL. The tests do not prove Google Cloud OAuth configuration, live Google certificate/network behavior, PostgreSQL migration compatibility, deployment TLS, proxy logging, or production operations. Review all of those before launch.

## Prayer and intercession (Stage 6B)

- Every prayer operation requires an approved, active account. Private requests are visible only to their owner. Mentor-only requests are visible only to the mentee and a currently assigned active mentor; assignment revocation removes access on the next request. Community visibility requires an explicit owner choice and is limited to approved mentee/mentor roles. Curators and administrators have no content bypass.
- Owner identifiers, lifecycle status, answer timestamp, testimony and timestamps are server-controlled. Only owners can edit, answer, or archive requests. Community support is unique per member/request and may only be added to an active community-shared request.
- Prayer API responses are `private, no-store`; frontend requests use `cache: no-store`. No service worker or browser storage is used for prayer data.
- Audit events store only the request reference, actor, action, and timestamp. Prayer title/body/testimony are not copied into audit rows. Prayer data is sensitive; operators still need an explicit retention/deletion and operational access policy before production.
- Automated test coverage currently uses isolated in-memory SQLite. The user confirmed the prayer migration was applied to the development PostgreSQL database; PostgreSQL-backed prayer tests were not run here.

## Mentorship sessions (Stage 7)

- Session routes require approved active mentee or mentor accounts. Every lookup scopes to the exact user and a currently active assignment whose participants remain approved and active. Revoking an assignment removes both participants' API access immediately; records remain stored and are not exposed through an administrator endpoint.
- The assigned pair are fixed by the assignment foreign key. Client requests cannot set participants, assignment, status, completion timestamps, reschedule proposer, or audit data. Only the other participant can accept or decline a proposal; either participant can cancel or mark a past scheduled session complete. Duration, future time, current state, and overlapping active sessions are validated server-side.
- Each author has one note record per session with separate private and shared text. The private value is returned only to its author and cannot be requested by administrators through application endpoints. Shared notes and agenda are visible only to the two current assigned participants. This feature does not copy private note text into audit events, logs, notifications, or exports.
- Action-item goal links are validated against goals owned by the session mentee. Either participant may mark an item complete; only its creator may edit/delete it. Session audit events store session reference, actor, action, and timestamp without agenda or note content.
- Session endpoints use `private, no-store`; frontend requests use `cache: no-store`. Session content is not written to browser storage, analytics, or notification copy. Notification metadata contains only fixed copy and a protected resource reference, as detailed in the Stage 8 section below.
- Private notes are plaintext in PostgreSQL. The application administrator role has no content API, but operators with direct database privileges remain able to access database rows; protect those credentials and define retention, deletion, backup, and operational access processes before production.
- Session tests use isolated in-memory SQLite. The latest operator-provided PostgreSQL migration listing showed the session migrations applied; PostgreSQL concurrency behavior and PostgreSQL-backed session tests have not been verified.

## Notifications and reminders (Stage 8)

- Inbox, unread-count, and read endpoints require an approved active account and always filter by the authenticated recipient. Clients cannot change recipients, titles, messages, targets, timestamps, or deduplication keys. Mark-read operations are idempotent and scoped to the recipient; invalidated notification rows are not returned.
- Notification text comes from a fixed server-side map. Session messages never contain agenda, private/shared notes, meeting links, or action-item descriptions. Growth messages never contain mentor feedback, milestone notes, goal titles, or details. Prayer messages never contain request title/body/testimony; only mentor-only sharing notifies the currently assigned mentor, and community support notifies the owner of the explicitly community-shared request. Private prayer creation sends no notification.
- Resource target IDs are navigation hints, not authorization grants. The frontend opens session/prayer/growth views through their existing protected APIs. Assignment revocation, session cancellation/reschedule, archive/unshare changes invalidate stale target/reminder notifications as appropriate. The notification API does not return private resource contents.
- Event notifications and their audit metadata are written in the domain transaction. Unique dedupe keys prevent retries of the same event from creating duplicates. Reminder keys include session, current scheduled start, and recipient; schedule retries remain idempotent. Reminder runs print counts only and never content. No email, SMS, push, analytics, or external delivery provider is configured.
- Notification APIs return `private, no-store`, and frontend requests use `cache: no-store`. Audit events store only notification reference, actor, action, and time.
- Notification and session tests use isolated in-memory SQLite. The latest operator-provided migration listing showed all listed migrations applied, but migration state must be rechecked on each deployment target; concurrent PostgreSQL reminder execution remains unverified.

## Curator Studio and publishing (Stage 9)

- Curator management queries are filtered to the authenticated creator. Only administrators can review and publish submitted content. The API ignores client-supplied owner/status/reviewer/timestamp fields; transitions are checked against the current state under a row lock. Only draft/returned content can be edited. A creator can archive only their own published content; archives remain out of reader queries.
- The reader list/detail/daily/history querysets always require `published` status and an eligible publication date. Submitted, returned, approved, draft, and archived items cannot appear in ordinary member feeds or filters. Management/detail and reader API responses use `private, no-store`.
- Status history stores content reference, actor, statuses, time, and optional administrator revision note. It does not copy devotional body, Scripture text, reflection questions, or private reflections. Notifications for review outcomes use generic fixed copy and a protected content ID; opening one rechecks Studio authorization.
- Devotional and Scripture text are creator-supplied plain text. Scripture references are not verified automatically, and the application does not generate or supply copyrighted quotations. Draft text is not logged or sent to analytics.
- Automated workflow and access tests use isolated in-memory SQLite. `devotionals.0002` and notification choices migration `notifications.0002` have not been run on PostgreSQL in this environment.

## Field encryption (Stage 15)

Private member text is encrypted at rest with AES-256-GCM before it reaches PostgreSQL: prayer request titles, bodies and testimonies (at every visibility level), mentor encouragements, devotional reflections, and session private and shared notes. Each value has a random 96-bit nonce and is bound to its column as associated data, so a value copied into another column, a modified value, or a value encrypted with an unknown key fails to decrypt instead of returning wrong text. Stored values carry the key ID (`enc:v1:<key_id>:…`), which lets several keys decrypt while only the first encrypts.

What this protects: a database dump, backup, replica or SQL console session without the application's keys cannot read those columns. What it does not protect: the running application decrypts for authorised users, so a compromised application server, or someone holding both the database and `FIELD_ENCRYPTION_KEYS`, can read the text. Other fields (names, emails, goal titles and descriptions, agendas, devotional content) are not encrypted; database-level and backup encryption remain required. Encrypted columns cannot be searched by content.

Keys come only from the `FIELD_ENCRYPTION_KEYS` environment variable. Production refuses to start without it or with the built-in development key. The administrator Security card and `GET /api/v1/admin/security/encryption/` show key IDs and per-column counts (encrypted on the active key, on older keys, still plaintext), never key material. Key generation, backup and rotation are in `OPERATIONS.md`.

## Google Workspace connection (Stage 16)

Sign-in still requests only `openid email profile`. Calendar (`calendar.events`) and Drive (`drive.file`, limited to files the app creates or the member picks) are requested separately, one service at a time, when a member chooses Connect in Settings. The flow uses PKCE, a one-time state bound to the signed-in member, and nonce-checked ID token verification; it refuses a Google account that is not the member's own and a Google account already connected to another member. Refresh and access tokens are encrypted at rest with the Stage 15 field encryption and never returned by any API. Disconnect revokes the grant at Google and deletes the stored tokens; if a member revokes access in their Google account, the next refresh failure removes the stored grant. Callback outcomes and logs carry fixed categories only, never codes, tokens or provider responses.

## Google Calendar and Meet (Stage 17)

Calendar events created for sessions contain only a generic title ("Phronesis mentorship session"), a fixed description pointing back to Phronesis, the time, a reminder and, for in-person sessions, the location. Agendas, notes, prayer text and Scripture focus stay in Phronesis. The other participant's email is shared with Google as the single attendee so Google can send the invitation; guests cannot invite others. Calendar actions run only for the two assignment participants and only with the organiser's own connection.

## Google Drive (Stage 18)

Drive access uses `drive.file`, which limits Phronesis to files it created or the member explicitly picked. Exports go only to the exporting member's own Drive; a session export includes the exporter's private note and never the other participant's. Deletion is restricted to the member's Phronesis folder. Uploads are limited to document and image types up to 10 MB and pass straight to Drive; Phronesis does not store them.

## Resource Library (Stage 19)

Access tiers are enforced on the server for every Library route; a resource outside the viewer's tier is not listed and returns 404. Open Public resources are the only content served without signing in. Tiers control who can find a resource in Phronesis; for Drive files, who can open the file is controlled by Drive sharing. The publisher chooses whether to share a Drive file with anyone who has the link, which also makes it reachable outside Phronesis by anyone holding that link; otherwise readers need Drive access granted separately. The Picker token sent to the browser carries only the `drive.file` scope and expires within an hour. Bookmarks are private; reports show reporter names to administrators only.

## Append-only security audit (Stage 22)

Security audit records cannot be edited or removed through the application, and on PostgreSQL a trigger enforces the same rule for direct SQL, allowing only the actor reference to be cleared when an account is deleted. A database superuser can still drop the trigger, so database credentials must stay restricted and backups retained. Audit metadata never holds prayer, note, reflection or goal text, tokens or file contents. Persona switching (FR-1.3) is intentionally not offered; administrators use the read-only role access matrix and demo accounts instead.

## Not implemented

Ingress rate limiting and automated security monitoring remain deployment work. No live sign-in success is claimed until valid Google/email delivery configuration is supplied and a deployment-level flow is verified.
