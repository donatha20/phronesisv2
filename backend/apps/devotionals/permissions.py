from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import IsApprovedActiveUser


class IsContentAuthorRole(IsApprovedActiveUser):
    """Curators, mentors (elders and pastors, FR-2.3) and administrators may author devotionals."""

    message = "Devotional authoring is limited to curators, mentors and administrators."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in {
            User.Role.CURATOR,
            User.Role.MENTOR,
            User.Role.ADMINISTRATOR,
        }


class IsDevotionalAuthorOrAdministrator(BasePermission):
    message = "You can manage only devotionals you authored."

    def has_object_permission(self, request, view, obj):
        return request.user.role == User.Role.ADMINISTRATOR or obj.author_id == request.user.id
