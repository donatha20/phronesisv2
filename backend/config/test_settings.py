"""Explicit test-only settings. Production and development remain PostgreSQL-only."""
import os

# Tests opt in to local debug behavior without changing production defaults.
os.environ["DJANGO_DEBUG"] = "True"
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-settings-key")

from .settings import *  # noqa: F403

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
