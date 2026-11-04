# Phronesis

Phronesis is a Christian Mentorship & Discipleship Platform. The current application includes Google OpenID Connect sign-in, account approval and role governance, devotionals with private reflections, personal growth goals with mentor accountability, privacy-scoped prayer requests, assigned mentorship sessions, notifications, Curator Studio, and administrative governance. Production hosting, domain, scheduler, backups, and monitoring still require deployment configuration; see [operations and recovery](docs/OPERATIONS.md).

## Requirements

- Node.js 20.19+ (or 22.12+) and npm
- Python 3.12+
- PostgreSQL for local application data and sessions
- A Google Cloud OAuth web client for Google sign-in; public registration is open to verified email addresses

The Python requirements currently pin Django to `6.1.2`, the latest stable Django 6.1 patch available on 2026-10-29. The remaining Python dependencies have bounded version ranges but no full transitive lockfile; frontend dependencies are locked in `frontend/package-lock.json`. Review and update the Django pin against official release notes before each deployment.

## Frontend

The light-theme color standard follows the Phronesis design system: deep emerald `#064E3B`, forest green `#0B6B50`, dark teal `#073B35`, gold `#D6B45A`, warm cream `#F8F6EF`, white `#FFFFFF` surfaces, primary text `#172B25`, muted text `#74827A`, and subtle borders `#E5EAE4`. Use the semantic tokens defined in `frontend/src/styles.css` for new interface work.

From `frontend/`:

```powershell
npm.cmd install
npm.cmd run dev
npm.cmd run check
npm.cmd test
npm.cmd run build
```

The Vite server prints its local URL. Vite reads `VITE_API_BASE_URL` from the root environment file, but only `VITE_*` variables are exposed to browser code. The default API URL is `http://localhost:8000/api/v1`.

## Backend

From the repository root, create an isolated environment and install dependencies:

```powershell
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

For local development, copy the root `.env.example` to `.env` and fill in your PostgreSQL password and any Google OAuth credentials. The backend loads the root `.env` automatically; values already set in the process environment take precedence. `.env` is ignored by Git. The PostgreSQL role name can be any existing role with access to the configured database; it does not have to be `phronesis`.

After updating Python dependencies once with `backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt`, open a fresh PowerShell session and start Django from the repository root:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py runserver
```

For local development, explicitly opt into debug mode before starting Django:

```powershell
$env:DJANGO_DEBUG = "True"
```

If `DJANGO_DEBUG` is omitted, runtime defaults to debug-off mode and requires `DJANGO_SECRET_KEY`.

For example, from the `backend/` directory, set the database and the real role you created (replace the role name if needed):

```powershell
$env:POSTGRES_DB = "phronesis"
$env:POSTGRES_USER = "your-existing-postgres-role"
$env:POSTGRES_HOST = "127.0.0.1"
$env:POSTGRES_PORT = "5432"
$secure = Read-Host "PostgreSQL password" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $env:POSTGRES_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}
```

Start PostgreSQL and ensure that database and role exist and the role has access, then run:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py showmigrations
backend\.venv\Scripts\python.exe backend\manage.py migrate --plan
# Review the target and plan before applying migrations.
backend\.venv\Scripts\python.exe backend\manage.py migrate
backend\.venv\Scripts\python.exe backend\manage.py check
backend\.venv\Scripts\python.exe backend\manage.py runserver
```

Before applying migrations to an existing database, inspect `showmigrations` and `migrate --plan`; apply `migrate` only after reviewing the target and plan. For a new local database, run `migrate` after confirming the target. When already in `backend/`, use `\.venv\Scripts\python.exe manage.py ...` for these commands. Keep real credentials out of `.env.example` and source control.

The health endpoint is `http://localhost:8000/api/v1/health/` and reports application liveness only. `http://localhost:8000/api/v1/ready/` performs a minimal database readiness query and returns only `ok` or `unavailable` with no-store headers. Keep readiness restricted to infrastructure checks at the ingress. Database settings always use PostgreSQL; there is no runtime SQLite fallback. Check migrations against each configured target with `manage.py showmigrations` and `manage.py migrate --plan` before rollout.

## Configure Google sign-in

