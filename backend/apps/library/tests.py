from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import GovernanceAuditEvent, User
from apps.growth.models import MentorAssignment
from apps.integrations import google
from apps.integrations.models import GoogleConnection

from .models import Cohort, CohortMembership, Resource, ResourceFlag


def reply(status=200, **body):
    response = MagicMock(status_code=status)
    response.json.return_value = body
    return response


class LibraryTests(TestCase):
    def member(self, email, role):
        return User.objects.create_user(email=email, google_sub=f"sub-{email}", display_name=email.split("@")[0], role=role, account_status="approved")

    def setUp(self):
        self.curator = self.member("curator@example.org", "curator")
        self.mentor = self.member("mentor@example.org", "mentor")
        self.mentee = self.member("mentee@example.org", "mentee")
        self.other_mentee = self.member("other@example.org", "mentee")
        self.admin = self.member("admin@example.org", "administrator")
        self.cohort = Cohort.objects.create(name="Kingdom Mindset", leader=self.mentor)
        CohortMembership.objects.create(cohort=self.cohort, user=self.mentee)

    def client_for(self, user=None):
        client = APIClient()
        if user:
            client.force_login(user)
        return client

    def resource(self, title, tier, **extra):
        return Resource.objects.create(title=title, category="guide", tier=tier, source="link", url="https://example.org/r", author=self.curator, **extra)

    def titles(self, client, query=""):
        return sorted(item["title"] for item in client.get(f"/api/v1/library/resources/{query}").json()["results"])

    def test_access_tiers_are_enforced_for_every_viewer(self):
        self.resource("Public", "public")
        self.resource("Registered", "registered")
        self.resource("Elders", "elders")
        self.resource("Cohort", "cohort", cohort=self.cohort)
        self.resource("Removed", "public", status="removed")
        self.assertEqual(self.titles(self.client_for()), ["Public"])
        self.assertEqual(self.titles(self.client_for(self.other_mentee)), ["Public", "Registered"])
        self.assertEqual(self.titles(self.client_for(self.mentee)), ["Cohort", "Public", "Registered"])
        self.assertEqual(self.titles(self.client_for(self.mentor)), ["Cohort", "Elders", "Public", "Registered"])
        self.assertEqual(self.titles(self.client_for(self.admin)), ["Cohort", "Elders", "Public", "Registered"])
        cohort_only = Resource.objects.get(title="Cohort")
        self.assertEqual(self.client_for(self.other_mentee).get(f"/api/v1/library/resources/{cohort_only.pk}/").status_code, 404)

    def test_search_category_and_saved_filters(self):
        self.resource("Romans study guide", "registered")
        book = Resource.objects.create(title="Celebration of Discipline", category="book", tier="registered", source="link", url="https://example.org/b", author=self.curator)
        client = self.client_for(self.mentee)
        self.assertEqual(self.titles(client, "?q=romans"), ["Romans study guide"])
        self.assertEqual(self.titles(client, "?category=book"), ["Celebration of Discipline"])
        self.assertEqual(client.put(f"/api/v1/library/resources/{book.pk}/save/").status_code, 200)
        self.assertEqual(self.titles(client, "?saved=1"), ["Celebration of Discipline"])
        self.assertTrue(client.get(f"/api/v1/library/resources/{book.pk}/").json()["is_saved"])
        self.assertEqual(self.titles(self.client_for(self.other_mentee), "?saved=1"), [])

    def test_only_authors_publish_and_mentors_publish_only_to_cohorts_they_lead(self):
        payload = {"title": "Week 1 outline", "category": "curriculum", "tier": "cohort", "cohort_id": str(self.cohort.pk), "source": "link", "url": "https://example.org/w1"}
        self.assertEqual(self.client_for(self.mentee).post("/api/v1/library/resources/", payload, format="json").status_code, 403)
        created = self.client_for(self.mentor).post("/api/v1/library/resources/", payload, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual((created.json()["tier_label"], created.json()["cohort_name"]), ("Enrolled Cohort", "Kingdom Mindset"))
        foreign = Cohort.objects.create(name="Not mine", leader=self.admin)
        self.assertEqual(self.client_for(self.mentor).post("/api/v1/library/resources/", {**payload, "cohort_id": str(foreign.pk)}, format="json").status_code, 404)
        self.assertEqual(self.client_for(self.curator).post("/api/v1/library/resources/", {**payload, "tier": "cohort", "cohort_id": None}, format="json").status_code, 400)
        self.assertEqual(self.client_for(self.curator).post("/api/v1/library/resources/", {**payload, "tier": "public", "url": "javascript:alert(1)"}, format="json").status_code, 400)
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="library_resource_published").exists())

    def test_publishing_a_drive_file_reads_its_details_and_can_share_it(self):
        GoogleConnection.objects.create(user=self.curator, google_sub=self.curator.google_sub, google_email=self.curator.email, scopes=[google.SERVICES["drive"]],
                                        refresh_token="r", access_token="t", access_token_expires_at=timezone.now() + timedelta(hours=1))
        meta = reply(id="file-9", name="Discipleship Handbook.pdf", mimeType="application/pdf", size="2400000", webViewLink="https://drive.google.com/file/d/file-9/view")
        with patch("apps.integrations.drive.requests.request", side_effect=[meta, reply(id="perm")]) as request:
            response = self.client_for(self.curator).post("/api/v1/library/resources/", {"title": "Discipleship Handbook", "category": "book", "tier": "registered", "source": "drive", "drive_file_id": "file-9", "share_with_link": True}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual((response.json()["url"], response.json()["file_size"]), ("https://drive.google.com/file/d/file-9/view", 2400000))
        share = request.call_args_list[1]
        self.assertEqual((share.args[0], share.kwargs["json"]), ("POST", {"role": "reader", "type": "anyone"}))
        no_drive = self.client_for(self.mentor).post("/api/v1/library/resources/", {"title": "X", "category": "book", "tier": "registered", "source": "drive", "drive_file_id": "f"}, format="json")
        self.assertEqual(no_drive.status_code, 409)

    def test_authors_and_admins_edit_or_remove_others_cannot(self):
        item = self.resource("Editable", "registered")
        self.assertEqual(self.client_for(self.mentor).patch(f"/api/v1/library/resources/{item.pk}/", {"title": "Hijacked"}, format="json").status_code, 403)
        self.assertEqual(self.client_for(self.curator).patch(f"/api/v1/library/resources/{item.pk}/", {"title": "Renamed"}, format="json").json()["title"], "Renamed")
        self.assertEqual(self.client_for(self.admin).delete(f"/api/v1/library/resources/{item.pk}/").status_code, 204)
        self.assertEqual(Resource.objects.get(pk=item.pk).status, "removed")

    def test_flags_reach_administrators_who_keep_or_remove(self):
        item = self.resource("Questionable", "registered")
        client = self.client_for(self.mentee)
        self.assertEqual(client.post(f"/api/v1/library/resources/{item.pk}/flag/", {"reason": "Off-topic advertising"}, format="json").status_code, 201)
        self.assertEqual(client.post(f"/api/v1/library/resources/{item.pk}/flag/", {"reason": "Again"}, format="json").status_code, 409)
        self.assertEqual(self.client_for(self.mentor).get("/api/v1/admin/library/flags/").status_code, 403)
        flags = self.client_for(self.admin).get("/api/v1/admin/library/flags/").json()["results"]
        self.assertEqual([flag["reason"] for flag in flags], ["Off-topic advertising"])
        self.assertEqual(self.client_for(self.admin).post(f"/api/v1/admin/library/flags/{flags[0]['id']}/resolve/", {"decision": "remove"}, format="json").json(), {"outcome": "removed"})
        self.assertEqual(self.titles(client), [])
        self.assertEqual(ResourceFlag.objects.get().outcome, "removed")

    def test_cohort_enrolment_rules(self):
        client = self.client_for(self.mentor)
        created = client.post("/api/v1/library/cohorts/", {"name": "Young Adults"}, format="json")
        self.assertEqual(created.status_code, 201)
        cohort_id = created.json()["id"]
        self.assertEqual(client.post(f"/api/v1/library/cohorts/{cohort_id}/members/", {"user_id": str(self.other_mentee.pk)}, format="json").status_code, 400)
        MentorAssignment.objects.create(mentor=self.mentor, mentee=self.other_mentee)
        added = client.post(f"/api/v1/library/cohorts/{cohort_id}/members/", {"user_id": str(self.other_mentee.pk)}, format="json")
        self.assertEqual([member["display_name"] for member in added.json()["members"]], ["other"])
        self.assertEqual(self.client_for(self.mentee).post("/api/v1/library/cohorts/", {"name": "Mine"}, format="json").status_code, 403)
        self.assertEqual([item["name"] for item in self.client_for(self.mentee).get("/api/v1/library/cohorts/").json()], ["Kingdom Mindset"])
        self.assertEqual(self.client_for(self.admin).post(f"/api/v1/library/cohorts/{cohort_id}/members/", {"user_id": str(self.mentee.pk)}, format="json").status_code, 201)
        removed = client.delete(f"/api/v1/library/cohorts/{cohort_id}/members/?user_id={self.other_mentee.pk}")
        self.assertEqual([member["display_name"] for member in removed.json()["members"]], ["mentee"])
