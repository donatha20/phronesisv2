# Phronesis setup guide

Everything Phronesis needs from outside the code, in the order to do it. The application itself is complete; each step here switches on a feature that depends on an outside service. You can stop after any part: the app keeps working, and features that are not set up say so instead of breaking.

| Part | What it switches on | Needed for |
|---|---|---|
| 1. Back up the code | Protection against losing your work | Now |
| 2. Google Cloud | Google sign-in, Calendar, Meet, Drive, Drive file picker | Google features |
| 3. Private encryption key | Real member data stored safely | Before real members join |
| 4. Email (SMTP) | Email/password sign-up and password reset in production | Going live |
| 5. Hosting | Phronesis on the internet | Going live |
| 6. Pilot | Real feedback from one church | After going live |

After changing `.env`, restart both servers (stop them with Ctrl+C, then run the start commands in `README.md` again).

---

## Part 1 — Back up the code (10 minutes)

The project is a git repository with no remote, so it exists only on this computer.

1. Create a **private** repository on GitHub (github.com → New repository → Private). Do not add a README.
2. In a terminal in the project folder:
   ```powershell
   git remote add origin https://github.com/<your-account>/phronesis.git
   git push -u origin main
   ```
3. `.env` is ignored by git, so your passwords and keys are not uploaded. Keep it that way.

---

## Part 2 — Google Cloud (about 45 minutes, plus Google's review time)

Use one Google Cloud project for everything. Open https://console.cloud.google.com and sign in with the Google account that will own the app.

### 2.1 Create or choose the project
Top bar → project picker → **New project** → name it "Phronesis" → Create. Make sure it is selected in the top bar for every following step.

### 2.2 Enable the APIs
Menu → **APIs & Services → Library**. Search for each and click **Enable**:
- **Google Calendar API** (session invites and Meet links)
- **Google Drive API** (exports and the Phronesis folder)
- **Google Picker API** (choosing any Drive file for the Library; optional)

### 2.3 Configure the OAuth consent screen
Menu → **APIs & Services → OAuth consent screen** (also called **Google Auth Platform → Branding / Audience / Data access**).
1. User type: **External**.
2. App name "Phronesis", your support email, and developer contact email.
3. **Scopes / Data access → Add or remove scopes**, add:
   - `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (sign-in)
   - `https://www.googleapis.com/auth/calendar.events` (Calendar and Meet)
   - `https://www.googleapis.com/auth/drive.file` (only files Phronesis creates or a member picks)
4. **Audience → Test users**: add every Google account you will test with. While the app is in *Testing*, only these accounts can sign in or connect.

### 2.4 Create the OAuth client
Menu → **APIs & Services → Credentials → Create credentials → OAuth client ID**.
- Application type: **Web application**, name "Phronesis web".
- **Authorized JavaScript origins**: `http://localhost:5173` (the Drive file picker runs in the browser).
- **Authorized redirect URIs** — add both, exactly:
  - `http://localhost:8000/api/v1/auth/google/callback/`
  - `http://localhost:8000/api/v1/integrations/google/callback/`
- Create, then copy the **Client ID** and **Client secret**.

### 2.5 Optional: API key for the Drive file picker
Without it, authors can still publish Drive files from their Phronesis folder; only "Choose from anywhere in Google Drive" stays hidden.
1. **Credentials → Create credentials → API key**, then **Edit API key**:
   - Application restrictions: **Websites**, add `http://localhost:5173/*`.
   - API restrictions: **Restrict key** → choose **Google Picker API**.
2. Find the **project number**: Menu → **IAM & Admin → Settings** (or the project dashboard). It is a long number, not the project ID.

### 2.6 Put the values in `.env`
Open the `.env` file in the project root (create it by copying `.env.example` if needed) and set:
```
GOOGLE_CLIENT_ID=<client ID from 2.4>
GOOGLE_CLIENT_SECRET=<client secret from 2.4>
GOOGLE_REDIRECT_URI=http://localhost:8000/api/v1/auth/google/callback/
GOOGLE_INTEGRATION_REDIRECT_URI=http://localhost:8000/api/v1/integrations/google/callback/
FRONTEND_BASE_URL=http://localhost:5173
# Optional, from 2.5 (these two are safe for the browser; never put the client secret in a VITE_ variable)
VITE_GOOGLE_API_KEY=<API key>
VITE_GOOGLE_APP_ID=<project number>
```
Restart both servers.

### 2.7 Check it works
1. Sign out, then **Continue with Google** with a test-user account.
2. As a mentor: **Settings → Integrations → Connect Calendar**, approve on Google's screen. You return to Settings with "Google is connected."
3. As that mentor's mentee: **Sessions → New session**, book an online session. The mentor's Google Calendar gets the event with a Meet link, the mentee receives an invite, and **Join Session** appears.
4. **Settings → Connect Drive**, then **Life Spheres → Export growth plan to Drive**. A "Phronesis" folder appears in Drive with the document.
5. If something fails, Settings shows a plain reason. The backend terminal prints one line such as `google_integration_failure category=...`; share that line when asking for help — it never contains secrets.

### 2.8 Before real members: Google verification
In *Testing* mode Google allows only your listed test users, and connections expire after 7 days. To open Phronesis to everyone, go to the consent screen → **Publish app**. Because `calendar.events` is a sensitive scope, Google reviews the app first. Prepare:
- A public home page and a **privacy policy** page on your own domain (Part 5). Phronesis already has them: `https://<your-domain>/about`, `/privacy` and `/terms`. They are drafts: open `frontend/src/features/public/PublicPages.tsx`, replace every `[bracketed]` placeholder (church name, contact email, effective date, retention periods) and have someone responsible for data protection review the text. Enter the `/about` and `/privacy` links on the consent screen (Branding).
- Verified ownership of that domain (Google Search Console).
- A short screen recording of connecting Calendar and booking a session.

