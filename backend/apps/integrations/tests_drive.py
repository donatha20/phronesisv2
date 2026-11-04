from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import GovernanceAuditEvent, User
from apps.growth.models import Goal, MentorAssignment, Milestone
from apps.sessions.models import MentorshipSession, SessionNote

from . import drive, google
from .models import GoogleConnection


def reply(status=200, **body):
    response = MagicMock(status_code=status)
    response.json.return_value = body
    return response


class DriveTests(TestCase):
    def setUp(self):
        self.mentee = User.objects.create_user(email="mentee@example.org", google_sub="s-mentee", display_name="Daniel", role="mentee", account_status="approved")
        self.mentor = User.objects.create_user(email="mentor@example.org", google_sub="s-mentor", display_name="Pastor James", role="mentor", account_status="approved")
        self.client = APIClient()
        self.client.force_login(self.mentee)

    def connect(self, user=None, folder=""):
        user = user or self.mentee
        GoogleConnection.objects.create(user=user, google_sub=user.google_sub, google_email=user.email, scopes=[google.SERVICES["drive"]], refresh_token="r",
                                        access_token="drive-token", access_token_expires_at=timezone.now() + timedelta(hours=1), drive_folder_id=folder)

    def uploaded_text(self, request):
        upload = next(call for call in request.call_args_list if call.args[1] == drive.UPLOAD)
        return upload.kwargs["data"].decode("utf-8")

    def test_growth_plan_export_needs_drive_and_creates_a_doc_in_the_phronesis_folder(self):
        self.assertEqual(self.client.post("/api/v1/integrations/google/drive/export/growth-plan/").status_code, 409)
        goal = Goal.objects.create(owner=self.mentee, title="Finish my project", life_sphere="academia_career", scripture_reference="Colossians 3:23")
        Milestone.objects.create(goal=goal, title="Literature review", is_completed=True, completed_at=timezone.now())
        Goal.objects.create(owner=self.mentor, title="Someone else's goal", life_sphere="academia_career")
        self.connect()
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1"), reply(id="doc-1", name="Growth plan", webViewLink="https://docs.google.com/document/d/doc-1")]) as request:
            response = self.client.post("/api/v1/integrations/google/drive/export/growth-plan/")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["web_view_link"], "https://docs.google.com/document/d/doc-1")
        folder_call = request.call_args_list[0]
        self.assertEqual((folder_call.args[0], folder_call.kwargs["json"]), ("POST", {"name": "Phronesis", "mimeType": drive.FOLDER_MIME}))
        body = self.uploaded_text(request)
        self.assertIn('"mimeType": "application/vnd.google-apps.document"', body)
        self.assertIn('"parents": ["folder-1"]', body)
        self.assertIn("Finish my project", body)
        self.assertIn("[x] Literature review", body)
        self.assertIn("Scripture anchor: Colossians 3:23", body)
        self.assertNotIn("Someone else", body)
        self.assertEqual(GoogleConnection.objects.get(user=self.mentee).drive_folder_id, "folder-1")
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="drive_export", metadata__kind="growth_plan").exists())

    def test_session_minutes_include_shared_notes_and_only_the_exporters_private_note(self):
        assignment = MentorAssignment.objects.create(mentor=self.mentor, mentee=self.mentee)
        session = MentorshipSession.objects.create(assignment=assignment, start_at=timezone.now() - timedelta(hours=2), format="online", agenda="Pray and plan", scripture_focus="Psalm 23")
        SessionNote.objects.create(session=session, author=self.mentee, private_text="My own reflection", shared_text="Mentee shared note")
        SessionNote.objects.create(session=session, author=self.mentor, private_text="Mentor private thought", shared_text="Mentor shared note")
        session.action_items.create(creator=self.mentor, description="Read Psalm 23 daily")
        self.connect(folder="folder-1")
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1", trashed=False), reply(id="doc-2")]) as request:
            response = self.client.post(f"/api/v1/integrations/google/drive/export/sessions/{session.pk}/")
        self.assertEqual(response.status_code, 201)
        body = self.uploaded_text(request)
        for expected in ("Pray and plan", "Scripture focus: Psalm 23", "Mentee shared note", "Mentor shared note", "My own reflection", "[ ] Read Psalm 23 daily"):
            self.assertIn(expected, body)
        self.assertNotIn("Mentor private thought", body)
        stranger = User.objects.create_user(email="x@example.org", google_sub="s-x", display_name="X", role="mentee", account_status="approved")
        self.client.force_login(stranger)
        self.assertEqual(self.client.post(f"/api/v1/integrations/google/drive/export/sessions/{session.pk}/").status_code, 404)

    def test_trashed_folder_is_recreated(self):
        self.connect(folder="old-folder")
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="old-folder", trashed=True), reply(id="new-folder"), reply(id="doc")]):
            self.client.post("/api/v1/integrations/google/drive/export/growth-plan/")
        self.assertEqual(GoogleConnection.objects.get(user=self.mentee).drive_folder_id, "new-folder")

    def test_uploads_are_type_and_size_checked_and_listed(self):
        self.connect(folder="folder-1")
        bad = SimpleUploadedFile("run.exe", b"MZ", content_type="application/octet-stream")
        with patch("apps.integrations.drive.requests.request", return_value=reply(id="folder-1", trashed=False)):
            response = self.client.post("/api/v1/integrations/google/drive/files/", {"file": bad}, format="multipart")
        self.assertEqual((response.status_code, response.json()["code"]), (400, "file_type_not_allowed"))
        notes = SimpleUploadedFile("notes.pdf", b"%PDF-1.4 study notes", content_type="application/pdf")
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1", trashed=False), reply(id="file-1", name="notes.pdf")]) as request:
            self.assertEqual(self.client.post("/api/v1/integrations/google/drive/files/", {"file": notes}, format="multipart").status_code, 201)
        self.assertIn(b"%PDF-1.4 study notes", next(call for call in request.call_args_list if call.args[1] == drive.UPLOAD).kwargs["data"])
        listing = reply(files=[{"id": "file-1", "name": "notes.pdf", "mimeType": "application/pdf", "modifiedTime": "2026-11-04T09:00:00Z", "size": "20"}])
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1", trashed=False), listing]) as request:
            files = self.client.get("/api/v1/integrations/google/drive/files/").json()["files"]
        self.assertEqual((files[0]["name"], files[0]["size"]), ("notes.pdf", 20))
        self.assertEqual(request.call_args.kwargs["params"]["q"], "'folder-1' in parents and trashed = false")

    def test_delete_only_touches_files_in_the_phronesis_folder(self):
        self.connect(folder="folder-1")
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1", trashed=False), reply(id="x", parents=["someone-elses-folder"])]) as request:
            response = self.client.delete("/api/v1/integrations/google/drive/files/outside/")
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("DELETE", [call.args[0] for call in request.call_args_list])
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1", trashed=False), reply(id="f", parents=["folder-1"]), reply(status=204)]) as request:
            self.assertEqual(self.client.delete("/api/v1/integrations/google/drive/files/f/").status_code, 204)
        self.assertEqual(request.call_args_list[-1].args[0], "DELETE")
        self.assertTrue(GovernanceAuditEvent.objects.filter(action="drive_delete").exists())

    def test_folders_can_be_created_inside_the_phronesis_folder(self):
        self.connect(folder="folder-1")
        with patch("apps.integrations.drive.requests.request", side_effect=[reply(id="folder-1", trashed=False), reply(id="sub", name="Bible study")]) as request:
            response = self.client.post("/api/v1/integrations/google/drive/files/", {"folder_name": "Bible study"}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(request.call_args.kwargs["json"]["parents"], ["folder-1"])
