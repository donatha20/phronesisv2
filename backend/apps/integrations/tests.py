import time
from datetime import timedelta
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

from django.db import connection as db_connection
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import GovernanceAuditEvent, User

from . import google
from .models import GoogleConnection

GOOGLE_SETTINGS = {
    "GOOGLE_CLIENT_ID": "client-id.apps.googleusercontent.com",
    "GOOGLE_CLIENT_SECRET": "client-secret",
    "GOOGLE_REDIRECT_URI": "http://localhost:8000/api/v1/auth/google/callback/",
    "GOOGLE_INTEGRATION_REDIRECT_URI": "http://localhost:8000/api/v1/integrations/google/callback/",
    "FRONTEND_BASE_URL": "http://localhost:5173",
    "GOOGLE_REQUIRE_WORKSPACE_DOMAIN": False,
    "GOOGLE_DEV_ALLOWED_EMAILS": set(),
    # The test runner forces DEBUG off; these localhost http callbacks are only valid in debug mode.
    "DEBUG": True,
}


def token_response(status=200, **body):
    response = MagicMock(status_code=status)
    response.json.return_value = body
    return response


@override_settings(**GOOGLE_SETTINGS)
class GoogleIntegrationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="member@example.org", google_sub="google-sub-1", display_name="Member", role="mentee", account_status="approved")
        self.client = APIClient()
        self.client.force_login(self.user)

    def start(self, *services):
        query = "&".join(f"service={name}" for name in services)
        return self.client.get(f"/api/v1/integrations/google/connect/?{query}")

    def claims(self, **overrides):
        pending = self.client.session[google.SESSION_KEY]
        values = {"iss": "https://accounts.google.com", "aud": GOOGLE_SETTINGS["GOOGLE_CLIENT_ID"], "exp": time.time() + 300,
                  "nonce": pending["nonce"], "email_verified": True, "sub": "google-sub-1", "email": "member@example.org"}
        values.update(overrides)
        return values

    def finish(self, claims, body=None, state=None):
        state = state or self.client.session[google.SESSION_KEY]["state"]
        body = body or {"access_token": "access-1", "refresh_token": "refresh-1", "expires_in": 3600, "id_token": "jwt",
                        "scope": f"openid https://www.googleapis.com/auth/userinfo.email {google.SERVICES['calendar']}"}
        with patch("apps.integrations.google.requests.post", return_value=token_response(**body)), \
             patch("apps.integrations.google.id_token.verify_oauth2_token", return_value=claims):
            return self.client.get(f"/api/v1/integrations/google/callback/?state={state}&code=auth-code")

    def test_connect_asks_google_for_offline_access_to_the_chosen_service_only(self):
        response = self.start("calendar")
        self.assertEqual(response.status_code, 302)
        params = parse_qs(urlsplit(response["Location"]).query)
        self.assertEqual(params["scope"], [f"openid email {google.SERVICES['calendar']}"])
        self.assertEqual((params["access_type"], params["prompt"], params["include_granted_scopes"]), (["offline"], ["consent"], ["true"]))
        self.assertEqual(params["redirect_uri"], [GOOGLE_SETTINGS["GOOGLE_INTEGRATION_REDIRECT_URI"]])
        self.assertEqual(params["login_hint"], ["member@example.org"])
        self.assertEqual(params["code_challenge_method"], ["S256"])
        self.assertEqual(self.client.session[google.SESSION_KEY]["state"], params["state"][0])
        self.assertIn("integration_error=unknown_service", self.client.get("/api/v1/integrations/google/connect/?service=gmail")["Location"])

    def test_callback_stores_encrypted_tokens_and_reports_connected_services(self):
        self.start("calendar")
        response = self.finish(self.claims())
        self.assertEqual(response["Location"], "http://localhost:5173/?integration=connected")
        stored = GoogleConnection.objects.get(user=self.user)
        self.assertEqual(stored.refresh_token, "refresh-1")
        with db_connection.cursor() as cursor:
            cursor.execute("SELECT refresh_token, access_token FROM integrations_googleconnection WHERE id = %s", [stored.pk.hex])
            raw_refresh, raw_access = cursor.fetchone()
        self.assertTrue(raw_refresh.startswith("enc:v1:") and raw_access.startswith("enc:v1:"))
        status = self.client.get("/api/v1/integrations/google/").json()
        self.assertEqual((status["available"], status["connected"], status["services"]), (True, True, ["calendar"]))
        self.assertNotIn("refresh", str(status))
        event = GovernanceAuditEvent.objects.get(action="google_workspace_connected")
        self.assertEqual(event.metadata, {"services": ["calendar"]})

    def test_partial_consent_is_reported(self):
        self.start("calendar", "drive")
        self.assertEqual(self.finish(self.claims())["Location"], "http://localhost:5173/?integration=partial")

    def test_state_mismatch_and_foreign_accounts_store_nothing(self):
        self.start("calendar")
        self.assertIn("integration_error=state_invalid", self.finish(self.claims(), state="forged")["Location"])
        self.start("calendar")
        self.assertIn("integration_error=account_mismatch", self.finish(self.claims(sub="someone-else", email="other@example.org"))["Location"])
        self.start("calendar")
        self.assertIn("integration_error=nonce_mismatch", self.finish(self.claims(nonce="wrong"))["Location"])
        self.assertFalse(GoogleConnection.objects.exists())

    def test_a_google_account_can_back_only_one_member(self):
        other = User.objects.create_user(email="other@example.org", display_name="Other", password="A long secure passphrase 2026!", role="mentee", account_status="approved")
        GoogleConnection.objects.create(user=other, google_sub="google-sub-1", google_email="member@example.org", scopes=[], refresh_token="r")
        self.start("calendar")
        self.assertIn("integration_error=google_account_in_use", self.finish(self.claims())["Location"])

    def test_password_member_connects_with_matching_verified_email(self):
        member = User.objects.create_user(email="pass@example.org", display_name="Pass", password="A long secure passphrase 2026!", role="mentee", account_status="approved")
        self.client.force_login(member)
        self.start("drive")
        self.assertEqual(self.finish(self.claims(sub="google-sub-9", email="Pass@Example.org"), body={"access_token": "a", "refresh_token": "r", "expires_in": 60, "id_token": "jwt", "scope": google.SERVICES["drive"]})["Location"], "http://localhost:5173/?integration=connected")

    def make_connection(self, **overrides):
        values = {"user": self.user, "google_sub": "google-sub-1", "google_email": "member@example.org", "scopes": [google.SERVICES["calendar"]],
                  "refresh_token": "refresh-1", "access_token": "access-1", "access_token_expires_at": timezone.now() + timedelta(hours=1)}
        values.update(overrides)
        return GoogleConnection.objects.create(**values)

    def test_access_token_is_reused_refreshed_or_dropped_when_revoked(self):
        self.make_connection()
        self.assertEqual(google.access_token_for(self.user, "calendar"), "access-1")
        with self.assertRaises(google.NotConnected):
            google.access_token_for(self.user, "drive")
        GoogleConnection.objects.filter(user=self.user).update(access_token_expires_at=timezone.now())
        with patch("apps.integrations.google.requests.post", return_value=token_response(access_token="access-2", expires_in=3600)) as post:
            self.assertEqual(google.access_token_for(self.user, "calendar"), "access-2")
        self.assertEqual(post.call_args.kwargs["data"]["grant_type"], "refresh_token")
        GoogleConnection.objects.filter(user=self.user).update(access_token_expires_at=timezone.now())
        with patch("apps.integrations.google.requests.post", return_value=token_response(status=400, error="invalid_grant")):
            with self.assertRaises(google.NotConnected):
                google.access_token_for(self.user, "calendar")
        self.assertFalse(GoogleConnection.objects.exists())

    def test_disconnect_revokes_at_google_and_forgets_tokens(self):
        self.make_connection()
        with patch("apps.integrations.google.requests.post", return_value=token_response()) as post:
            response = self.client.post("/api/v1/integrations/google/disconnect/")
        self.assertEqual(response.json()["connected"], False)
        self.assertEqual(post.call_args.args[0], google.REVOKE_ENDPOINT)
        self.assertFalse(GoogleConnection.objects.exists())
        self.assertEqual(GovernanceAuditEvent.objects.get(action="google_workspace_disconnected").metadata, {"services": ["calendar"], "revoked_at_google": True})

    def test_endpoints_require_an_approved_member(self):
        anonymous = APIClient()
        self.assertIn(anonymous.get("/api/v1/integrations/google/").status_code, {401, 403})
        self.assertIn(anonymous.get("/api/v1/integrations/google/connect/?service=calendar").status_code, {401, 403})
        self.assertIn(anonymous.post("/api/v1/integrations/google/disconnect/").status_code, {401, 403})


class UnconfiguredIntegrationTests(TestCase):
    @override_settings(GOOGLE_CLIENT_ID="", GOOGLE_INTEGRATION_REDIRECT_URI="")
    def test_status_and_connect_report_unavailable_without_configuration(self):
        user = User.objects.create_user(email="m@example.org", google_sub="s", display_name="M", role="mentee", account_status="approved")
        client = APIClient()
        client.force_login(user)
        self.assertFalse(client.get("/api/v1/integrations/google/").json()["available"])
        self.assertIn("integration_error=configuration_missing", client.get("/api/v1/integrations/google/connect/?service=calendar")["Location"])
