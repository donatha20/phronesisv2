from django.db import DatabaseError, connection
from django.utils.cache import patch_cache_control
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsPlatformAdministrator

from .encryption import encryption_report, key_status


def database_is_ready():
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        return cursor.fetchone() == (1,)


class HealthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"status": "ok"})


class ReadinessView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        try:
            available = database_is_ready()
        except DatabaseError:
            available = False

        response = Response(
            {"status": "ok" if available else "unavailable"},
            status=200 if available else 503,
        )
        response["Cache-Control"] = "private, no-store"
        return response


class EncryptionStatusView(APIView):
    """Administrator view of encryption key IDs and per-column coverage. Key material is never returned."""

    permission_classes = [IsPlatformAdministrator]

    def get(self, request):
        response = Response({**key_status(), "algorithm": "AES-256-GCM", "fields": encryption_report()})
        patch_cache_control(response, no_store=True, private=True)
        return response
