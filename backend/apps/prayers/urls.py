from django.urls import path

from .views import (
    AnswerPrayerView,
    ArchivePrayerView,
    CommunityPrayerListView,
    CommunityPrayerSupportView,
    MentorPrayerListView,
    PrayerDetailView,
    PrayerListCreateView,
)

urlpatterns = [
    path("prayers/", PrayerListCreateView.as_view(), name="prayer-list-create"),
    path("prayers/mentor/", MentorPrayerListView.as_view(), name="mentor-prayers"),
    path("prayers/community/", CommunityPrayerListView.as_view(), name="community-prayers"),
    path("prayers/community/<uuid:prayer_id>/pray/", CommunityPrayerSupportView.as_view(), name="community-prayer-support"),
    path("prayers/<uuid:prayer_id>/", PrayerDetailView.as_view(), name="prayer-detail"),
    path("prayers/<uuid:prayer_id>/answer/", AnswerPrayerView.as_view(), name="prayer-answer"),
    path("prayers/<uuid:prayer_id>/archive/", ArchivePrayerView.as_view(), name="prayer-archive"),
]
