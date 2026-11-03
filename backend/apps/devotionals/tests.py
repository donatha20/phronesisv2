from datetime import date, datetime, timedelta, timezone as datetime_timezone
from unittest.mock import patch

from django.conf import settings
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User

from .models import Completion, Devotional, DevotionalStatusEvent, Reflection, SavedDevotional
from .services import reading_statistics


class DevotionalTestMixin:
    def create_user(self, email, role=User.Role.MENTEE, account_status=User.AccountStatus.APPROVED):
        user = User.objects.create_user(email=email, google_sub=f"sub-{email}", display_name=email.split("@")[0])
        user.role = role
        user.account_status = account_status
        user.save()
        return user

    def create_devotional(self, *, author=None, status=Devotional.Status.PUBLISHED, publication_date=None, title="A Test Devotional"):
        author = author or self.curator
        publication_date = publication_date or timezone.localdate()
        return Devotional.objects.create(
            title=title,
            publication_date=publication_date,
            scripture_reference="Psalm 1:1",
            theme="Test theme",
            life_sphere=Devotional.LifeSphere.PERSONAL_GROWTH,
            estimated_reading_minutes=5,
            scripture_text="",
            memory_verse="",
            memory_verse_reference="",
            body="Test devotional body.",
            practical_application="Try one step.",
            reflection_questions=["What stood out to you?"],
            author=author,
            status=status,
        )

    def setUp(self):
        self.reader = self.create_user("reader@example.org")
        self.curator = self.create_user("curator@example.org", role=User.Role.CURATOR)
        self.other_curator = self.create_user("other-curator@example.org", role=User.Role.CURATOR)
        self.admin = self.create_user("admin@example.org", role=User.Role.ADMINISTRATOR)
        self.client = APIClient()
        self.client.force_login(self.reader)


