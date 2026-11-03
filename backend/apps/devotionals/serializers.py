from rest_framework import serializers

from .models import Completion, Devotional, Reflection


class PublicDevotionalSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.display_name", read_only=True, allow_blank=True)
    is_completed = serializers.BooleanField(source="user_completed", read_only=True)
    is_saved = serializers.BooleanField(source="user_saved", read_only=True)

    class Meta:
        model = Devotional
        fields = (
            "id", "title", "publication_date", "scripture_reference", "scripture_text",
            "theme", "life_sphere", "estimated_reading_minutes", "memory_verse", "memory_verse_reference",
            "body", "reflection_questions", "practical_application", "elder_commentary",
            "author_name", "is_completed", "is_saved", "created_at", "updated_at",
        )
        read_only_fields = fields


class ManageDevotionalSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.display_name", read_only=True, allow_blank=True)
    theme = serializers.CharField(max_length=120, trim_whitespace=True, required=True)
    life_sphere = serializers.ChoiceField(choices=Devotional.LifeSphere.choices, required=True)
    estimated_reading_minutes = serializers.IntegerField(min_value=1, max_value=60, required=True)
    practical_application = serializers.CharField(max_length=10000, trim_whitespace=True, required=True, allow_blank=False)

    class Meta:
        model = Devotional
        fields = (
            "id", "title", "publication_date", "scripture_reference", "scripture_text", "theme", "life_sphere",
            "estimated_reading_minutes", "memory_verse", "memory_verse_reference", "body", "reflection_questions",
            "practical_application", "elder_commentary", "author_name", "status", "submitted_at", "reviewed_at", "reviewed_by",
            "review_note", "published_at", "archived_at", "created_at", "updated_at",
        )
        read_only_fields = ("id", "author_name", "status", "submitted_at", "reviewed_at", "reviewed_by", "published_at", "archived_at", "created_at", "updated_at")

    reflection_questions = serializers.ListField(
        child=serializers.CharField(max_length=500, trim_whitespace=True), required=False, max_length=10,
    )
    review_note = serializers.CharField(max_length=1000, required=False, allow_blank=True, read_only=True)

    def validate_title(self, value):
        return value.strip()

    def validate_scripture_reference(self, value):
        return value.strip()

    def validate_memory_verse_reference(self, value):
        return value.strip()

    def validate_theme(self, value):
        return value.strip()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        minutes = attrs.get("estimated_reading_minutes", getattr(self.instance, "estimated_reading_minutes", None))
        if minutes is not None and not 1 <= minutes <= 60:
            raise serializers.ValidationError({"estimated_reading_minutes": "Use a value from 1 to 60 minutes."})
        memory_verse = attrs.get("memory_verse", getattr(self.instance, "memory_verse", ""))
        memory_reference = attrs.get("memory_verse_reference", getattr(self.instance, "memory_verse_reference", ""))
        if bool((memory_verse or "").strip()) != bool((memory_reference or "").strip()):
            raise serializers.ValidationError({"memory_verse": "Provide both a memory verse and its reference, or leave both empty."})
        return attrs


class DevotionalSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Devotional
        fields = ("id", "title", "publication_date", "scripture_reference")
        read_only_fields = fields


class ReflectionInputSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=20000, trim_whitespace=True, allow_blank=False)


class ReflectionSerializer(serializers.ModelSerializer):
    devotional_id = serializers.UUIDField(read_only=True)
    devotional_title = serializers.CharField(source="devotional.title", read_only=True)
    publication_date = serializers.DateField(source="devotional.publication_date", read_only=True)

    class Meta:
        model = Reflection
        fields = ("id", "devotional_id", "devotional_title", "publication_date", "text", "created_at", "updated_at")
        read_only_fields = fields


class CompletionSerializer(serializers.ModelSerializer):
    devotional = DevotionalSummarySerializer(read_only=True)

    class Meta:
        model = Completion
        fields = ("id", "devotional", "completed_at")
        read_only_fields = fields