Review usually takes days to a few weeks. Start it as soon as you have a domain.

---

## Part 3 — Private encryption key (15 minutes, before real members)

Phronesis encrypts prayers, reflections, encouragement and session notes. Until now it has used a built-in development key that is public in the code. Before anyone enters real information:

1. Generate a key (in the project folder):
   ```powershell
   backend\.venv\Scripts\python.exe -c "import base64, os; print('k1:' + base64.b64encode(os.urandom(32)).decode())"
   ```
2. **Back it up first**, in two separate safe places that are not this computer and not the database — for example a password manager entry shared with a second trusted steward. **If this key is lost, encrypted prayers, reflections and notes cannot be recovered by anyone.**
3. In `.env`, set the new key first and keep the development key second so existing test data stays readable:
   ```
   FIELD_ENCRYPTION_KEYS=k1:<your key>,dev:cGhyb25lc2lzLWRldmVsb3BtZW50LW9ubHkta2V5ISE=
   ```
4. Restart the backend, then move everything to the new key and confirm:
   ```powershell
   backend\.venv\Scripts\python.exe backend\manage.py rotate_encryption_keys
   backend\.venv\Scripts\python.exe backend\manage.py rotate_encryption_keys --check
   ```
   `--check` should show `older keys 0, plaintext 0` everywhere. The administrator **Security & Audit** page shows the same. For production you can then drop the `dev:` entry; production refuses to start with it anyway.

---

## Part 4 — Email for sign-up and password reset (20 minutes)

Locally, emails print in the backend terminal. Production needs a real sending service (for example your church's Google Workspace SMTP relay, Brevo, Mailgun, SendGrid or Amazon SES). From the provider, get the SMTP host, port, username and password, then set:
```
EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=<smtp host>
EMAIL_PORT=587
EMAIL_HOST_USER=<username>
EMAIL_HOST_PASSWORD=<password>
EMAIL_USE_TLS=True
EMAIL_USE_SSL=False
DEFAULT_FROM_EMAIL=Phronesis <no-reply@your-domain.org>
```
Google sign-in does not need email; this is only for email/password accounts.

---

## Part 5 — Hosting (a few hours, depends on the provider)

Phronesis needs: a Python web server for the backend, a PostgreSQL database, static hosting for the built frontend, HTTPS, and a scheduled job. Any provider offering those works (a small VPS, Render, Railway, Azure App Service, DigitalOcean App Platform, and others). Put the frontend and the API on the same site, for example `app.your-domain.org` and `api.your-domain.org`.

Follow the **Production deployment checklist** in `docs/OPERATIONS.md`. In short:
1. Set every production value in the host's secret settings (not in code): `DJANGO_DEBUG=False`, a new 50+ character `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, HTTPS `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`, `FRONTEND_BASE_URL`, both Google redirect URIs with `https://`, PostgreSQL, SMTP and `FIELD_ENCRYPTION_KEYS`. The app refuses to start if one is missing or unsafe, and says which.
2. In Google Cloud (2.4), add the production origin and the two `https://` redirect URIs; restrict the API key (2.5) to the production site too.
3. Run `migrate`, `createcachetable` and `check --deploy`.
4. Build the frontend with `VITE_API_BASE_URL=https://api.your-domain.org/api/v1` and serve `frontend/dist`.
5. Schedule `manage.py run_scheduled_jobs` every 15 minutes (reminders and request expiry).
6. Turn on daily database backups and test restoring one (`docs/OPERATIONS.md` has the procedure). Back up the encryption key separately (Part 3).
7. Once HTTPS works, set `SECURE_HSTS_SECONDS=31536000`.
8. Create the first administrator: sign up, then on the server run
   `manage.py provision_platform_admin --email you@your-domain.org`.

---

## Part 6 — Pilot with one church (Stage 24)

1. As administrator, approve a small group (for example 2–3 mentors and 8–10 mentees). Give mentors the mentor role in **Users & Roles**, then verify them in **Mentor Verification**.
2. Ask mentors to complete their directory profile and connect Calendar.
3. Publish a week of devotionals and a few Library and Media items.
4. Run for 2–4 weeks; collect feedback (what confused people, what they used, what they wished for).
5. Bring the feedback back here; fixes and the backlog (community feed, chat, push or email notifications, achievements) can be planned from it.

---

## Quick reference: what each `.env` value is for

| Setting | Purpose | Required |
|---|---|---|
| `DJANGO_SECRET_KEY` | Signs sessions and links | Production |
| `DJANGO_DEBUG` | `True` locally only | Always set |
| `POSTGRES_*` | Database connection | Always |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in and connections | Google features |
| `GOOGLE_REDIRECT_URI`, `GOOGLE_INTEGRATION_REDIRECT_URI` | Where Google returns after sign-in and after connecting | Google features |
| `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID` | Drive file picker | Optional |
| `FIELD_ENCRYPTION_KEYS` | Encryption of private text | Production (strongly recommended locally) |
| `EMAIL_*`, `DEFAULT_FROM_EMAIL` | Sign-up and reset emails | Production with email accounts |
| `RATE_LIMIT_TRUST_FORWARDED_FOR` | Only behind a trusted proxy | Optional |
| `SECURE_HSTS_SECONDS` | Force HTTPS in browsers | After HTTPS works |
