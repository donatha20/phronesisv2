from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User

from .models import Goal, LifeSphere, MentorAssignment, MentorFeedback, Milestone, MilestoneSignoff, ProgressUpdate


class GrowthApiTests(TestCase):
    def make_user(self, email, role, account_status=User.AccountStatus.APPROVED):
        user = User.objects.create_user(email=email, google_sub=f"google-{email}", display_name=email.split("@")[0])
        user.role = role
        user.account_status = account_status
        user.save()
        return user

    def setUp(self):
        self.mentee = self.make_user("mentee@example.org", User.Role.MENTEE)
        self.other_mentee = self.make_user("other@example.org", User.Role.MENTEE)
        self.mentor = self.make_user("mentor@example.org", User.Role.MENTOR)
        self.other_mentor = self.make_user("other-mentor@example.org", User.Role.MENTOR)
        self.admin = self.make_user("admin@example.org", User.Role.ADMINISTRATOR)
        self.curator = self.make_user("curator@example.org", User.Role.CURATOR)
        self.client = APIClient()
        self.client.force_login(self.mentee)

    def goal(self, owner=None, **overrides):
        values = {
            "owner": owner or self.mentee,
            "title": "Read consistently",
            "description": "A private growth note.",
            "life_sphere": LifeSphere.PERSONAL_SPIRITUAL,
            "target_date": timezone.localdate() + timedelta(days=5),
            "status": Goal.Status.ACTIVE,
        }
        values.update(overrides)
        return Goal.objects.create(**values)

    def assignment(self, mentor=None, mentee=None):
        item = MentorAssignment(mentor=mentor or self.mentor, mentee=mentee or self.mentee)
        item.full_clean()
        item.save()
        return item

    def test_all_five_spheres_are_accepted_and_invalid_sphere_is_rejected(self):
        for sphere, _ in LifeSphere.choices:
            response = self.client.post("/api/v1/growth/goals/", {"title": f"Goal {sphere}", "life_sphere": sphere}, format="json")
            self.assertEqual(response.status_code, 201, sphere)
        invalid = self.client.post("/api/v1/growth/goals/", {"title": "Unknown sphere", "life_sphere": "other"}, format="json")
        self.assertEqual(invalid.status_code, 400)

    def test_goal_owner_is_server_set_and_goal_access_is_private(self):
        created = self.client.post("/api/v1/growth/goals/", {
            "title": "My goal", "life_sphere": LifeSphere.ACADEMIA_CAREER, "owner": str(self.other_mentee.pk),
        }, format="json")
        self.assertEqual(created.status_code, 201)
        goal = Goal.objects.get(pk=created.json()["id"])
        self.assertEqual(goal.owner, self.mentee)

        private_goal = self.goal(owner=self.other_mentee)
        self.assertEqual(self.client.get(f"/api/v1/growth/goals/{private_goal.pk}/").status_code, 404)
        listing = self.client.get("/api/v1/growth/goals/").json()["results"]
        self.assertEqual({item["id"] for item in listing}, {str(goal.pk)})

    def test_goal_update_validates_and_changes_only_allowed_fields(self):
        goal = self.goal()
        response = self.client.patch(f"/api/v1/growth/goals/{goal.pk}/", {
            "title": "  Revised goal  ", "status": Goal.Status.PAUSED, "owner": str(self.other_mentee.pk),
        }, format="json")
        self.assertEqual(response.status_code, 200)
        goal.refresh_from_db()
        self.assertEqual(goal.title, "Revised goal")
        self.assertEqual(goal.status, Goal.Status.PAUSED)
        self.assertEqual(goal.owner, self.mentee)
        empty = self.client.post("/api/v1/growth/goals/", {"title": "  ", "life_sphere": LifeSphere.PERSONAL_SPIRITUAL}, format="json")
        self.assertEqual(empty.status_code, 400)

    def test_milestone_ownership_completion_timestamp_and_modified_ids(self):
        goal = self.goal()
        other_goal = self.goal(owner=self.other_mentee, title="Other")
        created = self.client.post(f"/api/v1/growth/goals/{goal.pk}/milestones/", {"title": "First step"}, format="json")
        self.assertEqual(created.status_code, 201)
        milestone_id = created.json()["id"]
        self.assertEqual(self.client.patch(f"/api/v1/growth/goals/{other_goal.pk}/milestones/{milestone_id}/", {"is_completed": True}, format="json").status_code, 404)
        response = self.client.patch(f"/api/v1/growth/goals/{goal.pk}/milestones/{milestone_id}/", {"is_completed": True}, format="json")
        self.assertEqual(response.status_code, 200)
        milestone = Milestone.objects.get(pk=milestone_id)
        self.assertTrue(milestone.is_completed)
        self.assertIsNotNone(milestone.completed_at)
        already_done = self.client.post(f"/api/v1/growth/goals/{goal.pk}/milestones/", {"title": "Finished on creation", "is_completed": True}, format="json")
        self.assertEqual(already_done.status_code, 201)
        self.assertIsNotNone(Milestone.objects.get(pk=already_done.json()["id"]).completed_at)

    def test_progress_history_is_scoped_to_owner_and_author_is_fixed(self):
        goal = self.goal()
        other_goal = self.goal(owner=self.other_mentee, title="Other goal")
        response = self.client.post(f"/api/v1/growth/goals/{goal.pk}/updates/", {"note": "Small steps.", "author": str(self.other_mentee.pk)}, format="json")
        self.assertEqual(response.status_code, 201)
        update = ProgressUpdate.objects.get(pk=response.json()["id"])
        self.assertEqual(update.author, self.mentee)
        self.assertEqual(update.note, "Small steps.")
        self.assertEqual(self.client.get(f"/api/v1/growth/goals/{goal.pk}/updates/").json()["results"][0]["note"], "Small steps.")
        self.assertEqual(self.client.post(f"/api/v1/growth/goals/{other_goal.pk}/updates/", {"note": "Cross user"}, format="json").status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/growth/goals/{goal.pk}/updates/", {"note": "   "}, format="json").status_code, 400)

    def test_overview_counts_owner_goals_and_overdue_dates(self):
        self.goal(target_date=timezone.localdate() - timedelta(days=1))
        self.goal(title="Done", status=Goal.Status.COMPLETED)
        self.goal(owner=self.other_mentee, title="Not mine")
        data = self.client.get("/api/v1/growth/overview/").json()
        self.assertEqual(data["total_goals"], 2)
        self.assertEqual(data["active_goals"], 1)
        self.assertEqual(data["completed_goals"], 1)
        self.assertEqual(data["overdue_goals"], 1)
        self.assertEqual(len(data["by_sphere"]), 5)

    def test_only_assigned_active_mentor_can_read_goal_and_add_feedback(self):
        goal = self.goal()
        path = f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/"
        self.client.force_login(self.mentor)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/feedback/", {"note": "Well done"}, format="json").status_code, 404)

        assignment = self.assignment()
        detail = self.client.get(path)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["description"], "A private growth note.")
        feedback_path = f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/feedback/"
        self.assertEqual(self.client.post(feedback_path, {"note": "Keep going."}, format="json").status_code, 201)
        self.assertEqual(self.client.post(feedback_path, {"note": "A second note."}, format="json").status_code, 201)
        self.assertEqual(MentorFeedback.objects.filter(goal=goal).count(), 2)
        self.client.force_login(self.mentee)
        self.assertEqual(len(self.client.get(f"/api/v1/growth/goals/{goal.pk}/").json()["mentor_feedback"]), 2)
        self.client.force_login(self.mentor)

        assignment.status = MentorAssignment.Status.REVOKED
        assignment.full_clean()
        assignment.save()
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post(feedback_path, {"note": "No longer allowed"}, format="json").status_code, 404)

    def test_mentor_cannot_see_another_mentees_goal(self):
        assignment = self.assignment()
        unrelated_goal = self.goal(owner=self.other_mentee, title="Unrelated")
        self.client.force_login(self.mentor)
        path = f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{unrelated_goal.pk}/"
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/growth/mentor/mentees/{self.other_mentee.pk}/goals/").status_code, 404)

    def test_signoff_is_history_and_does_not_mark_mentee_milestone_complete(self):
        goal = self.goal()
        milestone = Milestone.objects.create(goal=goal, title="Step")
        path = f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/milestones/{milestone.pk}/signoffs/"
        self.client.force_login(self.mentor)
        self.assertEqual(self.client.post(path, {"decision": "approved"}, format="json").status_code, 404)
        self.assignment()
        self.assertEqual(self.client.post(path, {"decision": "approved", "note": "Reviewed"}, format="json").status_code, 201)
        self.assertEqual(self.client.post(path, {"decision": "needs_work"}, format="json").status_code, 201)
        milestone.refresh_from_db()
        self.assertFalse(milestone.is_completed)
        self.assertEqual(MilestoneSignoff.objects.filter(milestone=milestone).count(), 2)

    def test_administrator_can_create_and_revoke_assignment_without_goal_api_access(self):
        from apps.accounts.models import GovernanceAuditEvent
        from apps.notifications.models import Notification

        self.client.force_login(self.admin)
        response = self.client.post("/api/v1/admin/mentor-assignments/", {"mentor_id": str(self.mentor.pk), "mentee_id": str(self.mentee.pk)}, format="json")
        self.assertEqual(response.status_code, 201)
        assignment_id = response.json()["id"]
        created_event = GovernanceAuditEvent.objects.get(action="mentor_assignment_created")
        self.assertEqual(created_event.actor, self.admin)
        self.assertEqual(created_event.metadata, {"mentor_id": str(self.mentor.pk), "mentee_id": str(self.mentee.pk)})
        assignment_notices = Notification.objects.filter(
            target_id=assignment_id,
            kind=Notification.Kind.MENTORSHIP_ASSIGNED,
        )
        self.assertEqual(set(assignment_notices.values_list("recipient_id", flat=True)), {self.mentor.pk, self.mentee.pk})
        self.assertEqual(set(assignment_notices.values_list("target_type", flat=True)), {Notification.TargetType.ASSIGNMENT})
        conflict = self.client.post("/api/v1/admin/mentor-assignments/", {"mentor_id": str(self.other_mentor.pk), "mentee_id": str(self.mentee.pk)}, format="json")
        self.assertIn(conflict.status_code, {400, 409})
        goal = self.goal()
        self.assertEqual(self.client.get(f"/api/v1/growth/goals/{goal.pk}/").status_code, 403)
        mentor_client = APIClient()
        mentor_client.force_login(self.mentor)
        mentor_path = f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/"
        self.assertEqual(mentor_client.get(mentor_path).status_code, 200)
        self.assertEqual(len(mentor_client.get(mentor_path).json()["results"]), 1)
        mentee_client = APIClient()
        mentee_client.force_login(self.mentee)
        self.assertEqual(mentee_client.get("/api/v1/growth/mentee/mentor/").json()["mentor_id"], str(self.mentor.pk))
        revoked = self.client.post(f"/api/v1/admin/mentor-assignments/{assignment_id}/revoke/")
        self.assertEqual(revoked.status_code, 200)
        self.assertEqual(revoked.json()["status"], "revoked")
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="mentor_assignment_revoked", target_id=assignment_id).exists())
        self.assertEqual(Notification.objects.filter(target_id=assignment_id, invalidated_at__isnull=True).count(), 0)
        self.assertEqual(mentor_client.get(mentor_path).status_code, 404)
        self.assertIsNone(mentee_client.get("/api/v1/growth/mentee/mentor/").json())

    def test_mentor_assignment_list_hides_disabled_mentees(self):
        self.assignment()
        self.mentee.account_status = User.AccountStatus.DISABLED
        self.mentee.save()
        self.client.force_login(self.mentor)
        self.assertEqual(self.client.get("/api/v1/growth/mentor/mentees/").json()["results"], [])

    def test_non_admin_cannot_manage_assignments_and_curator_cannot_view_growth(self):
        self.client.force_login(self.mentee)
        self.assertEqual(self.client.get("/api/v1/admin/mentor-assignments/").status_code, 403)
        self.client.force_login(self.curator)
        self.assertEqual(self.client.get("/api/v1/growth/goals/").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/admin/mentor-assignments/").status_code, 403)

    def test_unapproved_user_cannot_access_growth_api(self):
        pending = self.make_user("pending@example.org", User.Role.MENTEE, User.AccountStatus.PENDING)
        self.client.force_login(pending)
        self.assertEqual(self.client.get("/api/v1/growth/goals/").status_code, 403)

    def test_disabled_mentee_is_removed_from_mentor_visibility(self):
        self.assignment()
        goal = self.goal()
        self.mentee.account_status = User.AccountStatus.DISABLED
        self.mentee.save()
        self.client.force_login(self.mentor)
        self.assertEqual(self.client.get(f"/api/v1/growth/mentor/mentees/{self.mentee.pk}/goals/{goal.pk}/").status_code, 404)

    def test_goal_responses_are_not_cached(self):
        response = self.client.get("/api/v1/growth/goals/")
        self.assertIn("no-store", response["Cache-Control"])

    def test_assignment_requires_correct_approved_roles(self):
        rejected_mentee = self.make_user("rejected@example.org", User.Role.MENTEE, User.AccountStatus.REJECTED)
        self.client.force_login(self.admin)
        response = self.client.post("/api/v1/admin/mentor-assignments/", {"mentor_id": str(self.mentor.pk), "mentee_id": str(rejected_mentee.pk)}, format="json")
        self.assertEqual(response.status_code, 400)
        wrong_role = self.client.post("/api/v1/admin/mentor-assignments/", {"mentor_id": str(self.mentee.pk), "mentee_id": str(self.other_mentee.pk)}, format="json")
        self.assertEqual(wrong_role.status_code, 400)

    def test_overview_reports_sphere_progress_and_own_recent_activity(self):
        goal = self.goal()
        Milestone.objects.create(goal=goal, title="Read Psalms", is_completed=True, completed_at=timezone.now())
        Milestone.objects.create(goal=goal, title="Read Proverbs")
        Milestone.objects.create(goal=goal, title="Memorise a verse")
        Milestone.objects.create(goal=goal, title="Pray daily")
        archived = self.goal(title="Old goal", status=Goal.Status.ARCHIVED)
        Milestone.objects.create(goal=archived, title="Ignored", is_completed=True, completed_at=timezone.now())
        self.goal(title="Done without milestones", life_sphere=LifeSphere.FINANCES_STEWARDSHIP, status=Goal.Status.COMPLETED)
        self.goal(title="Still going", life_sphere=LifeSphere.FINANCES_STEWARDSHIP)
        ProgressUpdate.objects.create(goal=goal, author=self.mentee, note="A private note")
        other_goal = self.goal(owner=self.other_mentee, title="Someone else's goal")
        ProgressUpdate.objects.create(goal=other_goal, author=self.other_mentee, note="Not mine")

        data = self.client.get("/api/v1/growth/overview/").json()
        percents = {row["life_sphere"]: row["percent"] for row in data["by_sphere"]}
        self.assertEqual(percents[LifeSphere.PERSONAL_SPIRITUAL], 25)
        self.assertEqual(percents[LifeSphere.FINANCES_STEWARDSHIP], 50)
        self.assertEqual(percents[LifeSphere.PHYSICAL_WELLBEING], 0)
        self.assertEqual(data["by_sphere"][0]["label"], "Personal Growth & Spiritual Disciplines")
        titles = {item["goal_title"] for item in data["recent_activity"]}
        self.assertNotIn("Someone else's goal", titles)
        self.assertIn("Completed milestone: Read Psalms", [item["label"] for item in data["recent_activity"]])
        self.assertNotIn("A private note", str(data["recent_activity"]))
