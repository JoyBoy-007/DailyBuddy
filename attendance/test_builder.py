from django.test import TestCase
from django.urls import reverse

from .models import WorkoutSession


class WorkoutBuilderTests(TestCase):
    url = reverse("attendance:workouts")
    data = {"action": "create_session", "date": "2026-12-20", "title": "Morning"}

    def test_builder_uses_calendar_date(self):
        day = "2031-05-12"
        response = self.client.get(self.url, {"date": day})
        self.assertContains(response, f'<input type="hidden" name="date" value="{day}">')
        self.assertNotContains(response, 'id="id_date"')
        self.client.post(self.url, {**self.data, "date": day})
        self.assertEqual(WorkoutSession.objects.get().date.isoformat(), day)

    def test_strength_and_next_set(self):
        response = self.client.post(self.url, {**self.data, "kind": "STRENGTH",
                                               "name": "Squat", "weight_kg": "45", "reps": "8"})
        workout = WorkoutSession.objects.get()
        self.assertIn(f"#session-{workout.pk}", response.url)
        lift = workout.activities.get()
        self.assertEqual(lift.sets.get().reps, 8)
        self.client.post(self.url, {"action": "add_set", "activity_id": lift.pk,
                                    "date": self.data["date"], "weight_kg": "50", "reps": "6"})
        self.assertEqual(lift.sets.get(set_number=2).weight_kg, 50)

    def test_cardio_and_empty(self):
        for kind in ("WALKING", "RUNNING"):
            self.client.post(self.url, {**self.data, "kind": kind, "distance_km": 3,
                                        "duration_minutes": 24})
            workout = WorkoutSession.objects.get(activities__kind=kind)
            self.assertEqual(workout.activities.get().distance_km, 3)
        self.client.post(self.url, self.data)
        self.assertEqual(WorkoutSession.objects.filter(activities=None).count(), 1)

    def test_invalid_first_activity(self):
        response = self.client.post(self.url, {**self.data, "kind": "RUNNING", "distance_km": -5})
        self.assertTrue(response.context["cardio_form"].errors)
        self.assertFalse(WorkoutSession.objects.exists())

    def test_repeated_sets(self):
        self.client.post(self.url, {**self.data, "kind": "STRENGTH", "name": "Squat",
                                    "set_count": 3, "weight_kg": 40, "reps": 8})
        lift = WorkoutSession.objects.get().activities.get()
        self.assertEqual(lift.total_reps, 24)
        self.assertEqual(lift.sets.get(set_number=3).weight_kg, 40)

    def test_laps_and_leaderboard(self):
        from datetime import date
        from decimal import Decimal
        from django.contrib.auth import get_user_model
        from .friends import standings

        user = get_user_model().objects.create_user(username="runner")
        self.client.force_login(user)
        self.client.post(self.url, {**self.data, "kind": "RUNNING", "lap_count": 4,
                                    "distance_km": "0.40", "duration_minutes": 1, "duration_seconds": 45})
        run = WorkoutSession.objects.get().activities.get()
        self.assertEqual(run.elapsed, "7:00")
        self.assertEqual(run.distance_km, Decimal("1.60"))
        data = {"action": "add_lap", "activity_id": run.pk, "distance_km": "0.20",
                "duration_seconds": 53, "date": self.data["date"]}
        self.client.post(self.url, data)
        run.refresh_from_db()
        self.assertEqual(run.elapsed, "7:53")
        self.assertEqual(run.laps.count(), 5)
        day = date.fromisoformat(self.data["date"])
        self.assertEqual(standings({user.pk: user.username}, day, day)[0]["km"], Decimal("1.80"))
        self.assertContains(self.client.get(self.url, {"date": day}), "Lap 5")
        self.client.logout()
        self.assertEqual(self.client.post(self.url, data).status_code, 404)

    def test_old_totals_preserved(self):
        self.client.post(self.url, self.data)
        walk = WorkoutSession.objects.get().activities.create(
            kind="WALKING", name="Walk", distance_km=2, duration_minutes=25)
        self.client.post(self.url, {"action": "add_lap", "activity_id": walk.pk,
                                    "distance_km": 1, "duration_minutes": 10})
        walk.refresh_from_db()
        self.assertTrue(walk.laps.first().prior_total)
        self.assertEqual(walk.elapsed, "35:00")
        self.assertEqual(walk.distance_km, 3)

    def test_invalid_counts_and_time(self):
        for changes in ({"lap_count": 0}, {"duration_seconds": 60}, {"duration_minutes": 0}):
            self.client.post(self.url, {**self.data, "kind": "RUNNING",
                                        "distance_km": 1, "duration_minutes": 5, **changes})
        self.assertFalse(WorkoutSession.objects.exists())

    def test_distance_ignores_lap_multiplier(self):
        self.client.post(self.url, {**self.data, "kind": "RUNNING", "tracking": "distance",
                                    "lap_count": 4, "distance_km": 5, "duration_minutes": 23,
                                    "duration_seconds": 12})
        run = WorkoutSession.objects.get().activities.get()
        self.assertEqual(run.distance_km, 5)
        self.assertEqual(run.elapsed, "23:12")
        page = self.client.get(self.url, {"date": self.data["date"]})
        self.assertContains(page, "23:12 min:sec · Distance")
        self.assertNotContains(page, "Lap 1</span>")

    def test_add_lap_run_to_session(self):
        self.client.post(self.url, self.data)
        session = WorkoutSession.objects.get()
        self.client.post(self.url, {"action": "add_cardio", "session_id": session.pk,
                                    "kind": "RUNNING", "tracking": "laps", "lap_count": 3,
                                    "distance_km": "0.50", "duration_minutes": 2})
        run = session.activities.get()
        self.assertEqual(run.elapsed, "6:00")
        self.assertEqual(run.laps.count(), 3)
        self.assertEqual(run.distance_km, 1.5)

    def test_different_sets_and_append(self):
        self.client.post(self.url, {**self.data, "kind": "STRENGTH", "name": "Bench press",
                                    "weight_kg": ["40", "52.5", "60"], "reps": [12, 8, 5]})
        lift = WorkoutSession.objects.get().activities.get()
        self.assertEqual(lift.total_reps, 25)
        self.client.post(self.url, {"action": "add_set", "activity_id": lift.pk,
                                    "weight_kg": [50, 35], "reps": [7, 12]})
        self.assertEqual(list(lift.sets.values_list("set_number", "weight_kg", "reps")),
                         [(1, 40, 12), (2, 52.5, 8), (3, 60, 5), (4, 50, 7), (5, 35, 12)])
        page = self.client.get(self.url, {"date": self.data["date"]})
        self.assertContains(page, "5 sets · 44 reps")
        self.assertContains(page, 'data-offset="5"')

    def test_invalid_middle_set_does_not_save(self):
        page = self.client.post(self.url, {**self.data, "kind": "STRENGTH", "name": "Squat",
                                          "weight_kg": [40, 50, 60], "reps": [8, 0, 4]})
        self.assertFalse(WorkoutSession.objects.exists())
        self.assertContains(page, "Check set 2")
        self.assertContains(page, 'name="weight_kg"', count=3)
