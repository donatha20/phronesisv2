from django.urls import path
from .views import EncryptionStatusView, HealthView, ReadinessView

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("ready/", ReadinessView.as_view(), name="ready"),
    path("admin/security/encryption/", EncryptionStatusView.as_view(), name="admin-encryption-status"),
]
