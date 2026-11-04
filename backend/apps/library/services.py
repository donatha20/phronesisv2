from django.db.models import Exists, OuterRef, Q

from apps.accounts.models import User
from apps.growth.models import MentorAssignment

from .models import Cohort, CohortMembership, Resource, SavedResource

AUTHOR_ROLES = {User.Role.CURATOR, User.Role.MENTOR, User.Role.ADMINISTRATOR}


def is_member(user):
    return bool(user and user.is_authenticated and user.is_active and user.account_status == User.AccountStatus.APPROVED)


def tier_filter(user):
    """Which published resources a viewer may list (FR-7.1). Visitors who are not approved members see Open Public only."""
    if not is_member(user):
        return Q(tier=Resource.Tier.PUBLIC)
    if user.role == User.Role.ADMINISTRATOR:
        return Q()
    visible = Q(tier__in=[Resource.Tier.PUBLIC, Resource.Tier.REGISTERED]) | Q(author=user)
    if user.role == User.Role.MENTOR:
        visible |= Q(tier=Resource.Tier.ELDERS)
    enrolled = CohortMembership.objects.filter(user=user).values("cohort_id")
    visible |= Q(tier=Resource.Tier.COHORT) & (Q(cohort_id__in=enrolled) | Q(cohort__leader=user))
    return visible


def visible_resources(user):
    queryset = Resource.objects.filter(status=Resource.Status.PUBLISHED).filter(tier_filter(user)).select_related("author", "cohort")
    if is_member(user):
        queryset = queryset.annotate(user_saved=Exists(SavedResource.objects.filter(user=user, resource_id=OuterRef("pk"))))
    return queryset


def manageable_cohorts(user):
    """Administrators manage every cohort; mentors manage cohorts they lead."""
    if user.role == User.Role.ADMINISTRATOR:
        return Cohort.objects.all()
    return Cohort.objects.filter(leader=user)


def publishable_cohorts(user):
    """Cohorts an author may publish to: those they lead, plus all cohorts for administrators."""
    if user.role == User.Role.ADMINISTRATOR:
        return Cohort.objects.all()
    return Cohort.objects.filter(leader=user)


def can_enrol(actor, user):
    """Administrators may enrol any approved member; mentors only their currently assigned mentees."""
    if not is_member(user):
        return False
    if actor.role == User.Role.ADMINISTRATOR:
        return True
    return MentorAssignment.objects.filter(mentor=actor, mentee=user, status=MentorAssignment.Status.ACTIVE).exists()
