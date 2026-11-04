"""Keep mentorship sessions on Google Calendar, with a Meet link for online sessions.

The event lives on the mentor's calendar when they have connected Calendar, otherwise on the mentee's; the other
participant is invited. Only a generic title and the time, format and location go to Google: never agendas, notes
or prayer text. Calendar failures never block a session; the outcome is recorded on the session instead.
"""
import logging
import uuid
from datetime import timedelta

import requests
from django.db import transaction

from . import google

logger = logging.getLogger("phronesis.integrations")
EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
TIME_ZONE = "Africa/Dar_es_Salaam"
SUMMARY = "Phronesis mentorship session"
DESCRIPTION = "A mentorship session arranged in Phronesis. Open Phronesis for the agenda and notes."


def _organizer(session):
    """The first participant (mentor first) whose Calendar connection works, with a fresh access token."""
    for user in (session.assignment.mentor, session.assignment.mentee):
        try:
            return user, google.access_token_for(user, "calendar")
        except google.NotConnected:
            continue
    return None, None


def _event_body(session, *, attendee):
    end = session.start_at + timedelta(minutes=session.duration_minutes)
    body = {
        "summary": SUMMARY,
        "description": DESCRIPTION,
        "start": {"dateTime": session.start_at.isoformat(), "timeZone": TIME_ZONE},
        "end": {"dateTime": end.isoformat(), "timeZone": TIME_ZONE},
        "attendees": [{"email": attendee.email}],
        "reminders": {"useDefault": False, "overrides": [{"method": "popup", "minutes": 30}]},
        "guestsCanInviteOthers": False,
    }
    if session.format == "in_person" and session.location:
        body["location"] = session.location
    return body


def _wants_meet(session):
    return session.format == "online" and not session.meeting_link


def _meet_link(event):
    if event.get("hangoutLink"):
        return event["hangoutLink"]
    for entry in (event.get("conferenceData") or {}).get("entryPoints", []):
        if entry.get("entryPointType") == "video" and str(entry.get("uri", "")).startswith("https://"):
            return entry["uri"]
    return ""


def _call(method, url, token, **kwargs):
    try:
        return requests.request(method, url, headers={"Authorization": f"Bearer {token}"}, timeout=(3.05, 10), **kwargs)
    except requests.RequestException:
        return None


def _record(session, status, **fields):
    from apps.sessions.models import MentorshipSession

    MentorshipSession.objects.filter(pk=session.pk).update(calendar_sync=status, **fields)


def create_event(session, *, organizer=None):
    if organizer is not None:
        token = google.access_token_for(organizer, "calendar")
    else:
        organizer, token = _organizer(session)
    if organizer is None:
        _record(session, "not_connected")
        return
    attendee = session.assignment.mentee if organizer == session.assignment.mentor else session.assignment.mentor
    body = _event_body(session, attendee=attendee)
    params = {"sendUpdates": "all"}
    if _wants_meet(session):
        body["conferenceData"] = {"createRequest": {"requestId": uuid.uuid4().hex, "conferenceSolutionKey": {"type": "hangoutsMeet"}}}
        params["conferenceDataVersion"] = 1
    response = _call("POST", EVENTS, token, params=params, json=body)
    if response is None or response.status_code >= 400:
        logger.warning("google_calendar_failure category=create_failed status=%s", getattr(response, "status_code", "network"))
        _record(session, "failed")
        return
    event = response.json()
    fields = {"calendar_event_id": str(event.get("id", ""))[:1024], "calendar_owner": organizer}
    if _wants_meet(session) and _meet_link(event):
        fields["meeting_link"] = _meet_link(event)
    _record(session, "synced", **fields)


def update_event(session):
    if not session.calendar_event_id or session.calendar_owner_id is None:
        return create_event(session)
    try:
        token = google.access_token_for(session.calendar_owner, "calendar")
    except google.NotConnected:
        _record(session, "not_connected")
        return
    attendee = session.assignment.mentee if session.calendar_owner_id == session.assignment.mentor_id else session.assignment.mentor
    body = _event_body(session, attendee=attendee)
    response = _call("PATCH", f"{EVENTS}/{session.calendar_event_id}", token, params={"sendUpdates": "all"}, json={key: body[key] for key in ("start", "end", "location") if key in body})
    if response is not None and response.status_code in {404, 410}:
        # The event was deleted in Google Calendar; create a fresh one.
        _record(session, "", calendar_event_id="", calendar_owner=None)
        session.calendar_event_id, session.calendar_owner_id = "", None
        return create_event(session)
    if response is None or response.status_code >= 400:
        logger.warning("google_calendar_failure category=update_failed status=%s", getattr(response, "status_code", "network"))
        _record(session, "failed")
        return
    _record(session, "synced")


def cancel_event(session):
    if not session.calendar_event_id or session.calendar_owner_id is None:
        return
    try:
        token = google.access_token_for(session.calendar_owner, "calendar")
    except google.NotConnected:
        _record(session, "not_connected")
        return
    response = _call("DELETE", f"{EVENTS}/{session.calendar_event_id}", token, params={"sendUpdates": "all"})
    if response is None or (response.status_code >= 400 and response.status_code not in {404, 410}):
        logger.warning("google_calendar_failure category=cancel_failed status=%s", getattr(response, "status_code", "network"))
        _record(session, "failed")
        return
    _record(session, "", calendar_event_id="")


ACTIONS = {"create": create_event, "update": update_event, "cancel": cancel_event}


def sync_after_commit(session_id, action):
    """Queue a Calendar sync to run once the surrounding transaction commits."""

    def run():
        from apps.sessions.models import MentorshipSession

        session = MentorshipSession.objects.select_related("assignment__mentor", "assignment__mentee", "calendar_owner").filter(pk=session_id).first()
        if session is not None:
            ACTIONS[action](session)

    transaction.on_commit(run)
