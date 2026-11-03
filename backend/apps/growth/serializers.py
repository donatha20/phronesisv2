from django.utils import timezone
from rest_framework import serializers

from apps.accounts.models import User

from .models import Goal, MentorAssignment, MentorFeedback, Milestone, MilestoneSignoff, ProgressUpdate


class MilestoneSignoffSerializer(serializers.ModelSerializer):
    mentor_name = serializers.CharField(source="mentor.display_name", read_only=True)

    class Meta:
        model = MilestoneSignoff
        fields = ("id", "mentor_name", "decision", "note", "created_at")
        read_only_fields = fields


class MilestoneSerializer(serializers.ModelSerializer):
    signoffs = MilestoneSignoffSerializer(many=True, read_only=True)

    class Meta:
        model = Milestone
        fields = ("id", "title", "description", "due_date", "is_completed", "completed_at", "created_at", "updated_at", "signoffs")
        read_only_fields = ("id", "completed_at", "created_at", "updated_at", "signoffs")

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("A title is required.")
        return value

    def create(self, validated_data):
        if validated_data.get("is_completed"):
            validated_data["completed_at"] = timezone.now()
        return super().create(validated_data)

    def update(self, instance, validated_data):
        completed = validated_data.get("is_completed", instance.is_completed)
        if completed != instance.is_completed:
            validated_data["completed_at"] = timezone.now() if completed else None
        return super().update(instance, validated_data)


class MentorFeedbackSerializer(serializers.ModelSerializer):
    mentor_name = serializers.CharField(source="mentor.display_name", read_only=True)

    class Meta:
        model = MentorFeedback
        fields = ("id", "mentor_name", "note", "created_at")
        read_only_fields = fields


class ProgressUpdateSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.display_name", read_only=True)

    class Meta:
        model = ProgressUpdate
        fields = ("id", "author_name", "note", "created_at")
        read_only_fields = ("id", "author_name", "created_at")

    def validate_note(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("A progress note cannot be empty.")
        return value


class GoalSerializer(serializers.ModelSerializer):
    owner_name = serializers.CharField(source="owner.display_name", read_only=True)
    life_sphere_label = serializers.CharField(source="get_life_sphere_display", read_only=True)
    milestones = MilestoneSerializer(many=True, read_only=True)
    progress_updates = ProgressUpdateSerializer(many=True, read_only=True)
    mentor_feedback = MentorFeedbackSerializer(many=True, read_only=True)

    class Meta:
        model = Goal
        fields = (
            "id", "owner_name", "title", "description", "life_sphere", "life_sphere_label",
            "scripture_reference", "target_date", "status", "created_at", "updated_at",
            "milestones", "progress_updates", "mentor_feedback",
        )
        read_only_fields = ("id", "owner_name", "life_sphere_label", "created_at", "updated_at", "milestones", "progress_updates", "mentor_feedback")

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("A goal title is required.")
        return value

    def validate_scripture_reference(self, value):
        return value.strip()


class GoalListSerializer(serializers.ModelSerializer):
    life_sphere_label = serializers.CharField(source="get_life_sphere_display", read_only=True)
    milestone_count = serializers.IntegerField(read_only=True)
    completed_milestone_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Goal
        fields = ("id", "title", "description", "life_sphere", "life_sphere_label", "scripture_reference", "target_date", "status", "created_at", "updated_at", "milestone_count", "completed_milestone_count")


class GoalOverviewSerializer(serializers.Serializer):
    total_goals = serializers.IntegerField()
    active_goals = serializers.IntegerField()
    completed_goals = serializers.IntegerField()
    overdue_goals = serializers.IntegerField()
    by_sphere = serializers.ListField(child=serializers.DictField())
    recent_activity = serializers.ListField(child=serializers.DictField())


class AssignmentSerializer(serializers.ModelSerializer):
    mentor_id = serializers.UUIDField(read_only=True)
    mentee_id = serializers.UUIDField(read_only=True)
    mentor_name = serializers.CharField(source="mentor.display_name", read_only=True)
    mentee_name = serializers.CharField(source="mentee.display_name", read_only=True)

    class Meta:
        model = MentorAssignment
        fields = ("id", "mentor_id", "mentor_name", "mentee_id", "mentee_name", "status", "created_at", "revoked_at")
        read_only_fields = fields


class AssignmentCreateSerializer(serializers.Serializer):
    mentor_id = serializers.UUIDField()
    mentee_id = serializers.UUIDField()

    def validate(self, attrs):
        mentor = User.objects.filter(pk=attrs["mentor_id"], role=User.Role.MENTOR, account_status=User.AccountStatus.APPROVED, is_active=True).first()
        mentee = User.objects.filter(pk=attrs["mentee_id"], role=User.Role.MENTEE, account_status=User.AccountStatus.APPROVED, is_active=True).first()
        if mentor is None or mentee is None:
            raise serializers.ValidationError("Select an approved, active mentor and mentee account.")
        attrs["mentor"] = mentor
        attrs["mentee"] = mentee
        return attrs


class MentorFeedbackInputSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=5000, trim_whitespace=True, allow_blank=False)


class MilestoneSignoffInputSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=MilestoneSignoff.Decision.choices)
    note = serializers.CharField(max_length=3000, trim_whitespace=True, allow_blank=True, required=False)
