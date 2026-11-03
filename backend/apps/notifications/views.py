from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification, NotificationAuditEvent
from .permissions import IsApprovedNotificationRecipient
from .serializers import NotificationSerializer


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class NotificationPagination(PageNumberPagination):
    page_size = 30
    page_size_query_param = "page_size"
    max_page_size = 50


class NotificationListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsApprovedNotificationRecipient]
    serializer_class = NotificationSerializer
    pagination_class = NotificationPagination

    def get_queryset(self):
        queryset = Notification.objects.filter(recipient=self.request.user, invalidated_at__isnull=True)
        unread = self.request.query_params.get("unread_only")
        if unread not in (None, "", "true", "false"):
            raise ValidationError({"unread_only": "Use true or false."})
        if unread == "true":
            queryset = queryset.filter(read_at__isnull=True)
        return queryset


class NotificationUnreadCountView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedNotificationRecipient]

    def get(self, request):
        count = Notification.objects.filter(recipient=request.user, read_at__isnull=True, invalidated_at__isnull=True).count()
        return Response({"unread_count": count})


class NotificationReadView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedNotificationRecipient]

    @transaction.atomic
    def patch(self, request, notification_id):
        notification = get_object_or_404(
            Notification.objects.select_for_update().filter(recipient=request.user, invalidated_at__isnull=True),
            pk=notification_id,
        )
        if notification.read_at is None:
            notification.read_at = timezone.now()
            notification.save(update_fields=["read_at"])
            NotificationAuditEvent.objects.create(
                notification=notification,
                actor=request.user,
                action=NotificationAuditEvent.Action.READ,
            )
        return Response(NotificationSerializer(notification).data)


class NotificationReadAllView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedNotificationRecipient]

    @transaction.atomic
    def post(self, request):
        unread = list(Notification.objects.select_for_update().filter(
            recipient=request.user,
            read_at__isnull=True,
            invalidated_at__isnull=True,
        ))
        if unread:
            now = timezone.now()
            Notification.objects.filter(pk__in=[item.pk for item in unread]).update(read_at=now)
            NotificationAuditEvent.objects.bulk_create([
                NotificationAuditEvent(notification=item, actor=request.user, action=NotificationAuditEvent.Action.READ)
                for item in unread
            ])
        remaining = Notification.objects.filter(recipient=request.user, read_at__isnull=True, invalidated_at__isnull=True).count()
        return Response({"unread_count": remaining})
