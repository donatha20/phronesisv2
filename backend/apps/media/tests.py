from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import GovernanceAuditEvent, User

from .models import Episode, Series


class MediaHubTests(TestCase):
    def member(self, email, role):
        return User.objects.create_user(email=email, google_sub=f"sub-{email}", display_name=email.split("@")[0], role=role, account_status="approved")

    def setUp(self):
        self.curator = self.member("curator@example.org", "curator")
        self.mentee = self.member("mentee@example.org", "mentee")
        self.mentor = self.member("mentor@example.org", "mentor")

    def client_for(self, user):
        client = APIClient()
        client.force_login(user)
        return client

    def episode(self, **extra):
        values = {"title": "The Power of Prayer", "kind": "audio", "category": "podcast", "media_url": "https://cdn.example.org/prayer.mp3", "author": self.curator}
        values.update(extra)
        return Episode.objects.create(**values)

    def test_curators_publish_immediately_with_study_material_and_others_cannot(self):
        series = Series.objects.create(title="The Kingdom Mindset", created_by=self.curator)
        payload = {"title": "Seek First the Kingdom", "kind": "video", "category": "teaching", "media_url": "https://cdn.example.org/k1.mp4", "host": "Pastor James",
                   "scripture_focus": "Matthew 6:33", "summary": "Priorities.", "study_outline": "1. Seek\n2. Trust", "scripture_references": "Luke 12:31",
                   "discussion_guide_url": "https://cdn.example.org/k1-guide.pdf", "duration_minutes": 32, "series_id": str(series.pk), "episode_number": 1}
        self.assertEqual(self.client_for(self.mentee).post("/api/v1/media/episodes/", payload, format="json").status_code, 403)
        self.assertEqual(self.client_for(self.mentor).post("/api/v1/media/episodes/", payload, format="json").status_code, 403)
        created = self.client_for(self.curator).post("/api/v1/media/episodes/", payload, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual((created.json()["series_title"], created.json()["kind_label"]), ("The Kingdom Mindset", "Video"))
        listed = self.client_for(self.mentee).get("/api/v1/media/episodes/").json()["results"]
        self.assertEqual([item["title"] for item in listed], ["Seek First the Kingdom"])
        self.assertEqual(listed[0]["study_outline"], "1. Seek\n2. Trust")
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="media_episode_published").exists())

    def test_media_links_must_be_https(self):
        payload = {"title": "Insecure", "kind": "audio", "category": "sermon", "media_url": "http://cdn.example.org/a.mp3"}
        self.assertEqual(self.client_for(self.curator).post("/api/v1/media/episodes/", payload, format="json").status_code, 400)
        payload["media_url"] = "javascript:alert(1)"
        self.assertEqual(self.client_for(self.curator).post("/api/v1/media/episodes/", payload, format="json").status_code, 400)

    def test_filters_series_order_saved_and_progress(self):
        series = Series.objects.create(title="Kingdom", created_by=self.curator)
        second = self.episode(title="Part two", series=series, episode_number=2, category="teaching")
        self.episode(title="Part one", series=series, episode_number=1, category="teaching")
        self.episode(title="Sunday sermon", category="sermon", kind="video")
        self.episode(title="Removed", status="removed")
        client = self.client_for(self.mentee)
        self.assertEqual([item["title"] for item in client.get(f"/api/v1/media/episodes/?series={series.pk}").json()["results"]], ["Part one", "Part two"])
        self.assertEqual([item["title"] for item in client.get("/api/v1/media/episodes/?kind=video").json()["results"]], ["Sunday sermon"])
        self.assertEqual([item["title"] for item in client.get("/api/v1/media/episodes/?q=sunday").json()["results"]], ["Sunday sermon"])
        client.put(f"/api/v1/media/episodes/{second.pk}/save/")
        self.assertEqual([item["title"] for item in client.get("/api/v1/media/episodes/?saved=1").json()["results"]], ["Part two"])
        self.assertEqual(client.put(f"/api/v1/media/episodes/{second.pk}/progress/", {"position_seconds": 754}, format="json").status_code, 200)
        self.assertEqual(client.get(f"/api/v1/media/episodes/{second.pk}/").json()["position_seconds"], 754)
        self.assertEqual(self.client_for(self.mentor).get(f"/api/v1/media/episodes/{second.pk}/").json()["position_seconds"], 0)
        self.assertEqual(client.put(f"/api/v1/media/episodes/{second.pk}/progress/", {"position_seconds": -5}, format="json").status_code, 400)
        self.assertEqual(client.get("/api/v1/media/series/").json()[0]["episode_count"], 2)

    def test_only_the_author_or_an_administrator_changes_an_episode(self):
        item = self.episode()
        other_curator = self.member("other@example.org", "curator")
        self.assertEqual(self.client_for(other_curator).patch(f"/api/v1/media/episodes/{item.pk}/", {"title": "Mine now"}, format="json").status_code, 403)
        self.assertEqual(self.client_for(self.curator).patch(f"/api/v1/media/episodes/{item.pk}/", {"title": "Renamed"}, format="json").json()["title"], "Renamed")
        admin = self.member("admin@example.org", "administrator")
        self.assertEqual(self.client_for(admin).delete(f"/api/v1/media/episodes/{item.pk}/").status_code, 204)
        self.assertEqual(self.client_for(self.mentee).get(f"/api/v1/media/episodes/{item.pk}/").status_code, 404)

    def test_media_requires_an_approved_member(self):
        self.episode()
        self.assertIn(APIClient().get("/api/v1/media/episodes/").status_code, {401, 403})
        pending = User.objects.create_user(email="p@example.org", google_sub="sub-p", display_name="P", role="mentee", account_status="pending")
        self.assertEqual(self.client_for(pending).get("/api/v1/media/episodes/").status_code, 403)
