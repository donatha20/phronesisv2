from django.urls import path

from .views import (
    InstantMeetView,
    SessionRoomView,
    SessionActionItemCompleteView,
    SessionActionItemDetailView,
    SessionActionItemListCreateView,
    SessionAgendaView,
    SessionCancelView,
    SessionCompleteView,
    SessionDetailView,
    SessionListCreateView,
    SessionNotesView,
    SessionParticipantListView,
    SessionRescheduleView,
)

urlpatterns = [
    path("sessions/", SessionListCreateView.as_view(), name="session-list-create"),
    path("sessions/instant-meet/", InstantMeetView.as_view(), name="session-instant-meet"),
    path("sessions/participants/", SessionParticipantListView.as_view(), name="session-participants"),
    path("sessions/<uuid:session_id>/", SessionDetailView.as_view(), name="session-detail"),
    path("sessions/<uuid:session_id>/agenda/", SessionAgendaView.as_view(), name="session-agenda"),
    path("sessions/<uuid:session_id>/reschedule/", SessionRescheduleView.as_view(), name="session-reschedule"),
    path("sessions/<uuid:session_id>/cancel/", SessionCancelView.as_view(), name="session-cancel"),
    path("sessions/<uuid:session_id>/complete/", SessionCompleteView.as_view(), name="session-complete"),
    path("sessions/<uuid:session_id>/room/", SessionRoomView.as_view(), name="session-room"),
    path("sessions/<uuid:session_id>/notes/", SessionNotesView.as_view(), name="session-notes"),
    path("sessions/<uuid:session_id>/action-items/", SessionActionItemListCreateView.as_view(), name="session-action-item-list"),
    path("sessions/<uuid:session_id>/action-items/<uuid:item_id>/", SessionActionItemDetailView.as_view(), name="session-action-item-detail"),
    path("sessions/<uuid:session_id>/action-items/<uuid:item_id>/complete/", SessionActionItemCompleteView.as_view(), name="session-action-item-complete"),
]
