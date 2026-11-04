from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.growth.models import MentorAssignment
from apps.sessions.models import MentorshipSession

from .models import Notification, NotificationAuditEvent


COPY = {
    Notification.Kind.SESSION_INVITATION: ("New mentorship session", "You have a new mentorship session invitation."),
    Notification.Kind.SESSION_RESCHEDULE: ("Session time proposed", "A participant proposed a different session time."),
    Notification.Kind.SESSION_RESCHEDULE_RESPONSE: ("Reschedule update", "Your session reschedule proposal received a response."),
    Notification.Kind.SESSION_CANCELLED: ("Session cancelled", "A mentorship session was cancelled."),
    Notification.Kind.SESSION_REMINDER: ("Upcoming session", "You have a mentorship session coming up."),
    Notification.Kind.SESSION_ACTION_ITEM: ("Session follow-up updated", "A session follow-up action was added or updated."),
    Notification.Kind.GROWTH_FEEDBACK: ("Mentor growth update", "Your mentor added a growth update."),
    Notification.Kind.GROWTH_SIGNOFF: ("Milestone update", "Your mentor recorded a milestone sign-off."),
    Notification.Kind.PRAYER_MENTOR_SHARED: ("Prayer request shared", "A mentee shared a prayer request with you."),
    Notification.Kind.PRAYER_SUPPORT: ("Prayer support", "A community member is praying with you."),
    Notification.Kind.PRAYER_ENCOURAGEMENT: ("Encouragement from your mentor", "Your mentor sent you encouragement on a prayer request."),
    Notification.Kind.CONTENT_APPROVED: ("Devotional approved", "Your devotional was approved for publication."),
    Notification.Kind.CONTENT_RETURNED: ("Devotional returned", "Your devotional was returned for revision."),
    Notification.Kind.CONTENT_PUBLISHED: ("Devotional published", "Your devotional is now published."),
    Notification.Kind.MENTORSHIP_ASSIGNED: (
        "Mentorship connection created",
        "An administrator connected you with a mentorship partner. Open Growth or Sessions to get started.",
    ),
    Notification.Kind.MENTORSHIP_REQUEST_RECEIVED: ("New mentorship request", "A mentee asked you to be their mentor. Open Mentorship to respond."),
    Notification.Kind.MENTORSHIP_REQUEST_ACCEPTED: ("Mentorship request accepted", "Your mentor accepted your request. Open Sessions to book your first meeting."),
    Notification.Kind.MENTORSHIP_REQUEST_DECLINED: ("Mentorship request update", "A mentor is unable to take your request. You can choose another mentor."),
}

TARGET_FOR_KIND = {
    Notification.Kind.SESSION_INVITATION: Notification.TargetType.SESSION,
    Notification.Kind.SESSION_RESCHEDULE: Notification.TargetType.SESSION,
    Notification.Kind.SESSION_RESCHEDULE_RESPONSE: Notification.TargetType.SESSION,
    Notification.Kind.SESSION_CANCELLED: Notification.TargetType.SESSION,
    Notification.Kind.SESSION_REMINDER: Notification.TargetType.SESSION,
    Notification.Kind.SESSION_ACTION_ITEM: Notification.TargetType.SESSION,
    Notification.Kind.GROWTH_FEEDBACK: Notification.TargetType.GROWTH_GOAL,
    Notification.Kind.GROWTH_SIGNOFF: Notification.TargetType.GROWTH_GOAL,
    Notification.Kind.PRAYER_MENTOR_SHARED: Notification.TargetType.PRAYER,
    Notification.Kind.PRAYER_SUPPORT: Notification.TargetType.PRAYER,
    Notification.Kind.PRAYER_ENCOURAGEMENT: Notification.TargetType.PRAYER,
    Notification.Kind.CONTENT_APPROVED: Notification.TargetType.DEVOTIONAL,
    Notification.Kind.CONTENT_RETURNED: Notification.TargetType.DEVOTIONAL,
    Notification.Kind.CONTENT_PUBLISHED: Notification.TargetType.DEVOTIONAL,
    Notification.Kind.MENTORSHIP_ASSIGNED: Notification.TargetType.ASSIGNMENT,
    Notification.Kind.MENTORSHIP_REQUEST_RECEIVED: Notification.TargetType.MENTOR_REQUEST,
    Notification.Kind.MENTORSHIP_REQUEST_ACCEPTED: Notification.TargetType.MENTOR_REQUEST,
    Notification.Kind.MENTORSHIP_REQUEST_DECLINED: Notification.TargetType.MENTOR_REQUEST,
}


