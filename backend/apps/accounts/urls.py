from django.urls import path

from .views import (
    AdminAccountDecisionView,
    AdminAccountListView,
    AdminAuditLogView,
    AdminOverviewView,
    LogoutView,
    ProfileJourneyView,
    ProfileView,
    SessionView,
    csrf_token,
    google_callback,
    google_start,
)
from .password_auth import (
    confirm_password_reset,
    password_login,
    register,
    request_password_reset,
    verify_email,
)

urlpatterns = [
    path("auth/csrf/", csrf_token, name="auth-csrf"),
    path("auth/session/", SessionView.as_view(), name="auth-session"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/register/", register, name="auth-register"),
    path("auth/login/", password_login, name="auth-password-login"),
    path("auth/email/verify/", verify_email, name="auth-email-verify"),
    path("auth/password/reset/", request_password_reset, name="auth-password-reset-request"),
    path("auth/password/reset/confirm/", confirm_password_reset, name="auth-password-reset-confirm"),
    path("auth/google/start/", google_start, name="google-start"),
    path("auth/google/callback/", google_callback, name="google-callback"),
    path("profile/", ProfileView.as_view(), name="profile"),
    path("profile/journey/", ProfileJourneyView.as_view(), name="profile-journey"),
    path("admin/accounts/", AdminAccountListView.as_view(), name="admin-account-list"),
    path("admin/accounts/<uuid:user_id>/decision/", AdminAccountDecisionView.as_view(), name="admin-account-decision"),
    path("admin/overview/", AdminOverviewView.as_view(), name="admin-overview"),
    path("admin/audit/", AdminAuditLogView.as_view(), name="admin-audit-log"),
]
