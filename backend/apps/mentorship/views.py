from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsApprovedActiveUser, IsPlatformAdministrator
from apps.growth.models import LifeSphere
from apps.growth.permissions import IsMentee, IsMentor

from .models import AvailabilitySlot, MentorProfile, MentorshipRequest
from .serializers import (
    AvailabilitySlotSerializer, DirectoryProfileSerializer, MentorshipRequestSerializer, OwnProfileSerializer,
    ProfileInputSerializer, RequestCreateSerializer, VerificationSerializer, admin_mentor_row,
)
from .services import (
    accept_request, active_assignment_for, create_request, decline_request, directory_profiles, expire_stale_requests, set_verification,
    withdraw_request,
)


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class MentorshipPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 50


class MentorDirectoryView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsApprovedActiveUser]
    serializer_class = DirectoryProfileSerializer
    pagination_class = MentorshipPagination

    def get_queryset(self):
        queryset = directory_profiles()
        sphere = self.request.query_params.get("sphere")
        if sphere:
            if sphere not in {value for value, _ in LifeSphere.choices}:
                raise ValidationError({"sphere": "Choose one of the five life spheres."})
            # JSON containment lookups are not portable to the SQLite test database, so filter in Python.
            ids = [profile.pk for profile in queryset if sphere in profile.focus_spheres]
            queryset = queryset.filter(pk__in=ids)
        return queryset


class OwnMentorProfileView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentor]

    def get(self, request):
        profile = MentorProfile.objects.filter(mentor=request.user).prefetch_related("availability").first()
        if profile is None:
            return Response({"id": None, "mentor_id": str(request.user.pk), "display_name": request.user.display_name, "bio": "", "focus_spheres": [], "focus_sphere_labels": [], "years_in_ministry": None, "availability": [], "accepting_requests": True, "is_verified": False, "verified_at": None})
        return Response(OwnProfileSerializer(profile).data)

    @transaction.atomic
    def put(self, request):
        serializer = ProfileInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        profile, _ = MentorProfile.objects.select_for_update().get_or_create(mentor=request.user)
        profile.bio = data["bio"]
        profile.focus_spheres = data["focus_spheres"]
        profile.years_in_ministry = data.get("years_in_ministry")
        profile.accepting_requests = data["accepting_requests"]
        profile.full_clean()
        profile.save()
        profile.availability.all().delete()
        AvailabilitySlot.objects.bulk_create([AvailabilitySlot(profile=profile, **slot) for slot in data["availability"]])
        return Response(OwnProfileSerializer(MentorProfile.objects.prefetch_related("availability").get(pk=profile.pk)).data)


class MenteeMentorAvailabilityView(NoStoreResponseMixin, APIView):
    """The assigned mentor's weekly availability, shown even if they have stopped taking new requests."""

    permission_classes = [IsMentee]

    def get(self, request):
        assignment = active_assignment_for(request.user)
        if not assignment:
            return JsonResponse(None, safe=False)
        profile = MentorProfile.objects.filter(mentor=assignment.mentor).prefetch_related("availability").first()
        return Response({
            "mentor_id": str(assignment.mentor_id),
            "display_name": assignment.mentor.display_name,
            "availability": AvailabilitySlotSerializer(profile.availability.all(), many=True).data if profile else [],
        })


class MentorshipRequestListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsApprovedActiveUser]
    serializer_class = MentorshipRequestSerializer
    pagination_class = MentorshipPagination

    def get_queryset(self):
        user = self.request.user
        if user.role == User.Role.MENTEE:
            queryset = MentorshipRequest.objects.filter(mentee=user)
        elif user.role == User.Role.MENTOR:
            queryset = MentorshipRequest.objects.filter(mentor=user)
        else:
            raise PermissionDenied("Only mentees and mentors have mentorship requests.")
        status_value = self.request.query_params.get("status")
        if status_value:
            if status_value not in MentorshipRequest.Status.values:
                raise ValidationError({"status": "Choose a valid request status."})
            queryset = queryset.filter(status=status_value)
        return queryset.select_related("mentee", "mentor")

    def list(self, request, *args, **kwargs):
        expire_stale_requests()
        return super().list(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        if not IsMentee().has_permission(request, self):
            raise PermissionDenied("Only mentees can request a mentor.")
        serializer = RequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = directory_profiles().filter(mentor_id=serializer.validated_data["mentor_id"]).first()
        if profile is None:
            raise ValidationError({"mentor_id": "This mentor is not available for new requests."})
        created = create_request(mentee=request.user, profile=profile, message=serializer.validated_data["message"])
        return Response(MentorshipRequestSerializer(created).data, status=status.HTTP_201_CREATED)


class MentorRequestDecisionView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentor]
    decision = None

    @transaction.atomic
    def post(self, request, request_id):
        item = get_object_or_404(MentorshipRequest.objects.select_for_update().select_related("mentee", "mentor"), pk=request_id, mentor=request.user)
        (accept_request if self.decision == "accept" else decline_request)(item, mentor=request.user)
        return Response(MentorshipRequestSerializer(item).data)


class MenteeRequestWithdrawView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentee]

    @transaction.atomic
    def post(self, request, request_id):
        item = get_object_or_404(MentorshipRequest.objects.select_for_update().select_related("mentee", "mentor"), pk=request_id, mentee=request.user)
        withdraw_request(item, mentee=request.user)
        return Response(MentorshipRequestSerializer(item).data)


def approved_mentors():
    return User.objects.filter(role=User.Role.MENTOR, account_status=User.AccountStatus.APPROVED, is_active=True)


class AdminMentorProfileListView(NoStoreResponseMixin, generics.ListAPIView):
    """Every approved mentor account, so mentors who have not written a profile can still be verified."""

    permission_classes = [IsPlatformAdministrator]
    pagination_class = MentorshipPagination

    def get_queryset(self):
        queryset = approved_mentors().select_related("mentor_profile").prefetch_related("mentor_profile__availability").order_by("display_name", "id")
        verified = self.request.query_params.get("verified")
        if verified == "true":
            queryset = queryset.filter(mentor_profile__is_verified=True)
        elif verified == "false":
            queryset = queryset.filter(Q(mentor_profile__isnull=True) | Q(mentor_profile__is_verified=False))
        return queryset

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        return self.get_paginated_response([admin_mentor_row(mentor) for mentor in page])


class AdminMentorProfileVerifyView(NoStoreResponseMixin, APIView):
    permission_classes = [IsPlatformAdministrator]

    @transaction.atomic
    def post(self, request, mentor_id):
        mentor = get_object_or_404(approved_mentors(), pk=mentor_id)
        serializer = VerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile, _ = MentorProfile.objects.select_for_update().get_or_create(mentor=mentor)
        set_verification(profile, actor=request.user, verified=serializer.validated_data["verified"])
        mentor.mentor_profile = MentorProfile.objects.prefetch_related("availability").get(pk=profile.pk)
        return Response(admin_mentor_row(mentor))