def create_notification(*, recipient, kind, target_id, event_key, actor=None):
    """Persist only controlled copy and a protected resource reference."""
    if kind not in COPY or kind not in TARGET_FOR_KIND:
        raise ValueError("Unsupported notification event.")
    if not User.objects.filter(pk=recipient.pk, account_status=User.AccountStatus.APPROVED, is_active=True).exists():
        return None, False
    key = f"{event_key}:{recipient.pk}"
    notification, created = Notification.objects.get_or_create(
        dedupe_key=key,
        defaults={
            "recipient": recipient,
            "kind": kind,
            "title": COPY[kind][0],
            "message": COPY[kind][1],
            "target_type": TARGET_FOR_KIND[kind],
            "target_id": target_id,
        },
    )
    if created:
        NotificationAuditEvent.objects.create(
            notification=notification,
            actor=actor,
            action=NotificationAuditEvent.Action.CREATED,
        )
    return notification, created


def notify_other_session_participant(*, session, actor, kind, event_key):
    assignment = session.assignment
    recipient = assignment.mentee if actor.pk == assignment.mentor_id else assignment.mentor
    return create_notification(recipient=recipient, kind=kind, target_id=session.pk, event_key=event_key, actor=actor)


def invalidate_notifications(queryset, *, actor=None):
    now = timezone.now()
    notifications = list(queryset.filter(invalidated_at__isnull=True))
    if not notifications:
        return 0
    Notification.objects.filter(pk__in=[item.pk for item in notifications]).update(invalidated_at=now)
    NotificationAuditEvent.objects.bulk_create([
        NotificationAuditEvent(notification=item, actor=actor, action=NotificationAuditEvent.Action.INVALIDATED)
        for item in notifications
    ])
    return len(notifications)


def invalidate_session_notifications(session_ids, *, actor=None, kinds=None):
    queryset = Notification.objects.filter(
        target_type=Notification.TargetType.SESSION,
        target_id__in=session_ids,
    )
    if kinds:
        queryset = queryset.filter(kind__in=kinds)
    return invalidate_notifications(queryset, actor=actor)


@transaction.atomic
def deliver_session_reminders(*, now=None, window_hours=None, dry_run=False):
    now = now or timezone.now()
    hours = window_hours if window_hours is not None else settings.SESSION_REMINDER_WINDOW_HOURS
    if not 1 <= hours <= 168:
        raise ValueError("Reminder window must be between 1 and 168 hours.")
    upcoming = MentorshipSession.objects.filter(
        status=MentorshipSession.Status.SCHEDULED,
        start_at__gte=now,
        start_at__lte=now + timedelta(hours=hours),
        assignment__status=MentorAssignment.Status.ACTIVE,
        assignment__mentor__role=User.Role.MENTOR,
        assignment__mentor__account_status=User.AccountStatus.APPROVED,
        assignment__mentor__is_active=True,
        assignment__mentee__role=User.Role.MENTEE,
        assignment__mentee__account_status=User.AccountStatus.APPROVED,
        assignment__mentee__is_active=True,
    ).select_related("assignment__mentor", "assignment__mentee")
    due_sessions = list(upcoming)
    if dry_run:
        return len(due_sessions), len(due_sessions) * 2

    created_count = 0
    for session in due_sessions:
        reminder_key = f"session-reminder:{session.pk}:{session.start_at.isoformat()}"
        for recipient in (session.assignment.mentor, session.assignment.mentee):
            _, created = create_notification(
                recipient=recipient,
                kind=Notification.Kind.SESSION_REMINDER,
                target_id=session.pk,
                event_key=reminder_key,
            )
            created_count += int(created)
    return len(due_sessions), created_count
