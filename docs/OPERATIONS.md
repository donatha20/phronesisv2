# Operations, deployment, and recovery

## Deployment decisions still required

The repository does not identify a production hosting provider, public domain, PostgreSQL provider/instance, TLS reverse proxy, static-file host, or deployment topology. It also has no production secret-store configuration. Select these before setting production origins, trusted proxy behavior, HSTS, backup retention, or recovery objectives. Do not copy local `.env.example` values into production.

Recommended provider-neutral arrangement: serve the Vite build in `frontend/dist/` from a static host/CDN; run Django WSGI/ASGI on a managed application service or controlled container host; and use a managed PostgreSQL database on a private network in the same region. Put a TLS ingress in front of Django, restrict direct application access, and configure the ingress to overwrite forwarded headers. Use the host's secret store for runtime configuration. These are recommendations only; no provider or deployment has been selected. Django has no configured static collection or static-file host.

## Django transport configuration

Runtime settings use PostgreSQL only. When `DJANGO_DEBUG=False`, Django requires `DJANGO_SECRET_KEY`; HTTPS redirect and secure session and CSRF cookies are enabled. `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, PostgreSQL connection variables, HTTPS OAuth/frontend URLs, and authenticated SMTP configuration must name the real deployment endpoints. Public registration accepts any verified Google account unless optional Workspace enforcement is explicitly enabled.

`CSRF_TRUSTED_ORIGINS` is separate from CORS and currently defaults to the configured CORS origins for compatibility. Set it explicitly in production. HSTS is disabled by default (`SECURE_HSTS_SECONDS=0`) and can be enabled after HTTPS behavior is verified. Do not enable `SECURE_HSTS_INCLUDE_SUBDOMAINS` unless every covered subdomain is permanently HTTPS-capable; do not enable preload until the organization intentionally accepts that browser preload commitment.

`DJANGO_TRUST_X_FORWARDED_PROTO` defaults to false. Enable it only when a trusted ingress always overwrites `X-Forwarded-Proto`, Django cannot be reached directly by untrusted clients, and the deployment has tested HTTPS redirects and secure-cookie behavior. The application does not trust forwarded host headers. Production settings fail at startup if the secret (minimum 50 characters), explicit PostgreSQL variables/valid port, explicit non-wildcard allowed hosts, HTTPS browser origins, Google OAuth configuration, or authenticated SMTP configuration are missing or invalid. Workspace-domain enforcement is optional and disabled by default to permit public registration. HSTS and proxy trust remain off until configured deliberately.

Before release, run `manage.py check --deploy` against the actual production configuration and review every warning. This has not been run against a real production deployment because none is configured in this repository.

## Public account registration and email operations

New email/password registrations are assigned the mentee role and remain pending until they use the signed verification link and choose a password. New verified Google identities become approved mentees. Administrators alone assign mentor, curator, and administrator roles; mentor data access additionally requires an active assignment. Local development uses the Django console email backend and prints verification/reset messages in the backend terminal. Production must use authenticated SMTP with TLS/SSL, restrict access to mail credentials, and monitor delivery failures without logging message contents or tokens. Enforce rate limits for registration, login, and password-reset endpoints at the trusted ingress before public launch. Do not expose verification links in analytics or support logs.

## Liveness and database readiness

`GET /api/v1/health/` is an unauthenticated liveness endpoint returning only application availability. It intentionally does not query PostgreSQL. `GET /api/v1/ready/` executes `SELECT 1` and returns only `{"status":"ok"}` or `{"status":"unavailable"}` with `private, no-store`; it does not expose exception detail or credentials. Keep readiness restricted to infrastructure probes at the ingress/firewall where possible; do not use it to reveal diagnostics publicly.

After loading and confirming the intended runtime environment, verify the database connection without changing data, then inspect migrations:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py shell -c "from django.db import connections; c=connections['default']; c.ensure_connection(); cur=c.cursor(); cur.execute('SELECT 1'); print('database query succeeded')"
backend\.venv\Scripts\python.exe backend\manage.py showmigrations
backend\.venv\Scripts\python.exe backend\manage.py migrate --plan
```

Run these only when the deployment target is confirmed. A deployment orchestrator may use `/api/v1/ready/` as a restricted readiness probe or use the provider's managed database health check.

## PostgreSQL backup procedure

No backup job, retention policy, or provider snapshot schedule is configured by this application. Field encryption keys are separate from database backups; see Field encryption keys below — a database backup without its keys cannot be read. Select a backup frequency and retention period based on agreed recovery point and recovery time objectives. Keep backups encrypted at rest, access-restricted, monitored, and stored separately from the database failure domain. A PostgreSQL custom-format dump is not encrypted by itself.

