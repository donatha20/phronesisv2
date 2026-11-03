"""Google OAuth authorization-code flow and verified identity processing."""
import base64
import hashlib
import secrets
import time
from urllib.parse import urlencode, urlsplit

import requests
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

from .models import User

AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
OAUTH_SESSION_KEY = "google_oidc"


class GoogleLoginError(Exception):
    """Authentication error safe to handle without exposing provider response details."""

    def __init__(self, message="Google sign-in could not be completed.", *, category="identity_verification_failed"):
        super().__init__(message)
        self.category = category


def google_configuration_ready():
    try:
        callback = urlsplit(settings.GOOGLE_REDIRECT_URI)
        frontend = urlsplit(settings.FRONTEND_BASE_URL)
    except ValueError:
        return False
    callback_valid = bool(
        callback.scheme in {"http", "https"}
        and callback.hostname
        and callback.path.startswith("/")
        and not callback.username
        and not callback.password
        and not callback.query
        and not callback.fragment
        and (settings.DEBUG or callback.scheme == "https")
    )
    frontend_valid = bool(
        frontend.scheme in {"http", "https"}
        and frontend.hostname
        and frontend.path in {"", "/"}
        and not frontend.username
        and not frontend.password
        and not frontend.query
        and not frontend.fragment
        and (settings.DEBUG or frontend.scheme == "https")
    )
    dev_allowlist_active = bool(settings.GOOGLE_DEV_ALLOWED_EMAILS) and settings.DEBUG
    return bool(
        settings.GOOGLE_CLIENT_ID
        and settings.GOOGLE_CLIENT_SECRET
        and callback_valid
        and frontend_valid
        and (
            dev_allowlist_active
            or not settings.GOOGLE_REQUIRE_WORKSPACE_DOMAIN
            or settings.GOOGLE_ALLOWED_DOMAINS
        )
    )


def authorization_url(request):
    if not google_configuration_ready():
        raise GoogleLoginError("Google sign-in is not configured.", category="configuration_missing_or_invalid")

    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    request.session[OAUTH_SESSION_KEY] = {"state": state, "nonce": nonce, "verifier": verifier}
    if not getattr(request, "user", None) or not request.user.is_authenticated:
        request.session.set_expiry(10 * 60)
    if not getattr(request, "user", None) or not request.user.is_authenticated:
        request.session.set_expiry(10 * 60)

    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "access_type": "online",
        "prompt": "select_account",
    }
    if not settings.GOOGLE_DEV_ALLOWED_EMAILS and settings.GOOGLE_REQUIRE_WORKSPACE_DOMAIN and len(settings.GOOGLE_ALLOWED_DOMAINS) == 1:
        params["hd"] = next(iter(settings.GOOGLE_ALLOWED_DOMAINS))
    return f"{AUTHORIZATION_ENDPOINT}?{urlencode(params)}"


def exchange_code(code, verifier):
    try:
        response = requests.post(
            TOKEN_ENDPOINT,
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
                "code_verifier": verifier,
            },
            timeout=(3.05, 8),
        )
        response.raise_for_status()
        token_data = response.json()
    except requests.HTTPError as error:
        provider_code = None
        try:
            response_body = error.response.json() if error.response is not None else None
            provider_code = response_body.get("error") if isinstance(response_body, dict) else None
        except (ValueError, requests.RequestException):
            pass
        category = {
            "invalid_client": "oauth_client_credentials_rejected",
            "unauthorized_client": "oauth_client_rejected",
            "invalid_grant": "authorization_code_or_redirect_uri_rejected",
        }.get(provider_code, "token_exchange_rejected")
        raise GoogleLoginError(category=category) from None
    except (requests.RequestException, ValueError):
        raise GoogleLoginError(category="token_endpoint_unavailable_or_invalid_response") from None

    if not isinstance(token_data, dict):
        raise GoogleLoginError(category="token_response_invalid")
    identity_token = token_data.get("id_token")
    if not isinstance(identity_token, str) or not identity_token or len(identity_token) > 16384:
        raise GoogleLoginError(category="id_token_missing_or_invalid")
    try:
        claims = id_token.verify_oauth2_token(
            identity_token,
            GoogleRequest(),
            audience=settings.GOOGLE_CLIENT_ID,
        )
    except (GoogleAuthError, ValueError, requests.RequestException):
        raise GoogleLoginError(category="id_token_verification_failed") from None
    return claims


