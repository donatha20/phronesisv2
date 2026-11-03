from django.conf import settings
from django.core.management.base import BaseCommand

from apps.notifications.services import deliver_session_reminders


class Command(BaseCommand):
    help = "Create idempotent in-app reminders for sessions within the configured reminder window."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Report eligible sessions without creating notifications.")

    def handle(self, *args, **options):
        session_count, notification_count = deliver_session_reminders(dry_run=options["dry_run"])
        if options["dry_run"]:
            self.stdout.write(
                f"Dry run: {session_count} session(s) in the next {settings.SESSION_REMINDER_WINDOW_HOURS} hour(s); "
                f"up to {notification_count} recipient reminder(s)."
            )
            return
        self.stdout.write(
            self.style.SUCCESS(
                f"Checked {session_count} session(s); created {notification_count} in-app reminder(s)."
            )
        )
