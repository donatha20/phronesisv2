from django.core.management.base import BaseCommand

from apps.mentorship.services import expire_stale_requests


class Command(BaseCommand):
    help = "Mark pending mentorship requests past their expiry as expired. Safe to run repeatedly."

    def handle(self, *args, **options):
        count = expire_stale_requests()
        self.stdout.write(f"Expired {count} mentorship request(s).")
