from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.growth.models import Goal, LifeSphere, MentorAssignment
from .models import MentorshipSession, SessionAuditEvent, SessionNote


class MentorshipSessionTests(APITestCase):
    def setUp(self):
        self.mentee = self.make_user("mentee", User.Role.MENTEE)
        self.mentor = self.make_user("mentor", User.Role.MENTOR)
        self.other_mentor = self.make_user("othermentor", User.Role.MENTOR)
        self.other_mentee = self.make_user("othermentee", User.Role.MENTEE)
        self.admin = self.make_user("admin", User.Role.ADMINISTRATOR)
        self.assignment = MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)

    def make_user(self, name, role):
        return User.objects.create_user(email=f"{name}@example.test", google_sub=f"session-{name}", display_name=name.title(), role=role, account_status=User.AccountStatus.APPROVED)

    def use(self, user):
        self.client.force_authenticate(user)

    def schedule_payload(self, days=2, **overrides):
        payload = {
            "other_participant_id": str(self.mentor.pk),
            "start_at": (timezone.now() + timedelta(days=days)).isoformat(),
            "duration_minutes": 60,
            "format": "online",
            "meeting_link": "https://meet.example.test/session",
        }
        payload.update(overrides)
        return payload

    def create_session(self, days=2, **overrides):
        self.use(self.mentee)
        response = self.client.post("/api/v1/sessions/", self.schedule_payload(days, **overrides), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return MentorshipSession.objects.get(pk=response.data["id"])

    def test_only_assigned_pair_can_access_and_revocation_closes_historical_access(self):
        session = self.create_session()
        self.use(self.other_mentor)
        self.assertEqual(self.client.get(f"/api/v1/sessions/{session.pk}/").status_code, 404)
        self.use(self.other_mentee)
        self.assertEqual(self.client.get("/api/v1/sessions/").data["count"], 0)
        self.use(self.admin)
        self.assertEqual(self.client.get(f"/api/v1/sessions/{session.pk}/").status_code, 403)
        self.assignment.status = MentorAssignment.Status.REVOKED
        self.assignment.save()
        self.use(self.mentor)
        self.assertEqual(self.client.get(f"/api/v1/sessions/{session.pk}/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/sessions/participants/").data["results"], [])
        self.use(self.mentee)
        self.assertEqual(self.client.get(f"/api/v1/sessions/{session.pk}/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/sessions/").data["count"], 0)
        self.assertTrue(MentorshipSession.objects.filter(pk=session.pk).exists())

    def test_private_notes_are_author_only_but_agenda_and_shared_notes_are_shared(self):
        session = self.create_session()
        self.use(self.mentee)
        response = self.client.put(f"/api/v1/sessions/{session.pk}/notes/", {"private_text": "Personal reflection", "shared_text": "Discuss next steps"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(session.audit_events.filter(action=SessionAuditEvent.Action.NOTE_UPDATED).exists())
        self.assertEqual(response.data["private_text"], "Personal reflection")
        self.use(self.mentor)
        response = self.client.get(f"/api/v1/sessions/{session.pk}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["my_private_note"], "")
        self.assertNotIn("Personal reflection", str(response.data))
        self.assertEqual(response.data["shared_notes"][0]["shared_text"], "Discuss next steps")
        response = self.client.get(f"/api/v1/sessions/{session.pk}/notes/")
        self.assertEqual(response.data["private_text"], "")
        self.assertEqual(self.client.patch(f"/api/v1/sessions/{session.pk}/agenda/", {"agenda": "Review goals"}, format="json").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/sessions/{session.pk}/").data["agenda"], "Review goals")
        self.assertIn("no-store", response["Cache-Control"])
        self.assertNotIn("private_text", [field.name for field in SessionAuditEvent._meta.fields])

    def test_invalid_participant_time_and_conflicting_schedule_are_rejected(self):
        self.use(self.other_mentee)
        denied = self.client.post("/api/v1/sessions/", self.schedule_payload(), format="json")
        self.assertEqual(denied.status_code, 404)
        self.use(self.mentee)
        past = self.schedule_payload(start_at=(timezone.now() - timedelta(hours=1)).isoformat())
        self.assertEqual(self.client.post("/api/v1/sessions/", past, format="json").status_code, 400)
        created = self.client.post("/api/v1/sessions/", self.schedule_payload(duration_minutes=300), format="json")
        self.assertEqual(created.status_code, 400)
        self.create_session()
        conflict = self.client.post("/api/v1/sessions/", self.schedule_payload(), format="json")
        self.assertEqual(conflict.status_code, 409)

    def test_mentee_books_session_with_scripture_focus(self):
        self.use(self.mentee)
        created = self.client.post("/api/v1/sessions/", self.schedule_payload(scripture_focus="  Colossians 3:23 "), format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["scripture_focus"], "Colossians 3:23")
        listed = self.client.get("/api/v1/sessions/").json()["results"]
        self.assertEqual(listed[0]["scripture_focus"], "Colossians 3:23")
        self.assertEqual(self.client.post("/api/v1/sessions/", self.schedule_payload(days=3, scripture_focus="x" * 256), format="json").status_code, 400)

    def test_local_naive_datetime_is_interpreted_in_project_timezone(self):
        self.use(self.mentee)
        payload = self.schedule_payload(start_at="2027-01-20T12:00:00")
        response = self.client.post("/api/v1/sessions/", payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        session = MentorshipSession.objects.get(pk=response.data["id"])
        self.assertEqual(timezone.localtime(session.start_at).hour, 12)

    def test_reschedule_requires_counterpart_acceptance_and_conflict_check(self):
        session = self.create_session()
        self.use(self.mentee)
        payload = self.schedule_payload(days=4)
        payload.pop("other_participant_id")
        response = self.client.post(f"/api/v1/sessions/{session.pk}/reschedule/", payload, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], MentorshipSession.Status.RESCHEDULE_PENDING)
        self.assertEqual(self.client.patch(f"/api/v1/sessions/{session.pk}/reschedule/", {"decision": "accept"}, format="json").status_code, 403)
        self.use(self.mentor)
        response = self.client.patch(f"/api/v1/sessions/{session.pk}/reschedule/", {"decision": "accept"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], MentorshipSession.Status.SCHEDULED)
        session.refresh_from_db()
        self.assertEqual(session.start_at, timezone.datetime.fromisoformat(payload["start_at"]))

    def test_counterpart_can_decline_and_original_slot_stays_scheduled(self):
        session = self.create_session()
        original_start = session.start_at
        payload = self.schedule_payload(days=6)
        payload.pop("other_participant_id")
        self.use(self.mentee)
        self.assertEqual(self.client.post(f"/api/v1/sessions/{session.pk}/reschedule/", payload, format="json").status_code, 200)
        self.use(self.mentor)
        response = self.client.patch(f"/api/v1/sessions/{session.pk}/reschedule/", {"decision": "decline"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], MentorshipSession.Status.SCHEDULED)
        session.refresh_from_db()
        self.assertEqual(session.start_at, original_start)
        self.assertIsNone(session.proposed_start_at)

    def test_cancel_complete_and_duplicate_state_transitions(self):
        session = self.create_session()
        self.use(self.mentor)
        response = self.client.post(f"/api/v1/sessions/{session.pk}/cancel/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], MentorshipSession.Status.CANCELLED)
        self.assertEqual(self.client.post(f"/api/v1/sessions/{session.pk}/cancel/").status_code, 409)
        past_session = MentorshipSession.objects.create(assignment=self.assignment, start_at=timezone.now() - timedelta(days=1), duration_minutes=60, format="phone")
        self.use(self.mentee)
        response = self.client.post(f"/api/v1/sessions/{past_session.pk}/complete/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], MentorshipSession.Status.COMPLETED)
        self.assertIsNotNone(response.data["completed_at"])
        self.assertEqual(self.client.post(f"/api/v1/sessions/{past_session.pk}/complete/").status_code, 409)
        self.assertEqual(self.client.get("/api/v1/sessions/?range=past").data["count"], 2)

    def test_action_items_only_link_mentee_goals_and_only_creator_edits(self):
        session = self.create_session()
        goal = Goal.objects.create(owner=self.mentee, title="Prayer routine", life_sphere=LifeSphere.PERSONAL_SPIRITUAL)
        wrong_goal = Goal.objects.create(owner=self.other_mentee, title="Other goal", life_sphere=LifeSphere.ACADEMIA_CAREER)
        self.use(self.mentee)
        path = f"/api/v1/sessions/{session.pk}/action-items/"
        invalid = self.client.post(path, {"description": "Follow up", "growth_goal_id": str(wrong_goal.pk)}, format="json")
        self.assertEqual(invalid.status_code, 400)
        created = self.client.post(path, {"description": "Follow up", "growth_goal_id": str(goal.pk)}, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        item_path = f"{path}{created.data['id']}/"
        self.use(self.mentor)
        self.assertEqual(self.client.patch(item_path, {"description": "Altered"}, format="json").status_code, 403)
        self.assertEqual(self.client.post(f"{item_path}complete/", {"is_completed": True}, format="json").data["is_completed"], True)


class SessionRoomTests(APITestCase):
    def setUp(self):
        self.mentee = User.objects.create_user(email="room-mentee@example.test", google_sub="room-mentee", display_name="Daniel", role=User.Role.MENTEE, account_status=User.AccountStatus.APPROVED)
        self.mentor = User.objects.create_user(email="room-mentor@example.test", google_sub="room-mentor", display_name="Pastor James", role=User.Role.MENTOR, account_status=User.AccountStatus.APPROVED)
        self.assignment = MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)
        self.session = MentorshipSession.objects.create(assignment=self.assignment, start_at=timezone.now(), duration_minutes=60, format="online", meeting_link="https://meet.google.com/abc", scripture_focus="Psalm 23")

    def room(self, user):
        self.client.force_authenticate(user)
        return f"/api/v1/sessions/{self.session.pk}/room/"

    def test_room_shares_scripture_and_live_notes_but_never_private_notes(self):
        SessionNote.objects.create(session=self.session, author=self.mentor, private_text="Mentor private", shared_text="Mentor shared")
        url = self.room(self.mentee)
        self.client.patch(url, {"room_scripture": "The Lord is my shepherd.", "shared_text": "I will trust."}, format="json")
        state = self.client.get(url).json()
        self.assertEqual((state["room_scripture"], state["my_shared_text"]), ("The Lord is my shepherd.", "I will trust."))
        self.assertEqual([note["shared_text"] for note in state["shared_notes"]], ["Mentor shared"])
        self.assertNotIn("Mentor private", str(state))
        mentor_view = self.client.get(self.room(self.mentor)).json()
        self.assertEqual(mentor_view["room_scripture"], "The Lord is my shepherd.")
        self.assertEqual([note["shared_text"] for note in mentor_view["shared_notes"]], ["I will trust."])

    def test_live_note_edits_are_audited_at_most_once_per_interval(self):
        url = self.room(self.mentee)
        for text in ("I", "I will", "I will trust"):
            self.client.patch(url, {"shared_text": text}, format="json")
        self.assertEqual(SessionAuditEvent.objects.filter(session=self.session, action=SessionAuditEvent.Action.NOTE_UPDATED).count(), 1)
        self.assertEqual(SessionNote.objects.get(session=self.session, author=self.mentee).shared_text, "I will trust")

    def test_timer_starts_and_ends_once(self):
        url = self.room(self.mentor)
        started = self.client.patch(url, {"timer": "start"}, format="json").json()["room_started_at"]
        self.assertIsNotNone(started)
        self.assertEqual(self.client.patch(url, {"timer": "start"}, format="json").json()["room_started_at"], started)
        self.assertIsNotNone(self.client.patch(url, {"timer": "end"}, format="json").json()["room_ended_at"])
        self.assertEqual(SessionAuditEvent.objects.filter(session=self.session, action__in=["room_started", "room_ended"]).count(), 2)
        self.assertEqual(self.client.patch(url, {"timer": "pause"}, format="json").status_code, 400)

    def test_finished_sessions_are_read_only_and_strangers_are_refused(self):
        self.session.status = MentorshipSession.Status.COMPLETED
        self.session.save()
        url = self.room(self.mentee)
        self.assertEqual(self.client.get(url).status_code, 200)
        self.assertEqual(self.client.patch(url, {"shared_text": "late"}, format="json").status_code, 409)
        stranger = User.objects.create_user(email="room-x@example.test", google_sub="room-x", display_name="X", role=User.Role.MENTEE, account_status=User.AccountStatus.APPROVED)
        self.assertEqual(self.client.get(self.room(stranger)).status_code, 404)