1. Create or select a Google Cloud project and configure the OAuth consent screen. Request only `openid`, `email`, and `profile` at sign-in.
2. Create an OAuth client of type **Web application**.
3. Add this exact authorized redirect URI for local development: `http://localhost:8000/api/v1/auth/google/callback/`. It must exactly match `GOOGLE_REDIRECT_URI`.
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in the backend environment. Phronesis accepts any Google account with a verified email by default. Set `GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True` and configure `GOOGLE_ALLOWED_DOMAINS` only if you intentionally want a restricted deployment.
5. Set `FRONTEND_BASE_URL` and `CORS_ALLOWED_ORIGINS` to the actual frontend origin, and set `VITE_API_BASE_URL` to the backend API origin. Keep frontend and API on the same site so `SameSite=Lax` session cookies work.
6. Keep the Google client secret only in the backend environment. Missing client credentials or invalid callback/frontend settings leave Google sign-in unavailable and the backend start endpoint returns `503`.

For production, explicitly set `$env:DJANGO_DEBUG = "False"`, a private `DJANGO_SECRET_KEY` of at least 50 characters, all `POSTGRES_*` variables, `DJANGO_ALLOWED_HOSTS`, HTTPS `CORS_ALLOWED_ORIGINS`, HTTPS `CSRF_TRUSTED_ORIGINS`, Google OAuth credentials, HTTPS callback/frontend URLs, and authenticated SMTP settings for verification and password recovery email. Production settings fail at startup when required values are missing, the secret key is a placeholder/too short, the database port is invalid, origins are not HTTPS, a wildcard host is configured, or email transport is incomplete. Public Google registration does not require Workspace domains; set `GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True` only for a deliberately restricted deployment. `CSRF_TRUSTED_ORIGINS` is independently configurable; it defaults to the CORS list for compatibility. HTTPS redirects and secure session/CSRF cookies are enabled when debug is off. HSTS defaults off (`SECURE_HSTS_SECONDS=0`) until HTTPS is established. Set `DJANGO_TRUST_X_FORWARDED_PROTO=True` only if the trusted ingress proxy overwrites `X-Forwarded-Proto` and prevents untrusted direct access to Django. Decide and configure TLS termination, static asset hosting, and log redaction for the chosen deployment. Run `manage.py check --deploy` with that deployment's actual configuration and address its findings. Never put secrets in a `VITE_*` variable.

### Google sign-in and local development

Use a Google Cloud project and OAuth client. Configure the consent screen for the audience you intend to serve. During Google's testing phase, add test accounts as required by the consent-screen status. This project requests only `openid`, `email`, and `profile`. Public Phronesis registration accepts any Google identity whose token and email verification pass; domain restrictions are optional deployment policy.

In the backend PowerShell window, set the Google client ID and secret, redirect URI, and frontend URL. The development-only `GOOGLE_DEV_ALLOWED_EMAILS` is an optional local restriction. When set, only those verified addresses pass the local sign-in gate; it requires `DJANGO_DEBUG=True`. Leave it blank for normal public registration.

```powershell
$env:DJANGO_DEBUG = "True"
$env:GOOGLE_DEV_ALLOWED_EMAILS = "your-address@gmail.com"
$env:GOOGLE_CLIENT_ID = "your-development-oauth-client-id"
$env:GOOGLE_REDIRECT_URI = "http://localhost:8000/api/v1/auth/google/callback/"
$env:GOOGLE_ALLOWED_DOMAINS = ""
$env:GOOGLE_REQUIRE_WORKSPACE_DOMAIN = "False"
$env:FRONTEND_BASE_URL = "http://localhost:5173"
$env:CORS_ALLOWED_ORIGINS = "http://localhost:5173"
$secureGoogleSecret = Read-Host "Development Google client secret" -AsSecureString
$googleSecretPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureGoogleSecret)
try {
    $env:GOOGLE_CLIENT_SECRET = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($googleSecretPtr)
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($googleSecretPtr)
}
```

Set `VITE_API_BASE_URL` to `http://localhost:8000/api/v1` in the root `.env` file. The frontend reads that file through Vite, and Django loads it for backend settings. Keep secrets out of `VITE_*` variables. Do not put real credentials in `.env.example` or source control.

Google sign-in verifies identity and email ownership. A new Google user becomes an approved mentee. Email/password registrations become active mentees after confirming the verification email. Neither method grants elevated roles; an administrator assigns mentor, curator, or administrator roles. Never promote yourself for a production preview.

If callback sign-in fails, the backend terminal records one safe line such as `google_oauth_failure category=... correlation_id=...`. It contains a fixed failure category and random reference only—not the email, callback query, authorization code, token, client ID, client secret, or provider response. The landing page intentionally keeps the user-facing error generic. You can share that diagnostic line when troubleshooting.

## First administrator

