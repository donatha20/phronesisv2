from datetime import timedelta
from zoneinfo import ZoneInfo

from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.growth.models import Goal, LifeSphere, MentorAssignment, Milestone
from apps.prayers.models import PrayerRequest
from apps.sessions.models import MentorshipSession
from .models import Notification, NotificationAuditEvent
from .services import deliver_session_reminders


class NotificationTests(APITestCase):
    def setUp(self):
        self.mentee = self.make_user("mentee", User.Role.MENTEE)
        self.mentor = self.make_user("mentor", User.Role.MENTOR)
        self.other = self.make_user("other", User.Role.MENTEE)
        self.admin = self.make_user("admin", User.Role.ADMINISTRATOR)
        self.assignment = MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)

    def make_user(self, name, role):
        return User.objects.create_user(
            email=f"{name}@notifications.test", google_sub=f"notification-{name}",
            display_name=name.title(), role=role, account_status=User.AccountStatus.APPROVED,
        )

    def use(self, user):
        self.client.force_authenticate(user)

    def schedule(self, *, start_at=None):
        session = MentorshipSession.objects.create(
            assignment=self.assignment,
            start_at=start_at or timezone.now() + timedelta(days=3),
            duration_minutes=60,
            format=MentorshipSession.Format.ONLINE,
        )
        return session

    def create_through_api(self):
        self.use(self.mentee)
        response = self.client.post("/api/v1/sessions/", {
            "other_participant_id": str(self.mentor.pk),
            "start_at": (timezone.now() + timedelta(days=3)).isoformat(),
            "duration_minutes": 60,
            "format": "online",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return MentorshipSession.objects.get(pk=response.data["id"])

    def test_session_invitation_is_sent_only_to_counterpart_and_is_private_no_store(self):
        session = self.create_through_api()
        self.assertEqual(Notification.objects.filter(recipient=self.mentor, target_id=session.pk).count(), 1)
        self.assertEqual(Notification.objects.filter(recipient=self.mentee, target_id=session.pk).count(), 0)
        self.use(self.mentor)
        response = self.client.get("/api/v1/notifications/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.data["results"][0]["target_id"], str(session.pk))
        self.use(self.other)
        self.assertEqual(self.client.get("/api/v1/notifications/").data["count"], 0)

    def test_read_one_and_read_all_are_recipient_scoped_and_idempotent(self):
        session = self.create_through_api()
        notification = Notification.objects.get(recipient=self.mentor, target_id=session.pk)
        self.use(self.other)
        self.assertEqual(self.client.patch(f"/api/v1/notifications/{notification.pk}/read/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/notifications/unread-count/").data["unread_count"], 0)
        self.use(self.mentor)
        one = self.client.patch(f"/api/v1/notifications/{notification.pk}/read/")
        self.assertEqual(one.status_code, 200)
        self.client.patch(f"/api/v1/notifications/{notification.pk}/read/")
        self.assertEqual(notification.audit_events.filter(action=NotificationAuditEvent.Action.READ).count(), 1)
        self.assertEqual(self.client.get("/api/v1/notifications/unread-count/").data["unread_count"], 0)
        self.client.post("/api/v1/notifications/read-all/")
        self.assertEqual(notification.audit_events.filter(action=NotificationAuditEvent.Action.READ).count(), 1)

    def test_reschedule_response_and_action_item_notifications_go_to_other_participant(self):
        session = self.create_through_api()
        self.use(self.mentee)
        before_notes = Notification.objects.count()
        private_note = self.client.put(
            f"/api/v1/sessions/{session.pk}/notes/",
            {"private_text": "A private session journal", "shared_text": "A shared note"}, format="json",
        )
        self.assertEqual(private_note.status_code, 200)
        self.assertEqual(Notification.objects.count(), before_notes)
        self.assertNotIn("private session journal", " ".join(Notification.objects.values_list("message", flat=True)))
        proposal = self.client.post(f"/api/v1/sessions/{session.pk}/reschedule/", {
            "start_at": (timezone.now() + timedelta(days=5)).isoformat(),
            "duration_minutes": 60,
            "format": "phone",
        }, format="json")
        self.assertEqual(proposal.status_code, 200, proposal.data)
        self.assertEqual(Notification.objects.filter(recipient=self.mentor, kind=Notification.Kind.SESSION_RESCHEDULE).count(), 1)
        self.use(self.mentor)
        accepted = self.client.patch(f"/api/v1/sessions/{session.pk}/reschedule/", {"decision": "accept"}, format="json")
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(Notification.objects.filter(recipient=self.mentee, kind=Notification.Kind.SESSION_RESCHEDULE_RESPONSE).count(), 1)
        action = self.client.post(f"/api/v1/sessions/{session.pk}/action-items/", {"description": "Plan next steps"}, format="json")
        self.assertEqual(action.status_code, 201, action.data)
        self.assertEqual(Notification.objects.filter(recipient=self.mentee, kind=Notification.Kind.SESSION_ACTION_ITEM).count(), 1)
        cancelled = self.client.post(f"/api/v1/sessions/{session.pk}/cancel/")
        self.assertEqual(cancelled.status_code, 200)
        self.assertEqual(Notification.objects.filter(recipient=self.mentee, kind=Notification.Kind.SESSION_CANCELLED).count(), 1)

    def test_private_prayer_never_notifies_mentor_but_explicit_mentor_sharing_does(self):
        self.use(self.mentee)
        private = self.client.post("/api/v1/prayers/", {"title": "Private title", "body": "Sensitive prayer text", "visibility": "private"}, format="json")
        self.assertEqual(private.status_code, 201)
        self.assertEqual(Notification.objects.count(), 0)
        shared = self.client.post("/api/v1/prayers/", {"title": "Shared title", "body": "Sensitive shared text", "visibility": "mentor_only"}, format="json")
        self.assertEqual(shared.status_code, 201)
        notice = Notification.objects.get(recipient=self.mentor, target_id=shared.data["id"])
        self.assertNotIn("Sensitive", notice.title + notice.message)
        self.assertNotIn("Shared title", notice.title + notice.message)
        self.use(self.other)
        self.assertEqual(self.client.get("/api/v1/notifications/").data["count"], 0)
        self.assertEqual([field.name for field in NotificationAuditEvent._meta.fields].count("message"), 0)

    def test_community_support_notifies_owner_only_and_private_request_is_not_intercessible(self):
        community = PrayerRequest.objects.create(owner=self.mentee, title="Open", body="Private prayer words", visibility="community")
        mentor_only = PrayerRequest.objects.create(owner=self.mentee, title="Mentor", body="Mentor-only words", visibility="mentor_only")
        self.use(self.other)
        self.assertEqual(self.client.post(f"/api/v1/prayers/community/{mentor_only.pk}/pray/").status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/prayers/community/{community.pk}/pray/").status_code, 200)
        notice = Notification.objects.get(recipient=self.mentee, target_id=community.pk)
        self.assertEqual(notice.kind, Notification.Kind.PRAYER_SUPPORT)
        self.assertNotIn("Private prayer words", notice.title + notice.message)
        self.assertEqual(Notification.objects.filter(target_id=mentor_only.pk).count(), 0)

    def test_revoking_assignment_invalidates_session_and_mentor_prayer_notices(self):
        session = self.create_through_api()
        self.use(self.mentee)
        prayer = self.client.post("/api/v1/prayers/", {"title": "Need help", "body": "Content stays private", "visibility": "mentor_only"}, format="json")
        self.assertEqual(prayer.status_code, 201)
        self.use(self.admin)
        revoke = self.client.post(f"/api/v1/admin/mentor-assignments/{self.assignment.pk}/revoke/")
        self.assertEqual(revoke.status_code, 200)
        self.assertEqual(Notification.objects.filter(recipient=self.mentor, invalidated_at__isnull=True).count(), 0)
        self.use(self.mentor)
        self.assertEqual(self.client.get(f"/api/v1/sessions/{session.pk}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/prayers/{prayer.data['id']}/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/notifications/unread-count/").data["unread_count"], 0)

    @override_settings(SESSION_REMINDER_WINDOW_HOURS=24)
    def test_reminders_are_timezone_aware_window_bounded_and_idempotent(self):
        tz = ZoneInfo("Africa/Dar_es_Salaam")
        local_now = timezone.localtime(timezone.now(), tz)
        inside = self.schedule(start_at=local_now + timedelta(hours=24))
        outside = self.schedule(start_at=local_now + timedelta(hours=24, seconds=1))
        past = self.schedule(start_at=local_now - timedelta(seconds=1))
        due, created = deliver_session_reminders(now=local_now, window_hours=24)
        self.assertEqual((due, created), (1, 2))
        self.assertEqual(Notification.objects.filter(target_id=inside.pk, kind=Notification.Kind.SESSION_REMINDER).count(), 2)
        self.assertEqual(Notification.objects.filter(target_id=outside.pk).count(), 0)
        self.assertEqual(Notification.objects.filter(target_id=past.pk).count(), 0)
        self.assertEqual(deliver_session_reminders(now=local_now, window_hours=24), (1, 0))
        call_command("create_session_reminders", dry_run=True)

    def test_growth_feedback_and_signoff_notify_mentee_without_note_content(self):
        goal = Goal.objects.create(owner=self.mentee, title="Goal name stays out of notice", life_sphere=LifeSphere.PERSONAL_SPIRITUAL)
        milestone = Milestone.objects.create(goal=goal, title="Milestone")
        self.use(self.mentor)
        feedback = self.client.post(
            f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/feedback/",
            {"note": "Highly personal mentor feedback"}, format="json",
        )
        self.assertEqual(feedback.status_code, 201)
        signoff = self.client.post(
            f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/milestones/{milestone.pk}/signoffs/",
            {"decision": "approved", "note": "Private details"}, format="json",
        )
        self.assertEqual(signoff.status_code, 201)
        notices = Notification.objects.filter(recipient=self.mentee, target_id=goal.pk)
        self.assertEqual(notices.count(), 2)
        for notice in notices:
            self.assertNotIn("personal", (notice.title + notice.message).lower())
            self.assertNotIn("Private details", notice.title + notice.message)
