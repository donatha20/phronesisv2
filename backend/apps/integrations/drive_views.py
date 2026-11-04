from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import GovernanceAuditEvent
from apps.accounts.permissions import IsApprovedActiveUser
from apps.growth.permissions import IsMentee

from . import drive, exports

MESSAGES = {
    "drive_not_connected": "Connect Google Drive in Settings first.",
    "file_type_not_allowed": "Upload a PDF, Word, PowerPoint, text, PNG or JPEG file.",
    "file_too_large": "Files can be up to 10 MB.",
    "file_not_found": "That file is not in your Phronesis folder.",
}


def drive_error(error):
    code = status.HTTP_409_CONFLICT if error.category == "drive_not_connected" else status.HTTP_400_BAD_REQUEST if error.category in MESSAGES else status.HTTP_502_BAD_GATEWAY
    return Response({"detail": MESSAGES.get(error.category, "Google Drive could not complete that request. Please try again."), "code": error.category}, status=code)


def no_store(response):
    patch_cache_control(response, no_store=True, private=True)
    return response


def audit(user, action, **metadata):
    GovernanceAuditEvent.objects.create(actor=user, action=action, target_type="user", target_id=user.pk, metadata=metadata)


def saved(file):
    return {"id": file.get("id"), "name": file.get("name"), "web_view_link": file.get("webViewLink", "")}


class GrowthPlanExportView(APIView):
    """FR-3.4: the member's 5 Life Spheres growth plan as a Google Doc in their Phronesis folder."""

    permission_classes = [IsMentee]

    def post(self, request):
        try:
            file = drive.save_document(request.user, f"Growth plan — {timezone.localdate():%d %b %Y}", exports.growth_plan_text(request.user))
        except drive.DriveError as error:
            return drive_error(error)
        audit(request.user, "drive_export", kind="growth_plan")
        return no_store(Response(saved(file), status=status.HTTP_201_CREATED))


class SessionMinutesExportView(APIView):
    """FR-4.5: one participant's copy of a session's minutes, covenant notes and action items."""

    permission_classes = [IsApprovedActiveUser]

    def post(self, request, session_id):
        from apps.sessions.services import visible_sessions

        session = get_object_or_404(visible_sessions(request.user).prefetch_related("action_items"), pk=session_id)
        try:
            file = drive.save_document(request.user, f"Session minutes — {timezone.localtime(session.start_at, timezone=exports.TIME_ZONE):%d %b %Y}", exports.session_minutes_text(session, request.user))
        except drive.DriveError as error:
            return drive_error(error)
        audit(request.user, "drive_export", kind="session_minutes", session_id=str(session.pk))
        return no_store(Response(saved(file), status=status.HTTP_201_CREATED))


class DriveFilesView(APIView):
    """FR-7.2/7.4: list and upload files in the member's Phronesis folder."""

    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        try:
            files = drive.list_files(request.user)
        except drive.DriveError as error:
            return drive_error(error)
        return no_store(Response({"files": [{"id": item.get("id"), "name": item.get("name"), "mime_type": item.get("mimeType"), "modified_time": item.get("modifiedTime"), "size": int(item["size"]) if item.get("size") else None, "web_view_link": item.get("webViewLink", "")} for item in files]}))

    def post(self, request):
        upload = request.FILES.get("file")
        folder_name = str(request.data.get("folder_name", "")).strip()
        try:
            if folder_name:
                file = drive.create_folder(request.user, folder_name)
                audit(request.user, "drive_folder_created")
            elif upload is not None:
                if upload.size > drive.MAX_UPLOAD_BYTES:
                    raise drive.DriveError("file_too_large")
                file = drive.upload_file(request.user, upload.name, upload.read(), upload.content_type or "")
                audit(request.user, "drive_upload")
            else:
                return Response({"detail": "Choose a file to upload or a folder name."}, status=status.HTTP_400_BAD_REQUEST)
        except drive.DriveError as error:
            return drive_error(error)
        return no_store(Response(saved(file), status=status.HTTP_201_CREATED))


class DriveFileDetailView(APIView):
    permission_classes = [IsApprovedActiveUser]

    def delete(self, request, file_id):
        try:
            drive.delete_file(request.user, file_id)
        except drive.DriveError as error:
            return drive_error(error)
        audit(request.user, "drive_delete")
        return Response(status=status.HTTP_204_NO_CONTENT)


class DrivePickerTokenView(APIView):
    """A short-lived drive.file access token for the Google Picker in the browser. Files picked there become
    visible to Phronesis under drive.file; the token cannot reach anything else in the member's Drive."""

    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        from . import google

        try:
            token = google.access_token_for(request.user, "drive")
        except google.NotConnected:
            return drive_error(drive.DriveError("drive_not_connected"))
        expires = request.user.google_connection.access_token_expires_at
        return no_store(Response({"access_token": token, "expires_at": expires.isoformat() if expires else None}))
