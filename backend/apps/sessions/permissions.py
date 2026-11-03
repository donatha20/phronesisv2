from rest_framework.permissions import BasePermission

from apps.accounts.permissions import IsApprovedActiveUser
from apps.accounts.models import User


class IsApprovedSessionParticipant(IsApprovedActiveUser):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in {User.Role.MENTEE, User.Role.MENTOR}