class DevotionalApiTests(DevotionalTestMixin, TestCase):

    def test_approved_user_sees_published_content_and_empty_collection(self):
        empty = self.client.get("/api/v1/devotionals/")
        self.assertEqual(empty.status_code, 200)
        self.assertEqual(empty.json()["results"], [])

        devotional = self.create_devotional()
        response = self.client.get("/api/v1/devotionals/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"][0]["id"], str(devotional.pk))
        self.assertEqual(response.json()["results"][0]["scripture_reference"], "Psalm 1:1")
        self.assertEqual(response.json()["results"][0]["life_sphere"], "personal_growth")
        self.assertTrue(response.json()["results"][0]["is_completed"] is False)
        self.assertIn("no-store", response["Cache-Control"])

    def test_draft_archived_and_future_content_are_not_public(self):
        draft = self.create_devotional(status=Devotional.Status.DRAFT)
        archived = self.create_devotional(status=Devotional.Status.ARCHIVED, title="Archived")
        submitted = self.create_devotional(status=Devotional.Status.SUBMITTED, title="Submitted")
        returned = self.create_devotional(status=Devotional.Status.RETURNED, title="Returned")
        approved = self.create_devotional(status=Devotional.Status.APPROVED, title="Approved")
        future = self.create_devotional(publication_date=timezone.localdate() + timedelta(days=1), title="Future")

        self.assertEqual(self.client.get(f"/api/v1/devotionals/{draft.pk}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{archived.pk}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{submitted.pk}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{returned.pk}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{approved.pk}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{future.pk}/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/devotionals/").json()["results"], [])

    def test_reader_can_filter_published_entries_by_life_sphere_and_theme(self):
        first = self.create_devotional(title="Discipline")
        first.life_sphere = Devotional.LifeSphere.PERSONAL_GROWTH
        first.theme = "Prayer"
        first.save(update_fields=["life_sphere", "theme"])
        second = self.create_devotional(title="Calling", publication_date=timezone.localdate() - timedelta(days=1))
        second.life_sphere = Devotional.LifeSphere.CALLING
        second.theme = "Work"
        second.save(update_fields=["life_sphere", "theme"])
        response = self.client.get("/api/v1/devotionals/?life_sphere=calling&theme=work")
        self.assertEqual([row["id"] for row in response.json()["results"]], [str(second.pk)])

    def test_daily_selection_uses_configured_local_date_and_validates_date(self):
        today = timezone.localdate()
        devotional = self.create_devotional(publication_date=today)

        self.assertEqual(self.client.get("/api/v1/devotionals/daily/").json()["id"], str(devotional.pk))
        self.assertEqual(self.client.get(f"/api/v1/devotionals/daily/?date={today.isoformat()}").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/devotionals/daily/?date=not-a-date").status_code, 400)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/daily/?date={(today + timedelta(days=1)).isoformat()}").status_code, 404)

    def test_pending_disabled_and_anonymous_users_cannot_read_devotionals(self):
        self.create_devotional()
        self.assertEqual(APIClient().get("/api/v1/devotionals/").status_code, 401)

        pending = self.create_user("pending@example.org", account_status=User.AccountStatus.PENDING)
        pending_client = APIClient()
        pending_client.force_login(pending)
        self.assertEqual(pending_client.get("/api/v1/devotionals/").status_code, 403)

        disabled = self.create_user("disabled@example.org", account_status=User.AccountStatus.DISABLED)
        disabled_client = APIClient()
        disabled_client.force_login(disabled)
        self.assertEqual(disabled_client.get("/api/v1/devotionals/").status_code, 401)

    def test_only_curators_and_administrators_can_create_manage_or_publish(self):
        payload = {
            "title": "Draft from reader",
            "publication_date": timezone.localdate().isoformat(),
            "scripture_reference": "Psalm 1:1",
            "body": "Plain devotional body.",
            "theme": "Trust",
            "life_sphere": "personal_growth",
            "estimated_reading_minutes": 6,
            "practical_application": "Set aside time to reflect.",
            "status": "published",
            "author_id": str(self.admin.pk),
        }
        denied = self.client.post("/api/v1/devotionals/manage/", payload, format="json")
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(Devotional.objects.count(), 0)

        curator_client = APIClient()
        curator_client.force_login(self.curator)
        created = curator_client.post("/api/v1/devotionals/manage/", payload, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["status"], "draft")
        draft = Devotional.objects.get(pk=created.json()["id"])
        self.assertEqual(draft.author_id, self.curator.pk)

        submitted = curator_client.post(f"/api/v1/devotionals/manage/{draft.pk}/submit/")
        self.assertEqual(submitted.status_code, 200)
        self.assertEqual(submitted.json()["status"], "submitted_for_review")
        self.assertEqual(curator_client.post(f"/api/v1/devotionals/manage/{draft.pk}/approve/").status_code, 409)
        admin_client = APIClient()
        admin_client.force_login(self.admin)
        self.assertEqual(admin_client.post(f"/api/v1/devotionals/manage/{draft.pk}/approve/").status_code, 200)
        published = curator_client.post(f"/api/v1/devotionals/manage/{draft.pk}/publish/")
        self.assertEqual(published.status_code, 200)
        draft.refresh_from_db()
        self.assertEqual(draft.status, Devotional.Status.PUBLISHED)

    def test_curator_cannot_read_or_modify_another_curators_drafts(self):
        draft = self.create_devotional(author=self.other_curator, status=Devotional.Status.DRAFT)
        curator_client = APIClient()
        curator_client.force_login(self.curator)

        self.assertEqual(curator_client.get("/api/v1/devotionals/manage/").json()["results"], [])
        self.assertEqual(curator_client.get(f"/api/v1/devotionals/manage/{draft.pk}/").status_code, 404)
        self.assertEqual(curator_client.patch(
            f"/api/v1/devotionals/manage/{draft.pk}/", {"title": "Stolen"}, format="json",
        ).status_code, 404)
        self.assertEqual(curator_client.post(f"/api/v1/devotionals/manage/{draft.pk}/publish/").status_code, 404)
        draft.refresh_from_db()
        self.assertEqual(draft.title, "A Test Devotional")

    def test_curator_can_edit_own_draft_and_admin_can_manage_other_content(self):
        draft = self.create_devotional(author=self.curator, status=Devotional.Status.DRAFT)
        curator_client = APIClient()
        curator_client.force_login(self.curator)
        response = curator_client.patch(
            f"/api/v1/devotionals/manage/{draft.pk}/", {"title": "Edited draft"}, format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["title"], "Edited draft")

        admin_client = APIClient()
        admin_client.force_login(self.admin)
        self.assertEqual(admin_client.get("/api/v1/devotionals/manage/").status_code, 200)
        self.assertEqual(admin_client.get(f"/api/v1/devotionals/manage/{draft.pk}/").status_code, 200)
        draft.status = Devotional.Status.PUBLISHED
        draft.life_sphere = Devotional.LifeSphere.PERSONAL_GROWTH
        draft.theme = "Test"
        draft.estimated_reading_minutes = 5
        draft.practical_application = "Apply this idea."
        draft.save()
        self.assertEqual(admin_client.post(f"/api/v1/devotionals/manage/{draft.pk}/archive/").status_code, 200)

    def test_admin_can_approve_and_publish_submission_in_one_action(self):
        devotional = self.create_devotional(status=Devotional.Status.SUBMITTED)
        admin_client = APIClient()
        admin_client.force_login(self.admin)

        response = admin_client.post(
            f"/api/v1/devotionals/manage/{devotional.pk}/approve-and-publish/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], Devotional.Status.PUBLISHED)
        self.assertTrue(response.json()["reviewed_at"])
        self.assertTrue(response.json()["published_at"])
        devotional.refresh_from_db()
        self.assertEqual(devotional.reviewed_by_id, self.admin.pk)
        event = DevotionalStatusEvent.objects.get(devotional=devotional)
        self.assertEqual(event.from_status, Devotional.Status.SUBMITTED)
        self.assertEqual(event.to_status, Devotional.Status.PUBLISHED)
        self.assertEqual(self.client.get("/api/v1/devotionals/").json()["results"][0]["id"], str(devotional.pk))

    def test_submit_requires_scripture_reference(self):
        devotional = self.create_devotional(status=Devotional.Status.DRAFT)
        devotional.scripture_reference = ""
        devotional.save(update_fields=["scripture_reference"])
        curator_client = APIClient()
        curator_client.force_login(self.curator)

        response = curator_client.post(f"/api/v1/devotionals/manage/{devotional.pk}/submit/")

        self.assertEqual(response.status_code, 400)
        self.assertIn("Scripture reference", response.json()["detail"])
        devotional.refresh_from_db()
        self.assertEqual(devotional.status, Devotional.Status.DRAFT)

    def test_submit_reports_the_specific_missing_review_fields(self):
        devotional = self.create_devotional(status=Devotional.Status.DRAFT)
        devotional.theme = ""
        devotional.save(update_fields=["theme"])
        curator_client = APIClient()
        curator_client.force_login(self.curator)

        response = curator_client.post(f"/api/v1/devotionals/manage/{devotional.pk}/submit/")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["detail"],
            "Provide a theme, life sphere, reading time, and practical application before review or publication.",
        )
        devotional.refresh_from_db()
        self.assertEqual(devotional.status, Devotional.Status.DRAFT)

    def test_review_return_revision_publish_and_status_timestamps(self):
        curator_client = APIClient(); curator_client.force_login(self.curator)
        admin_client = APIClient(); admin_client.force_login(self.admin)
        created = curator_client.post("/api/v1/devotionals/manage/", {
            "title": "A reviewable item", "publication_date": timezone.localdate().isoformat(),
            "scripture_reference": "Psalm 1:1", "body": "Creator-supplied reading.", "theme": "Practice",
            "life_sphere": "calling", "estimated_reading_minutes": 8,
            "practical_application": "Choose one next step.", "reflection_questions": ["What will you practice?"],
        }, format="json")
        self.assertEqual(created.status_code, 201)
        item_id = created.json()["id"]
        forged = curator_client.patch(f"/api/v1/devotionals/manage/{item_id}/", {"status": "published", "author": str(self.admin.pk)}, format="json")
        self.assertEqual(forged.status_code, 200)
        self.assertEqual(forged.json()["status"], "draft")
        self.assertEqual(curator_client.post(f"/api/v1/devotionals/manage/{item_id}/publish/").status_code, 409)
        self.assertEqual(curator_client.post(f"/api/v1/devotionals/manage/{item_id}/submit/").status_code, 200)
        self.assertEqual(curator_client.patch(f"/api/v1/devotionals/manage/{item_id}/", {"status": "published"}, format="json").status_code, 409)
        returned = admin_client.post(f"/api/v1/devotionals/manage/{item_id}/return/", {"note": "Please clarify the application."}, format="json")
        self.assertEqual(returned.status_code, 200)
        self.assertEqual(returned.json()["status"], "returned_for_revision")
        self.assertEqual(curator_client.patch(f"/api/v1/devotionals/manage/{item_id}/", {"body": "Revised reading."}, format="json").status_code, 200)
        self.assertEqual(curator_client.post(f"/api/v1/devotionals/manage/{item_id}/submit/").status_code, 200)
        self.assertEqual(admin_client.post(f"/api/v1/devotionals/manage/{item_id}/approve/").status_code, 200)
        published = admin_client.post(f"/api/v1/devotionals/manage/{item_id}/publish/")
        self.assertEqual(published.status_code, 200)
        self.assertTrue(published.json()["submitted_at"])
        self.assertTrue(published.json()["reviewed_at"])
        self.assertTrue(published.json()["published_at"])
        self.assertEqual(DevotionalStatusEvent.objects.filter(devotional_id=item_id).count(), 5)
        from apps.notifications.models import Notification
        notices = Notification.objects.filter(target_id=item_id, target_type=Notification.TargetType.DEVOTIONAL)
        self.assertEqual(notices.count(), 3)
        self.assertNotIn("clarify", " ".join(notices.values_list("message", flat=True)).lower())
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{item_id}/").status_code, 200)

    def test_only_administrator_can_review_and_curator_cannot_edit_submitted_content(self):
        item = self.create_devotional(author=self.curator, status=Devotional.Status.SUBMITTED)
        curator_client = APIClient(); curator_client.force_login(self.curator)
        other_curator_client = APIClient(); other_curator_client.force_login(self.other_curator)
        self.assertEqual(curator_client.patch(f"/api/v1/devotionals/manage/{item.pk}/", {"title": "change"}, format="json").status_code, 409)
        self.assertEqual(other_curator_client.get(f"/api/v1/devotionals/manage/{item.pk}/").status_code, 404)
        self.assertEqual(other_curator_client.post(f"/api/v1/devotionals/manage/{item.pk}/return/").status_code, 404)

    def test_publish_requires_complete_content_and_conflicting_published_dates_are_rejected(self):
        incomplete = Devotional.objects.create(
            title="Incomplete", publication_date=timezone.localdate(), author=self.curator,
        )
        curator_client = APIClient()
        curator_client.force_login(self.curator)
        response = curator_client.post(f"/api/v1/devotionals/manage/{incomplete.pk}/submit/")
        self.assertEqual(response.status_code, 400)
        incomplete.refresh_from_db()
        self.assertEqual(incomplete.status, Devotional.Status.DRAFT)

        existing = self.create_devotional()
        duplicate = self.create_devotional(author=self.curator, status=Devotional.Status.DRAFT, title="Another one")
        duplicate.life_sphere = Devotional.LifeSphere.PERSONAL_GROWTH
        duplicate.theme = "Trust"
        duplicate.estimated_reading_minutes = 5
        duplicate.practical_application = "Apply this idea."
        duplicate.save()
        self.assertEqual(curator_client.post(f"/api/v1/devotionals/manage/{duplicate.pk}/submit/").status_code, 200)
        admin_client = APIClient(); admin_client.force_login(self.admin)
        self.assertEqual(admin_client.post(f"/api/v1/devotionals/manage/{duplicate.pk}/approve/").status_code, 200)
        conflict = admin_client.post(f"/api/v1/devotionals/manage/{duplicate.pk}/publish/")
        self.assertIn(conflict.status_code, (400, 409))
        self.assertEqual(Devotional.objects.filter(publication_date=existing.publication_date, status="published").count(), 1)

    def test_duplicate_published_date_database_constraint(self):
        self.create_devotional()
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.create_devotional(title="Duplicate date")

    def test_missing_resources_and_unexpected_status_actions_return_safe_errors(self):
        self.assertEqual(self.client.get("/api/v1/devotionals/daily/?date=2024-01-01").status_code, 404)
        curator_client = APIClient()
        curator_client.force_login(self.curator)
        self.assertEqual(curator_client.post("/api/v1/devotionals/manage/00000000-0000-0000-0000-000000000000/publish/").status_code, 404)

    def test_content_is_plain_text_and_question_validation_is_bounded(self):
        curator_client = APIClient()
        curator_client.force_login(self.curator)
        payload = {
            "title": "Question test",
            "publication_date": timezone.localdate().isoformat(),
            "scripture_reference": "Psalm 1:1",
            "body": "<script>alert('not rendered as HTML')</script>",
            "reflection_questions": ["Question"] * 11,
        }
        response = curator_client.post("/api/v1/devotionals/manage/", payload, format="json")
        self.assertEqual(response.status_code, 400)

        payload["reflection_questions"] = ["Question"]
        payload["memory_verse"] = "A verse"
        response = curator_client.post("/api/v1/devotionals/manage/", payload, format="json")
        self.assertEqual(response.status_code, 400)


