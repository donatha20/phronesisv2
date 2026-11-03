from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import GovernanceAuditEvent, User
from apps.growth.models import LifeSphere, MentorAssignment
from apps.notifications.models import Notification

from .models import MentorProfile, MentorshipRequest


class MentorshipApiTests(TestCase):
    def make_user(self, email, role, account_status=User.AccountStatus.APPROVED):
        user = User.objects.create_user(email=email, google_sub=f"google-{email}", display_name=email.split("@")[0])
        user.role = role
        user.account_status = account_status
        user.save()
        return user

    def client_for(self, user):
        client = APIClient()
        client.force_login(user)
        return client

    def profile(self, mentor=None, **overrides):
        values = {"bio": "Pastor and teacher.", "focus_spheres": [LifeSphere.PERSONAL_SPIRITUAL], "years_in_ministry": 12, "is_verified": True}
        values.update(overrides)
        return MentorProfile.objects.create(mentor=mentor or self.mentor, **values)

    def setUp(self):
        self.mentee = self.make_user("mentee@example.org", User.Role.MENTEE)
        self.other_mentee = self.make_user("other-mentee@example.org", User.Role.MENTEE)
        self.mentor = self.make_user("mentor@example.org", User.Role.MENTOR)
        self.other_mentor = self.make_user("other-mentor@example.org", User.Role.MENTOR)
        self.admin = self.make_user("admin@example.org", User.Role.ADMINISTRATOR)
        self.mentee_client = self.client_for(self.mentee)
        self.mentor_client = self.client_for(self.mentor)
        self.admin_client = self.client_for(self.admin)

    def request_mentor(self, client=None, mentor=None, message="I would value guidance in my studies."):
        return (client or self.mentee_client).post("/api/v1/mentorship-requests/", {"mentor_id": str((mentor or self.mentor).pk), "message": message}, format="json")

    def test_directory_lists_only_verified_accepting_approved_mentors(self):
        visible = self.profile()
        self.profile(mentor=self.other_mentor, is_verified=False)
        paused = self.make_user("paused@example.org", User.Role.MENTOR)
        self.profile(mentor=paused, accepting_requests=False)
        disabled = self.make_user("disabled@example.org", User.Role.MENTOR)
        self.profile(mentor=disabled)
        disabled.account_status = User.AccountStatus.DISABLED
        disabled.save()
        response = self.mentee_client.get("/api/v1/mentors/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.json()["results"]], [str(visible.pk)])
        self.assertNotIn("email", response.json()["results"][0])
        self.assertEqual(response["Cache-Control"], "no-store, private")

    def test_directory_filters_by_sphere_and_rejects_unknown_sphere(self):
        self.profile()
        self.profile(mentor=self.other_mentor, focus_spheres=[LifeSphere.FINANCES_STEWARDSHIP])
        response = self.mentee_client.get(f"/api/v1/mentors/?sphere={LifeSphere.FINANCES_STEWARDSHIP}")
        self.assertEqual([item["mentor_id"] for item in response.json()["results"]], [str(self.other_mentor.pk)])
        self.assertEqual(self.mentee_client.get("/api/v1/mentors/?sphere=other").status_code, 400)

    def test_mentor_manages_own_profile_and_availability(self):
        self.assertIsNone(self.mentor_client.get("/api/v1/mentor/profile/").json()["id"])
        payload = {
            "bio": "Elder with a heart for students.", "focus_spheres": [LifeSphere.ACADEMIA_CAREER, LifeSphere.PERSONAL_SPIRITUAL],
            "years_in_ministry": 8, "accepting_requests": True,
            "availability": [{"weekday": 1, "start_time": "16:00", "end_time": "18:00"}],
        }
        saved = self.mentor_client.put("/api/v1/mentor/profile/", payload, format="json")
        self.assertEqual(saved.status_code, 200)
        self.assertFalse(saved.json()["is_verified"])
        self.assertEqual(saved.json()["availability"], [{"weekday": 1, "start_time": "16:00:00", "end_time": "18:00:00"}])
        payload["availability"] = []
        self.assertEqual(self.mentor_client.put("/api/v1/mentor/profile/", payload, format="json").json()["availability"], [])
        self.assertEqual(MentorProfile.objects.filter(mentor=self.mentor).count(), 1)

    def test_profile_rejects_bad_spheres_and_reversed_times(self):
        base = {"bio": "", "focus_spheres": [], "accepting_requests": True, "availability": []}
        self.assertEqual(self.mentor_client.put("/api/v1/mentor/profile/", {**base, "focus_spheres": ["other"]}, format="json").status_code, 400)
        self.assertEqual(self.mentor_client.put("/api/v1/mentor/profile/", {**base, "focus_spheres": [LifeSphere.ACADEMIA_CAREER] * 2}, format="json").status_code, 400)
        reversed_slot = [{"weekday": 0, "start_time": "18:00", "end_time": "17:00"}]
        self.assertEqual(self.mentor_client.put("/api/v1/mentor/profile/", {**base, "availability": reversed_slot}, format="json").status_code, 400)

    def test_only_mentors_edit_profiles(self):
        self.assertEqual(self.mentee_client.get("/api/v1/mentor/profile/").status_code, 403)
        self.assertEqual(self.admin_client.put("/api/v1/mentor/profile/", {}, format="json").status_code, 403)

    def test_full_request_and_accept_flow_creates_assignment(self):
        self.profile()
        created = self.request_mentor()
        self.assertEqual(created.status_code, 201)
        request_id = created.json()["id"]
        received = Notification.objects.get(recipient=self.mentor, kind=Notification.Kind.MENTORSHIP_REQUEST_RECEIVED)
        self.assertNotIn("studies", received.message)
        listed = self.mentor_client.get("/api/v1/mentorship-requests/").json()["results"]
        self.assertEqual([item["message"] for item in listed], ["I would value guidance in my studies."])

        accepted = self.mentor_client.post(f"/api/v1/mentorship-requests/{request_id}/accept/")
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.json()["status"], "accepted")
        assignment = MentorAssignment.objects.get(mentee=self.mentee, status=MentorAssignment.Status.ACTIVE)
        self.assertEqual(assignment.mentor, self.mentor)
        self.assertEqual(MentorshipRequest.objects.get(pk=request_id).assignment, assignment)
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="mentor_assignment_created", target_id=assignment.pk, metadata__source="mentorship_request").exists())
        received.refresh_from_db()
        self.assertIsNotNone(received.invalidated_at)
        self.assertTrue(Notification.objects.filter(recipient=self.mentee, kind=Notification.Kind.MENTORSHIP_REQUEST_ACCEPTED).exists())
        # The new assignment immediately opens existing assignment-backed features.
        self.assertEqual(self.mentee_client.get("/api/v1/growth/mentee/mentor/").json()["mentor_id"], str(self.mentor.pk))

    def test_one_pending_request_per_mentee_and_none_with_active_mentor(self):
        self.profile()
        self.profile(mentor=self.other_mentor)
        self.assertEqual(self.request_mentor().status_code, 201)
        self.assertEqual(self.request_mentor(mentor=self.other_mentor).status_code, 409)
        MentorshipRequest.objects.all().update(status=MentorshipRequest.Status.WITHDRAWN)
        MentorAssignment.objects.create(mentor=self.other_mentor, mentee=self.mentee)
        self.assertEqual(self.request_mentor().status_code, 409)

    def test_cannot_request_unverified_mentor_or_as_non_mentee(self):
        self.profile(is_verified=False)
        self.assertEqual(self.request_mentor().status_code, 400)
        self.profile(mentor=self.other_mentor)
        self.assertEqual(self.request_mentor(client=self.client_for(self.mentor), mentor=self.other_mentor).status_code, 403)

    def test_only_the_requested_mentor_can_decide(self):
        self.profile()
        request_id = self.request_mentor().json()["id"]
        other = self.client_for(self.other_mentor)
        self.assertEqual(other.post(f"/api/v1/mentorship-requests/{request_id}/accept/").status_code, 404)
        self.assertEqual(self.mentee_client.post(f"/api/v1/mentorship-requests/{request_id}/accept/").status_code, 403)
        self.assertFalse(MentorAssignment.objects.exists())

    def test_decline_notifies_mentee_and_frees_them_to_ask_again(self):
        self.profile()
        self.profile(mentor=self.other_mentor)
        request_id = self.request_mentor().json()["id"]
        declined = self.mentor_client.post(f"/api/v1/mentorship-requests/{request_id}/decline/")
        self.assertEqual(declined.json()["status"], "declined")
        self.assertTrue(Notification.objects.filter(recipient=self.mentee, kind=Notification.Kind.MENTORSHIP_REQUEST_DECLINED).exists())
        self.assertEqual(self.mentor_client.post(f"/api/v1/mentorship-requests/{request_id}/accept/").status_code, 409)
        self.assertEqual(self.request_mentor(mentor=self.other_mentor).status_code, 201)

    def test_mentee_withdraws_only_own_pending_request(self):
        self.profile()
        request_id = self.request_mentor().json()["id"]
        self.assertEqual(self.client_for(self.other_mentee).post(f"/api/v1/mentorship-requests/{request_id}/withdraw/").status_code, 404)
        withdrawn = self.mentee_client.post(f"/api/v1/mentorship-requests/{request_id}/withdraw/")
        self.assertEqual(withdrawn.json()["status"], "withdrawn")
        self.assertIsNotNone(Notification.objects.get(kind=Notification.Kind.MENTORSHIP_REQUEST_RECEIVED).invalidated_at)
        self.assertEqual(self.mentor_client.post(f"/api/v1/mentorship-requests/{request_id}/accept/").status_code, 409)

    def test_requests_are_visible_only_to_their_participants(self):
        self.profile()
        self.request_mentor()
        self.assertEqual(self.client_for(self.other_mentee).get("/api/v1/mentorship-requests/").json()["count"], 0)
        self.assertEqual(self.client_for(self.other_mentor).get("/api/v1/mentorship-requests/").json()["count"], 0)
        self.assertEqual(self.admin_client.get("/api/v1/mentorship-requests/").status_code, 403)

    @override_settings(MENTORSHIP_REQUEST_EXPIRY_DAYS=7)
    def test_expired_requests_cannot_be_accepted_and_are_marked_by_command(self):
        self.profile()
        request_id = self.request_mentor().json()["id"]
        item = MentorshipRequest.objects.get(pk=request_id)
        self.assertAlmostEqual((item.expires_at - timezone.now()).days, 6, delta=1)
        MentorshipRequest.objects.filter(pk=request_id).update(expires_at=timezone.now() - timedelta(minutes=1))
        self.assertEqual(self.mentor_client.post(f"/api/v1/mentorship-requests/{request_id}/accept/").status_code, 409)
        self.assertEqual(self.mentee_client.get("/api/v1/mentorship-requests/").json()["results"][0]["status"], "expired")
        out = StringIO()
        call_command("expire_mentorship_requests", stdout=out)
        self.assertEqual(MentorshipRequest.objects.get(pk=request_id).status, MentorshipRequest.Status.EXPIRED)
        # An expired request no longer blocks a new one.
        self.assertEqual(self.request_mentor().status_code, 201)

    def test_accept_rechecks_accounts_at_decision_time(self):
        self.profile()
        request_id = self.request_mentor().json()["id"]
        self.mentee.account_status = User.AccountStatus.DISABLED
        self.mentee.save()
        self.assertEqual(self.mentor_client.post(f"/api/v1/mentorship-requests/{request_id}/accept/").status_code, 400)
        self.assertFalse(MentorAssignment.objects.exists())

    def test_administrator_verifies_profiles_with_audit(self):
        profile = self.profile(is_verified=False)
        url = f"/api/v1/admin/mentor-profiles/{self.mentor.pk}/verify/"
        self.assertEqual(self.mentor_client.post(url, {"verified": True}, format="json").status_code, 403)
        queue = self.admin_client.get("/api/v1/admin/mentor-profiles/?verified=false").json()["results"]
        self.assertEqual([(item["email"], item["has_profile"]) for item in queue], [("mentor@example.org", True), ("other-mentor@example.org", False)])
        verified = self.admin_client.post(url, {"verified": True}, format="json")
        self.assertTrue(verified.json()["is_verified"])
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="mentor_profile_verified", target_id=profile.pk).exists())
        self.assertEqual(self.mentee_client.get("/api/v1/mentors/").json()["count"], 1)
        self.admin_client.post(url, {"verified": False}, format="json")
        self.assertEqual(self.mentee_client.get("/api/v1/mentors/").json()["count"], 0)

    def test_approved_mentor_without_profile_can_be_verified_into_directory(self):
        url = f"/api/v1/admin/mentor-profiles/{self.other_mentor.pk}/verify/"
        verified = self.admin_client.post(url, {"verified": True}, format="json")
        self.assertEqual(verified.status_code, 200)
        self.assertTrue(verified.json()["has_profile"])
        listed = self.mentee_client.get("/api/v1/mentors/").json()["results"]
        self.assertEqual([item["mentor_id"] for item in listed], [str(self.other_mentor.pk)])
        self.assertEqual(self.admin_client.get("/api/v1/admin/mentor-profiles/?verified=true").json()["count"], 1)
        pending = self.make_user("pending-mentor@example.org", User.Role.MENTOR, User.AccountStatus.PENDING)
        self.assertEqual(self.admin_client.post(f"/api/v1/admin/mentor-profiles/{pending.pk}/verify/", {"verified": True}, format="json").status_code, 404)
        self.assertEqual(self.admin_client.post(f"/api/v1/admin/mentor-profiles/{self.mentee.pk}/verify/", {"verified": True}, format="json").status_code, 404)

    def test_mentee_sees_assigned_mentor_availability_even_when_not_accepting(self):
        self.assertIsNone(self.mentee_client.get("/api/v1/mentee/mentor-availability/").json())
        profile = self.profile(accepting_requests=False)
        profile.availability.create(weekday=1, start_time="16:00", end_time="18:00")
        MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)
        data = self.mentee_client.get("/api/v1/mentee/mentor-availability/").json()
        self.assertEqual(data["mentor_id"], str(self.mentor.pk))
        self.assertEqual(data["availability"], [{"weekday": 1, "start_time": "16:00:00", "end_time": "18:00:00"}])
        self.assertEqual(self.mentor_client.get("/api/v1/mentee/mentor-availability/").status_code, 403)
