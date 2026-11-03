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
