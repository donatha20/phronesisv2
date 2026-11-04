from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.growth.models import MentorAssignment
from apps.notifications.models import Notification
from apps.integrations import calendar as google_calendar
from apps.integrations import google
from apps.notifications.services import create_notification, invalidate_session_notifications, notify_other_session_participant

from .models import MentorshipSession, SessionActionItem, SessionAuditEvent, SessionNote
from .permissions import IsApprovedSessionParticipant
from .serializers import (
    ActionItemCreateSerializer, ActionItemSerializer, AgendaSerializer, SessionCreateSerializer,
    SessionDetailSerializer, SessionListSerializer, SessionNoteWriteSerializer, SessionScheduleSerializer,
)
from .services import active_assignment_for_pair, has_session_conflict, lock_participants, visible_sessions


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class SessionPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 100


def active_session(request, session_id):
    return get_object_or_404(visible_sessions(request.user), pk=session_id)


def lock_active_session(request, session_id):
    session = active_session(request, session_id)
    assignment = get_object_or_404(
        MentorAssignment.objects.select_for_update(),
        pk=session.assignment_id,
        status=MentorAssignment.Status.ACTIVE,
    )
    lock_participants(assignment)
    return get_object_or_404(visible_sessions(request.user).select_for_update(), pk=session.pk)


def record(session, actor, action):
    return SessionAuditEvent.objects.create(session=session, actor=actor, action=action)


def has_conflict_response():
    return Response({"detail": "That time conflicts with another active mentorship session."}, status=status.HTTP_409_CONFLICT)


class SessionListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsApprovedSessionParticipant]
    pagination_class = SessionPagination

    def get_queryset(self):
        queryset = visible_sessions(self.request.user)
        status_value = self.request.query_params.get("status")
        if status_value:
            allowed = {value for value, _ in MentorshipSession.Status.choices}
            if status_value not in allowed:
                raise ValidationError({"status": "Choose a valid session status."})
            queryset = queryset.filter(status=status_value)
        time_range = self.request.query_params.get("range")
        if time_range == "upcoming":
            queryset = queryset.filter(start_at__gte=timezone.now(), status__in=[MentorshipSession.Status.SCHEDULED, MentorshipSession.Status.RESCHEDULE_PENDING])
        elif time_range == "past":
            queryset = queryset.filter(Q(start_at__lt=timezone.now()) | Q(status__in=[MentorshipSession.Status.CANCELLED, MentorshipSession.Status.COMPLETED]))
        elif time_range not in (None, "", "all"):
            raise ValidationError({"range": "Choose upcoming, past, or all."})
        return queryset.order_by("start_at", "id")

    def get_serializer_class(self):
        return SessionCreateSerializer if self.request.method == "POST" else SessionListSerializer

    @transaction.atomic
    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = SessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assignment = active_assignment_for_pair(request.user, serializer.validated_data["other_participant_id"])
        assignment = get_object_or_404(
            MentorAssignment.objects.select_for_update(), pk=assignment.pk,
            status=MentorAssignment.Status.ACTIVE,
            mentor__role="mentor", mentor__account_status="approved", mentor__is_active=True,
            mentee__role="mentee", mentee__account_status="approved", mentee__is_active=True,
        )
        lock_participants(assignment)
        data = serializer.validated_data
        if has_session_conflict(assignment, data["start_at"], data["duration_minutes"]):
            return has_conflict_response()
        session = MentorshipSession.objects.create(assignment=assignment, **{key: data[key] for key in ("start_at", "duration_minutes", "format", "location", "meeting_link", "scripture_focus")})
        event = record(session, request.user, SessionAuditEvent.Action.SCHEDULED)
        notify_other_session_participant(
            session=session, actor=request.user, kind=Notification.Kind.SESSION_INVITATION,
            event_key=f"session-event:{event.pk}",
        )
        google_calendar.sync_after_commit(session.pk, "create")
        return Response(SessionDetailSerializer(session, context={"request": request}).data, status=status.HTTP_201_CREATED)


