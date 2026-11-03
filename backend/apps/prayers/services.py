from django.db.models import Q
from django.utils.dateparse import parse_date
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.growth.models import MentorAssignment

from .models import PrayerRequest


COMMUNITY_MEMBER_ROLES = {User.Role.MENTEE, User.Role.MENTOR}


def assigned_mentee_ids(mentor):
    return MentorAssignment.objects.filter(
        mentor=mentor,
        status=MentorAssignment.Status.ACTIVE,
        mentee__role=User.Role.MENTEE,
        mentee__account_status=User.AccountStatus.APPROVED,
        mentee__is_active=True,
    ).values_list("mentee_id", flat=True)


def visible_prayers_for(user):
    own = Q(owner=user)
    visible_to_others = Q()
    if user.role == User.Role.MENTOR:
        visible_to_others |= Q(
            visibility=PrayerRequest.Visibility.MENTOR_ONLY,
            owner_id__in=assigned_mentee_ids(user),
            owner__account_status=User.AccountStatus.APPROVED,
            owner__is_active=True,
            status__in=(PrayerRequest.Status.ACTIVE, PrayerRequest.Status.ANSWERED),
        )
    if user.role in COMMUNITY_MEMBER_ROLES:
        visible_to_others |= Q(
            visibility=PrayerRequest.Visibility.COMMUNITY,
            status__in=(PrayerRequest.Status.ACTIVE, PrayerRequest.Status.ANSWERED),
        )
    return PrayerRequest.objects.filter(own | visible_to_others).select_related("owner").distinct()


def apply_filters(queryset, request, *, allow_visibility):
    status_value = request.query_params.get("status")
    if status_value:
        valid_statuses = {value for value, _ in PrayerRequest.Status.choices}
        if status_value not in valid_statuses:
            raise ValidationError({"status": "Choose Active, Answered, or Archived."})
        queryset = queryset.filter(status=status_value)

    visibility = request.query_params.get("visibility")
    if visibility and allow_visibility:
        valid_visibility = {value for value, _ in PrayerRequest.Visibility.choices}
        if visibility not in valid_visibility:
            raise ValidationError({"visibility": "Choose a supported privacy level."})
        queryset = queryset.filter(visibility=visibility)

    for param, lookup in (("date_from", "created_at__date__gte"), ("date_to", "created_at__date__lte")):
        raw_value = request.query_params.get(param)
        if raw_value:
            parsed = parse_date(raw_value)
            if parsed is None or parsed.isoformat() != raw_value:
                raise ValidationError({param: "Use a valid date in YYYY-MM-DD format."})
            queryset = queryset.filter(**{lookup: parsed})

    if request.query_params.get("date_from") and request.query_params.get("date_to"):
        if request.query_params["date_from"] > request.query_params["date_to"]:
            raise ValidationError({"date_to": "The end date must not precede the start date."})
    return queryset.order_by("-updated_at", "id")
