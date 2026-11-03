import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils import timezone


class LifeSphere(models.TextChoices):
    PERSONAL_SPIRITUAL = "personal_spiritual", "Personal Growth & Spiritual Disciplines."
    ACADEMIA_CAREER = "academia_career", "Academia, Career & Calling."
    RELATIONSHIPS_FAMILY = "relationships_family", "Relationships, Marriage & Family."
    FINANCES_STEWARDSHIP = "finances_stewardship", "Finances & Biblical Stewardship."
    PHYSICAL_WELLBEING = "physical_wellbeing", "Physical Wellbeing & Temple Health."


class Goal(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        COMPLETED = "completed", "Completed"
        PAUSED = "paused", "Paused"
        ARCHIVED = "archived", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="growth_goals")
    title = models.CharField(max_length=200)
    description = models.TextField(max_length=5000, blank=True)
    life_sphere = models.CharField(max_length=32, choices=LifeSphere.choices)
    scripture_reference = models.CharField(max_length=255, blank=True)
    target_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [models.Index(fields=["owner", "status"], name="growth_goal_owner_status_idx"), models.Index(fields=["owner", "life_sphere"], name="growth_goal_owner_sphere_idx")]

    def clean(self):
        self.title = self.title.strip()
        self.scripture_reference = self.scripture_reference.strip()
        if not self.title:
            raise ValidationError({"title": "A goal title is required."})

    def __str__(self):
        return self.title


class Milestone(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    goal = models.ForeignKey(Goal, on_delete=models.CASCADE, related_name="milestones")
    title = models.CharField(max_length=200)
    description = models.TextField(max_length=3000, blank=True)
    due_date = models.DateField(null=True, blank=True)
    is_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["due_date", "created_at"]
        indexes = [models.Index(fields=["goal", "is_completed"], name="growth_milestone_goal_done_idx")]

    def clean(self):
        self.title = self.title.strip()
        if not self.title:
            raise ValidationError({"title": "A milestone title is required."})
        if self.is_completed and self.completed_at is None:
            self.completed_at = timezone.now()
        if not self.is_completed:
            self.completed_at = None


class ProgressUpdate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    goal = models.ForeignKey(Goal, on_delete=models.CASCADE, related_name="progress_updates")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="growth_progress_updates")
    note = models.TextField(max_length=5000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["goal", "created_at"], name="growth_update_goal_date_idx")]


class MentorAssignment(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        REVOKED = "revoked", "Revoked"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mentor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="growth_mentee_assignments")
    mentee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="growth_mentor_assignments")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["mentor", "mentee", "status"], name="growth_assign_lookup_idx")]
        constraints = [
            models.CheckConstraint(condition=~Q(mentor=models.F("mentee")), name="growth_assignment_distinct_users"),
            models.UniqueConstraint(fields=["mentee"], condition=Q(status="active"), name="growth_one_active_mentor_per_mentee"),
        ]

    def clean(self):
        if self.mentor_id == self.mentee_id:
            raise ValidationError("A user cannot be their own mentor.")
        if self.mentor.role != "mentor" or self.mentee.role != "mentee":
            raise ValidationError("Assignments require a mentor and a mentee account.")
        if self.status == self.Status.ACTIVE and (not self.mentor.is_active or not self.mentee.is_active or self.mentor.account_status != "approved" or self.mentee.account_status != "approved"):
            raise ValidationError("Both accounts must be approved and active.")
        if self.status == self.Status.REVOKED and self.revoked_at is None:
            self.revoked_at = timezone.now()
        if self.status == self.Status.ACTIVE:
            self.revoked_at = None


class MentorFeedback(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    goal = models.ForeignKey(Goal, on_delete=models.CASCADE, related_name="mentor_feedback")
    mentor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="growth_feedback")
    note = models.TextField(max_length=5000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["goal", "created_at"], name="growth_feedback_goal_date_idx")]


class MilestoneSignoff(models.Model):
    class Decision(models.TextChoices):
        APPROVED = "approved", "Approved"
        NEEDS_WORK = "needs_work", "Needs more work"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    milestone = models.ForeignKey(Milestone, on_delete=models.CASCADE, related_name="signoffs")
    mentor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="growth_signoffs")
    decision = models.CharField(max_length=12, choices=Decision.choices)
    note = models.TextField(max_length=3000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["milestone", "created_at"], name="growth_signoff_mile_date_idx")]
