from django.urls import path

from .drive_views import DriveFileDetailView, DriveFilesView, DrivePickerTokenView, GrowthPlanExportView, SessionMinutesExportView
from .views import AdminGoogleSummaryView, GoogleIntegrationCallbackView, GoogleIntegrationConnectView, GoogleIntegrationDisconnectView, GoogleIntegrationStatusView

urlpatterns = [
    path("integrations/google/", GoogleIntegrationStatusView.as_view(), name="google-integration-status"),
    path("admin/security/google/", AdminGoogleSummaryView.as_view(), name="admin-google-summary"),
    path("integrations/google/connect/", GoogleIntegrationConnectView.as_view(), name="google-integration-connect"),
    path("integrations/google/callback/", GoogleIntegrationCallbackView.as_view(), name="google-integration-callback"),
    path("integrations/google/disconnect/", GoogleIntegrationDisconnectView.as_view(), name="google-integration-disconnect"),
    path("integrations/google/drive/picker-token/", DrivePickerTokenView.as_view(), name="google-drive-picker-token"),
    path("integrations/google/drive/files/", DriveFilesView.as_view(), name="google-drive-files"),
    path("integrations/google/drive/files/<str:file_id>/", DriveFileDetailView.as_view(), name="google-drive-file"),
    path("integrations/google/drive/export/growth-plan/", GrowthPlanExportView.as_view(), name="google-drive-export-growth"),
    path("integrations/google/drive/export/sessions/<uuid:session_id>/", SessionMinutesExportView.as_view(), name="google-drive-export-session"),
]
