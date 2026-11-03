from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import patch_cache_control
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import GovernanceAuditEvent, User
from apps.accounts.permissions import IsApprovedActiveUser
from apps.notifications.models import Notification
from apps.notifications.services import create_notification

from .models import Goal, LifeSphere, MentorAssignment, MentorFeedback, Milestone, MilestoneSignoff, ProgressUpdate
from .permissions import IsGrowthAdministrator, IsMentor, IsMentee
from .serializers import (
    AssignmentCreateSerializer, AssignmentSerializer, GoalListSerializer, GoalOverviewSerializer, GoalSerializer,
    MentorFeedbackInputSerializer, MentorFeedbackSerializer, MilestoneSerializer, MilestoneSignoffInputSerializer,
    MilestoneSignoffSerializer, ProgressUpdateSerializer,
)
from .services import revoke_assignment


class NoStoreResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


class GrowthPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 50


def owned_goals(user):
    return Goal.objects.filter(owner=user).annotate(
        milestone_count=Count("milestones", distinct=True),
        completed_milestone_count=Count("milestones", filter=Q(milestones__is_completed=True), distinct=True),
    ).order_by("-updated_at", "pk")


def assigned_mentee(user, mentee_id):
    assignment = MentorAssignment.objects.filter(
        mentor=user,
        mentee_id=mentee_id,
        status=MentorAssignment.Status.ACTIVE,
        mentee__role=User.Role.MENTEE,
        mentee__account_status=User.AccountStatus.APPROVED,
        mentee__is_active=True,
    ).first()
    if assignment is None:
        from django.http import Http404
        raise Http404
    return assignment.mentee


class GoalListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsMentee]
    pagination_class = GrowthPagination

    def get_queryset(self):
        queryset = owned_goals(self.request.user)
        sphere = self.request.query_params.get("life_sphere")
        if sphere:
            valid_spheres = {value for value, _ in LifeSphere.choices}
            if sphere not in valid_spheres:
                raise ValidationError({"life_sphere": "Choose one of the five recognised life spheres."})
            queryset = queryset.filter(life_sphere=sphere)
        return queryset

    def get_serializer_class(self):
        return GoalSerializer if self.request.method == "POST" else GoalListSerializer

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class GoalDetailView(NoStoreResponseMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsMentee]
    serializer_class = GoalSerializer
    lookup_url_kwarg = "goal_id"

    def get_queryset(self):
        return Goal.objects.filter(owner=self.request.user).prefetch_related("milestones__signoffs", "progress_updates", "mentor_feedback")


def sphere_percent(rows):
    """Decision D9: completed ÷ total milestones across non-archived goals; completed ÷ all goals when none have milestones."""
    if not rows:
        return 0
    total = sum(row["milestone_count"] for row in rows)
    if total:
        return round(sum(row["completed_milestone_count"] for row in rows) * 100 / total)
    return round(sum(row["status"] == Goal.Status.COMPLETED for row in rows) * 100 / len(rows))


def recent_activity(user, limit=6):
    """The mentee's latest growth events. Titles only; notes stay on the goal page."""
    events = [
        *({"kind": "milestone_completed", "goal_id": str(item.goal_id), "goal_title": item.goal.title, "label": f"Completed milestone: {item.title}", "at": item.completed_at}
          for item in Milestone.objects.filter(goal__owner=user, is_completed=True, completed_at__isnull=False).select_related("goal").order_by("-completed_at")[:limit]),
        *({"kind": "progress_update", "goal_id": str(item.goal_id), "goal_title": item.goal.title, "label": f"Progress update on {item.goal.title}", "at": item.created_at}
          for item in ProgressUpdate.objects.filter(goal__owner=user).select_related("goal").order_by("-created_at")[:limit]),
        *({"kind": "mentor_feedback", "goal_id": str(item.goal_id), "goal_title": item.goal.title, "label": "Mentor feedback received", "at": item.created_at}
          for item in MentorFeedback.objects.filter(goal__owner=user).select_related("goal").order_by("-created_at")[:limit]),
        *({"kind": "goal_updated", "goal_id": str(item.pk), "goal_title": item.title, "label": f"Updated goal: {item.title}", "at": item.updated_at}
          for item in Goal.objects.filter(owner=user).order_by("-updated_at")[:limit]),
    ]
    events.sort(key=lambda event: event["at"], reverse=True)
    return [{**event, "at": event["at"].isoformat()} for event in events[:limit]]