Register and verify the email for the Google or email/password account that will administer the platform. Confirm that it belongs to the intended operator, then a trusted server operator runs:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py provision_platform_admin --email operator@your-workspace-domain.org
```

The command only promotes an existing email-verified account and refuses rejected or disabled accounts. Ordinary registration creates a mentee; no first user is automatically an administrator. Administrators can review accounts and assign roles through the protected `/api/v1/admin/accounts/` API.

## Administration and governance (Stage 10)

Platform administrators have an Administration area with live account, role, pending approval, submitted devotional review, active mentor assignment, and recent governance-action summaries. Account decisions can approve, reject, or disable accounts and set one of the existing four roles. The backend prevents removing the last approved, active administrator. Mentor assignment management remains in the Assignments area and now selects from approved accounts; the backend continues to enforce roles, account state, one active mentor per mentee, and immediate access revocation. Governance audit records contain actor/action/target/time and limited status/role or participant-ID metadata; they exclude prayer contents, devotional texts, reflections, and session notes. These APIs require an approved platform administrator and use private no-store responses.

## Tests

Email/password registration sends a signed verification link. Locally, Django prints the email to the backend terminal. After opening it, the person chooses a password; the verified mentee account is then activated. Passwords must pass Django's validators (minimum length 12). Password reset links are single-use. No account can choose a role during registration. Production password registration/reset requires authenticated SMTP configured through `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS` or `EMAIL_USE_SSL`, and `DEFAULT_FROM_EMAIL`. Add ingress rate limits before making authentication endpoints public.

The normal backend configuration remains PostgreSQL-only. For isolated automated unit and permission tests, run the explicitly named test settings, which use a temporary in-memory SQLite database and do not change application or production database settings:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py test apps.accounts apps.core apps.devotionals apps.growth apps.prayers apps.sessions --settings=config.test_settings
```

