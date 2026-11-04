import uuid

from django.conf import settings
from django.db import models


class Series(models.Model):
    """A topical run of episodes, e.g. "The Kingdom Mindset" (UC-CU03)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    description = models.TextField(max_length=3000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="media_series")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["title", "id"]
        verbose_name_plural = "series"

    def __str__(self):
        return self.title


class Episode(models.Model):
    """A teaching streamed from an external HTTPS media file; Phronesis stores links, never the media itself."""

    class Kind(models.TextChoices):
        AUDIO = "audio", "Audio"
        VIDEO = "video", "Video"

    class Category(models.TextChoices):
        PODCAST = "podcast", "Podcast"
        SERMON = "sermon", "Sermon"
        TEACHING = "teaching", "Teaching"

    class Status(models.TextChoices):
        PUBLISHED = "published", "Published"
        REMOVED = "removed", "Removed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    category = models.CharField(max_length=10, choices=Category.choices)
    media_url = models.URLField(max_length=2000)
    host = models.CharField(max_length=200, blank=True)
    scripture_focus = models.CharField(max_length=255, blank=True)
    summary = models.TextField(max_length=3000, blank=True)
    show_notes = models.TextField(max_length=20000, blank=True)
    study_outline = models.TextField(max_length=20000, blank=True)
    scripture_references = models.TextField(max_length=5000, blank=True)
    discussion_guide_url = models.URLField(max_length=2000, blank=True)
    duration_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    series = models.ForeignKey(Series, null=True, blank=True, on_delete=models.SET_NULL, related_name="episodes")
    episode_number = models.PositiveSmallIntegerField(null=True, blank=True)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="media_episodes")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PUBLISHED)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "id"]
        indexes = [models.Index(fields=["status", "category"], name="media_status_category_idx")]

    def __str__(self):
        return self.title


class SavedEpisode(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_episodes")
    episode = models.ForeignKey(Episode, on_delete=models.CASCADE, related_name="saves")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "episode"], name="one_save_per_user_episode")]


class PlaybackPosition(models.Model):
    """Where a member stopped, so playback resumes on any device."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="playback_positions")
    episode = models.ForeignKey(Episode, on_delete=models.CASCADE, related_name="positions")
    position_seconds = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "episode"], name="one_position_per_user_episode")]
