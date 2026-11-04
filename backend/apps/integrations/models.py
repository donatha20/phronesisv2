import uuid

from django.conf import settings
from django.db import models

from apps.core.encryption import EncryptedTextField


class GoogleConnection(models.Model):
    """A member's consent for Phronesis to use Google Calendar and/or Drive on their behalf. Tokens are encrypted."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="google_connection")
    google_sub = models.CharField(max_length=255, unique=True)
    google_email = models.EmailField(max_length=254)
    scopes = models.JSONField(default=list, blank=True)
    refresh_token = EncryptedTextField()
    access_token = EncryptedTextField(blank=True)
    access_token_expires_at = models.DateTimeField(null=True, blank=True)
    drive_folder_id = models.CharField(max_length=255, blank=True)
    connected_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Google connection {self.pk}"
