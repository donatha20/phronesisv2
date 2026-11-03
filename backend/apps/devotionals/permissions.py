from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import IsApprovedActiveUser


class IsCuratorOrAdministrator(IsApprovedActiveUser):
    message = "Devotional content management is limited to authorised curators."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in {
            User.Role.CURATOR,
            User.Role.ADMINISTRATOR,
        }


class IsDevotionalAuthorOrAdministrator(BasePermission):
    message = "You can manage only devotionals you authored."

    def has_object_permission(self, request, view, obj):
        return request.user.role == User.Role.ADMINISTRATOR or obj.author_id == request.user.id
