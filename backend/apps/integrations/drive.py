"""Google Drive with the narrow ``drive.file`` scope: Phronesis sees only files it created in the member's
"Phronesis" folder (or files the member explicitly picks), never the rest of their Drive.
"""
import json
import logging
import uuid

import requests

from . import google
from .models import GoogleConnection

logger = logging.getLogger("phronesis.integrations")
FILES = "https://www.googleapis.com/drive/v3/files"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
FOLDER_MIME = "application/vnd.google-apps.folder"
DOC_MIME = "application/vnd.google-apps.document"
FIELDS = "id,name,mimeType,modifiedTime,size,webViewLink"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_UPLOAD_TYPES = {
    "application/pdf", "text/plain", "text/markdown", "image/png", "image/jpeg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}


class DriveError(Exception):
    def __init__(self, category):
        super().__init__(category)
        self.category = category


def _request(method, url, token, **kwargs):
    try:
        response = requests.request(method, url, headers={"Authorization": f"Bearer {token}", **kwargs.pop("headers", {})}, timeout=(3.05, 20), **kwargs)
    except requests.RequestException:
        raise DriveError("drive_unavailable") from None
    return response


def _json(response, category):
    if response.status_code >= 400:
        logger.warning("google_drive_failure category=%s status=%s", category, response.status_code)
        raise DriveError(category)
    try:
        return response.json()
    except ValueError:
        raise DriveError(category) from None


def _multipart(metadata, content, mime):
    boundary = f"phronesis-{uuid.uuid4().hex}"
    body = (f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{json.dumps(metadata)}\r\n"
            f"--{boundary}\r\nContent-Type: {mime}\r\n\r\n").encode("utf-8") + content + f"\r\n--{boundary}--\r\n".encode("ascii")
    return body, f"multipart/related; boundary={boundary}"


def _folder(user, token):
    """The member's Phronesis folder, recreated if they deleted or trashed it."""
    connection = GoogleConnection.objects.get(user=user)
    if connection.drive_folder_id:
        response = _request("GET", f"{FILES}/{connection.drive_folder_id}", token, params={"fields": "id,trashed"})
        if response.status_code < 400 and not response.json().get("trashed"):
            return connection.drive_folder_id
    created = _json(_request("POST", FILES, token, params={"fields": "id"}, json={"name": "Phronesis", "mimeType": FOLDER_MIME}), "folder_create_failed")
    connection.drive_folder_id = created["id"]
    connection.save(update_fields=["drive_folder_id", "updated_at"])
    return connection.drive_folder_id


def _token(user):
    try:
        return google.access_token_for(user, "drive")
    except google.NotConnected:
        raise DriveError("drive_not_connected") from None


def save_document(user, title, text):
    """Create a Google Doc (converted from plain text) in the member's Phronesis folder."""
    token = _token(user)
    body, content_type = _multipart({"name": title, "mimeType": DOC_MIME, "parents": [_folder(user, token)]}, text.encode("utf-8"), "text/plain; charset=UTF-8")
    return _json(_request("POST", UPLOAD, token, params={"uploadType": "multipart", "fields": FIELDS}, data=body, headers={"Content-Type": content_type}), "upload_failed")


def upload_file(user, name, content, mime):
    if mime not in ALLOWED_UPLOAD_TYPES:
        raise DriveError("file_type_not_allowed")
    if len(content) > MAX_UPLOAD_BYTES:
        raise DriveError("file_too_large")
    token = _token(user)
    body, content_type = _multipart({"name": name[:255], "parents": [_folder(user, token)]}, content, mime)
    return _json(_request("POST", UPLOAD, token, params={"uploadType": "multipart", "fields": FIELDS}, data=body, headers={"Content-Type": content_type}), "upload_failed")


def list_files(user):
    token = _token(user)
    folder = _folder(user, token)
    data = _json(_request("GET", FILES, token, params={"q": f"'{folder}' in parents and trashed = false", "fields": f"files({FIELDS})", "orderBy": "modifiedTime desc", "pageSize": 100}), "list_failed")
    return data.get("files", [])


def create_folder(user, name):
    token = _token(user)
    return _json(_request("POST", FILES, token, params={"fields": FIELDS}, json={"name": name[:255], "mimeType": FOLDER_MIME, "parents": [_folder(user, token)]}), "folder_create_failed")


def delete_file(user, file_id):
    """Delete only files inside the member's Phronesis folder."""
    token = _token(user)
    folder = _folder(user, token)
    meta = _request("GET", f"{FILES}/{file_id}", token, params={"fields": "id,parents"})
    if meta.status_code >= 400 or folder not in meta.json().get("parents", []):
        raise DriveError("file_not_found")
    response = _request("DELETE", f"{FILES}/{file_id}", token)
    if response.status_code >= 400 and response.status_code != 404:
        raise DriveError("delete_failed")


def file_metadata(user, file_id):
    """Metadata for a file the member picked or created; used when publishing to the Library."""
    token = _token(user)
    return _json(_request("GET", f"{FILES}/{file_id}", token, params={"fields": FIELDS}), "file_not_found")


def share_with_link(user, file_id):
    """Let anyone with the link view the file, so Library readers can open it. Only done when the publisher asks."""
    token = _token(user)
    _json(_request("POST", f"{FILES}/{file_id}/permissions", token, params={"fields": "id"}, json={"role": "reader", "type": "anyone"}), "share_failed")
