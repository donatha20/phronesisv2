from django.db.models import Count, Exists, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import GovernanceAuditEvent, User
from apps.accounts.permissions import IsApprovedActiveUser

from .models import Episode, PlaybackPosition, SavedEpisode, Series
from .serializers import EpisodeSerializer, SeriesSerializer

CREATOR_ROLES = {User.Role.CURATOR, User.Role.ADMINISTRATOR}


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class MediaPagination(PageNumberPagination):
    page_size = 24
    page_size_query_param = "page_size"
    max_page_size = 60


def require_creator(user):
    if user.role not in CREATOR_ROLES:
        raise PermissionDenied("Only curators and administrators publish to the Media Hub.")


def published_episodes(user):
    position = PlaybackPosition.objects.filter(user=user, episode_id=OuterRef("pk")).values("position_seconds")[:1]
    return Episode.objects.filter(status=Episode.Status.PUBLISHED).select_related("series").annotate(
        user_saved=Exists(SavedEpisode.objects.filter(user=user, episode_id=OuterRef("pk"))),
        user_position=Subquery(position),
    )


class EpisodeListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    """FR-6: published episodes for approved members. Filters: q, category, kind, series, saved."""

    permission_classes = [IsApprovedActiveUser]
    serializer_class = EpisodeSerializer
    pagination_class = MediaPagination

    def get_queryset(self):
        queryset = published_episodes(self.request.user)
        params = self.request.query_params
        if params.get("q"):
            queryset = queryset.filter(Q(title__icontains=params["q"]) | Q(host__icontains=params["q"]) | Q(summary__icontains=params["q"]))
        if params.get("category") in Episode.Category.values:
            queryset = queryset.filter(category=params["category"])
        if params.get("kind") in Episode.Kind.values:
            queryset = queryset.filter(kind=params["kind"])
        if params.get("series"):
            queryset = queryset.filter(series_id=params["series"]).order_by("episode_number", "created_at")
        if params.get("saved") == "1":
            queryset = queryset.filter(user_saved=True)
        if params.get("mine") == "1":
            queryset = queryset.filter(author=self.request.user)
        return queryset

    def perform_create(self, serializer):
        require_creator(self.request.user)
        episode = serializer.save(author=self.request.user)
        GovernanceAuditEvent.objects.create(actor=self.request.user, action="media_episode_published", target_type="episode", target_id=episode.pk)


class EpisodeDetailView(NoStoreResponseMixin, generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsApprovedActiveUser]
    serializer_class = EpisodeSerializer
    lookup_url_kwarg = "episode_id"

    def get_queryset(self):
        return published_episodes(self.request.user)

    def check_manage(self, episode):
        if not (self.request.user.role == User.Role.ADMINISTRATOR or episode.author_id == self.request.user.id):
            raise PermissionDenied("You can change only episodes you published.")

    def perform_update(self, serializer):
        self.check_manage(serializer.instance)
        serializer.save()

    def perform_destroy(self, episode):
        self.check_manage(episode)
        episode.status = Episode.Status.REMOVED
        episode.save(update_fields=["status", "updated_at"])
        GovernanceAuditEvent.objects.create(actor=self.request.user, action="media_episode_removed", target_type="episode", target_id=episode.pk)


class EpisodeSaveView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def put(self, request, episode_id):
        SavedEpisode.objects.get_or_create(user=request.user, episode=get_object_or_404(published_episodes(request.user), pk=episode_id))
        return Response({"is_saved": True})

    def delete(self, request, episode_id):
        SavedEpisode.objects.filter(user=request.user, episode_id=episode_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class EpisodeProgressView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedActiveUser]

    def put(self, request, episode_id):
        episode = get_object_or_404(published_episodes(request.user), pk=episode_id)
        try:
            position = int(request.data.get("position_seconds"))
        except (TypeError, ValueError):
            raise ValidationError({"position_seconds": "Send the playback position in whole seconds."}) from None
        if not 0 <= position <= 24 * 3600:
            raise ValidationError({"position_seconds": "Playback position is out of range."})
        PlaybackPosition.objects.update_or_create(user=request.user, episode=episode, defaults={"position_seconds": position})
        return Response({"position_seconds": position})


class SeriesListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsApprovedActiveUser]
    serializer_class = SeriesSerializer

    def get_queryset(self):
        return Series.objects.annotate(episode_count=Count("episodes", filter=Q(episodes__status=Episode.Status.PUBLISHED)))

    def perform_create(self, serializer):
        require_creator(self.request.user)
        serializer.save(created_by=self.request.user)
