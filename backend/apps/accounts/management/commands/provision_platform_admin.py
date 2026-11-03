from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import User


class Command(BaseCommand):
    help = "Promote an existing email-verified Phronesis account to platform administrator."

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True, help="Exact email of the account to promote.")

    @transaction.atomic
    def handle(self, *args, **options):
        email = options["email"].strip().casefold()
        try:
            user = User.objects.select_for_update().get(email=email)
        except User.DoesNotExist:
            raise CommandError("No account with that verified email exists. Ask the person to sign in first.") from None

        if user.account_status in {User.AccountStatus.REJECTED, User.AccountStatus.DISABLED}:
            raise CommandError("Rejected or disabled accounts cannot be provisioned as administrators.")
        if not user.email_verified:
            raise CommandError("The account email must be verified before administrator provisioning.")

        user.role = User.Role.ADMINISTRATOR
        user.account_status = User.AccountStatus.APPROVED
        user.save(update_fields=["role", "account_status", "is_active", "is_staff"])
        self.stdout.write(self.style.SUCCESS(f"Provisioned {user.email} as a platform administrator."))