class InstantMeetView(NoStoreResponseMixin, APIView):
    """Start a 30-minute online session now with a Google Meet link (FR-4.3, UC-MR03). Needs the caller's Calendar connection."""

    permission_classes = [IsApprovedSessionParticipant]

    def post(self, request):
        other_id = request.data.get("other_participant_id")
        try:
            google.access_token_for(request.user, "calendar")
        except google.NotConnected:
            return Response({"detail": "Connect Google Calendar in Settings to start an instant Meet."}, status=status.HTTP_409_CONFLICT)
        with transaction.atomic():
            assignment = active_assignment_for_pair(request.user, other_id)
            session = MentorshipSession.objects.create(
                assignment=assignment, start_at=timezone.now(), duration_minutes=30, format=MentorshipSession.Format.ONLINE,
                agenda="Instant call for prayer and counsel.",
            )
            event = record(session, request.user, SessionAuditEvent.Action.SCHEDULED)
        google_calendar.create_event(MentorshipSession.objects.select_related("assignment__mentor", "assignment__mentee").get(pk=session.pk), organizer=request.user)
        session.refresh_from_db()
        if not session.meeting_link:
            session.status = MentorshipSession.Status.CANCELLED
            session.save(update_fields=["status", "updated_at"])
            return Response({"detail": "Google did not create a Meet link. Please try again."}, status=status.HTTP_502_BAD_GATEWAY)
        notify_other_session_participant(session=session, actor=request.user, kind=Notification.Kind.SESSION_INVITATION, event_key=f"session-event:{event.pk}")
        return Response(SessionDetailSerializer(session, context={"request": request}).data, status=status.HTTP_201_CREATED)


class SessionParticipantListView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    def get(self, request):
        assignments = MentorAssignment.objects.filter(status=MentorAssignment.Status.ACTIVE)
        if request.user.role == "mentee":
            assignments = assignments.filter(mentee=request.user, mentee__role=User.Role.MENTEE, mentor__role=User.Role.MENTOR, mentor__account_status=User.AccountStatus.APPROVED, mentor__is_active=True).select_related("mentor")
            results = [{"id": str(row.mentor_id), "display_name": row.mentor.display_name, "role": "mentor"} for row in assignments]
        elif request.user.role == "mentor":
            assignments = assignments.filter(mentor=request.user, mentor__role=User.Role.MENTOR, mentee__role=User.Role.MENTEE, mentee__account_status=User.AccountStatus.APPROVED, mentee__is_active=True).select_related("mentee")
            results = [{"id": str(row.mentee_id), "display_name": row.mentee.display_name, "role": "mentee"} for row in assignments]
        else:
            results = []
        return Response({"results": results})


class SessionDetailView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    def get(self, request, session_id):
        session = active_session(request, session_id)
        return Response(SessionDetailSerializer(session, context={"request": request}).data)


class SessionAgendaView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    @transaction.atomic
    def patch(self, request, session_id):
        session = lock_active_session(request, session_id)
        if session.status not in (MentorshipSession.Status.SCHEDULED, MentorshipSession.Status.RESCHEDULE_PENDING):
            return Response({"detail": "The agenda can only be changed for an active session."}, status=status.HTTP_409_CONFLICT)
        serializer = AgendaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session.agenda = serializer.validated_data["agenda"]
        session.save(update_fields=["agenda", "updated_at"])
        record(session, request.user, SessionAuditEvent.Action.AGENDA_UPDATED)
        return Response({"agenda": session.agenda})


