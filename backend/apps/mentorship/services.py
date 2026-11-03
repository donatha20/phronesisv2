from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError

from apps.accounts.models import GovernanceAuditEvent, User
from apps.growth.models import MentorAssignment
from apps.notifications.models import Notification
from apps.notifications.services import create_notification, invalidate_notifications

from .models import MentorProfile, MentorshipRequest


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This request conflicts with the current state."
    default_code = "conflict"


def directory_profiles():
    """Profiles a mentee may browse and request: verified, accepting, and owned by an approved active mentor."""
    return MentorProfile.objects.filter(
        is_verified=True,
        accepting_requests=True,
        mentor__role=User.Role.MENTOR,
        mentor__account_status=User.AccountStatus.APPROVED,
        mentor__is_active=True,
    ).select_related("mentor").prefetch_related("availability")


def active_assignment_for(mentee):
    return MentorAssignment.objects.filter(
        mentee=mentee,
        status=MentorAssignment.Status.ACTIVE,
        mentor__role=User.Role.MENTOR,
        mentor__account_status=User.AccountStatus.APPROVED,
        mentor__is_active=True,
    ).first()


def _received_notifications(request_ids):
    return Notification.objects.filter(
        target_type=Notification.TargetType.MENTOR_REQUEST,
        target_id__in=list(request_ids),
        kind=Notification.Kind.MENTORSHIP_REQUEST_RECEIVED,
    )


def expire_stale_requests(*, now=None):
    """Mark pending requests past their expiry as expired. Safe to call repeatedly."""
    now = now or timezone.now()
    with transaction.atomic():
        ids = list(MentorshipRequest.objects.select_for_update().filter(
            status=MentorshipRequest.Status.PENDING, expires_at__lte=now,
        ).values_list("pk", flat=True))
        if not ids:
            return 0
        MentorshipRequest.objects.filter(pk__in=ids).update(status=MentorshipRequest.Status.EXPIRED, decided_at=now)
        invalidate_notifications(_received_notifications(ids))
    return len(ids)


def create_request(*, mentee, profile, message):
    expire_stale_requests()
    if active_assignment_for(mentee):
        raise Conflict("You already have an active mentor.")
    try:
        with transaction.atomic():
            request = MentorshipRequest.objects.create(
                mentee=mentee,
                mentor=profile.mentor,
                message=message,
                expires_at=timezone.now() + timedelta(days=settings.MENTORSHIP_REQUEST_EXPIRY_DAYS),
            )
            create_notification(
                recipient=profile.mentor,
                kind=Notification.Kind.MENTORSHIP_REQUEST_RECEIVED,
                target_id=request.pk,
                event_key=f"mentor-request-received:{request.pk}",
                actor=mentee,
            )
    except IntegrityError:
        raise Conflict("You already have a pending mentorship request. Withdraw it before asking another mentor.") from None
    return request


def _require_pending(request):
    if request.status != MentorshipRequest.Status.PENDING:
        raise Conflict("This request has already been answered.")
    if request.expires_at <= timezone.now():
        raise Conflict("This request has expired.")


def accept_request(request, *, mentor):
    """Turn a pending request into an active assignment. The caller holds a row lock on `request`."""
    _require_pending(request)
    assignment = MentorAssignment(mentor=request.mentor, mentee=request.mentee)
    try:
        assignment.full_clean()
        with transaction.atomic():
            assignment.save()
    except DjangoValidationError as exc:
        raise ValidationError({"assignment": exc.messages}) from None
    except IntegrityError:
        raise Conflict("This mentee already has an active mentor.") from None
    now = timezone.now()
    request.status = MentorshipRequest.Status.ACCEPTED
    request.assignment = assignment
    request.decided_at = now
    request.save(update_fields=["status", "assignment", "decided_at"])
    GovernanceAuditEvent.objects.create(
        actor=mentor, action="mentor_assignment_created", target_type="assignment", target_id=assignment.pk,
        metadata={"mentor_id": str(assignment.mentor_id), "mentee_id": str(assignment.mentee_id), "source": "mentorship_request"},
    )
    invalidate_notifications(_received_notifications([request.pk]), actor=mentor)
    create_notification(
        recipient=request.mentee, kind=Notification.Kind.MENTORSHIP_REQUEST_ACCEPTED, target_id=request.pk,
        event_key=f"mentor-request-accepted:{request.pk}", actor=mentor,
    )
    return request


def decline_request(request, *, mentor):
    _require_pending(request)
    request.status = MentorshipRequest.Status.DECLINED
    request.decided_at = timezone.now()
    request.save(update_fields=["status", "decided_at"])
    invalidate_notifications(_received_notifications([request.pk]), actor=mentor)
    create_notification(
        recipient=request.mentee, kind=Notification.Kind.MENTORSHIP_REQUEST_DECLINED, target_id=request.pk,
        event_key=f"mentor-request-declined:{request.pk}", actor=mentor,
    )
    return request


def withdraw_request(request, *, mentee):
    _require_pending(request)
    request.status = MentorshipRequest.Status.WITHDRAWN
    request.decided_at = timezone.now()
    request.save(update_fields=["status", "decided_at"])
    invalidate_notifications(_received_notifications([request.pk]), actor=mentee)
    return request


def set_verification(profile, *, actor, verified):
    if profile.is_verified == verified:
        return profile
    profile.is_verified = verified
    profile.verified_by = actor if verified else None
    profile.verified_at = timezone.now() if verified else None
    profile.save(update_fields=["is_verified", "verified_by", "verified_at", "updated_at"])
    GovernanceAuditEvent.objects.create(
        actor=actor, action="mentor_profile_verified" if verified else "mentor_profile_unverified",
        target_type="mentor_profile", target_id=profile.pk, metadata={"mentor_id": str(profile.mentor_id)},
    )
    return profile
