"""Incremental Google Workspace authorization (Calendar, Drive) for signed-in members.

Separate from sign-in: it asks for offline access to specific scopes only when a member chooses to connect a
service, requires the Google account to be the member's own, and keeps tokens encrypted at rest.
"""
import base64
import hashlib
import logging
import secrets
import time
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.utils import timezone
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

from apps.accounts.google_oidc import AUTHORIZATION_ENDPOINT, TOKEN_ENDPOINT, google_configuration_ready

from .models import GoogleConnection

logger = logging.getLogger("phronesis.integrations")
REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke"
SESSION_KEY = "google_integration"
SERVICES = {
    "calendar": "https://www.googleapis.com/auth/calendar.events",
    "drive": "https://www.googleapis.com/auth/drive.file",
}
# Refresh slightly early so a token never expires mid-request.
EXPIRY_MARGIN = timedelta(seconds=60)


class IntegrationError(Exception):
    """A failure with a fixed, non-sensitive category for logs and the member-facing redirect."""

    def __init__(self, category):
        super().__init__(category)
        self.category = category


class NotConnected(Exception):
    pass


def integration_ready():
    return google_configuration_ready() and bool(settings.GOOGLE_INTEGRATION_REDIRECT_URI)


def services_for(scopes):
    return sorted(name for name, scope in SERVICES.items() if scope in scopes)


def authorization_url(request, services):
    if not integration_ready():
        raise IntegrationError("configuration_missing")
    state, nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    request.session[SESSION_KEY] = {"state": state, "nonce": nonce, "verifier": verifier, "user_id": str(request.user.pk), "services": services}
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_INTEGRATION_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(["openid", "email", *(SERVICES[name] for name in services)]),
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "login_hint": request.user.email,
    }
    return f"{AUTHORIZATION_ENDPOINT}?{urlencode(params)}"


def _post_token(data):
    try:
        response = requests.post(TOKEN_ENDPOINT, data={"client_id": settings.GOOGLE_CLIENT_ID, "client_secret": settings.GOOGLE_CLIENT_SECRET, **data}, timeout=(3.05, 8))
    except requests.RequestException:
        raise IntegrationError("token_endpoint_unavailable") from None
    try:
        body = response.json()
    except ValueError:
        body = {}
    if response.status_code >= 400:
        raise IntegrationError("grant_revoked" if isinstance(body, dict) and body.get("error") == "invalid_grant" else "token_request_rejected")
    if not isinstance(body, dict) or not isinstance(body.get("access_token"), str):
        raise IntegrationError("token_response_invalid")
    return body


def exchange(code, *, verifier, nonce):
    """Swap the authorization code for tokens and a verified identity."""
    body = _post_token({"code": code, "redirect_uri": settings.GOOGLE_INTEGRATION_REDIRECT_URI, "grant_type": "authorization_code", "code_verifier": verifier})
    raw = body.get("id_token")
    if not isinstance(raw, str) or not raw:
        raise IntegrationError("id_token_missing")
    try:
        claims = id_token.verify_oauth2_token(raw, GoogleRequest(), audience=settings.GOOGLE_CLIENT_ID)
    except (GoogleAuthError, ValueError, requests.RequestException):
        raise IntegrationError("id_token_invalid") from None
    if claims.get("iss") not in {"accounts.google.com", "https://accounts.google.com"} or claims.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise IntegrationError("id_token_invalid")
    if not isinstance(claims.get("exp"), (int, float)) or claims["exp"] <= time.time():
        raise IntegrationError("id_token_invalid")
    if not isinstance(claims.get("nonce"), str) or not secrets.compare_digest(claims["nonce"], nonce):
        raise IntegrationError("nonce_mismatch")
    if claims.get("email_verified") is not True or not isinstance(claims.get("sub"), str) or not isinstance(claims.get("email"), str):
        raise IntegrationError("identity_invalid")
    return claims, body


def account_matches(user, claims):
    """The Google account must be the member's own: their linked Google identity, or otherwise their verified email."""
    if user.google_sub:
        return secrets.compare_digest(user.google_sub, claims["sub"])
    return claims["email"].strip().casefold() == user.email


def store(user, claims, body):
    expires_in = body.get("expires_in")
    connection = GoogleConnection.objects.filter(user=user).first()
    refresh_token = body.get("refresh_token") or (connection.refresh_token if connection else "")
    if not refresh_token:
        raise IntegrationError("refresh_token_missing")
    scopes = sorted(set(str(body.get("scope", "")).split()))
    values = {
        "google_sub": claims["sub"], "google_email": claims["email"].strip().casefold(), "scopes": scopes,
        "refresh_token": refresh_token, "access_token": body["access_token"],
        "access_token_expires_at": timezone.now() + timedelta(seconds=int(expires_in)) if isinstance(expires_in, (int, float)) else None,
    }
    if connection:
        for name, value in values.items():
            setattr(connection, name, value)
        connection.save()
        return connection
    return GoogleConnection.objects.create(user=user, **values)


def access_token_for(user, service):
    """A valid access token for one service, refreshing when needed. Raises NotConnected if consent is missing or revoked."""
    connection = GoogleConnection.objects.filter(user=user).first()
    if connection is None or SERVICES[service] not in connection.scopes:
        raise NotConnected(service)
    if connection.access_token and connection.access_token_expires_at and connection.access_token_expires_at - EXPIRY_MARGIN > timezone.now():
        return connection.access_token
    try:
        body = _post_token({"refresh_token": connection.refresh_token, "grant_type": "refresh_token"})
    except IntegrationError as error:
        if error.category == "grant_revoked":
            # The member removed access in their Google account; forget the dead grant.
            logger.info("google_integration_grant_revoked user=%s", user.pk)
            connection.delete()
            raise NotConnected(service) from None
        raise
    connection.access_token = body["access_token"]
    expires_in = body.get("expires_in")
    connection.access_token_expires_at = timezone.now() + timedelta(seconds=int(expires_in)) if isinstance(expires_in, (int, float)) else None
    if body.get("scope"):
        connection.scopes = sorted(set(str(body["scope"]).split()))
    connection.save(update_fields=["access_token", "access_token_expires_at", "scopes", "updated_at"])
    if SERVICES[service] not in connection.scopes:
        raise NotConnected(service)
    return connection.access_token


def revoke(connection):
    """Best-effort revocation at Google; the local grant is removed either way by the caller."""
    try:
        response = requests.post(REVOKE_ENDPOINT, data={"token": connection.refresh_token}, timeout=(3.05, 8))
        return response.status_code < 400
    except requests.RequestException:
        return False
