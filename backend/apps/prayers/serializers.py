from rest_framework import serializers

from apps.accounts.models import User

from .models import PrayerRequest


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


class PrayerOwnerSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrayerRequest
        fields = (
            "id", "title", "body", "visibility", "status", "testimony", "answered_at", "created_at", "updated_at",
        )
        read_only_fields = fields


class AssignedMentorPrayerSerializer(PrayerOwnerSerializer):
    mentee_name = serializers.CharField(source="owner.display_name", read_only=True)

    class Meta(PrayerOwnerSerializer.Meta):
        fields = PrayerOwnerSerializer.Meta.fields + ("mentee_name",)


class CommunityPrayerSerializer(PrayerOwnerSerializer):
    support_count = serializers.IntegerField(read_only=True)
    has_prayed = serializers.BooleanField(read_only=True)

    class Meta(PrayerOwnerSerializer.Meta):
        fields = PrayerOwnerSerializer.Meta.fields + ("support_count", "has_prayed")


class AnswerPrayerSerializer(serializers.Serializer):
    testimony = serializers.CharField(max_length=5000, trim_whitespace=True, allow_blank=True, required=False, default="")


class PrayerSupportSerializer(serializers.Serializer):
    support_count = serializers.IntegerField()
    has_prayed = serializers.BooleanField()
