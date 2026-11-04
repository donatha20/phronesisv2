from rest_framework import serializers

from .models import Episode, Series


def require_https(value):
    if value and not value.lower().startswith("https://"):
        raise serializers.ValidationError("Use a secure https:// address.")
    return value


class SeriesSerializer(serializers.ModelSerializer):
    episode_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Series
        fields = ("id", "title", "description", "episode_count", "created_at")
        read_only_fields = ("id", "episode_count", "created_at")


class EpisodeSerializer(serializers.ModelSerializer):
    series_title = serializers.CharField(source="series.title", read_only=True, default=None)
    series_id = serializers.PrimaryKeyRelatedField(source="series", queryset=Series.objects.all(), allow_null=True, required=False)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    is_saved = serializers.SerializerMethodField()
    position_seconds = serializers.SerializerMethodField()
    can_manage = serializers.SerializerMethodField()

    class Meta:
        model = Episode
        fields = ("id", "title", "kind", "kind_label", "category", "category_label", "media_url", "host", "scripture_focus", "summary", "show_notes",
                  "study_outline", "scripture_references", "discussion_guide_url", "duration_minutes", "series_id", "series_title", "episode_number",
                  "is_saved", "position_seconds", "can_manage", "created_at")
        read_only_fields = ("id", "created_at")

    def validate_media_url(self, value):
        return require_https(value)

    def validate_discussion_guide_url(self, value):
        return require_https(value)

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Give the episode a title.")
        return value

    def get_is_saved(self, episode):
        return bool(getattr(episode, "user_saved", False))

    def get_position_seconds(self, episode):
        return getattr(episode, "user_position", None) or 0

    def get_can_manage(self, episode):
        user = self.context["request"].user
        return user.role == "administrator" or episode.author_id == user.id
