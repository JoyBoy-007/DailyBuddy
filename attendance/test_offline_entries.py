from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from .models import MealAttendance, MealFood, OfflineReceipt, WorkoutSession


class OfflineEntryTests(TestCase):
    url = "/offline/entries/"

    def setUp(self):
        self.user = get_user_model().objects.create_user(username="lifter")
        self.client.force_login(self.user)
        self.day = timezone.localdate()
        self.food = dict(action="food", meal="LUNCH", name="Rice", serving="1 cup",
                         calories="205.4", protein_g="4.3", carbs_g="44.6", fat_g="0.5", mark_eaten="yes")
        self.lift = dict(action="create_session", title="Push", kind="STRENGTH",
                         name="Press", weight_kg=["20", "25.5"], reps=["10", "8"])

    def send(self, data, entry_id=None):
        return self.client.post(self.url, dict(data, owner=self.user.pk, date=self.day, entry_id=entry_id or uuid4()))

    def test_food_repeat_and_second_food(self):
        key = uuid4()
        for _ in range(2):
            self.assertEqual(self.send(self.food, key).json()["saved"], str(key))
        self.assertEqual(self.send(dict(self.food, name="Dal")).status_code, 200)
        self.assertEqual(MealAttendance.objects.get().status, "EATEN")
        self.assertEqual(MealFood.objects.count(), 2)
        self.assertEqual(float(MealFood.objects.get(name="Rice").protein_g), 4.3)

    def test_existing_status_and_missing_target(self):
        row = MealAttendance.objects.create(user=self.user, date=self.day, meal="LUNCH", status="SKIPPED")
        self.assertEqual(self.send(self.food).status_code, 200)
        row.refresh_from_db()
        self.assertEqual(row.status, "SKIPPED")
        self.assertEqual(self.send(dict(self.food, attendance_id=row.pk + 1)).status_code, 409)

    def test_lift_retry_and_append(self):
        key = uuid4()
        for _ in range(2):
            self.assertEqual(self.send(self.lift, key).status_code, 200)
        activity = WorkoutSession.objects.get().activities.get()
        self.assertEqual(list(activity.sets.values_list("reps", flat=True)), [10, 8])
        self.assertEqual(float(activity.sets.last().weight_kg), 25.5)
        self.assertEqual(self.send(dict(action="add_set", activity_id=activity.pk, weight_kg=30, reps=5)).status_code, 200)
        self.assertEqual(activity.sets.count(), 3)
        activity.session.delete()
        self.assertEqual(self.send(self.lift, key).status_code, 200)
        self.assertFalse(WorkoutSession.objects.exists())

    def test_cardio_and_laps(self):
        run = dict(action="create_session", title="Track", kind="RUNNING", tracking="laps",
                   lap_count=3, distance_km="0.4", duration_minutes=2, duration_seconds=10)
        self.assertEqual(self.send(run).status_code, 200)
        activity = WorkoutSession.objects.get().activities.get()
        self.assertEqual(activity.laps.count(), 3)
        self.assertEqual(activity.laps.first().seconds, 130)
        self.assertEqual(float(activity.distance_km), 1.2)
        self.assertEqual(self.send(dict(run, action="add_lap", activity_id=activity.pk)).status_code, 200)
        self.assertEqual(activity.laps.count(), 6)
        self.assertEqual(self.send(dict(run, kind="WALKING", tracking="distance")).status_code, 200)
        self.assertEqual(float(WorkoutSession.objects.get(activities__kind="WALKING").activities.get().distance_km), .4)

    def test_invalid_rolls_back(self):
        self.assertEqual(self.send(dict(self.lift, reps=["0", "3"])).status_code, 400)
        self.assertEqual(self.send(dict(self.food, calories="-1")).status_code, 400)
        self.assertFalse(OfflineReceipt.objects.exists())
        self.assertFalse(WorkoutSession.objects.exists())
        self.assertFalse(MealAttendance.objects.exists())

    def test_account_and_csrf_protection(self):
        other = get_user_model().objects.create_user(username="second")
        target = WorkoutSession.objects.create(user=other, date=self.day)
        self.assertEqual(self.send(dict(self.lift, action="add_strength", session_id=target.pk)).status_code, 409)
        self.assertEqual(self.client.post(self.url, {"owner": other.pk}).status_code, 403)
        strict = Client(enforce_csrf_checks=True)
        strict.force_login(self.user)
        self.assertEqual(strict.post(self.url, self.lift).status_code, 403)
        self.client.logout()
        self.assertEqual(self.send(self.food).status_code, 401)
        self.assertFalse(OfflineReceipt.objects.exists())

    def test_catalog_is_public_reference_only(self):
        data = Client().get("/offline/foods/").json()
        self.assertTrue(any(row["name"] == "Cooked rice" for row in data))
        self.assertEqual(set(data[0]), {"name", "aliases", "serving_unit", "serving_grams", "calories",
                                        "protein_g", "carbs_g", "fat_g"})

    def test_offline_history_is_private_and_matches_progress(self):
        url = "/offline/history/"
        self.assertEqual(Client().get(url).status_code, 401)
        self.send(self.food)
        self.send(self.lift)
        other = get_user_model().objects.create_user(username="other")
        MealAttendance.objects.create(user=other, date=self.day, meal="DINNER", status="EATEN")
        response = self.client.get(url, {"owner": other.pk})
        self.assertIn("no-store", response["Cache-Control"])
        saved = response.json()
        self.assertEqual(saved["owner"], str(self.user.pk))
        self.assertEqual(len(saved["days"]), 90)
        self.assertEqual(saved["days"][-1], self.day.isoformat())
        self.assertEqual([chart["values"][-1] for chart in saved["charts"]], [1, 205.4, 1, 0])
        charts = self.client.get("/progress/?period=month").context["charts"]
        for chart, online in zip(saved["charts"], charts):
            self.assertEqual(chart["values"][-30:], [float(bar["value"]) for bar in online["bars"]])

    def test_can_reattach_missing_food_without_duplicating(self):
        entry = uuid4()
        conflict = self.send(dict(self.food, attendance_id=9999), entry)
        self.assertTrue(conflict.json()["missing"])
        for _ in range(2):
            self.assertEqual(self.send(self.food, entry).status_code, 200)
        self.assertEqual(MealFood.objects.count(), 1)