class GoalOverviewView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentee]

    def get(self, request):
        goals = Goal.objects.filter(owner=request.user)
        today = timezone.localdate()
        counted = list(goals.exclude(status=Goal.Status.ARCHIVED).annotate(
            milestone_count=Count("milestones"), completed_milestone_count=Count("milestones", filter=Q(milestones__is_completed=True)),
        ).values("life_sphere", "status", "milestone_count", "completed_milestone_count"))
        data = {
            "total_goals": goals.count(),
            "active_goals": goals.filter(status=Goal.Status.ACTIVE).count(),
            "completed_goals": goals.filter(status=Goal.Status.COMPLETED).count(),
            "overdue_goals": goals.filter(status=Goal.Status.ACTIVE, target_date__lt=today).count(),
            "by_sphere": [
                {
                    "life_sphere": sphere, "label": label, "goal_count": goals.filter(life_sphere=sphere).count(),
                    "percent": sphere_percent([row for row in counted if row["life_sphere"] == sphere]),
                }
                for sphere, label in LifeSphere.choices
            ],
            "recent_activity": recent_activity(request.user),
        }
        return Response(GoalOverviewSerializer(data).data)


class MilestoneListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsMentee]
    serializer_class = MilestoneSerializer

    def get_goal(self):
        return get_object_or_404(Goal, pk=self.kwargs["goal_id"], owner=self.request.user)

    def get_queryset(self):
        return Milestone.objects.filter(goal=self.get_goal()).prefetch_related("signoffs")

    def perform_create(self, serializer):
        serializer.save(goal=self.get_goal())


class MilestoneDetailView(NoStoreResponseMixin, generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsMentee]
    serializer_class = MilestoneSerializer
    lookup_url_kwarg = "milestone_id"

    def get_queryset(self):
        return Milestone.objects.filter(goal__owner=self.request.user, goal_id=self.kwargs["goal_id"]).prefetch_related("signoffs")


class ProgressUpdateListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsMentee]
    serializer_class = ProgressUpdateSerializer
    pagination_class = GrowthPagination

    def get_queryset(self):
        return ProgressUpdate.objects.filter(goal__owner=self.request.user, goal_id=self.kwargs["goal_id"])

    def perform_create(self, serializer):
        goal = get_object_or_404(Goal, pk=self.kwargs["goal_id"], owner=self.request.user)
        serializer.save(goal=goal, author=self.request.user)


class MentorMenteeListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsMentor]
    serializer_class = AssignmentSerializer
    pagination_class = GrowthPagination

    def get_queryset(self):
        return MentorAssignment.objects.filter(
            mentor=self.request.user,
            status=MentorAssignment.Status.ACTIVE,
            mentor__role=User.Role.MENTOR,
            mentor__account_status=User.AccountStatus.APPROVED,
            mentor__is_active=True,
            mentee__role=User.Role.MENTEE,
            mentee__account_status=User.AccountStatus.APPROVED,
            mentee__is_active=True,
        ).select_related("mentee", "mentor")


class MenteeMentorView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentee]

    def get(self, request):
        assignment = MentorAssignment.objects.filter(
            mentee=request.user,
            status=MentorAssignment.Status.ACTIVE,
            mentor__role=User.Role.MENTOR,
            mentor__account_status=User.AccountStatus.APPROVED,
            mentor__is_active=True,
        ).select_related("mentor", "mentee").first()
        if assignment is None:
            # DRF renders None as an empty body; clients expect a JSON null.
            return JsonResponse(None, safe=False)
        return Response(AssignmentSerializer(assignment).data)


class MentorMenteeGoalListView(NoStoreResponseMixin, generics.ListAPIView):
    permission_classes = [IsMentor]
    serializer_class = GoalListSerializer
    pagination_class = GrowthPagination

    def get_queryset(self):
        mentee = assigned_mentee(self.request.user, self.kwargs["mentee_id"])
        return owned_goals(mentee).exclude(status=Goal.Status.ARCHIVED)