For the full suite including Stage 8 notifications, add `apps.notifications` to the app list:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py test apps.accounts apps.core apps.devotionals apps.growth apps.prayers apps.sessions apps.notifications --settings=config.test_settings
```

This test configuration verifies model, migration, session, CSRF, permission, reflection privacy, devotional visibility, and progress behavior, but it does not verify PostgreSQL-specific behavior. Use PostgreSQL for deployment migrations and final database integration checks. No devotional seed content or sample user data is included.

## Authentication behavior

Google OAuth is handled by Django: it creates state, nonce, and a PKCE challenge; receives the authorization code; exchanges it using the server-side client secret; and verifies the returned Google ID token before using the stable `sub` identifier. A verified Google email can securely link to a password account that has not yet linked a Google identity. Password registration verifies email using a signed, expiring link; password reset uses a single-use Django token. New verified accounts become mentees; administrators alone assign elevated roles. Browser sessions are server-side Django sessions in HttpOnly cookies; password auth operations enforce CSRF.

For local development, email messages are printed by Django's console email backend. In production, configure an authenticated SMTP service with `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS` or `EMAIL_USE_SSL`, and `DEFAULT_FROM_EMAIL`. Keep SMTP credentials in the deployment secret store. Apply rate limits to registration, login, verification resend, and password-reset routes at the trusted ingress before public launch.

See [the architecture](docs/ARCHITECTURE.md), [security and privacy decisions](docs/SECURITY_AND_PRIVACY.md), [the project blueprint](docs/PROJECT_BLUEPRINT.md), and [the implementation plan](docs/IMPLEMENTATION_PLAN.md).

## Devotionals (Stage 4)

Approved active members can read published devotionals, keep one private reflection per devotional, mark readings complete, and see their own history and streaks. Curators can create and manage their own drafts; administrators can manage all devotional content. The API is under `/api/v1/devotionals/`, with `/api/v1/reflections/` and `/api/v1/progress/` for the current member's private records. See the architecture and privacy docs for endpoint and streak details. Supply only devotional and Scripture text the platform has permission to publish.

## Devotion page (Stage 14a)

Readers use the **Devotion** page: Today's reading with the memory verse, elder commentary, reflection questions, practical application, private reflection, completion and current streak; **This Week**; **Saved** readings (private bookmarks); and **My Reflections**. Past devotionals can be filtered by life sphere and theme from This Week. Mentors (elders and pastors) can now write devotionals under **Write Devotions**; like curators, they submit drafts for administrator review before publication.

## Curator Studio (Stage 9)

Curators create and edit their own drafts, preview content, submit it for review, and archive their own published items. The administrator dashboard links to a dedicated Content Review queue; administrators can review a submission and choose **Approve & publish for mentees** to publish it in one action, or return it with a revision note. Published items become visible to mentees on or after their publication date. The Studio uses the five defined life spheres, theme, reading time, Scripture reference, reading, reflection questions, and practical application. References are not automatically verified and the project supplies no Scripture quotations. Published reader APIs continue to exclude drafts, submitted, returned, approved, and archived entries. Review outcomes send the creator a generic in-app notification.

## Personal growth (Stage 5)

Mentees can maintain goals, milestones, and progress updates across five life spheres. Mentors see goals only for mentees with explicit active assignments. Administrators create or revoke those assignments but do not get access to private goal descriptions or notes. Both participants receive an in-app notification when assigned; mentees can see their mentor in Growth, while mentors see their assigned mentees there. Assignment revocation or an account role/status change removes active access. Sessions, shared notes, mentor feedback, and intentionally shared prayer requests support communication; the platform does not provide direct chat. The API uses `/api/v1/growth/` for member and mentor workflows and `/api/v1/admin/mentor-assignments/` for assignment operations. See [architecture](docs/ARCHITECTURE.md) and [security/privacy](docs/SECURITY_AND_PRIVACY.md) for routes and access boundaries.

## Prayer and intercession (Stage 6B)

Approved members can create and filter their own prayer requests, mark them answered with an optional testimony, or archive them. Private requests remain owner-only. Mentee requests can be shared only with their currently assigned active mentor or deliberately shared with the approved mentee/mentor community. Approved mentors can view mentor-only requests from currently assigned mentees. Community members can register or remove an intercession action on active community requests. Routes and access boundaries are documented in `docs/ARCHITECTURE.md`. Prayer data is not cached. The user confirmed the prayer migration applied to the development PostgreSQL database; automated prayer tests still use test-only SQLite.

## Production readiness (Stage 23)

Sign-in, registration, verification and password-reset endpoints are rate limited (shared through the database cache in production; run `createcachetable`), logs avoid request bodies and member text, `run_scheduled_jobs` bundles the periodic jobs, and the app has a keyboard skip link. `check --deploy` with production-style settings leaves only the optional HSTS subdomain and preload warnings. The step-by-step deployment checklist is in [operations](docs/OPERATIONS.md), and everything you need to set up outside the code is in the [setup guide](docs/SETUP_GUIDE.md).

## Security & Audit (Stage 22)

Administrators have a **Security & Audit** page: encryption coverage, how many members connected Google Calendar or Drive, a searchable, tamper-proof audit trail (access changes, exports, connections, publications, profile updates), and a matrix of what each role can open. Mentor and curator dashboards show their own measurable workload.

## Live session room (Stage 21)

From a session, **Open session room** shows a companion panel for the call: Join Meet, a session timer, a shared Scripture passage both participants can edit, live counsel notes that the other person sees within seconds, the agenda, and action items. It refreshes every few seconds and becomes read-only once the session is completed or cancelled.

## Media Hub (Stage 20)

The **Media Hub** streams podcasts, video teachings and sermons from secure links, grouped into series, with summary, study outline, show notes, Scripture cross-references and a downloadable discussion guide. A mini-player keeps playing while members move around the app, with 0.75×–2.0× speed and resume where they stopped. Curators and administrators publish episodes and start series.

## Resource Library (Stage 19)

The **Library** offers books, articles, guides, courses and curricula with access tiers (Open Public, Registered Disciples, Elders Only, Enrolled Cohort), search, category filters and private bookmarks. Curators, mentors and administrators publish web links or Drive files (from the Phronesis folder, or from anywhere in Drive via the Google Picker when `VITE_GOOGLE_API_KEY` and `VITE_GOOGLE_APP_ID` are set). Mentors create cohorts for their mentees and share curriculum with them; members can report a resource and administrators keep or remove it under **Moderation**.

## Google Drive (Stage 18)

With Drive connected, mentees can **Export growth plan to Drive** from Life Spheres, either participant can **Export minutes to Drive** from a session, and Settings shows the member's **Phronesis folder** with upload, new folder and confirmed delete. Phronesis only sees that folder, not the rest of the member's Drive.

## Google Calendar and Meet (Stage 17)

When the mentor (or, failing that, the mentee) has connected Google Calendar, booking a session adds it to their calendar, invites the other participant, and for online sessions creates a Google Meet link that becomes **Join Session**. Accepted reschedules move the event and cancellations remove it. **Instant Meet** on the Sessions page starts a 30-minute video call now for urgent prayer. Only a generic title, the time and the location go to Google.

## Google Workspace connection (Stage 16)

Members connect Google Calendar or Drive separately from sign-in, under **Settings → Integrations**, and can disconnect at any time (access is revoked at Google). Tokens are stored encrypted. To enable it, register `GOOGLE_INTEGRATION_REDIRECT_URI` (local default `http://localhost:8000/api/v1/integrations/google/callback/`) as a second authorized redirect URI on the existing OAuth client, enable the Google Calendar API and Google Drive API on that project, and add the `calendar.events` and `drive.file` scopes to the consent screen. The features that use these connections arrive in Stages 17–18.

