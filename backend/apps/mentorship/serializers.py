from django.utils import timezone
from rest_framework import serializers

from apps.growth.models import LifeSphere

from .models import AvailabilitySlot, MentorProfile, MentorshipRequest

SPHERE_LABELS = dict(LifeSphere.choices)


class AvailabilitySlotSerializer(serializers.ModelSerializer):
    class Meta:
        model = AvailabilitySlot
        fields = ("weekday", "start_time", "end_time")

    def validate(self, attrs):
        if attrs["end_time"] <= attrs["start_time"]:
            raise serializers.ValidationError("Each available time must end after it starts.")
        return attrs


class DirectoryProfileSerializer(serializers.ModelSerializer):
    mentor_id = serializers.UUIDField(source="mentor.id", read_only=True)
    display_name = serializers.CharField(source="mentor.display_name", read_only=True)
    focus_sphere_labels = serializers.SerializerMethodField()
    availability = AvailabilitySlotSerializer(many=True, read_only=True)

    class Meta:
        model = MentorProfile
        fields = ("id", "mentor_id", "display_name", "bio", "focus_spheres", "focus_sphere_labels", "years_in_ministry", "availability")

    def get_focus_sphere_labels(self, profile):
        return [SPHERE_LABELS[item].rstrip(".") for item in profile.focus_spheres if item in SPHERE_LABELS]


class OwnProfileSerializer(DirectoryProfileSerializer):
    class Meta(DirectoryProfileSerializer.Meta):
        fields = DirectoryProfileSerializer.Meta.fields + ("accepting_requests", "is_verified", "verified_at")


def admin_mentor_row(mentor):
    """One approved mentor account for the verification queue, with or without a directory profile."""
    profile = getattr(mentor, "mentor_profile", None)
    row = {
        "mentor_id": str(mentor.pk), "display_name": mentor.display_name, "email": mentor.email, "has_profile": profile is not None,
        "id": None, "bio": "", "focus_spheres": [], "focus_sphere_labels": [], "years_in_ministry": None, "availability": [],
        "accepting_requests": True, "is_verified": False, "verified_at": None,
    }
    if profile is not None:
        row.update(OwnProfileSerializer(profile).data)
        row["id"] = str(profile.pk)
    return row


class ProfileInputSerializer(serializers.Serializer):
    bio = serializers.CharField(max_length=3000, allow_blank=True, trim_whitespace=True)
    focus_spheres = serializers.ListField(child=serializers.ChoiceField(choices=LifeSphere.choices), max_length=5)
    years_in_ministry = serializers.IntegerField(min_value=0, max_value=80, allow_null=True, required=False)
    accepting_requests = serializers.BooleanField()
    availability = AvailabilitySlotSerializer(many=True, max_length=21)

    def validate_focus_spheres(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError("Each focus sphere can be listed once.")
        return value


class MentorshipRequestSerializer(serializers.ModelSerializer):
    mentee_id = serializers.UUIDField(source="mentee.id", read_only=True)
    mentee_name = serializers.CharField(source="mentee.display_name", read_only=True)
    mentor_id = serializers.UUIDField(source="mentor.id", read_only=True)
    mentor_name = serializers.CharField(source="mentor.display_name", read_only=True)
    status = serializers.SerializerMethodField()

    class Meta:
        model = MentorshipRequest
        fields = ("id", "mentee_id", "mentee_name", "mentor_id", "mentor_name", "message", "status", "created_at", "expires_at", "decided_at")

    def get_status(self, request):
        # A pending request past its expiry reads as expired even before the expiry job marks it.
        if request.status == MentorshipRequest.Status.PENDING and request.expires_at <= timezone.now():
            return MentorshipRequest.Status.EXPIRED
        return request.status


class RequestCreateSerializer(serializers.Serializer):
    mentor_id = serializers.UUIDField()
    message = serializers.CharField(max_length=1000, allow_blank=True, required=False, default="", trim_whitespace=True)


class VerificationSerializer(serializers.Serializer):
    verified = serializers.BooleanField()
