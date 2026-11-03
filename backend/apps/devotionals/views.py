from datetime import date

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Subquery
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsApprovedActiveUser

from .models import Completion, Devotional, DevotionalStatusEvent, Reflection, SavedDevotional
from .permissions import IsContentAuthorRole, IsDevotionalAuthorOrAdministrator
from .serializers import (
    CompletionSerializer,
    ManageDevotionalSerializer,
    PublicDevotionalSerializer,
    ReflectionInputSerializer,
    ReflectionSerializer,
)
from .services import application_local_date, reading_statistics


class DevotionalPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 50


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


def published_devotionals_for(request):
    completed = Completion.objects.filter(user=request.user, devotional_id=OuterRef("pk"))
    saved = SavedDevotional.objects.filter(user=request.user, devotional_id=OuterRef("pk"))
    queryset = Devotional.objects.filter(
        status=Devotional.Status.PUBLISHED,
        publication_date__lte=application_local_date(),
    ).annotate(user_completed=Exists(completed), user_saved=Exists(saved)).select_related("author")
    sphere = request.query_params.get("life_sphere")
    theme = request.query_params.get("theme")
    if sphere:
        queryset = queryset.filter(life_sphere=sphere)
    if theme:
        queryset = queryset.filter(theme__iexact=theme.strip())
    return queryset


def selected_date(request):
    raw_date = request.query_params.get("date")
    if not raw_date:
        return application_local_date()
    try:
        parsed = date.fromisoformat(raw_date)
    except (TypeError, ValueError):
        raise ValidationError({"date": "Use a valid date in YYYY-MM-DD format."}) from None
    if parsed.isoformat() != raw_date:
        raise ValidationError({"date": "Use a valid date in YYYY-MM-DD format."})
    return parsed


class PublishedDevotionalListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsApprovedActiveUser]
    serializer_class = PublicDevotionalSerializer
    pagination_class = DevotionalPagination

    def get_queryset(self):
        return published_devotionals_for(self.request)


class PreviousDevotionalListView(PublishedDevotionalListView):
    def get_queryset(self):
        return super().get_queryset().filter(publication_date__lt=application_local_date())


class DailyDevotionalView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        day = selected_date(request)
        devotional = get_object_or_404(published_devotionals_for(request), publication_date=day)
        return Response(PublicDevotionalSerializer(devotional).data)


class PublishedDevotionalDetailView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def get(self, request, devotional_id):
        devotional = get_object_or_404(published_devotionals_for(request), pk=devotional_id)
        return Response(PublicDevotionalSerializer(devotional).data)


def content_queryset_for(user):
    queryset = Devotional.objects.select_related("author")
    if user.role != "administrator":
        queryset = queryset.filter(author=user)
    return queryset


class DevotionalManageListView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsContentAuthorRole]
    serializer_class = ManageDevotionalSerializer
    pagination_class = DevotionalPagination

    def get_queryset(self):
        queryset = content_queryset_for(self.request.user)
        requested_status = self.request.query_params.get("status")
        if requested_status in Devotional.Status.values:
            queryset = queryset.filter(status=requested_status)
        return queryset

    def perform_create(self, serializer):
        serializer.save(author=self.request.user, status=Devotional.Status.DRAFT)


class DevotionalManageDetailView(NoStoreResponseMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsContentAuthorRole, IsDevotionalAuthorOrAdministrator]
    serializer_class = ManageDevotionalSerializer

    def get_queryset(self):
        return content_queryset_for(self.request.user)

    def get_object(self):
        obj = get_object_or_404(self.get_queryset(), pk=self.kwargs["devotional_id"])
        self.check_object_permissions(self.request, obj)
        return obj

    def update(self, request, *args, **kwargs):
        devotional = self.get_object()
        if devotional.status not in {Devotional.Status.DRAFT, Devotional.Status.RETURNED}:
            return Response({"detail": "Only drafts or returned content can be edited. Ask an administrator to return it for revision."}, status=409)
        return super().update(request, *args, **kwargs)


