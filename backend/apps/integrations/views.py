import logging
import secrets
from urllib.parse import urlencode

from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import redirect
from django.utils.cache import patch_cache_control
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import GovernanceAuditEvent
from apps.accounts.permissions import IsApprovedActiveUser, IsPlatformAdministrator

from . import google
from .models import GoogleConnection

logger = logging.getLogger("phronesis.integrations")


def settings_redirect(**params):
    """Back to the member's Settings page with a fixed outcome code; no provider detail is passed along."""
    return redirect(f"{settings.FRONTEND_BASE_URL}/?{urlencode(params)}")


def status_payload(user):
    connection = GoogleConnection.objects.filter(user=user).first()
    return {
        "available": google.integration_ready(),
        "connected": connection is not None,
        "google_email": connection.google_email if connection else None,
        "services": google.services_for(connection.scopes) if connection else [],
        "connected_at": connection.connected_at.isoformat() if connection else None,
    }


class AdminGoogleSummaryView(APIView):
    """UC-AD02: how many members have granted each Google scope. Counts only; no tokens or identities."""

    permission_classes = [IsPlatformAdministrator]

    def get(self, request):
        connections = list(GoogleConnection.objects.values_list("scopes", flat=True))
        data = {"connected_members": len(connections), "requested_scopes": {name: scope for name, scope in google.SERVICES.items()},
                "by_service": {name: sum(scope in scopes for scopes in connections) for name, scope in google.SERVICES.items()},
                "configured": google.integration_ready()}
        response = Response(data)
        patch_cache_control(response, no_store=True, private=True)
        return response


class GoogleIntegrationStatusView(APIView):
    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        response = Response(status_payload(request.user))
        patch_cache_control(response, no_store=True, private=True)
        return response


class GoogleIntegrationConnectView(APIView):
    """Browser navigation that starts consent for one or more services (?service=calendar&service=drive)."""

    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        services = sorted(set(request.query_params.getlist("service")))
        if not services or any(name not in google.SERVICES for name in services):
            return settings_redirect(integration_error="unknown_service")
        try:
            return redirect(google.authorization_url(request, services))
        except google.IntegrationError as error:
            logger.warning("google_integration_failure category=%s", error.category)
            return settings_redirect(integration_error=error.category)


class GoogleIntegrationCallbackView(APIView):
    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        pending = request.session.pop(google.SESSION_KEY, None)
        state = request.query_params.get("state", "")
        if not isinstance(pending, dict) or not state or not secrets.compare_digest(str(pending.get("state", "")), state) or pending.get("user_id") != str(request.user.pk):
            logger.warning("google_integration_failure category=state_invalid")
            return settings_redirect(integration_error="state_invalid")
        if request.query_params.get("error"):
            return settings_redirect(integration_error="consent_declined")
        try:
            claims, body = google.exchange(request.query_params.get("code", ""), verifier=pending["verifier"], nonce=pending["nonce"])
            if not google.account_matches(request.user, claims):
                raise google.IntegrationError("account_mismatch")
            with transaction.atomic():
                connection = google.store(request.user, claims, body)
                GovernanceAuditEvent.objects.create(
                    actor=request.user, action="google_workspace_connected", target_type="user", target_id=request.user.pk,
                    metadata={"services": google.services_for(connection.scopes)},
                )
        except google.IntegrationError as error:
            logger.warning("google_integration_failure category=%s", error.category)
            return settings_redirect(integration_error=error.category)
        except IntegrityError:
            logger.warning("google_integration_failure category=google_account_in_use")
            return settings_redirect(integration_error="google_account_in_use")
        missing = [name for name in pending.get("services", []) if name not in google.services_for(connection.scopes)]
        return settings_redirect(integration="partial" if missing else "connected")


class GoogleIntegrationDisconnectView(APIView):
    permission_classes = [IsApprovedActiveUser]

    def post(self, request):
        connection = GoogleConnection.objects.filter(user=request.user).first()
        if connection:
            revoked = google.revoke(connection)
            if not revoked:
                logger.warning("google_integration_failure category=revoke_failed")
            services = google.services_for(connection.scopes)
            connection.delete()
            GovernanceAuditEvent.objects.create(
                actor=request.user, action="google_workspace_disconnected", target_type="user", target_id=request.user.pk,
                metadata={"services": services, "revoked_at_google": revoked},
            )
        response = Response(status_payload(request.user))
        patch_cache_control(response, no_store=True, private=True)
        return response
