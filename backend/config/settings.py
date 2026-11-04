"""Django settings for the Phronesis API foundation."""
import os
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.core.validators import validate_email

BASE_DIR = Path(__file__).resolve().parent.parent

# Load the repository-root local config for development. Existing process
# environment variables take precedence, allowing explicit deployment or shell overrides.
load_dotenv(BASE_DIR.parent / ".env", override=False)

DEBUG = os.environ.get("DJANGO_DEBUG", "False").strip().lower() in {"1", "true", "yes"}
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if not DEBUG:
        from django.core.exceptions import ImproperlyConfigured

        raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is false.")
    SECRET_KEY = "development-only-change-me"
ALLOWED_HOSTS = [host.strip() for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if host.strip()]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "apps.core",
    "apps.accounts",
    "apps.devotionals",
    "apps.growth",
    "apps.prayers",
    "apps.sessions",
    "apps.notifications",
    "apps.mentorship",
    "apps.integrations",
    "apps.library",
    "apps.media",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "DIRS": [],
    "APP_DIRS": True,
    "OPTIONS": {"context_processors": [
        "django.template.context_processors.request",
        "django.contrib.auth.context_processors.auth",
        "django.contrib.messages.context_processors.messages",
    ]},
}]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "phronesis"),
        "USER": os.environ.get("POSTGRES_USER", "phronesis"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
        "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": 60,
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Dar_es_Salaam"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"

CORS_ALLOWED_ORIGINS = [origin.strip() for origin in os.environ.get(
    "CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",") if origin.strip()]
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = [origin.strip() for origin in os.environ.get(
    "CSRF_TRUSTED_ORIGINS", ",".join(CORS_ALLOWED_ORIGINS)
).split(",") if origin.strip()]

SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 60 * 60 * 12
SESSION_SAVE_EVERY_REQUEST = False
SECURE_SSL_REDIRECT = not DEBUG
SECURE_REFERRER_POLICY = "same-origin"
try:
    SECURE_HSTS_SECONDS = int(os.environ.get("SECURE_HSTS_SECONDS", "0"))
except ValueError as exc:
    raise ImproperlyConfigured("SECURE_HSTS_SECONDS must be a non-negative integer.") from exc
if SECURE_HSTS_SECONDS < 0:
    raise ImproperlyConfigured("SECURE_HSTS_SECONDS must be a non-negative integer.")
SECURE_HSTS_INCLUDE_SUBDOMAINS = os.environ.get(
    "SECURE_HSTS_INCLUDE_SUBDOMAINS", "False"
).strip().lower() in {"1", "true", "yes"}
SECURE_HSTS_PRELOAD = os.environ.get("SECURE_HSTS_PRELOAD", "False").strip().lower() in {"1", "true", "yes"}
if os.environ.get("DJANGO_TRUST_X_FORWARDED_PROTO", "False").strip().lower() in {"1", "true", "yes"}:
    # Enable only when the trusted ingress proxy overwrites this header and
    # direct requests cannot reach Django from untrusted clients.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
GOOGLE_REDIRECT_URI = os.environ.get("GOOGLE_REDIRECT_URI", "").strip()
# Callback for connecting Calendar/Drive (Stage 16). Register it as a second redirect URI on the same OAuth client.
GOOGLE_INTEGRATION_REDIRECT_URI = os.environ.get(
    "GOOGLE_INTEGRATION_REDIRECT_URI",
    "http://localhost:8000/api/v1/integrations/google/callback/" if DEBUG else "",
).strip()
GOOGLE_ALLOWED_DOMAINS = {
    domain.strip().casefold().lstrip("@")
    for domain in os.environ.get("GOOGLE_ALLOWED_DOMAINS", "").split(",")
    if domain.strip()
}
GOOGLE_REQUIRE_WORKSPACE_DOMAIN = os.environ.get("GOOGLE_REQUIRE_WORKSPACE_DOMAIN", "False").strip().lower() in {"1", "true", "yes"}
GOOGLE_DEV_ALLOWED_EMAILS = {
    email.strip().casefold()
    for email in os.environ.get("GOOGLE_DEV_ALLOWED_EMAILS", "").split(",")
    if email.strip()
}
if GOOGLE_DEV_ALLOWED_EMAILS:
    explicit_local_debug = os.environ.get("DJANGO_DEBUG", "").strip().lower() in {"1", "true", "yes"}
    if not DEBUG or not explicit_local_debug:
        raise ImproperlyConfigured(
            "GOOGLE_DEV_ALLOWED_EMAILS is only permitted when DJANGO_DEBUG is explicitly enabled for local development."
        )
    try:
        for allowed_email in GOOGLE_DEV_ALLOWED_EMAILS:
            validate_email(allowed_email)
    except ValidationError:
        raise ImproperlyConfigured("GOOGLE_DEV_ALLOWED_EMAILS must contain exact email addresses.") from None
FRONTEND_BASE_URL = os.environ.get("FRONTEND_BASE_URL", "http://localhost:5173").rstrip("/")
try:
    SESSION_REMINDER_WINDOW_HOURS = int(os.environ.get("SESSION_REMINDER_WINDOW_HOURS", "24"))
except ValueError as exc:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("SESSION_REMINDER_WINDOW_HOURS must be an integer from 1 to 168.") from exc
if not 1 <= SESSION_REMINDER_WINDOW_HOURS <= 168:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("SESSION_REMINDER_WINDOW_HOURS must be an integer from 1 to 168.")
try:
    MENTORSHIP_REQUEST_EXPIRY_DAYS = int(os.environ.get("MENTORSHIP_REQUEST_EXPIRY_DAYS", "7"))
except ValueError as exc:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("MENTORSHIP_REQUEST_EXPIRY_DAYS must be an integer from 1 to 30.") from exc
if not 1 <= MENTORSHIP_REQUEST_EXPIRY_DAYS <= 30:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("MENTORSHIP_REQUEST_EXPIRY_DAYS must be an integer from 1 to 30.")

# Field encryption (AES-256-GCM). Comma-separated key_id:base64key pairs; the first encrypts, all decrypt.
# Generate a key with: python -c "import base64, os; print('k1:' + base64.b64encode(os.urandom(32)).decode())"
# Losing every key that encrypted stored data makes that data unrecoverable; back keys up separately from the database.
DEVELOPMENT_FIELD_ENCRYPTION_KEY = "dev:cGhyb25lc2lzLWRldmVsb3BtZW50LW9ubHkta2V5ISE="
FIELD_ENCRYPTION_KEYS = os.environ.get("FIELD_ENCRYPTION_KEYS", "").strip()
FIELD_ENCRYPTION_USING_DEVELOPMENT_KEY = False
if not FIELD_ENCRYPTION_KEYS:
    if not DEBUG:
        from django.core.exceptions import ImproperlyConfigured

        raise ImproperlyConfigured("FIELD_ENCRYPTION_KEYS must be set when DJANGO_DEBUG is false.")
    FIELD_ENCRYPTION_KEYS = DEVELOPMENT_FIELD_ENCRYPTION_KEY
    FIELD_ENCRYPTION_USING_DEVELOPMENT_KEY = True
elif not DEBUG and DEVELOPMENT_FIELD_ENCRYPTION_KEY.partition(":")[2] in FIELD_ENCRYPTION_KEYS:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("FIELD_ENCRYPTION_KEYS must not include the development-only key when DJANGO_DEBUG is false.")

EMAIL_BACKEND = os.environ.get(
    "EMAIL_BACKEND",
    "django.core.mail.backends.console.EmailBackend" if DEBUG else "django.core.mail.backends.smtp.EmailBackend",
).strip()
EMAIL_HOST = os.environ.get("EMAIL_HOST", "").strip()
EMAIL_PORT = os.environ.get("EMAIL_PORT", "587").strip()
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "").strip()
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "True" if not DEBUG else "False").strip().lower() in {"1", "true", "yes"}
EMAIL_USE_SSL = os.environ.get("EMAIL_USE_SSL", "False").strip().lower() in {"1", "true", "yes"}
EMAIL_TIMEOUT = 10
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "Phronesis <noreply@localhost>").strip()

