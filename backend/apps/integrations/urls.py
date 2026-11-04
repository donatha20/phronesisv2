from django.urls import path

from .views import GoogleIntegrationCallbackView, GoogleIntegrationConnectView, GoogleIntegrationDisconnectView, GoogleIntegrationStatusView

urlpatterns = [
    path("integrations/google/", GoogleIntegrationStatusView.as_view(), name="google-integration-status"),
    path("integrations/google/connect/", GoogleIntegrationConnectView.as_view(), name="google-integration-connect"),
    path("integrations/google/callback/", GoogleIntegrationCallbackView.as_view(), name="google-integration-callback"),
    path("integrations/google/disconnect/", GoogleIntegrationDisconnectView.as_view(), name="google-integration-disconnect"),
]
