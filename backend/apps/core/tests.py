from unittest.mock import patch

from django.db import OperationalError
from django.test import SimpleTestCase
from rest_framework.test import APIClient

from .views import database_is_ready


class HealthEndpointTests(SimpleTestCase):
    def test_health_reports_only_availability(self):
        response = APIClient().get("/api/v1/health/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})


class ReadinessEndpointTests(SimpleTestCase):
    @patch("apps.core.views.connection")
    def test_database_readiness_uses_read_only_select_one(self, connection_mock):
        cursor = connection_mock.cursor.return_value.__enter__.return_value
        cursor.fetchone.return_value = (1,)

        self.assertTrue(database_is_ready())

        cursor.execute.assert_called_once_with("SELECT 1")

    @patch("apps.core.views.database_is_ready", return_value=True)
    def test_readiness_reports_database_availability_without_caching(self, ready_check):

        response = APIClient().get("/api/v1/ready/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        self.assertEqual(response["Cache-Control"], "private, no-store")
        ready_check.assert_called_once_with()

    @patch("apps.core.views.database_is_ready", side_effect=OperationalError("private database detail"))
    def test_readiness_hides_database_errors(self, _ready_check):
        response = APIClient().get("/api/v1/ready/")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable"})
        self.assertNotIn("private database detail", response.content.decode())
        self.assertEqual(response["Cache-Control"], "private, no-store")


import base64
import os
import subprocess
import sys
from io import StringIO

from django.core.management import call_command
from django.db import connection
from django.test import TestCase, override_settings

from apps.accounts.models import User
from apps.prayers.models import PrayerRequest

from . import encryption

OLD_KEY = "test1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE="
NEW_KEY = "k2:" + base64.b64encode(bytes([2]) * 32).decode()


def raw_column(table, column, pk):
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT {column} FROM {table} WHERE id = %s", [pk.hex])
        return cursor.fetchone()[0]


class FieldEncryptionTests(TestCase):
    def setUp(self):
        encryption.reset_keyring()
        self.addCleanup(encryption.reset_keyring)
        self.owner = User.objects.create_user(email="owner@example.org", google_sub="sub-owner", display_name="Owner", role="mentee", account_status="approved")

    def test_round_trip_is_randomised_and_bound_to_its_field(self):
        first = encryption.encrypt("Pray for wisdom", context="prayers.PrayerRequest.body")
        second = encryption.encrypt("Pray for wisdom", context="prayers.PrayerRequest.body")
        self.assertNotEqual(first, second)
        self.assertTrue(first.startswith("enc:v1:test1:"))
        self.assertEqual(encryption.decrypt(first, context="prayers.PrayerRequest.body"), "Pray for wisdom")
        with self.assertRaises(encryption.DecryptionError):
            encryption.decrypt(first, context="prayers.PrayerRequest.title")
        tampered = first[:-4] + ("AAAA" if not first.endswith("AAAA") else "BBBB")
        with self.assertRaises(encryption.DecryptionError):
            encryption.decrypt(tampered, context="prayers.PrayerRequest.body")

    def test_prayer_text_is_ciphertext_at_rest_and_plaintext_through_the_api(self):
        prayer = PrayerRequest.objects.create(owner=self.owner, title="Career direction", body="Pray for clarity after graduation.")
        stored = raw_column("prayers_prayerrequest", "body", prayer.pk)
        self.assertTrue(stored.startswith("enc:v1:"))
        self.assertNotIn("clarity", stored)
        self.assertTrue(raw_column("prayers_prayerrequest", "title", prayer.pk).startswith("enc:v1:"))
        client = APIClient()
        client.force_login(self.owner)
        self.assertEqual(client.get(f"/api/v1/prayers/{prayer.pk}/").json()["body"], "Pray for clarity after graduation.")

    def test_legacy_plaintext_rows_are_readable_and_encrypted_in_place(self):
        prayer = PrayerRequest.objects.create(owner=self.owner, title="T", body="placeholder")
        with connection.cursor() as cursor:
            cursor.execute("UPDATE prayers_prayerrequest SET body = %s WHERE id = %s", ["Old plaintext", prayer.pk.hex])
        self.assertEqual(PrayerRequest.objects.get(pk=prayer.pk).body, "Old plaintext")
        self.assertEqual(next(row for row in encryption.encryption_report() if row["field"] == "prayers.PrayerRequest.body")["plaintext_rows"], 1)
        encryption.encrypt_existing_rows(PrayerRequest, ["body"])
        self.assertTrue(raw_column("prayers_prayerrequest", "body", prayer.pk).startswith("enc:v1:test1:"))
        self.assertEqual(PrayerRequest.objects.get(pk=prayer.pk).body, "Old plaintext")

    def test_rotation_moves_every_row_to_the_new_key(self):
        prayer = PrayerRequest.objects.create(owner=self.owner, title="Family", body="Unity at home.")
        with override_settings(FIELD_ENCRYPTION_KEYS=f"{NEW_KEY},{OLD_KEY}"):
            encryption.reset_keyring()
            self.assertEqual(PrayerRequest.objects.get(pk=prayer.pk).body, "Unity at home.")
            out = StringIO()
            call_command("rotate_encryption_keys", stdout=out)
            self.assertIn("Active key: k2", out.getvalue())
            self.assertTrue(raw_column("prayers_prayerrequest", "body", prayer.pk).startswith("enc:v1:k2:"))
            body = next(row for row in encryption.encryption_report() if row["field"] == "prayers.PrayerRequest.body")
            self.assertEqual((body["active_key_rows"], body["older_key_rows"], body["plaintext_rows"]), (1, 0, 0))
        with override_settings(FIELD_ENCRYPTION_KEYS=NEW_KEY):
            encryption.reset_keyring()
            self.assertEqual(PrayerRequest.objects.get(pk=prayer.pk).body, "Unity at home.")
        with override_settings(FIELD_ENCRYPTION_KEYS=OLD_KEY):
            encryption.reset_keyring()
            with self.assertRaises(encryption.DecryptionError):
                PrayerRequest.objects.get(pk=prayer.pk)

    def test_invalid_key_configuration_is_rejected(self):
        from django.core.exceptions import ImproperlyConfigured

        for value in ["", "k1", "k1:not-base64!", "k1:" + base64.b64encode(b"short").decode(), f"{OLD_KEY},{OLD_KEY}"]:
            with self.subTest(value=value), override_settings(FIELD_ENCRYPTION_KEYS=value):
                encryption.reset_keyring()
                with self.assertRaises(ImproperlyConfigured):
                    encryption.encrypt("x", context="c")

    def test_administrator_status_reports_coverage_without_key_material(self):
        PrayerRequest.objects.create(owner=self.owner, title="T", body="B")
        admin = User.objects.create_user(email="admin@example.org", google_sub="sub-admin", display_name="Admin", role="administrator", account_status="approved")
        client = APIClient()
        client.force_login(self.owner)
        self.assertEqual(client.get("/api/v1/admin/security/encryption/").status_code, 403)
        client.force_login(admin)
        response = client.get("/api/v1/admin/security/encryption/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual((data["active_key_id"], data["algorithm"], data["development_key"]), ("test1", "AES-256-GCM", False))
        self.assertIn("prayers.PrayerRequest.body", [row["field"] for row in data["fields"]])
        self.assertNotIn("AQEBAQ", response.content.decode())
        self.assertEqual(response["Cache-Control"], "no-store, private")


class EncryptionSettingsTests(SimpleTestCase):
    def run_settings(self, **overrides):
        backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        env = os.environ.copy()
        # Empty values stop settings from filling these in from a developer's local .env.
        env.update({"DJANGO_DEBUG": "", "DJANGO_SECRET_KEY": "test-only-settings-validation-key-that-is-long-enough", "GOOGLE_DEV_ALLOWED_EMAILS": "", "FIELD_ENCRYPTION_KEYS": ""})
        env.update(overrides)
        return subprocess.run([sys.executable, "-c", "import config.settings"], cwd=backend_dir, env=env, capture_output=True, text=True, timeout=15, check=False)

    def test_production_requires_a_real_encryption_key(self):
        missing = self.run_settings()
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn("FIELD_ENCRYPTION_KEYS must be set when DJANGO_DEBUG is false", missing.stderr)
        development = self.run_settings(FIELD_ENCRYPTION_KEYS="dev:cGhyb25lc2lzLWRldmVsb3BtZW50LW9ubHkta2V5ISE=")
        self.assertNotEqual(development.returncode, 0)
        self.assertIn("must not include the development-only key", development.stderr)


class RateLimitTests(TestCase):
    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.addCleanup(cache.clear)
        self.client = APIClient(enforce_csrf_checks=False)

    def login(self, email):
        return self.client.post("/api/v1/auth/login/", {"email": email, "password": "wrong password"}, format="json")

    @override_settings(RATE_LIMIT_ENABLED=True)
    def test_repeated_logins_for_one_email_are_slowed_down(self):
        statuses = [self.login("target@example.org").status_code for _ in range(6)]
        self.assertNotIn(429, statuses[:5])
        self.assertEqual(statuses[5], 429)
        blocked = self.login("target@example.org")
        self.assertEqual(blocked["Retry-After"], "900")
        self.assertIn("Too many attempts", blocked.json()["detail"])

    @override_settings(RATE_LIMIT_ENABLED=True)
    def test_one_address_trying_many_emails_is_slowed_down(self):
        statuses = [self.login(f"person{index}@example.org").status_code for index in range(11)]
        self.assertNotIn(429, statuses[:10])
        self.assertEqual(statuses[10], 429)

    @override_settings(RATE_LIMIT_ENABLED=True)
    def test_password_reset_requests_are_limited_per_email(self):
        codes = [self.client.post("/api/v1/auth/password/reset/", {"email": "someone@example.org"}, format="json").status_code for _ in range(4)]
        self.assertEqual(codes[3], 429)

    @override_settings(RATE_LIMIT_ENABLED=False)
    def test_limits_can_be_switched_off(self):
        self.assertNotIn(429, [self.login("target@example.org").status_code for _ in range(8)])

    def test_scheduled_jobs_command_runs_every_job(self):
        out = StringIO()
        call_command("run_scheduled_jobs", stdout=out)
        self.assertIn("== create_session_reminders", out.getvalue())
        self.assertIn("Expired 0 mentorship request(s).", out.getvalue())
