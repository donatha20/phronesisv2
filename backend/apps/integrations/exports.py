"""Plain-text documents a member saves to their own Drive. Each export contains only what the exporter may see."""
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone

TIME_ZONE = ZoneInfo("Africa/Dar_es_Salaam")


def _local(value):
    return timezone.localtime(value, timezone=TIME_ZONE).strftime("%d %b %Y, %H:%M")


def growth_plan_text(user):
    from apps.growth.models import Goal, LifeSphere

    lines = [f"5 Life Spheres Growth Plan — {user.display_name}", f"Exported from Phronesis on {_local(timezone.now())} (East Africa Time)", ""]
    goals = Goal.objects.filter(owner=user).exclude(status=Goal.Status.ARCHIVED).prefetch_related("milestones", "progress_updates", "mentor_feedback__mentor")
    for sphere, label in LifeSphere.choices:
        lines += [label.upper(), "=" * len(label)]
        sphere_goals = [goal for goal in goals if goal.life_sphere == sphere]
        if not sphere_goals:
            lines += ["No goals yet.", ""]
            continue
        for goal in sphere_goals:
            milestones = list(goal.milestones.all())
            done = sum(item.is_completed for item in milestones)
            lines.append(f"• {goal.title} ({goal.get_status_display()}, {done}/{len(milestones)} milestones)")
            if goal.scripture_reference:
                lines.append(f"  Scripture anchor: {goal.scripture_reference}")
            if goal.target_date:
                lines.append(f"  Target date: {goal.target_date:%d %b %Y}")
            if goal.description:
                lines.append(f"  {goal.description}")
            for item in milestones:
                due = f" (due {item.due_date:%d %b %Y})" if item.due_date else ""
                lines.append(f"    [{'x' if item.is_completed else ' '}] {item.title}{due}")
            for update in list(goal.progress_updates.all())[:3]:
                lines.append(f"  Progress note, {_local(update.created_at)}: {update.note}")
            for feedback in list(goal.mentor_feedback.all())[:3]:
                lines.append(f"  Mentor feedback from {feedback.mentor.display_name}, {_local(feedback.created_at)}: {feedback.note}")
            lines.append("")
    return "\n".join(lines)


def session_minutes_text(session, user):
    """Minutes for one participant: both people's shared notes, but only the exporter's own private note."""
    from apps.sessions.models import SessionNote

    end = session.start_at + timedelta(minutes=session.duration_minutes)
    lines = [
        "Mentorship Session Minutes",
        f"{_local(session.start_at)} – {timezone.localtime(end, timezone=TIME_ZONE):%H:%M} (East Africa Time)",
        f"Mentor: {session.assignment.mentor.display_name}",
        f"Mentee: {session.assignment.mentee.display_name}",
        f"Format: {session.get_format_display()}{f' · {session.location}' if session.location else ''}",
        f"Status: {session.get_status_display()}",
    ]
    if session.scripture_focus:
        lines.append(f"Scripture focus: {session.scripture_focus}")
    lines += ["", "AGENDA", session.agenda or "No agenda recorded.", "", "SHARED NOTES"]
    notes = list(SessionNote.objects.filter(session=session).select_related("author"))
    shared = [note for note in notes if note.shared_text]
    lines += [f"{note.author.display_name}: {note.shared_text}" for note in shared] or ["No shared notes."]
    own = next((note for note in notes if note.author_id == user.id and note.private_text), None)
    if own:
        lines += ["", "MY PRIVATE NOTES (only in your copy)", own.private_text]
    lines += ["", "ACTION ITEMS"]
    items = list(session.action_items.all())
    lines += [f"[{'x' if item.is_completed else ' '}] {item.description}{f' — follow up by {item.follow_up_date:%d %b %Y}' if item.follow_up_date else ''}" for item in items] or ["No action items."]
    lines += ["", "Closing prayer and commitments are recorded in the agenda and notes above."]
    return "\n".join(lines)
