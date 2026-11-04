from django.core.management import call_command
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Run every periodic job once: session reminders and mentorship request expiry. Schedule it every 15 minutes."

    def handle(self, *args, **options):
        for name in ("create_session_reminders", "expire_mentorship_requests"):
            self.stdout.write(f"== {name}")
            call_command(name, stdout=self.stdout)
