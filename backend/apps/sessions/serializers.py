from django.utils import timezone
from rest_framework import serializers

from apps.growth.models import Goal

from .models import MentorshipSession, SessionActionItem, SessionNote


class SessionScheduleSerializer(serializers.Serializer):
    other_participant_id = serializers.UUIDField(write_only=True, required=False)
    start_at = serializers.DateTimeField()
    duration_minutes = serializers.IntegerField(min_value=15, max_value=240)
    format = serializers.ChoiceField(choices=MentorshipSession.Format.choices)
    location = serializers.CharField(max_length=500, allow_blank=True, required=False, default="", trim_whitespace=True)
    meeting_link = serializers.URLField(max_length=2000, allow_blank=True, required=False, default="")

    def validate_start_at(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError("Choose a future date and time.")
        return value


class SessionCreateSerializer(SessionScheduleSerializer):
    other_participant_id = serializers.UUIDField(write_only=True, required=True)
    scripture_focus = serializers.CharField(max_length=255, allow_blank=True, required=False, default="", trim_whitespace=True)


class SessionListSerializer(serializers.ModelSerializer):
    other_participant_name = serializers.SerializerMethodField()
    other_participant_id = serializers.SerializerMethodField()
    mentor_id = serializers.UUIDField(source="assignment.mentor_id", read_only=True)
    mentee_id = serializers.UUIDField(source="assignment.mentee_id", read_only=True)

    class Meta:
        model = MentorshipSession
        fields = ("id", "start_at", "duration_minutes", "format", "location", "meeting_link", "scripture_focus", "calendar_sync", "status", "other_participant_id", "other_participant_name", "mentor_id", "mentee_id", "created_at", "updated_at")

    def get_other_participant_name(self, obj):
        user = self.context["request"].user
        return obj.assignment.mentee.display_name if obj.assignment.mentor_id == user.id else obj.assignment.mentor.display_name

    def get_other_participant_id(self, obj):
        user = self.context["request"].user
        return obj.assignment.mentee_id if obj.assignment.mentor_id == user.id else obj.assignment.mentor_id


class SessionNoteReadSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(read_only=True)
    author_name = serializers.CharField(source="author.display_name", read_only=True)

    class Meta:
        model = SessionNote
        fields = ("id", "author_id", "author_name", "shared_text", "updated_at")


class SessionDetailSerializer(SessionListSerializer):
    mentor_name = serializers.CharField(source="assignment.mentor.display_name", read_only=True)
    mentee_name = serializers.CharField(source="assignment.mentee.display_name", read_only=True)
    agenda = serializers.CharField(read_only=True)
    shared_notes = serializers.SerializerMethodField()
    my_private_note = serializers.SerializerMethodField()
    proposed_start_at = serializers.DateTimeField(read_only=True)
    proposed_duration_minutes = serializers.IntegerField(read_only=True)
    proposed_format = serializers.CharField(read_only=True)
    proposed_location = serializers.CharField(read_only=True)
    proposed_meeting_link = serializers.CharField(read_only=True)
    proposed_by_id = serializers.UUIDField(read_only=True)
    completed_at = serializers.DateTimeField(read_only=True)

    class Meta(SessionListSerializer.Meta):
        fields = SessionListSerializer.Meta.fields + (
            "mentor_name", "mentee_name", "agenda", "shared_notes", "my_private_note",
            "proposed_start_at", "proposed_duration_minutes", "proposed_format", "proposed_location",
            "proposed_meeting_link", "proposed_by_id", "completed_at",
        )

    def get_shared_notes(self, obj):
        return SessionNoteReadSerializer(obj.notes.exclude(shared_text="").select_related("author"), many=True).data

    def get_my_private_note(self, obj):
        note = obj.notes.filter(author=self.context["request"].user).first()
        return note.private_text if note else ""


class AgendaSerializer(serializers.Serializer):
    agenda = serializers.CharField(max_length=10000, allow_blank=True, trim_whitespace=True)


class SessionNoteWriteSerializer(serializers.Serializer):
    private_text = serializers.CharField(max_length=10000, allow_blank=True, required=False, trim_whitespace=True)
    shared_text = serializers.CharField(max_length=10000, allow_blank=True, required=False, trim_whitespace=True)


class ActionItemSerializer(serializers.ModelSerializer):
    creator_name = serializers.CharField(source="creator.display_name", read_only=True)
    growth_goal_id = serializers.UUIDField(read_only=True)
    growth_goal_title = serializers.CharField(source="growth_goal.title", read_only=True, allow_null=True)

    class Meta:
        model = SessionActionItem
        fields = ("id", "description", "growth_goal_id", "growth_goal_title", "follow_up_date", "is_completed", "completed_at", "creator_name", "created_at", "updated_at")
        read_only_fields = ("id", "is_completed", "completed_at", "creator_name", "created_at", "updated_at")

    def validate_description(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Add a description for this action item.")
        return value


class ActionItemCreateSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=1000, trim_whitespace=True)
    follow_up_date = serializers.DateField(required=False, allow_null=True)
    growth_goal_id = serializers.UUIDField(required=False, allow_null=True)

    def validate(self, attrs):
        has_goal = "growth_goal_id" in attrs
        goal_id = attrs.pop("growth_goal_id", None)
        session = self.context["session"]
        if goal_id is not None:
            goal = Goal.objects.filter(pk=goal_id, owner=session.assignment.mentee).first()
            if goal is None:
                raise serializers.ValidationError({"growth_goal_id": "Choose a goal owned by this session's mentee."})
            attrs["growth_goal"] = goal
        elif has_goal:
            attrs["growth_goal"] = None
        return attrs
