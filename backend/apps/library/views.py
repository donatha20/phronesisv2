from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import GovernanceAuditEvent, User
from apps.accounts.permissions import IsApprovedActiveUser, IsPlatformAdministrator
from apps.integrations import drive

from .models import Cohort, CohortMembership, Resource, ResourceFlag, SavedResource
from .serializers import CohortSerializer, FlagSerializer, ResourceInputSerializer, ResourceSerializer
from .services import AUTHOR_ROLES, can_enrol, manageable_cohorts, publishable_cohorts, visible_resources


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class LibraryPagination(PageNumberPagination):
    page_size = 24
    page_size_query_param = "page_size"
    max_page_size = 60


def require_author(user):
    if not (user.is_authenticated and user.account_status == User.AccountStatus.APPROVED and user.role in AUTHOR_ROLES):
        raise PermissionDenied("Only curators, mentors and administrators can publish to the Library.")


def apply_input(resource, data, user):
    """Fill a resource from validated input, resolving the cohort and any Drive file against the author's own access."""
    resource.title, resource.description, resource.category = data["title"], data["description"], data["category"]
    resource.life_sphere, resource.tier = data["life_sphere"], data["tier"]
    resource.cohort = get_object_or_404(publishable_cohorts(user), pk=data["cohort_id"]) if data["tier"] == Resource.Tier.COHORT else None
    resource.source = data["source"]
    if data["source"] == Resource.Source.LINK:
        resource.url, resource.drive_file_id, resource.file_type, resource.file_size = data["url"], "", "", None
        return
    if not resource._state.adding and resource.drive_file_id == data["drive_file_id"] and not data.get("share_with_link"):
        # Same file as before: keep its stored details rather than reading it with this editor's Drive access.
        return
    meta = drive.file_metadata(user, data["drive_file_id"])
    if data.get("share_with_link"):
        drive.share_with_link(user, data["drive_file_id"])
    resource.drive_file_id = data["drive_file_id"]
    resource.url = meta.get("webViewLink") or f"https://drive.google.com/file/d/{data['drive_file_id']}/view"
    resource.file_type = str(meta.get("mimeType", ""))[:120]
    resource.file_size = int(meta["size"]) if meta.get("size") else None


class ResourceListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    """FR-7.1: everyone sees Open Public; members see tiers they qualify for. Filters: q, category, sphere, saved."""

    permission_classes = [AllowAny]
    serializer_class = ResourceSerializer
    pagination_class = LibraryPagination

    def get_queryset(self):
        queryset = visible_resources(self.request.user)
        params = self.request.query_params
        if params.get("q"):
            queryset = queryset.filter(Q(title__icontains=params["q"]) | Q(description__icontains=params["q"]))
        if params.get("category") in Resource.Category.values:
            queryset = queryset.filter(category=params["category"])
        if params.get("sphere"):
            queryset = queryset.filter(life_sphere=params["sphere"])
        if params.get("tier") in Resource.Tier.values:
            queryset = queryset.filter(tier=params["tier"])
        if params.get("saved") == "1" and self.request.user.is_authenticated:
            queryset = queryset.filter(saves__user=self.request.user)
        if params.get("mine") == "1" and self.request.user.is_authenticated:
            queryset = queryset.filter(author=self.request.user)
        return queryset

    def create(self, request, *args, **kwargs):
        require_author(request.user)
        serializer = ResourceInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        resource = Resource(author=request.user)
        try:
            apply_input(resource, serializer.validated_data, request.user)
        except drive.DriveError as error:
            from apps.integrations.drive_views import drive_error

            return drive_error(error)
        resource.full_clean()
        resource.save()
        GovernanceAuditEvent.objects.create(actor=request.user, action="library_resource_published", target_type="resource", target_id=resource.pk, metadata={"tier": resource.tier, "source": resource.source})
        return Response(ResourceSerializer(resource, context={"request": request}).data, status=status.HTTP_201_CREATED)


class ResourceDetailView(NoStoreResponseMixin, APIView):
    permission_classes = [AllowAny]

    def get(self, request, resource_id):
        return Response(ResourceSerializer(get_object_or_404(visible_resources(request.user), pk=resource_id), context={"request": request}).data)

    def editable(self, request, resource_id):
        resource = get_object_or_404(visible_resources(request.user), pk=resource_id)
        if not (request.user.is_authenticated and (request.user.role == User.Role.ADMINISTRATOR or resource.author_id == request.user.id)):
            raise PermissionDenied("You can change only resources you published.")
        return resource

    def patch(self, request, resource_id):
        resource = self.editable(request, resource_id)
        current = {"title": resource.title, "description": resource.description, "category": resource.category, "life_sphere": resource.life_sphere,
                   "tier": resource.tier, "cohort_id": resource.cohort_id, "source": resource.source, "url": resource.url, "drive_file_id": resource.drive_file_id}
        serializer = ResourceInputSerializer(data={**current, **request.data})
        serializer.is_valid(raise_exception=True)
        try:
            apply_input(resource, serializer.validated_data, request.user)
        except drive.DriveError as error:
            from apps.integrations.drive_views import drive_error

            return drive_error(error)
        resource.full_clean()
        resource.save()
        return Response(ResourceSerializer(resource, context={"request": request}).data)

    def delete(self, request, resource_id):
        resource = self.editable(request, resource_id)
        resource.status = Resource.Status.REMOVED
        resource.save(update_fields=["status", "updated_at"])
        GovernanceAuditEvent.objects.create(actor=request.user, action="library_resource_removed", target_type="resource", target_id=resource.pk, metadata={"by": "author" if resource.author_id == request.user.id else "administrator"})
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResourceSaveView(NoStoreResponseMixin, APIView):
    """UC-ME06: private bookmarks."""

    permission_classes = [IsApprovedActiveUser]

    def put(self, request, resource_id):
        resource = get_object_or_404(visible_resources(request.user), pk=resource_id)
        SavedResource.objects.get_or_create(user=request.user, resource=resource)
        return Response({"is_saved": True})

    def delete(self, request, resource_id):
        SavedResource.objects.filter(user=request.user, resource_id=resource_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResourceFlagView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def post(self, request, resource_id):
        resource = get_object_or_404(visible_resources(request.user), pk=resource_id)
        reason = str(request.data.get("reason", "")).strip()[:500]
        if not reason:
            raise ValidationError({"reason": "Tell the administrators briefly what is wrong."})
        try:
            with transaction.atomic():
                ResourceFlag.objects.create(resource=resource, reporter=request.user, reason=reason)
        except IntegrityError:
            return Response({"detail": "You have already reported this resource."}, status=status.HTTP_409_CONFLICT)
        return Response({"detail": "Thank you. An administrator will review it."}, status=status.HTTP_201_CREATED)


class AdminFlagListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsPlatformAdministrator]
    serializer_class = FlagSerializer
    pagination_class = LibraryPagination

    def get_queryset(self):
        outcome = self.request.query_params.get("outcome", ResourceFlag.Outcome.OPEN)
        return ResourceFlag.objects.filter(outcome=outcome).select_related("resource__author", "resource__cohort", "reporter")