if not DEBUG:
    required_production_values = (
        "DJANGO_SECRET_KEY",
        "DJANGO_ALLOWED_HOSTS",
        "POSTGRES_DB",
        "POSTGRES_USER",
        "POSTGRES_PASSWORD",
        "POSTGRES_HOST",
        "POSTGRES_PORT",
        "CORS_ALLOWED_ORIGINS",
        "CSRF_TRUSTED_ORIGINS",
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "GOOGLE_REDIRECT_URI",
        "FRONTEND_BASE_URL",
        "EMAIL_HOST",
        "EMAIL_HOST_USER",
        "EMAIL_HOST_PASSWORD",
        "DEFAULT_FROM_EMAIL",
    )
    missing_production_values = [
        name for name in required_production_values if not os.environ.get(name, "").strip()
    ]
    if missing_production_values:
        raise ImproperlyConfigured(
            "Production configuration requires explicit values for: "
            + ", ".join(missing_production_values)
        )
    if not ALLOWED_HOSTS or "*" in ALLOWED_HOSTS:
        raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must be explicit and must not contain a wildcard in production.")
    if len(SECRET_KEY) < 50 or SECRET_KEY == "development-only-change-me":
        raise ImproperlyConfigured("DJANGO_SECRET_KEY must be a non-placeholder secret of at least 50 characters.")
    if not DATABASES["default"]["PORT"].isdigit() or not 1 <= int(DATABASES["default"]["PORT"]) <= 65535:
        raise ImproperlyConfigured("POSTGRES_PORT must be an integer from 1 to 65535 in production.")
    if GOOGLE_REQUIRE_WORKSPACE_DOMAIN and not GOOGLE_ALLOWED_DOMAINS:
        raise ImproperlyConfigured("GOOGLE_ALLOWED_DOMAINS is required when Workspace-domain enforcement is enabled.")
    if not EMAIL_PORT.isdigit() or not 1 <= int(EMAIL_PORT) <= 65535:
        raise ImproperlyConfigured("EMAIL_PORT must be an integer from 1 to 65535.")
    if EMAIL_USE_TLS == EMAIL_USE_SSL:
        raise ImproperlyConfigured("Production email must use exactly one of EMAIL_USE_TLS or EMAIL_USE_SSL.")
    if EMAIL_BACKEND != "django.core.mail.backends.smtp.EmailBackend":
        raise ImproperlyConfigured("Production email must use Django's SMTP backend.")
    for setting_name, origins in (
        ("CORS_ALLOWED_ORIGINS", CORS_ALLOWED_ORIGINS),
        ("CSRF_TRUSTED_ORIGINS", CSRF_TRUSTED_ORIGINS),
    ):
        if not origins or any(urlsplit(origin).scheme != "https" or not urlsplit(origin).netloc for origin in origins):
            raise ImproperlyConfigured(f"{setting_name} must contain explicit HTTPS origins in production.")
    if urlsplit(FRONTEND_BASE_URL).scheme != "https" or not urlsplit(FRONTEND_BASE_URL).netloc:
        raise ImproperlyConfigured("FRONTEND_BASE_URL must be an HTTPS URL in production.")
    if urlsplit(GOOGLE_REDIRECT_URI).scheme != "https" or not urlsplit(GOOGLE_REDIRECT_URI).netloc:
        raise ImproperlyConfigured("GOOGLE_REDIRECT_URI must be an HTTPS URL in production.")
    if GOOGLE_INTEGRATION_REDIRECT_URI and (urlsplit(GOOGLE_INTEGRATION_REDIRECT_URI).scheme != "https" or not urlsplit(GOOGLE_INTEGRATION_REDIRECT_URI).netloc):
        raise ImproperlyConfigured("GOOGLE_INTEGRATION_REDIRECT_URI must be an HTTPS URL in production.")

# Rate limits for sign-in and recovery (apps.core.ratelimit). Production shares counters through the database
# cache: run `manage.py createcachetable` once per database.
RATE_LIMIT_ENABLED = os.environ.get("RATE_LIMIT_ENABLED", "True").strip().lower() in {"1", "true", "yes"}
RATE_LIMIT_TRUST_FORWARDED_FOR = os.environ.get("RATE_LIMIT_TRUST_FORWARDED_FOR", "False").strip().lower() in {"1", "true", "yes"}
CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"} if DEBUG
    else {"BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "phronesis_cache"},
}

# Logs carry fixed categories and paths, never request bodies, tokens or member text.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": "WARNING"},
    "loggers": {
        "phronesis": {"handlers": ["console"], "level": "INFO", "propagate": False},
        "django.request": {"handlers": ["console"], "level": "ERROR", "propagate": False},
    },
}

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.CsrfSessionAuthentication"],
}
