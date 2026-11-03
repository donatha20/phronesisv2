from django.urls import path

from .views import (
    DailyDevotionalView,
    DevotionalCompletionView,
    DevotionalManageDetailView,
    DevotionalManageListView,
    DevotionalReflectionView,
    DevotionalStatusActionView,
    PreviousDevotionalListView,
    PublishedDevotionalDetailView,
    PublishedDevotionalListView,
    ReadingProgressView,
    ReflectionListView,
    DevotionalSaveView,
    SavedDevotionalListView,
)

urlpatterns = [
    path("devotionals/daily/", DailyDevotionalView.as_view(), name="daily-devotional"),
    path("devotionals/saved/", SavedDevotionalListView.as_view(), name="saved-devotionals"),
    path("devotionals/previous/", PreviousDevotionalListView.as_view(), name="previous-devotionals"),
    path("devotionals/manage/", DevotionalManageListView.as_view(), name="devotional-manage-list"),
    path("devotionals/manage/<uuid:devotional_id>/", DevotionalManageDetailView.as_view(), name="devotional-manage-detail"),
    path("devotionals/manage/<uuid:devotional_id>/<str:action>/", DevotionalStatusActionView.as_view(), name="devotional-status-action"),
    path("devotionals/<uuid:devotional_id>/complete/", DevotionalCompletionView.as_view(), name="devotional-complete"),
    path("devotionals/<uuid:devotional_id>/save/", DevotionalSaveView.as_view(), name="devotional-save"),
    path("devotionals/<uuid:devotional_id>/reflection/", DevotionalReflectionView.as_view(), name="devotional-reflection"),
    path("devotionals/<uuid:devotional_id>/", PublishedDevotionalDetailView.as_view(), name="devotional-detail"),
    path("devotionals/", PublishedDevotionalListView.as_view(), name="devotional-list"),
    path("reflections/", ReflectionListView.as_view(), name="reflection-list"),
    path("progress/", ReadingProgressView.as_view(), name="reading-progress"),
]
