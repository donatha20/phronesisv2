from django.urls import path

from .views import EpisodeDetailView, EpisodeListCreateView, EpisodeProgressView, EpisodeSaveView, SeriesListCreateView

urlpatterns = [
    path("media/episodes/", EpisodeListCreateView.as_view(), name="media-episodes"),
    path("media/episodes/<uuid:episode_id>/", EpisodeDetailView.as_view(), name="media-episode"),
    path("media/episodes/<uuid:episode_id>/save/", EpisodeSaveView.as_view(), name="media-episode-save"),
    path("media/episodes/<uuid:episode_id>/progress/", EpisodeProgressView.as_view(), name="media-episode-progress"),
    path("media/series/", SeriesListCreateView.as_view(), name="media-series"),
]
