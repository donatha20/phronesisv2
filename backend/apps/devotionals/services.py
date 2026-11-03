from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.utils import timezone


def application_local_date(value=None):
    value = value or timezone.now()
    return timezone.localdate(value, timezone=ZoneInfo(settings.TIME_ZONE))


def reading_statistics(completion_timestamps, today=None):
    """Return current and longest streaks over distinct application-local completion dates."""
    dates = {application_local_date(timestamp) for timestamp in completion_timestamps}
    today = today or application_local_date(timezone.now())

    longest = 0
    run = 0
    previous = None
    for day in sorted(dates):
        run = run + 1 if previous is not None and day == previous + timedelta(days=1) else 1
        longest = max(longest, run)
        previous = day

    anchor = today if today in dates else today - timedelta(days=1)
    current = 0
    if anchor in dates:
        day = anchor
        while day in dates:
            current += 1
            day -= timedelta(days=1)

    return {
        "totalCompletions": len(completion_timestamps),
        "currentStreakDays": current,
        "longestStreakDays": longest,
        "lastCompletedDate": max(dates).isoformat() if dates else None,
    }
