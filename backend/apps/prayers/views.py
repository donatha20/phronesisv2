from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsApprovedActiveUser
from apps.growth.models import MentorAssignment
from apps.notifications.models import Notification
from apps.notifications.services import create_notification, invalidate_notifications

from .models import PrayerAuditEvent, PrayerEncouragement, PrayerRequest, PrayerSupport
from .permissions import IsCommunityPrayerMember, IsMentor
from .serializers import (
    EncouragementInputSerializer,
    EncouragementSerializer,
    AnswerPrayerSerializer,
    AssignedMentorPrayerSerializer,
    CommunityPrayerSerializer,
    PrayerOwnerSerializer,
    PrayerSupportSerializer,
    PrayerWriteSerializer,
)
from .services import apply_filters, assigned_mentee_ids, visible_prayers_for


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class PrayerPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 50


def audit(prayer, actor, action):
    return PrayerAuditEvent.objects.create(prayer=prayer, actor=actor, action=action)


def community_prayers(request):
    support = PrayerSupport.objects.filter(prayer_id=OuterRef("pk"))
    own_support = support.filter(user=request.user)
    return PrayerRequest.objects.filter(
        visibility=PrayerRequest.Visibility.COMMUNITY,
        status__in=(PrayerRequest.Status.ACTIVE, PrayerRequest.Status.ANSWERED),
    ).annotate(support_count=Count("community_support", distinct=True), has_prayed=Exists(own_support))


def serializer_for_visible_prayer(user, prayer):
    if prayer.owner_id == user.id:
        return PrayerOwnerSerializer
    if prayer.visibility == PrayerRequest.Visibility.MENTOR_ONLY:
        return AssignedMentorPrayerSerializer
    return CommunityPrayerSerializer


class PrayerListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsApprovedActiveUser]
    pagination_class = PrayerPagination

    def get_queryset(self):
        return apply_filters(
            PrayerRequest.objects.filter(owner=self.request.user).select_related("owner").annotate(support_count=Count("community_support", distinct=True)),
            self.request,
            allow_visibility=True,
        )

    def get_serializer_class(self):
        return PrayerWriteSerializer if self.request.method == "POST" else PrayerOwnerSerializer

    @transaction.atomic
    def perform_create(self, serializer):
        prayer = serializer.save(owner=self.request.user)
        created_event = audit(prayer, self.request.user, PrayerAuditEvent.Action.CREATED)
        if prayer.visibility == PrayerRequest.Visibility.COMMUNITY:
            audit(prayer, self.request.user, PrayerAuditEvent.Action.SHARED)
        elif prayer.visibility == PrayerRequest.Visibility.MENTOR_ONLY:
            assignment = MentorAssignment.objects.filter(
                mentee=self.request.user,
                status=MentorAssignment.Status.ACTIVE,
                mentor__role="mentor",
                mentor__account_status="approved",
                mentor__is_active=True,
            ).select_related("mentor").first()
            if assignment:
                create_notification(
                    recipient=assignment.mentor,
                    kind=Notification.Kind.PRAYER_MENTOR_SHARED,
                    target_id=prayer.pk,
                    event_key=f"prayer-event:{created_event.pk}",
                    actor=self.request.user,
                )


