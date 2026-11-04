import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from apps.core.encryption import EncryptedTextField


class Devotional(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted_for_review", "Submitted for review"
        RETURNED = "returned_for_revision", "Returned for revision"
        APPROVED = "approved", "Approved"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    class LifeSphere(models.TextChoices):
        PERSONAL_GROWTH = "personal_growth", "Personal Growth & Spiritual Disciplines"
        CALLING = "calling", "Academia, Career & Calling"
        RELATIONSHIPS = "relationships", "Relationships, Marriage & Family"
        STEWARDSHIP = "stewardship", "Finances & Biblical Stewardship"
        WELLBEING = "wellbeing", "Physical Wellbeing & Temple Health"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    publication_date = models.DateField(db_index=True)
    scripture_reference = models.CharField(max_length=255, blank=True)
    theme = models.CharField(max_length=120, blank=True)
    life_sphere = models.CharField(max_length=24, choices=LifeSphere.choices, blank=True, default="")
    estimated_reading_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    scripture_text = models.TextField(blank=True, max_length=30000)
    memory_verse = models.TextField(blank=True, max_length=10000)
    memory_verse_reference = models.CharField(max_length=255, blank=True)
    body = models.TextField(blank=True, max_length=50000)
    practical_application = models.TextField(blank=True, max_length=10000)
    elder_commentary = models.TextField(blank=True, max_length=10000)
    reflection_questions = models.JSONField(default=list, blank=True)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="devotionals")
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.DRAFT)
    submitted_at = models.DateTimeField(null=True, blank=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="devotional_reviews")
    review_note = models.CharField(max_length=1000, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    archived_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-publication_date", "-created_at"]
        indexes = [
            models.Index(fields=["status", "publication_date"], name="dev_status_pub_date_idx"),
            models.Index(fields=["author", "status"], name="dev_author_status_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["publication_date"],
                condition=Q(status="published"),
                name="one_published_devotional_per_date",
            ),
        ]

    def clean(self):
        self.title = self.title.strip()
        self.scripture_reference = self.scripture_reference.strip()
        self.memory_verse_reference = self.memory_verse_reference.strip()
        if bool(self.memory_verse.strip()) != bool(self.memory_verse_reference):
            raise ValidationError({"memory_verse": "Provide both a memory verse and its reference, or leave both empty."})
        if not isinstance(self.reflection_questions, list) or any(not isinstance(item, str) for item in self.reflection_questions):
            raise ValidationError({"reflection_questions": "Reflection questions must be a list of text entries."})
        if self.estimated_reading_minutes is not None and not 1 <= self.estimated_reading_minutes <= 60:
            raise ValidationError({"estimated_reading_minutes": "Estimated reading time must be between 1 and 60 minutes."})
        if self.status in {self.Status.SUBMITTED, self.Status.APPROVED, self.Status.PUBLISHED}:
            if not self.title.strip() or not self.scripture_reference.strip() or not self.body.strip():
                raise ValidationError("Provide a title, Scripture reference, and devotional reading before review or publication.")
            if not self.life_sphere or not self.theme or not self.estimated_reading_minutes or not self.practical_application.strip():
                raise ValidationError("Provide a theme, life sphere, reading time, and practical application before review or publication.")
        if self.status == self.Status.PUBLISHED:
            if not self.title or not self.scripture_reference or not self.body.strip():
                raise ValidationError("A published devotional needs a title, Scripture reference, and devotional text.")

    def __str__(self):
        return f"{self.publication_date}: {self.title}"


class Reflection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="devotional_reflections")
    devotional = models.ForeignKey(Devotional, on_delete=models.PROTECT, related_name="reflections")
    text = EncryptedTextField(max_length=20000)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [models.Index(fields=["user", "updated_at"], name="reflection_user_updated_idx")]
        constraints = [
            models.UniqueConstraint(fields=["user", "devotional"], name="one_reflection_per_user_devotional"),
        ]

    def clean(self):
        self.text = self.text.strip()


class DevotionalStatusEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    devotional = models.ForeignKey(Devotional, on_delete=models.CASCADE, related_name="status_events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="devotional_status_events")
    from_status = models.CharField(max_length=24, blank=True)
    to_status = models.CharField(max_length=24, choices=Devotional.Status.choices)
    note = models.CharField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["devotional", "created_at"], name="dev_status_event_idx")]


class Completion(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="devotional_completions")
    devotional = models.ForeignKey(Devotional, on_delete=models.PROTECT, related_name="completions")
    completed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-completed_at"]
        indexes = [models.Index(fields=["user", "completed_at"], name="completion_user_date_idx")]
        constraints = [
            models.UniqueConstraint(fields=["user", "devotional"], name="one_completion_per_user_devotional"),
        ]


class SavedDevotional(models.Model):
    """A reader's private bookmark of a published devotional."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_devotionals")
    devotional = models.ForeignKey(Devotional, on_delete=models.CASCADE, related_name="saves")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["user", "devotional"], name="one_save_per_user_devotional")]