def verified_identity(code, verifier, expected_nonce):
    claims = exchange_code(code, verifier)
    now = int(time.time())
    if claims.get("iss") not in {"accounts.google.com", "https://accounts.google.com"}:
        raise GoogleLoginError(category="issuer_invalid")
    if claims.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise GoogleLoginError(category="audience_mismatch")
    if not isinstance(claims.get("exp"), (int, float)) or claims["exp"] <= now:
        raise GoogleLoginError(category="token_expired_or_invalid")
    if not isinstance(claims.get("nonce"), str) or not secrets.compare_digest(claims["nonce"], expected_nonce):
        raise GoogleLoginError(category="nonce_mismatch")
    if claims.get("email_verified") is not True:
        raise GoogleLoginError(category="email_not_verified")

    subject = claims.get("sub")
    email = claims.get("email")
    if not isinstance(subject, str) or not subject or len(subject) > 255:
        raise GoogleLoginError(category="subject_invalid")
    if not isinstance(email, str) or not email or len(email) > 254:
        raise GoogleLoginError(category="email_invalid")

    normalized_email = email.strip().casefold()
    if settings.GOOGLE_DEV_ALLOWED_EMAILS:
        if not settings.DEBUG or normalized_email not in settings.GOOGLE_DEV_ALLOWED_EMAILS:
            raise GoogleLoginError("This Google account is not allowed to sign in.", category="development_email_not_allowed")
    elif settings.GOOGLE_REQUIRE_WORKSPACE_DOMAIN:
        hosted_domain = claims.get("hd")
        if not isinstance(hosted_domain, str) or hosted_domain.casefold() not in settings.GOOGLE_ALLOWED_DOMAINS:
            raise GoogleLoginError("This Google account is not allowed to sign in.", category="workspace_domain_not_allowed")

    return {
        "google_sub": subject,
        "email": normalized_email,
        "display_name": str(claims.get("name") or "")[:255],
        "picture_url": str(claims.get("picture") or "")[:2048],
    }


def get_or_create_google_user(identity):
    try:
        user = User.objects.get(google_sub=identity["google_sub"])
    except User.DoesNotExist:
        try:
            user = User.objects.get(email=identity["email"])
        except User.DoesNotExist:
            try:
                return User.objects.create_user(
                    **identity,
                    email_verified=True,
                    account_status=User.AccountStatus.APPROVED,
                )
            except (IntegrityError, ValidationError, ValueError):
                raise GoogleLoginError(category="account_persistence_rejected") from None
        if user.google_sub is not None:
            # Never replace an already linked Google identity based on email alone.
            raise GoogleLoginError(category="account_identity_conflict")
        if user.has_usable_password() and not user.email_verified:
            # A domain check at signup does not prove mailbox ownership. Require the
            # user to sign in with the existing password before linking Google.
            raise GoogleLoginError(category="account_identity_conflict")
        user.google_sub = identity["google_sub"]
        user.email_verified = True
        if user.role == User.Role.MENTEE and user.account_status == User.AccountStatus.PENDING:
            user.account_status = User.AccountStatus.APPROVED
        if not user.display_name:
            user.display_name = identity["display_name"]
        user.picture_url = identity["picture_url"]
        try:
            user.save(update_fields=(
                "google_sub", "email_verified", "account_status", "display_name", "picture_url",
                "is_active", "is_staff",
            ))
        except (IntegrityError, ValidationError, ValueError):
            raise GoogleLoginError(category="account_persistence_rejected") from None
        return user

    user.email = identity["email"]
    user.email_verified = True
    user.display_name = identity["display_name"]
    user.picture_url = identity["picture_url"]
    if user.role == User.Role.MENTEE and user.account_status == User.AccountStatus.PENDING:
        user.account_status = User.AccountStatus.APPROVED
    try:
        user.save(update_fields=[
            "email", "email_verified", "account_status", "display_name", "picture_url", "is_active", "is_staff",
        ])
    except IntegrityError:
        raise GoogleLoginError(category="account_persistence_rejected") from None
    return user
