from django.urls import include, path

urlpatterns = [
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.devotionals.urls")),
    path("api/v1/", include("apps.growth.urls")),
    path("api/v1/", include("apps.prayers.urls")),
    path("api/v1/", include("apps.sessions.urls")),
    path("api/v1/", include("apps.notifications.urls")),
    path("api/v1/", include("apps.mentorship.urls")),
    path("api/v1/", include("apps.integrations.urls")),
    path("api/v1/", include("apps.library.urls")),
    path("api/v1/", include("apps.media.urls")),
    path("api/v1/", include("apps.core.urls")),
]
