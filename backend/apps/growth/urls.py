from django.urls import path

from .views import (
    AdminMentorAssignmentListCreateView,
    AdminMentorAssignmentRevokeView,
    GoalDetailView,
    GoalListCreateView,
    GoalOverviewView,
    MentorFeedbackCreateView,
    MentorGoalDetailView,
    MentorMenteeGoalListView,
    MentorMenteeListView,
    MentorMilestoneSignoffView,
    MenteeMentorView,
    MilestoneDetailView,
    MilestoneListCreateView,
    ProgressUpdateListCreateView,
)

urlpatterns = [
    path("growth/overview/", GoalOverviewView.as_view(), name="growth-overview"),
    path("growth/mentee/mentor/", MenteeMentorView.as_view(), name="growth-mentee-mentor"),
    path("growth/goals/", GoalListCreateView.as_view(), name="growth-goal-list"),
    path("growth/goals/<uuid:goal_id>/", GoalDetailView.as_view(), name="growth-goal-detail"),
    path("growth/goals/<uuid:goal_id>/milestones/", MilestoneListCreateView.as_view(), name="growth-milestone-list"),
    path("growth/goals/<uuid:goal_id>/milestones/<uuid:milestone_id>/", MilestoneDetailView.as_view(), name="growth-milestone-detail"),
    path("growth/goals/<uuid:goal_id>/updates/", ProgressUpdateListCreateView.as_view(), name="growth-progress-updates"),
    path("growth/mentor/mentees/", MentorMenteeListView.as_view(), name="growth-mentor-mentees"),
    path("growth/mentor/mentees/<uuid:mentee_id>/goals/", MentorMenteeGoalListView.as_view(), name="growth-mentee-goals"),
    path("growth/mentor/mentees/<uuid:mentee_id>/goals/<uuid:goal_id>/", MentorGoalDetailView.as_view(), name="growth-mentee-goal-detail"),
    path("growth/mentor/mentees/<uuid:mentee_id>/goals/<uuid:goal_id>/feedback/", MentorFeedbackCreateView.as_view(), name="growth-mentor-feedback"),
    path("growth/mentor/mentees/<uuid:mentee_id>/goals/<uuid:goal_id>/milestones/<uuid:milestone_id>/signoffs/", MentorMilestoneSignoffView.as_view(), name="growth-milestone-signoff"),
    path("admin/mentor-assignments/", AdminMentorAssignmentListCreateView.as_view(), name="growth-admin-assignment-list"),
    path("admin/mentor-assignments/<uuid:assignment_id>/revoke/", AdminMentorAssignmentRevokeView.as_view(), name="growth-admin-assignment-revoke"),
]
