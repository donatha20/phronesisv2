from rest_framework import serializers

from apps.accounts.models import User

from .models import PrayerEncouragement, PrayerRequest


class PrayerWriteSerializer(serializers.ModelSerializer):
    owner = serializers.UUIDField(read_only=True)
    status = serializers.CharField(read_only=True)
    testimony = serializers.CharField(read_only=True)
    answered_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = PrayerRequest
        fields = (
            "id", "owner", "title", "body", "visibility", "status", "testimony", "answered_at",
            "created_at", "updated_at",
        )
        read_only_fields = ("id", "owner", "status", "testimony", "answered_at", "created_at", "updated_at")

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("A prayer title is required.")
        return value

    def validate_body(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Prayer details cannot be empty.")
        return value

    def validate_visibility(self, value):
        request = self.context.get("request")
        if value == PrayerRequest.Visibility.MENTOR_ONLY and request.user.role != User.Role.MENTEE:
            raise serializers.ValidationError("Mentor-only sharing is available for mentee requests.")
        if value == PrayerRequest.Visibility.COMMUNITY and request.user.role not in {User.Role.MENTEE, User.Role.MENTOR}:
            raise serializers.ValidationError("Community sharing is available to approved mentee and mentor accounts.")
        return value


class PrayerBaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrayerRequest
        fields = (
            "id", "title", "body", "visibility", "status", "testimony", "answered_at", "created_at", "updated_at",
        )
        read_only_fields = fields


class EncouragementSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.display_name", read_only=True)

    class Meta:
        model = PrayerEncouragement
        fields = ("id", "author_name", "text", "created_at")
        read_only_fields = fields


def support_count_for(prayer):
    count = getattr(prayer, "support_count", None)
    return count if count is not None else prayer.community_support.count()


class PrayerOwnerSerializer(PrayerBaseSerializer):
    """The owner's view: every encouragement on their request and how many people are praying."""

    support_count = serializers.SerializerMethodField()
    encouragements = serializers.SerializerMethodField()

    class Meta(PrayerBaseSerializer.Meta):
        fields = PrayerBaseSerializer.Meta.fields + ("support_count", "encouragements")

    def get_support_count(self, prayer):
        return support_count_for(prayer)

    def get_encouragements(self, prayer):
        return EncouragementSerializer(prayer.encouragements.select_related("author"), many=True).data


class AssignedMentorPrayerSerializer(PrayerBaseSerializer):
    """An assigned mentor's view: only the encouragements they wrote themselves."""

    mentee_name = serializers.CharField(source="owner.display_name", read_only=True)
    support_count = serializers.SerializerMethodField()
    has_prayed = serializers.SerializerMethodField()
    encouragements = serializers.SerializerMethodField()

    class Meta(PrayerBaseSerializer.Meta):
        fields = PrayerBaseSerializer.Meta.fields + ("mentee_name", "support_count", "has_prayed", "encouragements")

    def viewer(self):
        return self.context["request"].user

    def get_support_count(self, prayer):
        return support_count_for(prayer)

    def get_has_prayed(self, prayer):
        return prayer.community_support.filter(user=self.viewer()).exists()

    def get_encouragements(self, prayer):
        return EncouragementSerializer(prayer.encouragements.filter(author=self.viewer()).select_related("author"), many=True).data


class CommunityPrayerSerializer(PrayerBaseSerializer):
    support_count = serializers.IntegerField(read_only=True)
    has_prayed = serializers.BooleanField(read_only=True)

    class Meta(PrayerBaseSerializer.Meta):
        fields = PrayerBaseSerializer.Meta.fields + ("support_count", "has_prayed")


class AnswerPrayerSerializer(serializers.Serializer):
    testimony = serializers.CharField(max_length=5000, trim_whitespace=True, allow_blank=True, required=False, default="")


class PrayerSupportSerializer(serializers.Serializer):
    support_count = serializers.IntegerField()
    has_prayed = serializers.BooleanField()


class EncouragementInputSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=2000, trim_whitespace=True, allow_blank=False)
