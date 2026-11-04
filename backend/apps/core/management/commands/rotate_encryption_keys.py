from collections import defaultdict

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.core.encryption import encrypt_existing_rows, encrypted_fields, encryption_report, key_status


class Command(BaseCommand):
    help = "Re-encrypt every encrypted field with the active key (the first in FIELD_ENCRYPTION_KEYS). Use --check to report only."

    def add_arguments(self, parser):
        parser.add_argument("--check", action="store_true", help="Report key usage without changing data.")

    def handle(self, *args, check=False, **options):
        status = key_status()
        self.stdout.write(f"Active key: {status['active_key_id']}; configured keys: {', '.join(status['key_ids'])}")
        if status["development_key"]:
            self.stdout.write(self.style.WARNING("Using the development-only key. Do not store real member data with it."))
        if not check:
            by_model = defaultdict(list)
            for model, field in encrypted_fields():
                by_model[model].append(field.name)
            with transaction.atomic():
                for model, names in by_model.items():
                    count = encrypt_existing_rows(model, names)
                    self.stdout.write(f"Re-encrypted {count} {model._meta.label} row(s).")
        for row in encryption_report():
            self.stdout.write(f"{row['field']}: active key {row['active_key_rows']}, older keys {row['older_key_rows']}, plaintext {row['plaintext_rows']}")
