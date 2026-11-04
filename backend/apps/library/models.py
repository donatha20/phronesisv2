import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from apps.growth.models import LifeSphere


class Cohort(models.Model):
    """A study group; resources in the Enrolled Cohort tier are visible to its members and leader only."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120)
    description = models.TextField(max_length=2000, blank=True)
    leader = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="led_cohorts")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return self.name


class CohortMembership(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    cohort = models.ForeignKey(Cohort, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="cohort_memberships")
    added_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [models.UniqueConstraint(fields=["cohort", "user"], name="one_membership_per_cohort_user")]


class Resource(models.Model):
    class Category(models.TextChoices):
        BOOK = "book", "Book"
        ARTICLE = "article", "Article"
        GUIDE = "guide", "Study guide"
        COURSE = "course", "Course"
        CURRICULUM = "curriculum", "Curriculum"

    class Tier(models.TextChoices):
        PUBLIC = "public", "Open Public"
        REGISTERED = "registered", "Registered Disciples"
        ELDERS = "elders", "Elders Only"
        COHORT = "cohort", "Enrolled Cohort"

    class Source(models.TextChoices):
        LINK = "link", "Web link"
        DRIVE = "drive", "Google Drive file"

    class Status(models.TextChoices):
        PUBLISHED = "published", "Published"
        REMOVED = "removed", "Removed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    description = models.TextField(max_length=3000, blank=True)
    category = models.CharField(max_length=12, choices=Category.choices)
    life_sphere = models.CharField(max_length=32, choices=LifeSphere.choices, blank=True)
    tier = models.CharField(max_length=12, choices=Tier.choices, default=Tier.REGISTERED)
    cohort = models.ForeignKey(Cohort, null=True, blank=True, on_delete=models.PROTECT, related_name="resources")
    source = models.CharField(max_length=8, choices=Source.choices)
    url = models.URLField(max_length=2000)
    drive_file_id = models.CharField(max_length=255, blank=True)
    file_type = models.CharField(max_length=120, blank=True)
    file_size = models.PositiveBigIntegerField(null=True, blank=True)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="library_resources")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PUBLISHED)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "id"]
        indexes = [models.Index(fields=["status", "tier"], name="library_status_tier_idx")]
        constraints = [
            models.CheckConstraint(condition=Q(tier="cohort", cohort__isnull=False) | ~Q(tier="cohort"), name="library_cohort_tier_has_cohort"),
        ]

    def clean(self):
        if self.tier == self.Tier.COHORT and self.cohort_id is None:
            raise ValidationError({"cohort": "Choose the cohort for an Enrolled Cohort resource."})
        if self.tier != self.Tier.COHORT:
            self.cohort = None

    def __str__(self):
        return self.title


class SavedResource(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_resources")
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE, related_name="saves")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "resource"], name="one_save_per_user_resource")]


class ResourceFlag(models.Model):
    """A member's report that a resource is inappropriate; resolved by an administrator (UC-AD03)."""

    class Outcome(models.TextChoices):
        OPEN = "open", "Open"
        KEPT = "kept", "Kept"
        REMOVED = "removed", "Removed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE, related_name="flags")
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="resource_flags")
    reason = models.CharField(max_length=500)
    outcome = models.CharField(max_length=8, choices=Outcome.choices, default=Outcome.OPEN)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["resource", "reporter"], condition=Q(outcome="open"), name="one_open_flag_per_reporter")]
