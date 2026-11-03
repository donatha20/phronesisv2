from django.db.models import Q
from django.shortcuts import get_object_or_404
from datetime import timedelta

from apps.accounts.models import User
from apps.growth.models import MentorAssignment

from .models import MentorshipSession


def active_assignment_for_pair(user, other_id):
    if user.role == User.Role.MENTEE:
        return get_object_or_404(
            MentorAssignment.objects.select_related("mentor", "mentee"),
            mentee=user, mentor_id=other_id, status=MentorAssignment.Status.ACTIVE,
            mentor__role=User.Role.MENTOR, mentor__account_status=User.AccountStatus.APPROVED, mentor__is_active=True,
        )
    if user.role == User.Role.MENTOR:
        return get_object_or_404(
            MentorAssignment.objects.select_related("mentor", "mentee"),
            mentor=user, mentee_id=other_id, status=MentorAssignment.Status.ACTIVE,
            mentee__role=User.Role.MENTEE, mentee__account_status=User.AccountStatus.APPROVED, mentee__is_active=True,
        )
    from django.http import Http404
    raise Http404


def visible_sessions(user):
    return MentorshipSession.objects.filter(
        Q(assignment__mentor=user) | Q(assignment__mentee=user),
        assignment__status=MentorAssignment.Status.ACTIVE,
        assignment__mentor__account_status=User.AccountStatus.APPROVED,
        assignment__mentor__is_active=True,
        assignment__mentor__role=User.Role.MENTOR,
        assignment__mentee__account_status=User.AccountStatus.APPROVED,
        assignment__mentee__is_active=True,
        assignment__mentee__role=User.Role.MENTEE,
    ).select_related("assignment__mentor", "assignment__mentee")


def lock_participants(assignment):
    list(User.objects.select_for_update().filter(pk__in=[assignment.mentor_id, assignment.mentee_id]).order_by("pk"))


def has_session_conflict(assignment, start_at, duration_minutes, *, exclude_id=None):
    participants = [assignment.mentor_id, assignment.mentee_id]
    queryset = MentorshipSession.objects.filter(
        Q(assignment__mentor_id__in=participants) | Q(assignment__mentee_id__in=participants),
        assignment__status=MentorAssignment.Status.ACTIVE,
        status__in=[MentorshipSession.Status.SCHEDULED, MentorshipSession.Status.RESCHEDULE_PENDING],
    )
    if exclude_id:
        queryset = queryset.exclude(pk=exclude_id)
    candidate_end = start_at + timedelta(minutes=duration_minutes)
    for existing in queryset:
        intervals = [(existing.start_at, existing.duration_minutes)]
        if existing.status == MentorshipSession.Status.RESCHEDULE_PENDING and existing.proposed_start_at:
            intervals.append((existing.proposed_start_at, existing.proposed_duration_minutes or existing.duration_minutes))
        for existing_start, existing_duration in intervals:
            existing_end = existing_start + timedelta(minutes=existing_duration)
            if start_at < existing_end and existing_start < candidate_end:
                return True
    return False
