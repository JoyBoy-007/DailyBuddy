from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from .models import MealAttendance


class MealSyncTests(TestCase):
    url = "/attendance/sync/"

    def setUp(self):
        self.user = get_user_model().objects.create_user(username="one")
        self.client.force_login(self.user)
        self.entry = dict(owner=str(self.user.pk), date=timezone.localdate().isoformat(),
                          meal="LUNCH", status="EATEN", base="")

    def test_repeat_is_idempotent(self):
        saved = self.client.post(self.url, self.entry).json()
        self.assertEqual(self.client.post(self.url, self.entry).json(), saved)
        self.assertEqual(MealAttendance.objects.count(), 1)

    def test_conflict_and_explicit_resolution(self):
        saved = self.client.post(self.url, self.entry).json()
        self.entry["status"] = "SKIPPED"
        conflict = self.client.post(self.url, self.entry)
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(conflict.json()["base"], saved["base"])
        self.entry["base"] = saved["base"]
        self.assertEqual(self.client.post(self.url, self.entry).status_code, 200)
        self.assertEqual(MealAttendance.objects.get().status, "SKIPPED")
        MealAttendance.objects.all().delete()
        self.assertEqual(self.client.post(self.url, self.entry).status_code, 409)
        self.assertFalse(MealAttendance.objects.exists())

    def test_menu_foods_are_protected(self):
        saved = self.client.post(self.url, self.entry).json()
        row = MealAttendance.objects.get()
        row.foods.create(name="Dal", menu_servings=1)
        result = self.client.post(self.url, dict(self.entry, base=saved["base"], status="SKIPPED"))
        self.assertTrue(result.json()["imports"])
        self.assertEqual(row.foods.count(), 1)
        row.refresh_from_db()
        self.assertEqual(row.status, "EATEN")

    def test_auth_csrf_and_account_switch(self):
        client = Client(enforce_csrf_checks=True)
        self.assertEqual(client.get(self.url).status_code, 401)
        client.force_login(get_user_model().objects.create_user(username="two"))
        info = client.get(self.url).json()
        self.assertEqual(client.post(self.url, self.entry).status_code, 403)
        self.assertEqual(client.post(self.url, self.entry, HTTP_X_CSRFTOKEN=info["csrf"]).status_code, 403)
        self.assertFalse(MealAttendance.objects.exists())

    def test_dashboard_receipt(self):
        response = self.client.post(self.url, dict(self.entry, notify="1"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(self.client.get("/"), "saved-LUNCH")

    def test_invalid_entries(self):
        for field, value in [("meal", "OTHER"), ("status", "UNMARKED"), ("date", "bad")]:
            response = self.client.post(self.url, {**self.entry, field: value})
            self.assertEqual(response.status_code, 400)
        self.assertFalse(MealAttendance.objects.exists())
