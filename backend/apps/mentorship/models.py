import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q

from apps.growth.models import LifeSphere, MentorAssignment


class MentorProfile(models.Model):
    """A mentor's public directory entry. Only verified profiles appear in the directory."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mentor = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="mentor_profile")
    bio = models.TextField(max_length=3000, blank=True)
    focus_spheres = models.JSONField(default=list, blank=True)
    years_in_ministry = models.PositiveSmallIntegerField(null=True, blank=True)
    accepting_requests = models.BooleanField(default=True)
    is_verified = models.BooleanField(default=False)
    verified_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="verified_mentor_profiles")
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["mentor__display_name", "id"]
        indexes = [models.Index(fields=["is_verified", "accepting_requests"], name="mentor_profile_listing_idx")]

    def clean(self):
        valid = {value for value, _ in LifeSphere.choices}
        if not isinstance(self.focus_spheres, list) or any(item not in valid for item in self.focus_spheres):
            raise ValidationError({"focus_spheres": "Choose focus spheres from the five life spheres."})
        if len(set(self.focus_spheres)) != len(self.focus_spheres):
            raise ValidationError({"focus_spheres": "Each focus sphere can be listed once."})
        if self.years_in_ministry is not None and self.years_in_ministry > 80:
            raise ValidationError({"years_in_ministry": "Years in ministry must be between 0 and 80."})

    def __str__(self):
        return f"Mentor profile {self.pk}"


class AvailabilitySlot(models.Model):
    """A recurring weekly window when a mentor is usually available. Weekday 0 is Monday."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile = models.ForeignKey(MentorProfile, on_delete=models.CASCADE, related_name="availability")
    weekday = models.PositiveSmallIntegerField(choices=[(0, "Monday"), (1, "Tuesday"), (2, "Wednesday"), (3, "Thursday"), (4, "Friday"), (5, "Saturday"), (6, "Sunday")])
    start_time = models.TimeField()
    end_time = models.TimeField()

    class Meta:
        ordering = ["weekday", "start_time", "id"]
        constraints = [models.CheckConstraint(condition=Q(end_time__gt=F("start_time")), name="availability_slot_end_after_start")]


class MentorshipRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"
        WITHDRAWN = "withdrawn", "Withdrawn"
        EXPIRED = "expired", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mentee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="mentorship_requests_sent")
    mentor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="mentorship_requests_received")
    message = models.TextField(max_length=1000, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    assignment = models.ForeignKey(MentorAssignment, null=True, blank=True, on_delete=models.SET_NULL, related_name="mentorship_requests")
    expires_at = models.DateTimeField()
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "id"]
        indexes = [
            models.Index(fields=["mentor", "status"], name="mentor_request_mentor_idx"),
            models.Index(fields=["mentee", "status"], name="mentor_request_mentee_idx"),
            models.Index(fields=["status", "expires_at"], name="mentor_request_expiry_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(mentor=F("mentee")), name="mentor_request_distinct_users"),
            models.UniqueConstraint(fields=["mentee"], condition=Q(status="pending"), name="mentor_request_one_pending_per_mentee"),
        ]

    def __str__(self):
        return f"Mentorship request {self.pk} ({self.status})"
