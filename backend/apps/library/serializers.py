from rest_framework import serializers

from apps.growth.models import LifeSphere

from .models import Cohort, Resource, ResourceFlag


class ResourceSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.display_name", read_only=True)
    cohort_name = serializers.CharField(source="cohort.name", read_only=True, default=None)
    tier_label = serializers.CharField(source="get_tier_display", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    is_saved = serializers.SerializerMethodField()
    can_manage = serializers.SerializerMethodField()

    class Meta:
        model = Resource
        fields = ("id", "title", "description", "category", "category_label", "life_sphere", "tier", "tier_label", "cohort_id", "cohort_name",
                  "source", "url", "file_type", "file_size", "author_name", "is_saved", "can_manage", "created_at", "updated_at")

    def get_is_saved(self, resource):
        return bool(getattr(resource, "user_saved", False))

    def get_can_manage(self, resource):
        user = self.context["request"].user
        return bool(user.is_authenticated and (user.role == "administrator" or resource.author_id == user.id))


class ResourceInputSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200, trim_whitespace=True)
    description = serializers.CharField(max_length=3000, allow_blank=True, required=False, default="", trim_whitespace=True)
    category = serializers.ChoiceField(choices=Resource.Category.choices)
    life_sphere = serializers.ChoiceField(choices=LifeSphere.choices, allow_blank=True, required=False, default="")
    tier = serializers.ChoiceField(choices=Resource.Tier.choices)
    cohort_id = serializers.UUIDField(required=False, allow_null=True)
    source = serializers.ChoiceField(choices=Resource.Source.choices)
    url = serializers.URLField(max_length=2000, required=False, allow_blank=True)
    drive_file_id = serializers.CharField(max_length=255, required=False, allow_blank=True)
    share_with_link = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        if attrs["source"] == Resource.Source.LINK and not attrs.get("url", "").lower().startswith(("https://", "http://")):
            raise serializers.ValidationError({"url": "Enter a web address starting with https://."})
        if attrs["source"] == Resource.Source.DRIVE and not attrs.get("drive_file_id"):
            raise serializers.ValidationError({"drive_file_id": "Choose a Google Drive file."})
        if attrs["tier"] == Resource.Tier.COHORT and not attrs.get("cohort_id"):
            raise serializers.ValidationError({"cohort_id": "Choose the cohort for an Enrolled Cohort resource."})
        return attrs


class CohortSerializer(serializers.ModelSerializer):
    leader_name = serializers.CharField(source="leader.display_name", read_only=True)
    members = serializers.SerializerMethodField()

    class Meta:
        model = Cohort
        fields = ("id", "name", "description", "leader_name", "members", "created_at")

    def get_members(self, cohort):
        return [{"id": str(item.user_id), "display_name": item.user.display_name} for item in cohort.memberships.select_related("user")]


class FlagSerializer(serializers.ModelSerializer):
    resource = ResourceSerializer(read_only=True)
    reporter_name = serializers.CharField(source="reporter.display_name", read_only=True)

    class Meta:
        model = ResourceFlag
        fields = ("id", "resource", "reporter_name", "reason", "outcome", "created_at", "resolved_at")
