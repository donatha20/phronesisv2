"""Explicit test-only settings. Production and development remain PostgreSQL-only."""
import os

# Tests opt in to local debug behavior without changing production defaults.
os.environ["DJANGO_DEBUG"] = "True"
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-settings-key")
# A fixed test key (32 bytes of 0x01); never used outside the test database.
os.environ["FIELD_ENCRYPTION_KEYS"] = "test1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE="

from .settings import *  # noqa: F403

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
# Rate limits are switched on only in the tests that exercise them.
RATE_LIMIT_ENABLED = False
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