With the intended PostgreSQL target confirmed and authentication working, use the PostgreSQL 16 client binaries. They are commonly installed under `C:\Program Files\PostgreSQL\16\bin\` on Windows and may not be on `PATH`. First select an existing access-restricted, encrypted backup folder. The command below writes a uniquely timestamped custom-format dump there and prompts interactively for the database password. It does not place the password in the command line or command history:

```powershell
$backupDirectory = Read-Host 'Path to an existing access-restricted, encrypted backup folder'
if (!(Test-Path -LiteralPath $backupDirectory -PathType Container)) { throw 'Backup folder must exist and be access-restricted.' }
$backupFile = Join-Path $backupDirectory ("phronesis-backup-{0}.dump" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
if (Test-Path -LiteralPath $backupFile) { throw 'Backup destination already exists; choose a new path.' }
& 'C:\Program Files\PostgreSQL\16\bin\pg_dump.exe' --host 127.0.0.1 --port 5432 --username postgres --password --format=custom --file $backupFile phronesis
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed; do not treat the file as a valid backup.' }
```

This example encodes the currently intended local development target; replace the host, port, and database only after confirming the intended target. The PostgreSQL password prompt is hidden. Never set a password inline or commit a dump. Restrict access to the local file, store it only in an approved encrypted backup destination, and define retention/monitoring based on agreed recovery objectives. The dump itself is not encrypted. Validate the archive:

```powershell
& 'C:\Program Files\PostgreSQL\16\bin\pg_restore.exe' --list $backupFile | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Backup archive validation failed.' }
```

The backup includes sensitive account and platform data. Restrict local file access and remove local copies only under the approved retention procedure.

## Isolated restore test

No restore test has been performed. Before production use, restore a recent backup to a separate isolated PostgreSQL instance (preferred) or a newly created, uniquely named empty test database that is confirmed not to be the live database. `createdb` must fail if the destination already exists; do not use `pg_restore --clean`, `--create`, or any reset/drop operation. Use a separately authorized role and restrict access because the restored data is sensitive.

Example for an operator who has confirmed an isolated PostgreSQL target and has enough capacity/permissions. This creates a new database; it is not part of routine verification and must never name the source database:

```powershell
$restoreDb = 'phronesis_restore_validation_YYYYMMDD'
& 'C:\Program Files\PostgreSQL\16\bin\createdb.exe' --host 127.0.0.1 --port 5432 --username postgres --password --template=template0 $restoreDb
if ($LASTEXITCODE -ne 0) { throw 'Could not create the isolated restore database; stop and confirm the target.' }
```

Enter the password at the hidden prompt. Then restore into that new database without cleanup or ownership changes:

```powershell
& 'C:\Program Files\PostgreSQL\16\bin\pg_restore.exe' --host 127.0.0.1 --port 5432 --username postgres --password --dbname $restoreDb --exit-on-error --no-owner --no-privileges $backupFile
if ($LASTEXITCODE -ne 0) { throw 'Restore failed; preserve the isolated database for investigation.' }
```

Point a separate, non-production application process at the isolated database and verify expected schema, migration history, and representative application behavior. Do not repoint the production service. Record the restore duration and any failures. Agree on an explicit retention and cleanup procedure for the isolated copy before running the exercise; do not delete a database based only on its name.

## Sign-in rate limits

Login (10 per address and 5 per email per 15 minutes), registration (5 per address per hour), email verification (10 per hour), password reset requests (5 per address and 3 per email per hour), reset confirmation (10 per hour) and Google sign-in start (20 per 15 minutes) answer `429` with `Retry-After` once exceeded. Production keeps counters in the database cache so every worker shares them; create its table once per database:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py createcachetable
```

Counters key on the connecting address. Behind a trusted reverse proxy that overwrites `X-Forwarded-For`, set `RATE_LIMIT_TRUST_FORWARDED_FOR=True`; never enable it when clients can reach Django directly, because they could then forge the header. `RATE_LIMIT_ENABLED=False` switches the limits off (tests only). Keep ingress limits as the first line of defence.

## Scheduled jobs

`run_scheduled_jobs` runs every periodic job once (session reminders, then mentorship request expiry). Schedule it every 15 minutes with Windows Task Scheduler, cron or the hosting platform's scheduler, without overlapping runs:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py run_scheduled_jobs
```

## Production deployment checklist

1. Generate and back up `FIELD_ENCRYPTION_KEYS` (see Field encryption keys) and a 50+ character `DJANGO_SECRET_KEY`.
2. Set `DJANGO_DEBUG=False`, `DJANGO_ALLOWED_HOSTS`, HTTPS `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_BASE_URL`, `GOOGLE_REDIRECT_URI`, `GOOGLE_INTEGRATION_REDIRECT_URI`, PostgreSQL and SMTP settings; the app refuses to start if any is missing or insecure.
3. `migrate` (review `migrate --plan` first), then `createcachetable`.
4. `check --deploy`: with production-style settings on 2026-11-04 only the two optional HSTS warnings remained (`SECURE_HSTS_INCLUDE_SUBDOMAINS`, `SECURE_HSTS_PRELOAD`). Enable them only if every subdomain is HTTPS-only and you intend to join the browser preload list. Set `SECURE_HSTS_SECONDS` once HTTPS is confirmed.
5. Build the frontend (`npm run build`) with `VITE_API_BASE_URL` (and optional `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID`) and serve `frontend/dist` over HTTPS on the same site as the API. Configure the static host to answer unknown paths with `index.html` (single-page fallback) so the public `/about`, `/privacy` and `/terms` pages load directly.
6. Schedule `run_scheduled_jobs` every 15 minutes and database backups with a tested restore.
7. Collect logs from standard output; they carry fixed categories and paths only.

## Field encryption keys

`FIELD_ENCRYPTION_KEYS` holds comma-separated `key_id:base64key` pairs. The first key encrypts new values; every listed key can decrypt. Each key is 32 random bytes (AES-256).

**Losing every key that encrypted a value makes that value permanently unreadable.** There is no recovery path, including from database backups. Store each production key in the deployment secret store and in a separate, access-restricted backup (for example an offline password manager entry held by two trusted stewards), never in the repository, the database, or `VITE_*` variables. Record which key IDs are in use.

Generate a key:

```powershell
backend\.venv\Scripts\python.exe -c "import base64, os; print('k1:' + base64.b64encode(os.urandom(32)).decode())"
```

Check coverage at any time without changing data:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py rotate_encryption_keys --check
```

Rotate to a new key: generate `k2`, set `FIELD_ENCRYPTION_KEYS=k2:…,k1:…` (new key first, old key kept), restart, then run `rotate_encryption_keys`. When `--check` shows no rows on older keys, the old key may be removed from the list, but keep its backup until every database backup made before the rotation has expired, because those backups still need it.

Local development without `FIELD_ENCRYPTION_KEYS` uses a built-in development key (`dev`) that is public in the source code. To move a development database to a private key, set `FIELD_ENCRYPTION_KEYS=k1:…,dev:cGhyb25lc2lzLWRldmVsb3BtZW50LW9ubHkta2V5ISE=` and run `rotate_encryption_keys`. Production refuses the development key, so start production from data encrypted with a real key.

## Scheduled reminders

`create_session_reminders` is an idempotent Django management command, not an always-running worker. The notification service uses a stable event key derived from session ID and start time, and database uniqueness prevents duplicate reminders on retry. It selects only scheduled sessions whose assignment and participants remain active/approved; fixed notification copy excludes session notes, prayer content, and private goal details. No scheduler or background task service is configured.

After choosing the hosting platform, configure its secret-aware scheduled-job facility to run the command at a documented interval appropriate to the reminder window. Set the job to disallow overlapping executions (or use a platform singleton/lock), retry transient failures with bounded backoff, alert on repeated failures, and retain only redacted operational output. Run from the backend environment:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py create_session_reminders --dry-run
backend\.venv\Scripts\python.exe backend\manage.py create_session_reminders
```

The command uses PostgreSQL runtime settings and `SESSION_REMINDER_WINDOW_HOURS`; confirm job identity, environment, overlap policy, logs, and alerting in the selected hosting platform. It creates in-app reminders only; no email, push, or SMS delivery is configured. A dry run counts eligible sessions and recipients without creating notifications; it is not proof a scheduler is active.

## Mentorship request expiry

`expire_mentorship_requests` marks pending mentorship requests past `MENTORSHIP_REQUEST_EXPIRY_DAYS` as expired and withdraws the mentor's request notification. It is idempotent. Expired requests already cannot be accepted and read as expired without it, so the job only keeps stored status tidy; schedule it daily with the same overlap and logging rules as reminders:

```powershell
backend\.venv\Scripts\python.exe backend\manage.py expire_mentorship_requests
```

## Monitoring, logging, and recovery operations

- Configure infrastructure monitoring for application process health, `/api/v1/health/` liveness, restricted `/api/v1/ready/` database readiness, PostgreSQL availability/capacity, disk space, and scheduled-job exit status. No monitoring provider or alert route is configured.
- Django OAuth callback diagnostics use fixed categories and correlation IDs. Keep application and proxy logs free of authorization headers, cookies, OAuth callback query strings, request bodies, prayer/reflection content, and session notes. Configure log retention and access at the selected host; centralized logging is not configured here.
- Define an incident contact, recovery point objective, recovery time objective, backup retention, and who can authorize a production restore before launch.
- For an incident, first stop writes or isolate the affected deployment using the hosting provider's documented controls. Preserve current backups and logs for investigation. Restore only to an explicitly selected target after verifying the target name and obtaining the required operator approval. Validate the restored application and migration history before switching traffic. Do not run reset, drop, or cleanup commands against the source database.
