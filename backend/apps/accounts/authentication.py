from rest_framework.authentication import SessionAuthentication


class CsrfSessionAuthentication(SessionAuthentication):
    """Session authentication with CSRF enforcement and an explicit 401 challenge."""

    def authenticate_header(self, request):
        return "Session"
