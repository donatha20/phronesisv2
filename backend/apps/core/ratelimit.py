"""Fixed-window rate limits for sign-in and recovery endpoints.

Counters live in the default cache. Production uses the database cache so every worker shares the same counts
(run ``manage.py createcachetable`` once). Keep ingress rate limits as well; this is the application-level backstop.
"""
import functools
import hashlib
import json

from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse


def client_ip(request):
    """The connecting address; the first X-Forwarded-For hop only when a trusted proxy is configured to set it."""
    if settings.RATE_LIMIT_TRUST_FORWARDED_FOR:
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")[0].strip()
        if forwarded:
            return forwarded
    return request.META.get("REMOTE_ADDR", "unknown")


def email_from_body(request):
    try:
        email = json.loads(request.body or b"{}").get("email", "")
    except (ValueError, AttributeError):
        return ""
    return email.strip().casefold() if isinstance(email, str) else ""


def _hit(key, window):
    # add() is a no-op when the key exists, so the window starts at the first attempt.
    cache.add(key, 0, timeout=window)
    try:
        return cache.incr(key)
    except ValueError:
        cache.set(key, 1, timeout=window)
        return 1


def rate_limit(scope, *, per_ip, per_email=None, window=900):
    """Refuse with 429 once a client IP (or a submitted email) exceeds its attempts within the window."""

    def decorator(view):
        @functools.wraps(view)
        def wrapped(request, *args, **kwargs):
            if settings.RATE_LIMIT_ENABLED:
                limits = [(f"rl:{scope}:ip:{client_ip(request)}", per_ip)]
                email = email_from_body(request) if per_email else ""
                if email:
                    # Hash the address so the cache never holds raw emails.
                    limits.append((f"rl:{scope}:email:{hashlib.sha256(email.encode()).hexdigest()}", per_email))
                if any(_hit(key, window) > limit for key, limit in limits):
                    response = JsonResponse({"detail": "Too many attempts. Please wait a few minutes and try again."}, status=429)
                    response["Retry-After"] = str(window)
                    return response
            return view(request, *args, **kwargs)

        return wrapped

    return decorator