class SessionRescheduleView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    @transaction.atomic
    def post(self, request, session_id):
        session = lock_active_session(request, session_id)
        if session.status != MentorshipSession.Status.SCHEDULED or session.start_at <= timezone.now():
            return Response({"detail": "Only a future scheduled session can be rescheduled."}, status=status.HTTP_409_CONFLICT)
        serializer = SessionScheduleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        assignment = session.assignment
        if has_session_conflict(assignment, data["start_at"], data["duration_minutes"], exclude_id=session.id):
            return has_conflict_response()
        session.status = MentorshipSession.Status.RESCHEDULE_PENDING
        session.proposed_start_at = data["start_at"]
        session.proposed_duration_minutes = data["duration_minutes"]
        session.proposed_format = data["format"]
        session.proposed_location = data["location"]
        session.proposed_meeting_link = data["meeting_link"]
        session.proposed_by = request.user
        session.save()
        event = record(session, request.user, SessionAuditEvent.Action.RESCHEDULE_REQUESTED)
        notify_other_session_participant(
            session=session, actor=request.user, kind=Notification.Kind.SESSION_RESCHEDULE,
            event_key=f"session-event:{event.pk}",
        )
        return Response(SessionDetailSerializer(session, context={"request": request}).data)

    @transaction.atomic
    def patch(self, request, session_id):
        session = lock_active_session(request, session_id)
        if session.status != MentorshipSession.Status.RESCHEDULE_PENDING:
            return Response({"detail": "There is no pending reschedule proposal."}, status=status.HTTP_409_CONFLICT)
        if session.proposed_by_id == request.user.id:
            raise PermissionDenied("Only the other session participant can respond to a reschedule proposal.")
        decision = request.data.get("decision")
        if decision not in ("accept", "decline"):
            raise ValidationError({"decision": "Choose accept or decline."})
        proposer = session.proposed_by
        if decision == "accept":
            if session.proposed_start_at <= timezone.now():
                return Response({"detail": "The proposed time has passed; request a new time."}, status=status.HTTP_409_CONFLICT)
            if has_session_conflict(session.assignment, session.proposed_start_at, session.proposed_duration_minutes, exclude_id=session.id):
                return has_conflict_response()
            session.start_at = session.proposed_start_at
            session.duration_minutes = session.proposed_duration_minutes
            session.location = session.proposed_location
            stays_online = session.format == MentorshipSession.Format.ONLINE and session.proposed_format == MentorshipSession.Format.ONLINE
            # Keep a generated Meet link when the proposal left the link blank and the session stays online.
            session.meeting_link = session.proposed_meeting_link or (session.meeting_link if stays_online else "")
            session.format = session.proposed_format
            session.status = MentorshipSession.Status.SCHEDULED
            session.clear_proposal()
            session.save()
            event = record(session, request.user, SessionAuditEvent.Action.RESCHEDULE_ACCEPTED)
            google_calendar.sync_after_commit(session.pk, "update")
            invalidate_session_notifications([session.pk], actor=request.user, kinds=[Notification.Kind.SESSION_REMINDER])
        else:
            session.status = MentorshipSession.Status.SCHEDULED
            session.clear_proposal()
            session.save()
            event = record(session, request.user, SessionAuditEvent.Action.RESCHEDULE_DECLINED)
        create_notification(
            recipient=proposer, kind=Notification.Kind.SESSION_RESCHEDULE_RESPONSE,
            target_id=session.pk, event_key=f"session-event:{event.pk}", actor=request.user,
        )
        return Response(SessionDetailSerializer(session, context={"request": request}).data)


class SessionCancelView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    @transaction.atomic
    def post(self, request, session_id):
        session = lock_active_session(request, session_id)
        if session.status not in (MentorshipSession.Status.SCHEDULED, MentorshipSession.Status.RESCHEDULE_PENDING):
            return Response({"detail": "Only an active scheduled session can be cancelled."}, status=status.HTTP_409_CONFLICT)
        session.status = MentorshipSession.Status.CANCELLED
        session.clear_proposal()
        session.save()
        event = record(session, request.user, SessionAuditEvent.Action.CANCELLED)
        google_calendar.sync_after_commit(session.pk, "cancel")
        notify_other_session_participant(
            session=session, actor=request.user, kind=Notification.Kind.SESSION_CANCELLED,
            event_key=f"session-event:{event.pk}",
        )
        invalidate_session_notifications([session.pk], actor=request.user, kinds=[Notification.Kind.SESSION_REMINDER])
        return Response(SessionDetailSerializer(session, context={"request": request}).data)


class SessionCompleteView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    @transaction.atomic
    def post(self, request, session_id):
        session = lock_active_session(request, session_id)
        if session.status != MentorshipSession.Status.SCHEDULED:
            return Response({"detail": "Only a scheduled session without a pending reschedule can be completed."}, status=status.HTTP_409_CONFLICT)
        if session.start_at > timezone.now():
            return Response({"detail": "A session cannot be completed before its scheduled time."}, status=status.HTTP_409_CONFLICT)
        session.status = MentorshipSession.Status.COMPLETED
        session.completed_at = timezone.now()
        session.save(update_fields=["status", "completed_at", "updated_at"])
        record(session, request.user, SessionAuditEvent.Action.COMPLETED)
        return Response(SessionDetailSerializer(session, context={"request": request}).data)