class MentorGoalDetailView(NoStoreResponseMixin, generics.RetrieveAPIView):
    permission_classes = [IsMentor]
    serializer_class = GoalSerializer
    lookup_url_kwarg = "goal_id"

    def get_queryset(self):
        mentee = assigned_mentee(self.request.user, self.kwargs["mentee_id"])
        return Goal.objects.filter(owner=mentee).exclude(status=Goal.Status.ARCHIVED).prefetch_related("milestones__signoffs", "progress_updates", "mentor_feedback")


class MentorFeedbackCreateView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentor]

    @transaction.atomic
    def post(self, request, mentee_id, goal_id):
        serializer = MentorFeedbackInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        mentee = assigned_mentee(request.user, mentee_id)
        goal = get_object_or_404(Goal.objects.exclude(status=Goal.Status.ARCHIVED), pk=goal_id, owner=mentee)
        feedback = MentorFeedback.objects.create(goal=goal, mentor=request.user, note=serializer.validated_data["note"])
        create_notification(
            recipient=mentee,
            kind=Notification.Kind.GROWTH_FEEDBACK,
            target_id=goal.pk,
            event_key=f"growth-feedback:{feedback.pk}",
            actor=request.user,
        )
        return Response(MentorFeedbackSerializer(feedback).data, status=status.HTTP_201_CREATED)


class MentorMilestoneSignoffView(NoStoreResponseMixin, APIView):
    permission_classes = [IsMentor]

    @transaction.atomic
    def post(self, request, mentee_id, goal_id, milestone_id):
        serializer = MilestoneSignoffInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        mentee = assigned_mentee(request.user, mentee_id)
        milestone = get_object_or_404(Milestone.objects.exclude(goal__status=Goal.Status.ARCHIVED), pk=milestone_id, goal_id=goal_id, goal__owner=mentee)
        signoff = MilestoneSignoff.objects.create(milestone=milestone, mentor=request.user, **serializer.validated_data)
        create_notification(
            recipient=mentee,
            kind=Notification.Kind.GROWTH_SIGNOFF,
            target_id=milestone.goal_id,
            event_key=f"growth-signoff:{signoff.pk}",
            actor=request.user,
        )
        return Response(MilestoneSignoffSerializer(signoff).data, status=status.HTTP_201_CREATED)


class AdminMentorAssignmentListCreateView(NoStoreResponseMixin, generics.ListCreateAPIView):
    permission_classes = [IsGrowthAdministrator]
    serializer_class = AssignmentSerializer
    pagination_class = GrowthPagination

    def get_queryset(self):
        return MentorAssignment.objects.select_related("mentor", "mentee")

    def create(self, request, *args, **kwargs):
        serializer = AssignmentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assignment = MentorAssignment(
            mentor=serializer.validated_data["mentor"],
            mentee=serializer.validated_data["mentee"],
        )
        try:
            assignment.full_clean()
            with transaction.atomic():
                assignment.save()
                GovernanceAuditEvent.objects.create(
                    actor=request.user, action="mentor_assignment_created", target_type="assignment",
                    target_id=assignment.pk,
                    metadata={"mentor_id": str(assignment.mentor_id), "mentee_id": str(assignment.mentee_id)},
                )
                for recipient in (assignment.mentor, assignment.mentee):
                    create_notification(
                        recipient=recipient,
                        kind=Notification.Kind.MENTORSHIP_ASSIGNED,
                        target_id=assignment.pk,
                        event_key=f"mentor-assignment-created:{assignment.pk}",
                        actor=request.user,
                    )
        except DjangoValidationError as exc:
            raise ValidationError({"assignment": exc.messages}) from None
        except IntegrityError:
            return Response({"detail": "The mentee already has an active mentor assignment."}, status=status.HTTP_409_CONFLICT)
        return Response(AssignmentSerializer(assignment).data, status=status.HTTP_201_CREATED)


class AdminMentorAssignmentRevokeView(NoStoreResponseMixin, APIView):
    permission_classes = [IsGrowthAdministrator]

    @transaction.atomic
    def post(self, request, assignment_id):
        assignment = get_object_or_404(MentorAssignment.objects.select_for_update(), pk=assignment_id)
        revoke_assignment(assignment, actor=request.user)
        return Response(AssignmentSerializer(assignment).data)
