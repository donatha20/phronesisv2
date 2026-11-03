from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.growth.models import MentorAssignment
from .models import PrayerAuditEvent, PrayerRequest


class PrayerPrivacyTests(APITestCase):
    def setUp(self):
        self.mentee = self.user("mentee", "mentee")
        self.mentor = self.user("mentor", "mentor")
        self.other_mentee = self.user("other", "mentee")
        self.assignment = MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)

    def user(self, name, role):
        return User.objects.create_user(email=f"{name}@example.test", google_sub=f"sub-{name}", display_name=name, role=role, account_status="approved")

    def create_prayer(self, visibility="private", owner=None):
        return PrayerRequest.objects.create(owner=owner or self.mentee, title="Help", body="A private detail", visibility=visibility)

    def as_user(self, user):
        self.client.force_authenticate(user)

    def test_visibility_is_scoped_to_owner_assignment_and_community(self):
        private = self.create_prayer()
        mentor_only = self.create_prayer("mentor_only")
        community = self.create_prayer("community")
        self.as_user(self.other_mentee)
        response = self.client.get("/api/v1/prayers/")
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(self.client.get(f"/api/v1/prayers/{private.pk}/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/prayers/community/").data["count"], 1)
        self.as_user(self.mentor)
        self.assertEqual(self.client.get("/api/v1/prayers/mentor/").data["count"], 1)
        self.assertEqual(self.client.get(f"/api/v1/prayers/{mentor_only.pk}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/prayers/{community.pk}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/prayers/{private.pk}/").status_code, 404)
        self.assignment.status = MentorAssignment.Status.REVOKED
        self.assignment.save()
        self.assertEqual(self.client.get("/api/v1/prayers/mentor/").data["count"], 0)

    def test_visibility_role_restrictions_and_server_owned_fields(self):
        self.as_user(self.mentor)
        forbidden = self.client.post("/api/v1/prayers/", {"title": "x", "body": "y", "visibility": "mentor_only"})
        self.assertEqual(forbidden.status_code, 400)
        self.as_user(self.mentee)
        response = self.client.post("/api/v1/prayers/", {"title": "  Request  ", "body": " Details ", "visibility": "community", "status": "archived", "owner": str(self.other_mentee.pk)})
        self.assertEqual(response.status_code, 201, response.data)
        prayer = PrayerRequest.objects.get(pk=response.data["id"])
        self.assertEqual(prayer.owner, self.mentee)
        self.assertEqual(prayer.status, PrayerRequest.Status.ACTIVE)
        self.assertEqual(prayer.title, "Request")
        self.assertTrue(prayer.audit_events.filter(action=PrayerAuditEvent.Action.SHARED).exists())

    def test_answer_archive_and_no_store_headers(self):
        prayer = self.create_prayer("community")
        self.as_user(self.mentee)
        answer = self.client.post(f"/api/v1/prayers/{prayer.pk}/answer/", {"testimony": "A testimony"})
        self.assertEqual(answer.status_code, 200)
        prayer.refresh_from_db()
        self.assertIsNotNone(prayer.answered_at)
        self.assertEqual(prayer.testimony, "A testimony")
        self.assertIn("no-store", answer["Cache-Control"])
        self.assertEqual(self.client.get("/api/v1/prayers/community/").data["count"], 1)
        self.client.post(f"/api/v1/prayers/{prayer.pk}/archive/")
        prayer.refresh_from_db()
        self.assertEqual(prayer.status, PrayerRequest.Status.ARCHIVED)
        self.assertEqual(self.client.get("/api/v1/prayers/community/").data["count"], 0)

    def test_community_intercession_is_idempotent_and_audited_without_content(self):
        prayer = self.create_prayer("community")
        self.as_user(self.other_mentee)
        route = f"/api/v1/prayers/community/{prayer.pk}/pray/"
        self.assertEqual(self.client.post(route).data, {"support_count": 1, "has_prayed": True})
        self.client.post(route)
        self.assertEqual(prayer.community_support.count(), 1)
        event = prayer.audit_events.get(action=PrayerAuditEvent.Action.PRAYED)
        self.assertEqual(event.actor, self.other_mentee)
        self.assertNotIn("body", [field.name for field in PrayerAuditEvent._meta.fields])
        self.assertEqual(self.client.delete(route).data, {"support_count": 0, "has_prayed": False})

    def test_pending_users_are_denied(self):
        pending = User.objects.create_user(email="pending@example.test", google_sub="sub-pending")
        self.as_user(pending)
        self.assertEqual(self.client.get("/api/v1/prayers/").status_code, 403)
