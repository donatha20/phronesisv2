"""Plain-language descriptions of governance audit events for administrators.

The audit log stores codes and ids. Administrators read sentences ("Grace verified mentor Ruth Ally"), so names
and titles are resolved here in a few batched queries. Only administrators see these descriptions.
"""
from apps.accounts.models import GovernanceAuditEvent, User

# Actions worth surfacing on the dashboard; routine activity (profile edits, Drive exports, Google connections,
# cohort membership) stays on the full Security & Audit page. Failed actions always surface.
DASHBOARD_ACTIONS = {
    "account_updated", "mentor_profile_verified", "mentor_profile_unverified",
    "mentor_assignment_created", "mentor_assignment_revoked",
    "media_episode_published", "media_episode_removed",
    "library_resource_published", "library_resource_removed", "library_flag_kept", "library_flag_removed",
    "cohort_created",
}

KINDS = {
    "account_updated": "account", "mentor_profile_verified": "verify", "mentor_profile_unverified": "verify",
    "mentor_assignment_created": "assignment", "mentor_assignment_revoked": "assignment",
    "media_episode_published": "content", "media_episode_removed": "content",
    "library_resource_published": "content", "library_resource_removed": "content",
    "library_flag_kept": "content", "library_flag_removed": "content", "cohort_created": "content",
    "google_workspace_connected": "integration", "google_workspace_disconnected": "integration",
    "drive_export": "integration", "drive_delete": "integration",
}

ROLE_LABELS = dict(User.Role.choices)


def dashboard_events(limit=5):
    """The latest important or failed events, newest first."""
    from django.db.models import Q

    return list(
        GovernanceAuditEvent.objects.select_related("actor")
        .filter(Q(action__in=DASHBOARD_ACTIONS) | ~Q(outcome="success"))[:limit]
    )


def _names(events):
    """Resolve the people, titles and cohorts the events refer to, one query per kind."""
    from apps.library.models import Cohort, Resource
    from apps.media.models import Episode
    from apps.mentorship.models import MentorProfile

    user_ids, resource_ids, episode_ids, cohort_ids, profile_ids = set(), set(), set(), set(), set()
    for event in events:
        meta = event.metadata or {}
        for key in ("mentor_id", "mentee_id", "user_id"):
            if meta.get(key):
                user_ids.add(meta[key])
        if event.target_type in ("account", "user"):
            user_ids.add(event.target_id)
        elif event.target_type == "resource":
            resource_ids.add(event.target_id)
        elif event.target_type == "episode":
            episode_ids.add(event.target_id)
        elif event.target_type == "cohort":
            cohort_ids.add(event.target_id)
        elif event.target_type == "mentor_profile" and not meta.get("mentor_id"):
            profile_ids.add(event.target_id)
    names = {}
    if profile_ids:
        for profile_id, mentor_id in MentorProfile.objects.filter(pk__in=profile_ids).values_list("pk", "mentor_id"):
            names[f"profile:{profile_id}"] = str(mentor_id)
            user_ids.add(mentor_id)
    for pk, display_name, email in User.objects.filter(pk__in=user_ids).values_list("pk", "display_name", "email"):
        names[str(pk)] = display_name or email
    for model, ids, field in ((Resource, resource_ids, "title"), (Episode, episode_ids, "title"), (Cohort, cohort_ids, "name")):
        for pk, value in model.objects.filter(pk__in=ids).values_list("pk", field):
            names[str(pk)] = value
    return names


def _sentence(event, names):
    meta = event.metadata or {}
    actor = (event.actor.display_name or event.actor.email) if event.actor else "A former administrator"
    target = names.get(str(event.target_id), "a member")
    person = lambda key: names.get(str(meta.get(key)), "a member")  # noqa: E731
    title = f"“{names[str(event.target_id)]}”" if str(event.target_id) in names else "an item"
    action = event.action
    if action == "account_updated":
        to_status, from_status = meta.get("to_status"), meta.get("from_status")
        if to_status != from_status:
            verb = {"approved": "approved", "rejected": "declined", "disabled": "disabled", "pending": "reopened"}.get(to_status, "updated")
            sentence = f"{actor} {verb} {target}’s account"
            if meta.get("to_role") and meta.get("to_role") != meta.get("from_role"):
                sentence += f" as {ROLE_LABELS.get(meta['to_role'], meta['to_role'])}"
            return sentence
        if meta.get("to_role") != meta.get("from_role"):
            return f"{actor} changed {target}’s role to {ROLE_LABELS.get(meta.get('to_role'), meta.get('to_role'))}"
        return f"{actor} updated {target}’s account"
    if action in ("mentor_profile_verified", "mentor_profile_unverified"):
        mentor = person("mentor_id") if meta.get("mentor_id") else names.get(names.get(f"profile:{event.target_id}", ""), "a mentor")
        return f"{actor} verified mentor {mentor}" if action.endswith("_verified") else f"{actor} removed verification from mentor {mentor}"
    if action == "mentor_assignment_created":
        if meta.get("source") == "mentorship_request":
            return f"{person('mentor_id')} accepted {person('mentee_id')} as a mentee"
        return f"{actor} paired {person('mentee_id')} with mentor {person('mentor_id')}"
    if action == "mentor_assignment_revoked":
        return f"{actor} ended the mentorship between {person('mentor_id')} and {person('mentee_id')}"
    if action in ("media_episode_published", "media_episode_removed"):
        return f"{actor} {'published' if action.endswith('published') else 'removed'} episode {title}"
    if action in ("library_resource_published", "library_resource_removed"):
        return f"{actor} {'published' if action.endswith('published') else 'removed'} resource {title}"
    if action.startswith("library_flag_"):
        return f"{actor} {'kept' if action.endswith('kept') else 'removed'} reported resource {title}"
    if action == "cohort_created":
        return f"{actor} created cohort {title}"
    if action in ("cohort_member_added", "cohort_member_removed"):
        return f"{actor} {'added' if action.endswith('added') else 'removed'} {person('user_id')} {'to' if action.endswith('added') else 'from'} cohort {title}"
    if action == "profile_updated":
        return f"{actor} updated their profile"
    if action in ("google_workspace_connected", "google_workspace_disconnected"):
        return f"{actor} {'connected' if action.endswith('connected') else 'disconnected'} Google"
    if action == "drive_export":
        return f"{actor} exported a document to Google Drive"
    if action == "drive_delete":
        return f"{actor} deleted a file from Google Drive"
    return f"{actor}: {action.replace('_', ' ')}"


def describe(events):
    """Each event as a dict with a plain sentence and a kind (for its icon)."""
    events = list(events)
    names = _names(events)
    return [{
        "id": str(event.pk), "created_at": event.created_at.isoformat(), "action": event.action,
        "summary": _sentence(event, names), "kind": KINDS.get(event.action, "other"), "outcome": event.outcome,
        "actor": (event.actor.display_name or event.actor.email) if event.actor else "Deleted account",
        "target_type": event.target_type, "target_id": str(event.target_id), "metadata": event.metadata,
    } for event in events]