class AdminFlagResolveView(NoStoreResponseMixin, APIView):
    """UC-AD03: keep the resource or remove it; every open flag on it is resolved the same way."""

    permission_classes = [IsPlatformAdministrator]

    @transaction.atomic
    def post(self, request, flag_id):
        flag = get_object_or_404(ResourceFlag.objects.select_for_update().select_related("resource"), pk=flag_id, outcome=ResourceFlag.Outcome.OPEN)
        decision = request.data.get("decision")
        if decision not in ("keep", "remove"):
            raise ValidationError({"decision": "Choose keep or remove."})
        outcome = ResourceFlag.Outcome.KEPT if decision == "keep" else ResourceFlag.Outcome.REMOVED
        if decision == "remove":
            flag.resource.status = Resource.Status.REMOVED
            flag.resource.save(update_fields=["status", "updated_at"])
        ResourceFlag.objects.filter(resource=flag.resource, outcome=ResourceFlag.Outcome.OPEN).update(outcome=outcome, resolved_by=request.user, resolved_at=timezone.now())
        GovernanceAuditEvent.objects.create(actor=request.user, action=f"library_flag_{outcome}", target_type="resource", target_id=flag.resource_id)
        return Response({"outcome": outcome})


class CohortListCreateView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        if request.user.role not in (User.Role.MENTOR, User.Role.ADMINISTRATOR):
            cohorts = Cohort.objects.filter(memberships__user=request.user)
        else:
            cohorts = manageable_cohorts(request.user)
        return Response(CohortSerializer(cohorts.select_related("leader").prefetch_related("memberships__user"), many=True).data)

    def post(self, request):
        if request.user.role not in (User.Role.MENTOR, User.Role.ADMINISTRATOR):
            raise PermissionDenied("Only mentors and administrators can create cohorts.")
        name = str(request.data.get("name", "")).strip()[:120]
        if not name:
            raise ValidationError({"name": "Give the cohort a name."})
        cohort = Cohort.objects.create(name=name, description=str(request.data.get("description", "")).strip()[:2000], leader=request.user)
        GovernanceAuditEvent.objects.create(actor=request.user, action="cohort_created", target_type="cohort", target_id=cohort.pk)
        return Response(CohortSerializer(cohort).data, status=status.HTTP_201_CREATED)


class CohortMemberView(NoStoreResponseMixin, APIView):
    """Enrol or remove a member. Mentors may enrol only their assigned mentees into cohorts they lead."""

    permission_classes = [IsApprovedActiveUser]

    def cohort(self, request, cohort_id):
        if request.user.role not in (User.Role.MENTOR, User.Role.ADMINISTRATOR):
            raise PermissionDenied("Only mentors and administrators manage cohorts.")
        return get_object_or_404(manageable_cohorts(request.user), pk=cohort_id)

    def post(self, request, cohort_id):
        cohort = self.cohort(request, cohort_id)
        member = User.objects.filter(pk=request.data.get("user_id")).first()
        if member is None or not can_enrol(request.user, member):
            raise ValidationError({"user_id": "Choose an approved member you are allowed to enrol."})
        CohortMembership.objects.get_or_create(cohort=cohort, user=member, defaults={"added_by": request.user})
        GovernanceAuditEvent.objects.create(actor=request.user, action="cohort_member_added", target_type="cohort", target_id=cohort.pk, metadata={"user_id": str(member.pk)})
        return Response(CohortSerializer(cohort).data, status=status.HTTP_201_CREATED)

    def delete(self, request, cohort_id):
        cohort = self.cohort(request, cohort_id)
        user_id = request.query_params.get("user_id")
        if CohortMembership.objects.filter(cohort=cohort, user_id=user_id).delete()[0]:
            GovernanceAuditEvent.objects.create(actor=request.user, action="cohort_member_removed", target_type="cohort", target_id=cohort.pk, metadata={"user_id": str(user_id)})
        return Response(CohortSerializer(cohort).data)