## Field encryption (Stage 15)

Prayer requests, mentor encouragement, reflections and session notes are encrypted at rest with AES-256-GCM. Production requires `FIELD_ENCRYPTION_KEYS`; local development falls back to a public development-only key. **Back up encryption keys separately from the database: data encrypted with a lost key cannot be recovered.** Generation, rotation (`rotate_encryption_keys`) and backup steps are in [operations](docs/OPERATIONS.md); the threat model is in [security and privacy](docs/SECURITY_AND_PRIVACY.md).

## Prayer Vault (Stage 14c)

The Prayer Vault groups My Prayers, Answered (praise reports), Shared with Mentor and Community for mentees, and My Prayers, Answered, Mentee Requests and Community for mentors. New requests choose Private, Mentor only or Community intercession explicitly, and every card shows its privacy level. Assigned mentors can mark "Praying with you" and write confidential encouragement that only the mentee can read.

## Mentorship sessions (Stage 7)

Assigned mentors and mentees can schedule and review sessions, coordinate reschedules, cancel or complete sessions, maintain a shared agenda, write their own private and shared notes, and track follow-up action items linked to the mentee's existing goals. Times are entered and displayed in `Africa/Dar_es_Salaam`. Assignment revocation immediately removes both participants' API access while keeping the records stored. No conferencing provider, automatic links, email/push delivery, or administrator content endpoint is included. PostgreSQL migration status is target-specific; verify it against the database being deployed.

## Mentor directory and matching (Stage 13)

Mentors write a directory profile under **Mentorship**: bio, focus spheres, years in ministry, weekly availability, and whether they accept new mentees. An administrator verifies the profile under **Mentor Verification** before it is listed. Mentees browse verified mentors, filter by life sphere, and send one request with an optional message. The requested mentor accepts or declines; accepting creates the same mentor assignment an administrator would, so growth review, sessions and mentor-only prayer sharing open immediately. Pending requests expire after `MENTORSHIP_REQUEST_EXPIRY_DAYS` (default 7). When booking, a mentee sees their mentor's usual times and can add a Scripture focus. Administrators can still assign and revoke mentors directly. See [architecture](docs/ARCHITECTURE.md) for routes and [operations](docs/OPERATIONS.md) for the optional expiry job.

## Notifications and reminders (Stage 8)

Approved users have a recipient-scoped inbox, unread count, mark-read actions, and links to sessions, prayer requests, and growth areas. Notification copy is fixed and avoids private prayer text, session notes, and growth details. Opening a target calls its protected API again, so a stale notification cannot bypass assignment or prayer visibility checks. Session and growth events notify the relevant counterpart; prayer notifications are limited to a mentee's assigned mentor for explicit mentor-only sharing and the owner of a community-shared prayer when another member prays for it.

The `create_session_reminders` Django command creates idempotent in-app reminders for scheduled sessions within `SESSION_REMINDER_WINDOW_HOURS` (default `24`, allowed `1`–`168`). No email, SMS, push service, scheduler, or background worker is configured. See [operations and scheduling](docs/OPERATIONS.md) and [privacy boundaries](docs/SECURITY_AND_PRIVACY.md).

Automated tests use explicitly selected test-only SQLite and do not establish PostgreSQL compatibility. The latest operator-provided PostgreSQL output in this project conversation showed all listed migrations applied, including `accounts.0002_governanceauditevent`, with no pending migration plan. Recheck `showmigrations` and `migrate --plan` against each deployment target; never reset the database to resolve migration issues.

## PWA and operations

The frontend includes a web app manifest and an SVG icon. There is no service worker, offline mode, or browser storage cache; API requests use `cache: no-store`. Browser installation has not been tested across platforms. The `create_session_reminders` command is available, but no scheduler/background worker is configured. Production PostgreSQL backups and restores are not automated or verified by this project. See [operations and recovery](docs/OPERATIONS.md) for a cautious procedure and the environment decisions still required.
