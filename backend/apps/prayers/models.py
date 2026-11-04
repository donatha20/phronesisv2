import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone
from apps.core.encryption import EncryptedTextField


class PrayerRequest(models.Model):
    class Visibility(models.TextChoices):
        PRIVATE = "private", "Private"
        MENTOR_ONLY = "mentor_only", "Mentor only"
        COMMUNITY = "community", "Community intercession"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        ANSWERED = "answered", "Answered"
        ARCHIVED = "archived", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="prayer_requests")
    title = EncryptedTextField(max_length=200)
    body = EncryptedTextField(max_length=5000)
    visibility = models.CharField(max_length=16, choices=Visibility.choices, default=Visibility.PRIVATE)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    testimony = EncryptedTextField(max_length=5000, blank=True)
    answered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "id"]
        indexes = [
            models.Index(fields=["owner", "status"], name="prayer_owner_status_idx"),
            models.Index(fields=["owner", "visibility"], name="prayer_owner_visibility_idx"),
            models.Index(fields=["visibility", "status", "created_at"], name="prayer_vis_status_date_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(status="answered", answered_at__isnull=False) | ~Q(status="answered"),
                name="prayer_answered_has_timestamp",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.status == self.Status.ANSWERED and self.answered_at is None:
            self.answered_at = timezone.now()
        elif self.status == self.Status.ACTIVE:
            self.answered_at = None
            self.testimony = ""
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Prayer request {self.pk} ({self.status})"


class PrayerSupport(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    prayer = models.ForeignKey(PrayerRequest, on_delete=models.CASCADE, related_name="community_support")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="prayer_support_actions")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["prayer", "user"], name="one_support_per_user_prayer")]
        indexes = [models.Index(fields=["prayer", "created_at"], name="prayer_support_date_idx")]


class PrayerAuditEvent(models.Model):
    class Action(models.TextChoices):
        CREATED = "created", "Created"
        UPDATED = "updated", "Updated"
        SHARED = "shared", "Shared with community"
        UNSHARED = "unshared", "Community sharing removed"
        ANSWERED = "answered", "Marked answered"
        ARCHIVED = "archived", "Archived"
        PRAYED = "prayed", "Community support added"
        STOPPED_PRAYING = "stopped_praying", "Community support removed"
        ENCOURAGED = "encouraged", "Mentor encouragement added"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    prayer = models.ForeignKey(PrayerRequest, on_delete=models.PROTECT, related_name="audit_events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="prayer_audit_events")
    action = models.CharField(max_length=20, choices=Action.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["prayer", "created_at"], name="prayer_audit_date_idx")]


class PrayerEncouragement(models.Model):
    """A confidential note from an assigned mentor on a mentor-only request. Visible to the owner and its author only."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    prayer = models.ForeignKey(PrayerRequest, on_delete=models.CASCADE, related_name="encouragements")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="prayer_encouragements")
    text = EncryptedTextField(max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["prayer", "created_at"], name="prayer_encourage_date_idx")]
