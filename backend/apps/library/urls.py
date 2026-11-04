from django.urls import path

from .views import (
    AdminFlagListView, AdminFlagResolveView, CohortListCreateView, CohortMemberView, ResourceDetailView, ResourceFlagView,
    ResourceListCreateView, ResourceSaveView,
)

urlpatterns = [
    path("library/resources/", ResourceListCreateView.as_view(), name="library-resources"),
    path("library/resources/<uuid:resource_id>/", ResourceDetailView.as_view(), name="library-resource"),
    path("library/resources/<uuid:resource_id>/save/", ResourceSaveView.as_view(), name="library-resource-save"),
    path("library/resources/<uuid:resource_id>/flag/", ResourceFlagView.as_view(), name="library-resource-flag"),
    path("library/cohorts/", CohortListCreateView.as_view(), name="library-cohorts"),
    path("library/cohorts/<uuid:cohort_id>/members/", CohortMemberView.as_view(), name="library-cohort-members"),
    path("admin/library/flags/", AdminFlagListView.as_view(), name="admin-library-flags"),
    path("admin/library/flags/<uuid:flag_id>/resolve/", AdminFlagResolveView.as_view(), name="admin-library-flag-resolve"),
]
