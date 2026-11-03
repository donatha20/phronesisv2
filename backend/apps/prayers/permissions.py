from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import IsApprovedActiveUser


class IsCommunityPrayerMember(IsApprovedActiveUser):
    message = "Community intercession is available to approved mentee and mentor accounts."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in {
            User.Role.MENTEE,
            User.Role.MENTOR,
        }


class IsMentor(IsApprovedActiveUser):
    message = "An approved mentor account is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.MENTOR
