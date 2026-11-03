from django.utils import timezone

from apps.accounts.models import GovernanceAuditEvent, User
from apps.notifications.models import Notification
from apps.notifications.services import (
    invalidate_notifications,
    invalidate_session_notifications,
)

from .models import MentorAssignment


def revoke_assignment(assignment: MentorAssignment, *, actor: User) -> MentorAssignment:
    if assignment.status != MentorAssignment.Status.ACTIVE:
        return assignment

    assignment.status = MentorAssignment.Status.REVOKED
    assignment.revoked_at = timezone.now()
    assignment.save(update_fields=["status", "revoked_at"])
    GovernanceAuditEvent.objects.create(
        actor=actor,
        action="mentor_assignment_revoked",
        target_type="assignment",
        target_id=assignment.pk,
        metadata={"mentor_id": str(assignment.mentor_id), "mentee_id": str(assignment.mentee_id)},
    )

    from apps.prayers.models import PrayerRequest
    from apps.sessions.models import MentorshipSession

    invalidate_session_notifications(
        MentorshipSession.objects.filter(assignment=assignment).values_list("pk", flat=True),
        actor=actor,
    )
    invalidate_notifications(
        Notification.objects.filter(
            target_type=Notification.TargetType.PRAYER,
            target_id__in=PrayerRequest.objects.filter(
                owner=assignment.mentee,
                visibility=PrayerRequest.Visibility.MENTOR_ONLY,
            ).values_list("pk", flat=True),
            recipient=assignment.mentor,
            kind=Notification.Kind.PRAYER_MENTOR_SHARED,
        ),
        actor=actor,
    )
    invalidate_notifications(
        Notification.objects.filter(
            target_type=Notification.TargetType.ASSIGNMENT,
            target_id=assignment.pk,
        ),
        actor=actor,
    )
    return assignment