class DevotionalStatusActionView(NoStoreResponseMixin, APIView):
    permission_classes = [IsContentAuthorRole, IsDevotionalAuthorOrAdministrator]

    def post(self, request, devotional_id, action):
        actions = {"submit": Devotional.Status.SUBMITTED, "approve": Devotional.Status.APPROVED,
                   "approve-and-publish": Devotional.Status.PUBLISHED,
                   "return": Devotional.Status.RETURNED, "publish": Devotional.Status.PUBLISHED,
                   "archive": Devotional.Status.ARCHIVED}
        if action not in actions:
            raise Http404
        target_status = actions[action]
        try:
            with transaction.atomic():
                devotional = get_object_or_404(
                    content_queryset_for(request.user).select_for_update(),
                    pk=devotional_id,
                )
                self.check_object_permissions(request, devotional)
                current = devotional.status
                is_admin = request.user.role == "administrator"
                allowed = {
                    "submit": current in {Devotional.Status.DRAFT, Devotional.Status.RETURNED} and (is_admin or devotional.author_id == request.user.id),
                    "approve": current == Devotional.Status.SUBMITTED and is_admin,
                    "approve-and-publish": current == Devotional.Status.SUBMITTED and is_admin,
                    "return": current == Devotional.Status.SUBMITTED and is_admin,
                    # Administrators approve submitted content; after approval,
                    # its curator author can publish it without another handoff.
                    "publish": current == Devotional.Status.APPROVED and (is_admin or devotional.author_id == request.user.id),
                    "archive": current == Devotional.Status.PUBLISHED and (is_admin or devotional.author_id == request.user.id),
                }[action]
                if not allowed:
                    return Response({"detail": "This content cannot make that workflow transition."}, status=status.HTTP_409_CONFLICT)
                if action == "return" and not hasattr(request.data, "get"):
                    return Response({"detail": "A review note payload must be an object."}, status=400)
                note = request.data.get("note", "") if action == "return" else ""
                if not isinstance(note, str) or len(note) > 1000:
                    return Response({"note": "Review note must be 1000 characters or fewer."}, status=400)
                devotional.status = target_status
                if target_status in {Devotional.Status.SUBMITTED, Devotional.Status.APPROVED, Devotional.Status.PUBLISHED}:
                    devotional.full_clean()
                now = timezone.now()
                update_fields = ["status", "updated_at"]
                if action == "submit":
                    devotional.submitted_at = now; update_fields.append("submitted_at")
                if action in {"approve", "approve-and-publish", "return"}:
                    devotional.reviewed_at = now; devotional.reviewed_by = request.user
                    devotional.review_note = note; update_fields.extend(["reviewed_at", "reviewed_by", "review_note"])
                if action in {"publish", "approve-and-publish"}:
                    devotional.published_at = now; update_fields.append("published_at")
                if action == "archive":
                    devotional.archived_at = now; update_fields.append("archived_at")
                devotional.save(update_fields=update_fields)
                DevotionalStatusEvent.objects.create(devotional=devotional, actor=request.user,
                    from_status=current, to_status=target_status, note=note)
                if action in {"approve", "return", "publish", "approve-and-publish"} and devotional.author_id != request.user.id:
                    from apps.notifications.models import Notification
                    from apps.notifications.services import create_notification
                    kind = {"approve": Notification.Kind.CONTENT_APPROVED, "return": Notification.Kind.CONTENT_RETURNED,
                            "publish": Notification.Kind.CONTENT_PUBLISHED, "approve-and-publish": Notification.Kind.CONTENT_PUBLISHED}[action]
                    create_notification(recipient=devotional.author, kind=kind, target_id=devotional.pk,
                        event_key=f"devotional-{action}:{devotional.pk}:{devotional.updated_at.isoformat()}", actor=request.user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": "; ".join(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except IntegrityError:
            return Response(
                {"detail": "A published devotional already exists for that date."},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(ManageDevotionalSerializer(devotional).data)


class DevotionalCompletionView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def post(self, request, devotional_id):
        devotional = get_object_or_404(published_devotionals_for(request), pk=devotional_id)
        completion, created = Completion.objects.get_or_create(user=request.user, devotional=devotional)
        return Response(
            CompletionSerializer(completion).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class DevotionalSaveView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def put(self, request, devotional_id):
        devotional = get_object_or_404(published_devotionals_for(request), pk=devotional_id)
        _, created = SavedDevotional.objects.get_or_create(user=request.user, devotional=devotional)
        return Response({"is_saved": True}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def delete(self, request, devotional_id):
        SavedDevotional.objects.filter(user=request.user, devotional_id=devotional_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SavedDevotionalListView(NoStoreResponseMixin, generics.ListAPIView):
    """The reader's saved devotionals that are still published, most recently saved first."""

    permission_classes = [IsApprovedActiveUser]
    serializer_class = PublicDevotionalSerializer
    pagination_class = DevotionalPagination

    def get_queryset(self):
        saved_at = SavedDevotional.objects.filter(user=self.request.user, devotional_id=OuterRef("pk")).values("created_at")[:1]
        return published_devotionals_for(self.request).filter(user_saved=True).annotate(saved_at=Subquery(saved_at)).order_by("-saved_at")


class ReflectionListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsApprovedActiveUser]
    serializer_class = ReflectionSerializer
    pagination_class = DevotionalPagination

    def get_queryset(self):
        return Reflection.objects.filter(user=self.request.user).select_related("devotional")


class DevotionalReflectionView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def get_devotional(self, request, devotional_id):
        devotional = get_object_or_404(Devotional.objects.select_related("author"), pk=devotional_id)
        is_public = (
            devotional.status == Devotional.Status.PUBLISHED
            and devotional.publication_date <= application_local_date()
        )
        has_own_reflection = Reflection.objects.filter(user=request.user, devotional=devotional).exists()
        if not is_public and not has_own_reflection:
            raise Http404
        return devotional

    def get(self, request, devotional_id):
        devotional = self.get_devotional(request, devotional_id)
        reflection = Reflection.objects.filter(user=request.user, devotional=devotional).first()
        return Response({"reflection": ReflectionSerializer(reflection).data if reflection else None})

    def put(self, request, devotional_id):
        serializer = ReflectionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        devotional = self.get_devotional(request, devotional_id)
        reflection, created = Reflection.objects.get_or_create(
            user=request.user,
            devotional=devotional,
            defaults={"text": serializer.validated_data["text"]},
        )
        if not created:
            reflection.text = serializer.validated_data["text"]
            reflection.save(update_fields=["text", "updated_at"])
        return Response(
            {"reflection": ReflectionSerializer(reflection).data},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, devotional_id):
        devotional = self.get_devotional(request, devotional_id)
        reflection = get_object_or_404(Reflection, user=request.user, devotional=devotional)
        reflection.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReadingProgressView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]
    pagination_class = DevotionalPagination

    def get(self, request):
        queryset = Completion.objects.filter(user=request.user).select_related("devotional")
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        response = paginator.get_paginated_response(CompletionSerializer(page, many=True).data)
        timestamps = list(queryset.values_list("completed_at", flat=True))
        response.data["stats"] = reading_statistics(timestamps)
        return response
