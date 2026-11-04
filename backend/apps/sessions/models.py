import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.growth.models import Goal, MentorAssignment
from apps.core.encryption import EncryptedTextField


class MentorshipSession(models.Model):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        RESCHEDULE_PENDING = "reschedule_pending", "Reschedule pending"
        CANCELLED = "cancelled", "Cancelled"
        COMPLETED = "completed", "Completed"

    class Format(models.TextChoices):
        IN_PERSON = "in_person", "In person"
        ONLINE = "online", "Online"
        PHONE = "phone", "Phone"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    assignment = models.ForeignKey(MentorAssignment, on_delete=models.PROTECT, related_name="mentorship_sessions")
    start_at = models.DateTimeField()
    duration_minutes = models.PositiveSmallIntegerField(default=60)
    format = models.CharField(max_length=12, choices=Format.choices)
    location = models.CharField(max_length=500, blank=True)
    meeting_link = models.URLField(max_length=2000, blank=True)
    scripture_focus = models.CharField(max_length=255, blank=True)
    # Google Calendar mirror (Stage 17): the event, whose calendar holds it, and the last sync outcome.
    calendar_event_id = models.CharField(max_length=1024, blank=True)
    calendar_owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="calendar_hosted_sessions")
    # Live session room (Stage 21): a passage read together and the session timer.
    room_scripture = models.TextField(max_length=10000, blank=True)
    room_started_at = models.DateTimeField(null=True, blank=True)
    room_ended_at = models.DateTimeField(null=True, blank=True)
    calendar_sync = models.CharField(max_length=16, blank=True, choices=[("synced", "On Google Calendar"), ("not_connected", "No Calendar connected"), ("failed", "Calendar update failed")])
    agenda = models.TextField(max_length=10000, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.SCHEDULED)
    proposed_start_at = models.DateTimeField(null=True, blank=True)
    proposed_duration_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    proposed_format = models.CharField(max_length=12, choices=Format.choices, blank=True)
    proposed_location = models.CharField(max_length=500, blank=True)
    proposed_meeting_link = models.URLField(max_length=2000, blank=True)
    proposed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="session_reschedule_proposals")
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["start_at", "id"]
        indexes = [
            models.Index(fields=["assignment", "start_at"], name="session_assign_start_idx"),
            models.Index(fields=["status", "start_at"], name="session_status_start_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(duration_minutes__gte=15, duration_minutes__lte=240), name="session_duration_range"),
            models.CheckConstraint(
                condition=~Q(status="reschedule_pending") | Q(
                    proposed_start_at__isnull=False,
                    proposed_duration_minutes__gte=15,
                    proposed_duration_minutes__lte=240,
                    proposed_format__in=["in_person", "online", "phone"],
                ),
                name="session_pending_has_proposal",
            ),
        ]

    def clear_proposal(self):
        self.proposed_start_at = None
        self.proposed_duration_minutes = None
        self.proposed_format = ""
        self.proposed_location = ""
        self.proposed_meeting_link = ""
        self.proposed_by = None

    def __str__(self):
        return f"Mentorship session {self.pk} ({self.status})"


class SessionNote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(MentorshipSession, on_delete=models.CASCADE, related_name="notes")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="mentorship_session_notes")
    private_text = EncryptedTextField(max_length=10000, blank=True)
    shared_text = EncryptedTextField(max_length=10000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [models.UniqueConstraint(fields=["session", "author"], name="session_note_one_per_author")]

    def __str__(self):
        return f"Session note {self.pk}"


class SessionActionItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(MentorshipSession, on_delete=models.CASCADE, related_name="action_items")
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_session_action_items")
    growth_goal = models.ForeignKey(Goal, null=True, blank=True, on_delete=models.SET_NULL, related_name="session_action_items")
    description = models.CharField(max_length=1000)
    follow_up_date = models.DateField(null=True, blank=True)
    is_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["is_completed", "follow_up_date", "created_at"]
        indexes = [models.Index(fields=["session", "is_completed"], name="session_action_done_idx")]

    def set_completed(self, completed):
        self.is_completed = completed
        self.completed_at = timezone.now() if completed else None

    def __str__(self):
        return f"Session action item {self.pk}"


class SessionAuditEvent(models.Model):
    class Action(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        RESCHEDULE_REQUESTED = "reschedule_requested", "Reschedule requested"
        RESCHEDULE_ACCEPTED = "reschedule_accepted", "Reschedule accepted"
        RESCHEDULE_DECLINED = "reschedule_declined", "Reschedule declined"
        CANCELLED = "cancelled", "Cancelled"
        COMPLETED = "completed", "Completed"
        AGENDA_UPDATED = "agenda_updated", "Agenda updated"
        NOTE_UPDATED = "note_updated", "Session note updated"
        ACTION_ITEM_ADDED = "action_item_added", "Action item added"
        ACTION_ITEM_UPDATED = "action_item_updated", "Action item updated"
        ACTION_ITEM_REMOVED = "action_item_removed", "Action item removed"
        ACTION_ITEM_COMPLETED = "action_item_completed", "Action item completion changed"
        ROOM_STARTED = "room_started", "Session room started"
        ROOM_ENDED = "room_ended", "Session room ended"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(MentorshipSession, on_delete=models.PROTECT, related_name="audit_events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="session_audit_events")
    action = models.CharField(max_length=24, choices=Action.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["session", "created_at"], name="session_audit_date_idx")]
