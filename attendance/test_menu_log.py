from unittest.mock import patch

from django.test import TestCase
from django.urls import reverse

from .local_nutrition import NutritionLookupError
from .models import MealFood, WeeklyMenu, WeeklyMenuEntry, MealAttendance


class MenuLogTests(TestCase):
    def setUp(self):
        menu = WeeklyMenu.objects.create(week_start="2030-01-07", session_key=self.client.session.session_key)
        WeeklyMenuEntry.objects.create(menu=menu, day_of_week=1, meal="LUNCH", dishes="Rice, Roti")
        self.data = dict(date="2030-01-08", meal="LUNCH", status="EATEN",
                         menu_snapshot="Rice, Roti", dish=["0", "1"], amount_0="1", amount_1="2")

    def submit(self, **values):
        return self.client.post(reverse("attendance:update"), {**self.data, **values})

    def test_confirmation_and_menu_validation(self):
        self.submit()
        self.submit(source="menu", menu_snapshot="Dal")
        self.submit(source="menu", amount_1="-1")
        self.assertFalse(MealAttendance.objects.exists())

    def test_import_repeat_edit_and_skip(self):
        self.submit(source="menu")
        self.submit(source="menu")
        self.assertEqual(MealFood.objects.count(), 2)
        self.assertEqual(str(MealFood.objects.get(name="Roti").calories), "237.60")
        self.submit(source="menu", dish=["1"])
        dashboard = self.client.get("/", {"date": self.data["date"]})
        self.assertEqual(dashboard.context["food_count"], 1)
        self.assertContains(dashboard, "Did you eat only from the menu?", count=4)
        MealFood.objects.create(attendance=MealAttendance.objects.get(), name="Apple")
        self.submit(status="SKIPPED")
        self.assertEqual(MealFood.objects.get().name, "Apple")

    def test_manual_choice(self):
        self.submit(source="menu")
        response = self.submit(source="manual")
        self.assertEqual(MealAttendance.objects.get().status, "EATEN")
        self.assertFalse(MealFood.objects.exists())
        self.assertRedirects(response, reverse("attendance:meal_foods", args=[MealAttendance.objects.get().pk]))

    @patch("attendance.menu_log.calculate_macros", side_effect=NutritionLookupError("offline"))
    def test_lookup_failure(self, lookup):
        response = self.submit(source="menu", dish=["0"])
        self.assertContains(self.client.get(response.url), "No nutrition estimate for Rice")
        self.assertEqual(MealFood.objects.get().calories, 0)
