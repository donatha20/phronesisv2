from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import IsApprovedActiveUser


class IsMentee(IsApprovedActiveUser):
    message = "An approved mentee account is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.MENTEE


class IsMentor(IsApprovedActiveUser):
    message = "An approved mentor account is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.MENTOR


class IsGrowthAdministrator(IsApprovedActiveUser):
    message = "Administrator access is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.ADMINISTRATOR