class PrayerDetailView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def get_object(self, request, prayer_id, *, owner_only=False):
        queryset = PrayerRequest.objects.select_related("owner")
        if owner_only:
            queryset = queryset.filter(owner=request.user)
        else:
            queryset = visible_prayers_for(request.user)
        return get_object_or_404(queryset, pk=prayer_id)

    def get(self, request, prayer_id):
        prayer = self.get_object(request, prayer_id)
        serializer_class = serializer_for_visible_prayer(request.user, prayer)
        if serializer_class is CommunityPrayerSerializer:
            row = community_prayers(request).filter(pk=prayer.pk).first()
            return Response(serializer_class(row).data)
        return Response(serializer_class(prayer, context={"request": request}).data)

    @transaction.atomic
    def patch(self, request, prayer_id):
        prayer = self.get_object(request, prayer_id, owner_only=True)
        if prayer.status == PrayerRequest.Status.ARCHIVED:
            return Response({"detail": "Archived prayer requests cannot be edited."}, status=status.HTTP_409_CONFLICT)
        old_visibility = prayer.visibility
        serializer = PrayerWriteSerializer(prayer, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        prayer = serializer.save()
        audit(prayer, request.user, PrayerAuditEvent.Action.UPDATED)
        if old_visibility != prayer.visibility:
            if old_visibility == PrayerRequest.Visibility.COMMUNITY:
                PrayerSupport.objects.filter(prayer=prayer).delete()
                audit(prayer, request.user, PrayerAuditEvent.Action.UNSHARED)
            if old_visibility == PrayerRequest.Visibility.MENTOR_ONLY and prayer.visibility != PrayerRequest.Visibility.MENTOR_ONLY:
                invalidate_notifications(
                    Notification.objects.filter(
                        target_type=Notification.TargetType.PRAYER,
                        target_id=prayer.pk,
                        kind=Notification.Kind.PRAYER_MENTOR_SHARED,
                    ).exclude(recipient_id=prayer.owner_id),
                    actor=request.user,
                )
            if prayer.visibility == PrayerRequest.Visibility.COMMUNITY:
                audit(prayer, request.user, PrayerAuditEvent.Action.SHARED)
        return Response(PrayerOwnerSerializer(prayer).data)


class AnswerPrayerView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    @transaction.atomic
    def post(self, request, prayer_id):
        prayer = get_object_or_404(PrayerRequest.objects.select_for_update(), pk=prayer_id, owner=request.user)
        serializer = AnswerPrayerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if prayer.status == PrayerRequest.Status.ARCHIVED:
            return Response({"detail": "An archived prayer request cannot be marked answered."}, status=status.HTTP_409_CONFLICT)
        if prayer.status == PrayerRequest.Status.ACTIVE:
            prayer.status = PrayerRequest.Status.ANSWERED
            prayer.answered_at = timezone.now()
            prayer.testimony = serializer.validated_data["testimony"]
            prayer.save(update_fields=["status", "answered_at", "testimony", "updated_at"])
            audit(prayer, request.user, PrayerAuditEvent.Action.ANSWERED)
        return Response(PrayerOwnerSerializer(prayer).data)


class ArchivePrayerView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    @transaction.atomic
    def post(self, request, prayer_id):
        prayer = get_object_or_404(PrayerRequest.objects.select_for_update(), pk=prayer_id, owner=request.user)
        if prayer.status != PrayerRequest.Status.ARCHIVED:
            prayer.status = PrayerRequest.Status.ARCHIVED
            prayer.save(update_fields=["status", "updated_at"])
            PrayerSupport.objects.filter(prayer=prayer).delete()
            audit(prayer, request.user, PrayerAuditEvent.Action.ARCHIVED)
            if prayer.visibility == PrayerRequest.Visibility.MENTOR_ONLY:
                invalidate_notifications(
                    Notification.objects.filter(
                        target_type=Notification.TargetType.PRAYER,
                        target_id=prayer.pk,
                        kind=Notification.Kind.PRAYER_MENTOR_SHARED,
                    ),
                    actor=request.user,
                )
        return Response(PrayerOwnerSerializer(prayer).data)


def mentor_visible_prayers(mentor):
    """Mentor-only requests from the mentor's currently assigned, approved mentees."""
    return PrayerRequest.objects.filter(
        owner_id__in=assigned_mentee_ids(mentor),
        visibility=PrayerRequest.Visibility.MENTOR_ONLY,
        status__in=(PrayerRequest.Status.ACTIVE, PrayerRequest.Status.ANSWERED),
        owner__account_status="approved",
        owner__is_active=True,
    ).select_related("owner")


class MentorPrayerListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsMentor]
    serializer_class = AssignedMentorPrayerSerializer
    pagination_class = PrayerPagination

    def get_queryset(self):
        return apply_filters(mentor_visible_prayers(self.request.user), self.request, allow_visibility=False)


