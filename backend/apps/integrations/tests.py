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


class CalendarSyncTests(TestCase):
    def setUp(self):
        from apps.growth.models import MentorAssignment

        self.mentor = User.objects.create_user(email="mentor@example.org", google_sub="sub-mentor", display_name="Mentor", role="mentor", account_status="approved")
        self.mentee = User.objects.create_user(email="mentee@example.org", google_sub="sub-mentee", display_name="Mentee", role="mentee", account_status="approved")
        self.assignment = MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)
        self.client = APIClient()
        self.client.force_login(self.mentee)

    def connect(self, user):
        GoogleConnection.objects.create(user=user, google_sub=user.google_sub, google_email=user.email, scopes=[google.SERVICES["calendar"]],
                                        refresh_token="r", access_token=f"token-{user.pk}", access_token_expires_at=timezone.now() + timedelta(hours=1))

    def book(self, calls, **overrides):
        payload = {"other_participant_id": str(self.mentor.pk), "start_at": (timezone.now() + timedelta(days=2)).isoformat(), "duration_minutes": 60, "format": "online"}
        payload.update(overrides)
        with patch("apps.integrations.calendar.requests.request", side_effect=calls) as request, self.captureOnCommitCallbacks(execute=True):
            response = self.client.post("/api/v1/sessions/", payload, format="json")
        return response, request

    def test_booking_puts_a_private_event_with_meet_on_the_mentors_calendar(self):
        from apps.sessions.models import MentorshipSession

        self.connect(self.mentor)
        response, request = self.book([token_response(id="event-1", hangoutLink="https://meet.google.com/abc-defg-hij")])
        self.assertEqual(response.status_code, 201)
        method, url = request.call_args.args
        kwargs = request.call_args.kwargs
        self.assertEqual((method, url), ("POST", "https://www.googleapis.com/calendar/v3/calendars/primary/events"))
        self.assertEqual(kwargs["params"], {"sendUpdates": "all", "conferenceDataVersion": 1})
        self.assertEqual(kwargs["headers"], {"Authorization": f"Bearer token-{self.mentor.pk}"})
        body = kwargs["json"]
        self.assertEqual((body["summary"], body["attendees"]), ("Phronesis mentorship session", [{"email": "mentee@example.org"}]))
        self.assertEqual(body["conferenceData"]["createRequest"]["conferenceSolutionKey"], {"type": "hangoutsMeet"})
        self.assertEqual(set(body), {"summary", "description", "start", "end", "attendees", "reminders", "guestsCanInviteOthers", "conferenceData"})
        session = MentorshipSession.objects.get(pk=response.json()["id"])
        self.assertEqual((session.calendar_sync, session.calendar_event_id, session.calendar_owner, session.meeting_link), ("synced", "event-1", self.mentor, "https://meet.google.com/abc-defg-hij"))

    def test_mentee_calendar_is_used_when_the_mentor_has_not_connected(self):
        self.connect(self.mentee)
        response, request = self.book([token_response(id="event-2")], format="in_person", location="Church office")
        body = request.call_args.kwargs["json"]
        self.assertEqual(body["attendees"], [{"email": "mentor@example.org"}])
        self.assertEqual(body["location"], "Church office")
        self.assertNotIn("conferenceData", body)

    def test_sessions_still_book_without_calendar_or_when_google_fails(self):
        from apps.sessions.models import MentorshipSession

        response, request = self.book([])
        self.assertEqual(response.status_code, 201)
        request.assert_not_called()
        self.assertEqual(MentorshipSession.objects.get(pk=response.json()["id"]).calendar_sync, "not_connected")
        self.connect(self.mentor)
        failed, _ = self.book([token_response(status=500)], start_at=(timezone.now() + timedelta(days=4)).isoformat())
        self.assertEqual(failed.status_code, 201)
        self.assertEqual(MentorshipSession.objects.get(pk=failed.json()["id"]).calendar_sync, "failed")

    def test_accepted_reschedule_moves_the_event_and_cancel_removes_it(self):
        from apps.sessions.models import MentorshipSession

        self.connect(self.mentor)
        response, _ = self.book([token_response(id="event-3", hangoutLink="https://meet.google.com/keep-this-one")])
        session_id = response.json()["id"]
        new_time = (timezone.now() + timedelta(days=3)).isoformat()
        self.client.post(f"/api/v1/sessions/{session_id}/reschedule/", {"start_at": new_time, "duration_minutes": 45, "format": "online", "location": "", "meeting_link": ""}, format="json")
        mentor_client = APIClient()
        mentor_client.force_login(self.mentor)
        with patch("apps.integrations.calendar.requests.request", return_value=token_response(id="event-3")) as request, self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(mentor_client.patch(f"/api/v1/sessions/{session_id}/reschedule/", {"decision": "accept"}, format="json").status_code, 200)
        method, url = request.call_args.args
        self.assertEqual((method, url.rsplit("/", 1)[-1]), ("PATCH", "event-3"))
        self.assertEqual(set(request.call_args.kwargs["json"]), {"start", "end"})
        self.assertEqual(MentorshipSession.objects.get(pk=session_id).meeting_link, "https://meet.google.com/keep-this-one")
        with patch("apps.integrations.calendar.requests.request", return_value=token_response(status=204)) as request, self.captureOnCommitCallbacks(execute=True):
            self.client.post(f"/api/v1/sessions/{session_id}/cancel/")
        self.assertEqual(request.call_args.args[0], "DELETE")
        self.assertEqual(MentorshipSession.objects.get(pk=session_id).calendar_event_id, "")

    def test_an_event_deleted_in_google_is_recreated_on_reschedule(self):
        from apps.integrations import calendar
        from apps.sessions.models import MentorshipSession

        self.connect(self.mentor)
        response, _ = self.book([token_response(id="old-event")])
        session = MentorshipSession.objects.select_related("assignment__mentor", "assignment__mentee", "calendar_owner").get(pk=response.json()["id"])
        with patch("apps.integrations.calendar.requests.request", side_effect=[token_response(status=404), token_response(id="new-event")]):
            calendar.update_event(session)
        self.assertEqual(MentorshipSession.objects.get(pk=session.pk).calendar_event_id, "new-event")

    def test_instant_meet_needs_calendar_and_returns_a_join_link(self):
        from apps.notifications.models import Notification
        from apps.sessions.models import MentorshipSession

        mentor_client = APIClient()
        mentor_client.force_login(self.mentor)
        self.assertEqual(mentor_client.post("/api/v1/sessions/instant-meet/", {"other_participant_id": str(self.mentee.pk)}, format="json").status_code, 409)
        self.connect(self.mentor)
        with patch("apps.integrations.calendar.requests.request", return_value=token_response(id="instant", hangoutLink="https://meet.google.com/now-now-now")):
            response = mentor_client.post("/api/v1/sessions/instant-meet/", {"other_participant_id": str(self.mentee.pk)}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual((response.json()["meeting_link"], response.json()["duration_minutes"]), ("https://meet.google.com/now-now-now", 30))
        self.assertTrue(Notification.objects.filter(recipient=self.mentee, kind=Notification.Kind.SESSION_INVITATION).exists())
        with patch("apps.integrations.calendar.requests.request", return_value=token_response(status=500)):
            failed = mentor_client.post("/api/v1/sessions/instant-meet/", {"other_participant_id": str(self.mentee.pk)}, format="json")
        self.assertEqual(failed.status_code, 502)
        self.assertEqual(MentorshipSession.objects.filter(status=MentorshipSession.Status.CANCELLED).count(), 1)
        stranger = User.objects.create_user(email="x@example.org", google_sub="sub-x", display_name="X", role="mentee", account_status="approved")
        with patch("apps.integrations.calendar.requests.request") as request:
            self.assertEqual(mentor_client.post("/api/v1/sessions/instant-meet/", {"other_participant_id": str(stranger.pk)}, format="json").status_code, 404)
        request.assert_not_called()