class PrivateReflectionAndCompletionTests(DevotionalTestMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.devotional = self.create_devotional()

    def test_reflections_are_private_and_upsert_is_scoped_to_current_user(self):
        saved = self.client.put(
            f"/api/v1/devotionals/{self.devotional.pk}/reflection/",
            {"text": "My private reflection", "user_id": str(self.admin.pk)},
            format="json",
        )
        self.assertEqual(saved.status_code, 201)
        reflection = Reflection.objects.get(pk=saved.json()["reflection"]["id"])
        self.assertEqual(reflection.user_id, self.reader.pk)

        edited = self.client.put(
            f"/api/v1/devotionals/{self.devotional.pk}/reflection/",
            {"text": "Updated private reflection", "user_id": str(self.admin.pk)},
            format="json",
        )
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(Reflection.objects.filter(user=self.reader, devotional=self.devotional).count(), 1)
        self.assertEqual(edited.json()["reflection"]["text"], "Updated private reflection")

        another_client = APIClient()
        another_client.force_login(self.other_curator)
        self.assertEqual(another_client.get("/api/v1/reflections/").json()["results"], [])
        self.assertIsNone(another_client.get(f"/api/v1/devotionals/{self.devotional.pk}/reflection/").json()["reflection"])
        self.assertEqual(another_client.delete(f"/api/v1/devotionals/{self.devotional.pk}/reflection/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/reflections/").json()["results"][0]["text"], "Updated private reflection")

    def test_reflection_delete_and_invalid_input(self):
        self.assertEqual(self.client.put(
            f"/api/v1/devotionals/{self.devotional.pk}/reflection/", {"text": "   "}, format="json",
        ).status_code, 400)
        self.client.put(
            f"/api/v1/devotionals/{self.devotional.pk}/reflection/", {"text": "Private note"}, format="json",
        )
        self.assertEqual(self.client.delete(f"/api/v1/devotionals/{self.devotional.pk}/reflection/").status_code, 204)
        self.assertEqual(Reflection.objects.filter(user=self.reader).count(), 0)

    def test_reflections_are_not_available_for_drafts_to_unrelated_users(self):
        draft = self.create_devotional(status=Devotional.Status.DRAFT)
        self.assertEqual(self.client.get(f"/api/v1/devotionals/{draft.pk}/reflection/").status_code, 404)
        self.assertEqual(self.client.put(
            f"/api/v1/devotionals/{draft.pk}/reflection/", {"text": "Should not save"}, format="json",
        ).status_code, 404)

    def test_completion_is_idempotent_and_user_id_fields_are_ignored(self):
        path = f"/api/v1/devotionals/{self.devotional.pk}/complete/"
        first = self.client.post(path, {"user": str(self.admin.pk), "user_id": str(self.admin.pk)}, format="json")
        second = self.client.post(path, {"user_id": str(self.admin.pk)}, format="json")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(Completion.objects.filter(user=self.reader, devotional=self.devotional).count(), 1)
        self.assertEqual(Completion.objects.filter(user=self.admin).count(), 0)
        self.assertTrue(self.client.get("/api/v1/devotionals/").json()["results"][0]["is_completed"])

    def test_completion_requires_published_content_and_csrf_for_cookie_writes(self):
        draft = self.create_devotional(status=Devotional.Status.DRAFT)
        self.assertEqual(self.client.post(f"/api/v1/devotionals/{draft.pk}/complete/").status_code, 404)

        csrf_client = APIClient(enforce_csrf_checks=True)
        csrf_client.force_login(self.reader)
        path = f"/api/v1/devotionals/{self.devotional.pk}/complete/"
        self.assertEqual(csrf_client.post(path).status_code, 403)
        token = csrf_client.get("/api/v1/auth/csrf/").json()["csrfToken"]
        self.assertEqual(csrf_client.post(path, HTTP_X_CSRFTOKEN=token).status_code, 201)

    def test_completion_history_and_statistics_are_current_users_only(self):
        self.client.post(f"/api/v1/devotionals/{self.devotional.pk}/complete/")
        response = self.client.get("/api/v1/progress/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 1)
        self.assertEqual(response.json()["stats"]["totalCompletions"], 1)
        self.assertEqual(response.json()["stats"]["currentStreakDays"], 1)
        self.assertEqual(response.json()["results"][0]["devotional"]["id"], str(self.devotional.pk))

        another_client = APIClient()
        another_client.force_login(self.admin)
        self.assertEqual(another_client.get("/api/v1/progress/").json()["count"], 0)

    def test_completion_database_constraint_prevents_duplicate_rows(self):
        Completion.objects.create(user=self.reader, devotional=self.devotional)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Completion.objects.create(user=self.reader, devotional=self.devotional)

    def test_timezone_current_and_longest_streak_rules(self):
        utc = datetime_timezone.utc
        timestamps = [
            datetime(2026, 1, 1, 21, 30, tzinfo=utc),  # Jan 2 locally
            datetime(2026, 1, 2, 22, 0, tzinfo=utc),   # Jan 3 locally
            datetime(2026, 1, 4, 0, 0, tzinfo=utc),    # Jan 4 locally
        ]
        with override_settings(TIME_ZONE="Africa/Dar_es_Salaam"):
            current = reading_statistics(timestamps, today=date(2026, 1, 4))
            missed_day = reading_statistics(timestamps, today=date(2026, 1, 6))

        self.assertEqual(current["totalCompletions"], 3)
        self.assertEqual(current["currentStreakDays"], 3)
        self.assertEqual(current["longestStreakDays"], 3)
        self.assertEqual(current["lastCompletedDate"], "2026-01-04")
        self.assertEqual(missed_day["currentStreakDays"], 0)
        self.assertEqual(missed_day["longestStreakDays"], 3)

    def test_published_date_constraint_is_reported_without_leaking_content(self):
        other = self.create_devotional(author=self.curator, status=Devotional.Status.DRAFT)
        curator_client = APIClient()
        curator_client.force_login(self.curator)

        response = curator_client.post(f"/api/v1/devotionals/manage/{other.pk}/publish/")
        self.assertIn(response.status_code, (400, 409))
        self.assertNotIn("body", response.json())
        self.assertEqual(
            Devotional.objects.filter(publication_date=other.publication_date, status=Devotional.Status.PUBLISHED).count(),
            1,
        )


class SavedDevotionalAndAuthoringTests(DevotionalTestMixin, TestCase):
    def test_reader_saves_and_unsaves_published_devotional_privately(self):
        devotional = self.create_devotional()
        self.assertEqual(self.client.put(f"/api/v1/devotionals/{devotional.pk}/save/").status_code, 201)
        self.assertEqual(self.client.put(f"/api/v1/devotionals/{devotional.pk}/save/").status_code, 200)
        self.assertTrue(self.client.get(f"/api/v1/devotionals/{devotional.pk}/").json()["is_saved"])
        self.assertEqual([item["id"] for item in self.client.get("/api/v1/devotionals/saved/").json()["results"]], [str(devotional.pk)])
        other = APIClient(); other.force_login(self.create_user("other@example.org"))
        self.assertEqual(other.get("/api/v1/devotionals/saved/").json()["count"], 0)
        self.assertFalse(other.get(f"/api/v1/devotionals/{devotional.pk}/").json()["is_saved"])
        self.assertEqual(self.client.delete(f"/api/v1/devotionals/{devotional.pk}/save/").status_code, 204)
        self.assertEqual(self.client.get("/api/v1/devotionals/saved/").json()["count"], 0)

    def test_unpublished_devotionals_cannot_be_saved_or_listed(self):
        draft = self.create_devotional(status=Devotional.Status.DRAFT)
        self.assertEqual(self.client.put(f"/api/v1/devotionals/{draft.pk}/save/").status_code, 404)
        published = self.create_devotional(publication_date=timezone.localdate() - timedelta(days=1))
        self.client.put(f"/api/v1/devotionals/{published.pk}/save/")
        Devotional.objects.filter(pk=published.pk).update(status=Devotional.Status.ARCHIVED)
        self.assertEqual(self.client.get("/api/v1/devotionals/saved/").json()["count"], 0)
        self.assertTrue(SavedDevotional.objects.filter(devotional=published).exists())

    def test_elder_commentary_is_authored_and_published(self):
        devotional = self.create_devotional()
        Devotional.objects.filter(pk=devotional.pk).update(elder_commentary="Wisdom grows in quiet obedience.")
        self.assertEqual(self.client.get("/api/v1/devotionals/daily/").json()["elder_commentary"], "Wisdom grows in quiet obedience.")

    def test_mentor_authors_own_drafts_but_only_administrators_approve(self):
        mentor = self.create_user("elder@example.org", role=User.Role.MENTOR)
        mentor_client = APIClient(); mentor_client.force_login(mentor)
        created = mentor_client.post("/api/v1/devotionals/manage/", {
            "title": "Walking in Wisdom", "publication_date": (timezone.localdate() + timedelta(days=3)).isoformat(),
            "scripture_reference": "James 1:5", "body": "An elder's reading.", "theme": "Wisdom", "life_sphere": "personal_growth",
            "estimated_reading_minutes": 5, "practical_application": "Ask for wisdom today.", "elder_commentary": "From one who has walked this road.",
        }, format="json")
        self.assertEqual(created.status_code, 201)
        item_id = created.json()["id"]
        self.assertEqual(created.json()["elder_commentary"], "From one who has walked this road.")
        self.assertEqual(mentor_client.post(f"/api/v1/devotionals/manage/{item_id}/submit/").status_code, 200)
        self.assertEqual(mentor_client.post(f"/api/v1/devotionals/manage/{item_id}/approve-and-publish/").status_code, 409)
        self.assertEqual([item["id"] for item in mentor_client.get("/api/v1/devotionals/manage/").json()["results"]], [item_id])
        self.create_devotional(title="A curator's draft", status=Devotional.Status.DRAFT)
        self.assertEqual(mentor_client.get("/api/v1/devotionals/manage/").json()["count"], 1)
        self.assertEqual(self.client.get("/api/v1/devotionals/manage/").status_code, 403)
