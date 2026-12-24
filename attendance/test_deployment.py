from unittest.mock import patch

from django.db import OperationalError
from django.test import TestCase, override_settings

from .models import MealAttendance


class DeploymentTests(TestCase):
    def test_dashboard_is_not_cached(self):
        for url in ("/", "/?date=2026-11-10"):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertIn("no-store", response["Cache-Control"])
            self.assertIn("private", response["Cache-Control"])

    def test_health(self):
        self.assertEqual(self.client.get("/health/").status_code, 200)
        with patch("mess_tracker.urls.connection.cursor", side_effect=OperationalError("private error")):
            response = self.client.get("/health/")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(b"private error", response.content)

    @override_settings(MENU_UPLOADS_ENABLED=False)
    def test_no_ephemeral_uploads(self):
        self.assertNotContains(self.client.get("/menu/"), 'name="photo"')
        response = self.client.post("/menu/", {"action": "analyze", "scope": "private"}, follow=True)
        self.assertContains(response, "Menu photo storage is unavailable")
        self.assertContains(response, "Save weekly menu")

    def test_guest_cannot_claim_unowned_history(self):
        record = MealAttendance.objects.create(date="2024-01-01", meal="DINNER", status="EATEN")
        self.client.get("/")
        record.refresh_from_db()
        self.assertIsNone(record.session_key)