class MentorPrayerSupportView(NoStoreResponseMixin, APIView):
    """'Praying with you' from the assigned mentor on a mentor-only request (FR-5.3)."""

    permission_classes = [IsMentor]

    @transaction.atomic
    def post(self, request, prayer_id):
        prayer = get_object_or_404(mentor_visible_prayers(request.user).filter(status=PrayerRequest.Status.ACTIVE), pk=prayer_id)
        support, created = PrayerSupport.objects.get_or_create(prayer=prayer, user=request.user)
        if created:
            event = audit(prayer, request.user, PrayerAuditEvent.Action.PRAYED)
            create_notification(recipient=prayer.owner, kind=Notification.Kind.PRAYER_SUPPORT, target_id=prayer.pk,
                                event_key=f"prayer-event:{event.pk}:{support.pk}", actor=request.user)
        return Response(PrayerSupportSerializer({"support_count": PrayerSupport.objects.filter(prayer=prayer).count(), "has_prayed": True}).data)

    @transaction.atomic
    def delete(self, request, prayer_id):
        prayer = get_object_or_404(mentor_visible_prayers(request.user), pk=prayer_id)
        if PrayerSupport.objects.filter(prayer=prayer, user=request.user).delete()[0]:
            audit(prayer, request.user, PrayerAuditEvent.Action.STOPPED_PRAYING)
        return Response(PrayerSupportSerializer({"support_count": PrayerSupport.objects.filter(prayer=prayer).count(), "has_prayed": False}).data)


class MentorEncouragementView(NoStoreResponseMixin, APIView):
    """A confidential encouragement from the assigned mentor (UC-MR04). The note text never enters notifications."""

    permission_classes = [IsMentor]

    @transaction.atomic
    def post(self, request, prayer_id):
        prayer = get_object_or_404(mentor_visible_prayers(request.user), pk=prayer_id)
        serializer = EncouragementInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        note = PrayerEncouragement.objects.create(prayer=prayer, author=request.user, text=serializer.validated_data["text"])
        audit(prayer, request.user, PrayerAuditEvent.Action.ENCOURAGED)
        create_notification(recipient=prayer.owner, kind=Notification.Kind.PRAYER_ENCOURAGEMENT, target_id=prayer.pk,
                            event_key=f"prayer-encouragement:{note.pk}", actor=request.user)
        return Response(EncouragementSerializer(note).data, status=status.HTTP_201_CREATED)


class CommunityPrayerListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsCommunityPrayerMember]
    serializer_class = CommunityPrayerSerializer
    pagination_class = PrayerPagination

    def get_queryset(self):
        return apply_filters(community_prayers(self.request), self.request, allow_visibility=False)


class CommunityPrayerSupportView(NoStoreResponseMixin, APIView):
    permission_classes = [IsCommunityPrayerMember]

    def get_prayer(self, prayer_id, *, allow_answered=False):
        statuses = [PrayerRequest.Status.ACTIVE]
        if allow_answered:
            statuses.append(PrayerRequest.Status.ANSWERED)
        return get_object_or_404(
            PrayerRequest.objects.filter(
                pk=prayer_id,
                visibility=PrayerRequest.Visibility.COMMUNITY,
                status__in=statuses,
            )
        )

    @transaction.atomic
    def post(self, request, prayer_id):
        prayer = self.get_prayer(prayer_id)
        try:
            support, created = PrayerSupport.objects.get_or_create(prayer=prayer, user=request.user)
        except IntegrityError:
            created = False
        if created:
            support_event = audit(prayer, request.user, PrayerAuditEvent.Action.PRAYED)
            if prayer.owner_id != request.user.id:
                create_notification(
                    recipient=prayer.owner,
                    kind=Notification.Kind.PRAYER_SUPPORT,
                    target_id=prayer.pk,
                    event_key=f"prayer-event:{support_event.pk}:{support.pk}",
                    actor=request.user,
                )
        count = PrayerSupport.objects.filter(prayer=prayer).count()
        return Response(PrayerSupportSerializer({"support_count": count, "has_prayed": True}).data)

    @transaction.atomic
    def delete(self, request, prayer_id):
        prayer = self.get_prayer(prayer_id, allow_answered=True)
        _, deleted = PrayerSupport.objects.filter(prayer=prayer, user=request.user).delete()
        if deleted:
            audit(prayer, request.user, PrayerAuditEvent.Action.STOPPED_PRAYING)
        count = PrayerSupport.objects.filter(prayer=prayer).count()
        return Response(PrayerSupportSerializer({"support_count": count, "has_prayed": False}).data)
