from django.urls import path

from .views import (
    AdminMentorProfileListView, AdminMentorProfileVerifyView, MenteeMentorAvailabilityView, MenteeRequestWithdrawView, MentorDirectoryView,
    MentorRequestDecisionView, MentorshipRequestListCreateView, OwnMentorProfileView,
)

urlpatterns = [
    path("mentors/", MentorDirectoryView.as_view(), name="mentor-directory"),
    path("mentor/profile/", OwnMentorProfileView.as_view(), name="mentor-own-profile"),
    path("mentee/mentor-availability/", MenteeMentorAvailabilityView.as_view(), name="mentee-mentor-availability"),
    path("mentorship-requests/", MentorshipRequestListCreateView.as_view(), name="mentorship-request-list"),
    path("mentorship-requests/<uuid:request_id>/accept/", MentorRequestDecisionView.as_view(decision="accept"), name="mentorship-request-accept"),
    path("mentorship-requests/<uuid:request_id>/decline/", MentorRequestDecisionView.as_view(decision="decline"), name="mentorship-request-decline"),
    path("mentorship-requests/<uuid:request_id>/withdraw/", MenteeRequestWithdrawView.as_view(), name="mentorship-request-withdraw"),
    path("admin/mentor-profiles/", AdminMentorProfileListView.as_view(), name="admin-mentor-profile-list"),
    path("admin/mentor-profiles/<uuid:profile_id>/verify/", AdminMentorProfileVerifyView.as_view(), name="admin-mentor-profile-verify"),
]
