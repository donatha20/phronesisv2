import uuid

from django.conf import settings
from django.db import models


class Notification(models.Model):
    class Kind(models.TextChoices):
        SESSION_INVITATION = "session_invitation", "Session invitation"
        SESSION_RESCHEDULE = "session_reschedule", "Session reschedule"
        SESSION_RESCHEDULE_RESPONSE = "session_reschedule_response", "Reschedule response"
        SESSION_CANCELLED = "session_cancelled", "Session cancelled"
        SESSION_REMINDER = "session_reminder", "Session reminder"
        SESSION_ACTION_ITEM = "session_action_item", "Session action item"
        GROWTH_FEEDBACK = "growth_feedback", "Growth feedback"
        GROWTH_SIGNOFF = "growth_signoff", "Growth sign-off"
        PRAYER_MENTOR_SHARED = "prayer_mentor_shared", "Prayer shared with mentor"
        PRAYER_SUPPORT = "prayer_support", "Prayer support"
        PRAYER_ENCOURAGEMENT = "prayer_encouragement", "Prayer encouragement"
        CONTENT_APPROVED = "content_approved", "Content approved"
        CONTENT_RETURNED = "content_returned", "Content returned"
        CONTENT_PUBLISHED = "content_published", "Content published"
        MENTORSHIP_ASSIGNED = "mentorship_assigned", "Mentorship assigned"
        MENTORSHIP_REQUEST_RECEIVED = "mentorship_request_received", "Mentorship request received"
        MENTORSHIP_REQUEST_ACCEPTED = "mentorship_request_accepted", "Mentorship request accepted"
        MENTORSHIP_REQUEST_DECLINED = "mentorship_request_declined", "Mentorship request declined"

    class TargetType(models.TextChoices):
        SESSION = "session", "Mentorship session"
        PRAYER = "prayer", "Prayer request"
        GROWTH_GOAL = "growth_goal", "Growth goal"
        DEVOTIONAL = "devotional", "Devotional"
        ASSIGNMENT = "assignment", "Mentor assignment"
        MENTOR_REQUEST = "mentor_request", "Mentorship request"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="in_app_notifications")
    kind = models.CharField(max_length=32, choices=Kind.choices)
    title = models.CharField(max_length=120)
    message = models.CharField(max_length=240)
    target_type = models.CharField(max_length=16, choices=TargetType.choices)
    target_id = models.UUIDField(null=True, blank=True)
    dedupe_key = models.CharField(max_length=220, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)
    invalidated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "id"]
        indexes = [
            models.Index(fields=["recipient", "read_at", "created_at"], name="notify_recipient_read_idx"),
            models.Index(fields=["recipient", "created_at"], name="notify_recipient_date_idx"),
            models.Index(fields=["target_type", "target_id"], name="notify_target_lookup_idx"),
        ]

    def __str__(self):
        return f"Notification {self.pk} ({self.kind})"


class NotificationAuditEvent(models.Model):
    class Action(models.TextChoices):
        CREATED = "created", "Created"
        READ = "read", "Marked read"
        INVALIDATED = "invalidated", "Invalidated"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    notification = models.ForeignKey(Notification, on_delete=models.CASCADE, related_name="audit_events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="notification_audit_events")
    action = models.CharField(max_length=16, choices=Action.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["notification", "created_at"], name="notify_audit_date_idx")]
