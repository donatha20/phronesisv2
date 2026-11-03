from rest_framework.permissions import BasePermission

from .models import User


class IsApprovedActiveUser(BasePermission):
    message = "This account is awaiting approval or does not have access."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.account_status == User.AccountStatus.APPROVED
        )


class IsPlatformAdministrator(IsApprovedActiveUser):
    message = "Administrator access is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.ADMINISTRATOR
