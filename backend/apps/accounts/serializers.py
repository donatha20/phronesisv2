from rest_framework import serializers

from .models import User


class SessionUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "display_name", "role", "account_status")
        read_only_fields = fields


class ProfileSerializer(serializers.ModelSerializer):
    google_linked = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "email", "display_name", "picture_url", "role", "account_status", "date_joined", "last_login", "google_linked", "has_password")
        read_only_fields = ("id", "email", "picture_url", "role", "account_status", "date_joined", "last_login")

    def get_google_linked(self, user):
        return bool(user.google_sub)

    def get_has_password(self, user):
        return user.has_usable_password()

    def validate_display_name(self, value):
        return value.strip()


class AdminAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "display_name", "role", "account_status", "date_joined")
        read_only_fields = fields


class AccountDecisionSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=User.Role.choices)
    account_status = serializers.ChoiceField(choices=(
        (User.AccountStatus.APPROVED, "Approved"),
        (User.AccountStatus.REJECTED, "Rejected"),
        (User.AccountStatus.DISABLED, "Disabled"),
    ))