class SessionNotesView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    def get(self, request, session_id):
        session = active_session(request, session_id)
        note = session.notes.filter(author=request.user).first()
        return Response({"private_text": note.private_text if note else "", "my_shared_text": note.shared_text if note else "", "shared_notes": SessionDetailSerializer(session, context={"request": request}).data["shared_notes"]})

    @transaction.atomic
    def put(self, request, session_id):
        session = lock_active_session(request, session_id)
        serializer = SessionNoteWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not serializer.validated_data:
            raise ValidationError("Provide private_text and/or shared_text.")
        note, _ = SessionNote.objects.get_or_create(session=session, author=request.user)
        for field in ("private_text", "shared_text"):
            if field in serializer.validated_data:
                setattr(note, field, serializer.validated_data[field])
        note.save()
        record(session, request.user, SessionAuditEvent.Action.NOTE_UPDATED)
        return Response({"private_text": note.private_text, "my_shared_text": note.shared_text, "shared_notes": SessionDetailSerializer(session, context={"request": request}).data["shared_notes"]})


class SessionRoomView(NoStoreResponseMixin, APIView):
    """FR-4.4 / UC-ME05: one compact state for the live room, polled by both participants every few seconds."""

    permission_classes = [IsApprovedSessionParticipant]
    NOTE_AUDIT_INTERVAL = timedelta(minutes=10)

    def state(self, request, session):
        notes = list(session.notes.select_related("author"))
        mine = next((note for note in notes if note.author_id == request.user.id), None)
        return {
            "id": str(session.pk), "status": session.status, "start_at": session.start_at, "duration_minutes": session.duration_minutes,
            "meeting_link": session.meeting_link, "scripture_focus": session.scripture_focus, "room_scripture": session.room_scripture,
            "room_started_at": session.room_started_at, "room_ended_at": session.room_ended_at, "agenda": session.agenda,
            "my_shared_text": mine.shared_text if mine else "",
            "shared_notes": [{"author_name": note.author.display_name, "shared_text": note.shared_text, "updated_at": note.updated_at} for note in notes if note.author_id != request.user.id and note.shared_text],
            "action_items": ActionItemSerializer(session.action_items.select_related("creator", "growth_goal"), many=True).data,
        }

    def get(self, request, session_id):
        return Response(self.state(request, active_session(request, session_id)))

    @transaction.atomic
    def patch(self, request, session_id):
        session = lock_active_session(request, session_id)
        if session.status in (MentorshipSession.Status.CANCELLED, MentorshipSession.Status.COMPLETED):
            return Response({"detail": "This session has finished; its room is read-only."}, status=status.HTTP_409_CONFLICT)
        data = request.data
        if "room_scripture" in data:
            text = str(data["room_scripture"])
            if len(text) > 10000:
                raise ValidationError({"room_scripture": "Keep the passage under 10,000 characters."})
            session.room_scripture = text
        timer = data.get("timer")
        if timer == "start" and session.room_started_at is None:
            session.room_started_at = timezone.now()
            record(session, request.user, SessionAuditEvent.Action.ROOM_STARTED)
        elif timer == "end" and session.room_started_at is not None and session.room_ended_at is None:
            session.room_ended_at = timezone.now()
            record(session, request.user, SessionAuditEvent.Action.ROOM_ENDED)
        elif timer not in (None, "start", "end"):
            raise ValidationError({"timer": "Use start or end."})
        session.save()
        if "shared_text" in data:
            text = str(data["shared_text"])
            if len(text) > 10000:
                raise ValidationError({"shared_text": "Keep notes under 10,000 characters."})
            note, _ = SessionNote.objects.get_or_create(session=session, author=request.user)
            note.shared_text = text
            note.save()
            # Live typing saves often; audit the edit at most once per interval per author.
            recent = SessionAuditEvent.objects.filter(session=session, actor=request.user, action=SessionAuditEvent.Action.NOTE_UPDATED, created_at__gte=timezone.now() - self.NOTE_AUDIT_INTERVAL)
            if not recent.exists():
                record(session, request.user, SessionAuditEvent.Action.NOTE_UPDATED)
        return Response(self.state(request, session))


class SessionActionItemListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsApprovedSessionParticipant]
    serializer_class = ActionItemSerializer

    def get_session(self):
        return active_session(self.request, self.kwargs["session_id"])

    def get_queryset(self):
        return SessionActionItem.objects.filter(session=self.get_session()).select_related("creator", "growth_goal")

    def create(self, request, *args, **kwargs):
        session = lock_active_session(request, self.kwargs["session_id"])
        if session.status == MentorshipSession.Status.CANCELLED:
            return Response({"detail": "Action items cannot be added to a cancelled session."}, status=status.HTTP_409_CONFLICT)
        serializer = ActionItemCreateSerializer(data=request.data, context={"session": session})
        serializer.is_valid(raise_exception=True)
        item = SessionActionItem.objects.create(session=session, creator=request.user, **serializer.validated_data)
        event = record(session, request.user, SessionAuditEvent.Action.ACTION_ITEM_ADDED)
        notify_other_session_participant(
            session=session, actor=request.user, kind=Notification.Kind.SESSION_ACTION_ITEM,
            event_key=f"session-event:{event.pk}",
        )
        return Response(ActionItemSerializer(item).data, status=status.HTTP_201_CREATED)


class SessionActionItemDetailView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    @transaction.atomic
    def patch(self, request, session_id, item_id):
        session = lock_active_session(request, session_id)
        item = get_object_or_404(SessionActionItem.objects.select_related("creator", "growth_goal"), pk=item_id, session=session)
        if item.creator_id != request.user.id:
            raise PermissionDenied("Only the action item's author can edit it.")
        serializer = ActionItemCreateSerializer(data=request.data, context={"session": item.session}, partial=True)
        serializer.is_valid(raise_exception=True)
        changed = False
        for key, value in serializer.validated_data.items():
            if getattr(item, key) != value:
                setattr(item, key, value)
                changed = True
        if changed:
            item.save()
            event = record(session, request.user, SessionAuditEvent.Action.ACTION_ITEM_UPDATED)
            notify_other_session_participant(
                session=session, actor=request.user, kind=Notification.Kind.SESSION_ACTION_ITEM,
                event_key=f"session-event:{event.pk}",
            )
        return Response(ActionItemSerializer(item).data)

    @transaction.atomic
    def delete(self, request, session_id, item_id):
        session = lock_active_session(request, session_id)
        item = get_object_or_404(SessionActionItem.objects.select_related("creator", "growth_goal"), pk=item_id, session=session)
        if item.creator_id != request.user.id:
            raise PermissionDenied("Only the action item's author can remove it.")
        item.delete()
        event = record(session, request.user, SessionAuditEvent.Action.ACTION_ITEM_REMOVED)
        notify_other_session_participant(
            session=session, actor=request.user, kind=Notification.Kind.SESSION_ACTION_ITEM,
            event_key=f"session-event:{event.pk}",
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class SessionActionItemCompleteView(NoStoreResponseMixin, APIView):
    permission_classes = [IsApprovedSessionParticipant]

    @transaction.atomic
    def post(self, request, session_id, item_id):
        session = lock_active_session(request, session_id)
        item = get_object_or_404(SessionActionItem.objects.select_for_update(), pk=item_id, session=session)
        completed = request.data.get("is_completed")
        if not isinstance(completed, bool):
            raise ValidationError({"is_completed": "Provide true or false."})
        if item.is_completed != completed:
            item.set_completed(completed)
            item.save(update_fields=["is_completed", "completed_at", "updated_at"])
            event = record(session, request.user, SessionAuditEvent.Action.ACTION_ITEM_COMPLETED)
            if item.creator_id != request.user.id:
                create_notification(
                    recipient=item.creator,
                    kind=Notification.Kind.SESSION_ACTION_ITEM,
                    target_id=session.pk,
                    event_key=f"session-event:{event.pk}",
                    actor=request.user,
                )
        return Response(ActionItemSerializer(item).data)
