from datetime import date
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image

from .models import MealAttendance, MealFood, WorkoutSession, Profile


class PersonalTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="member")
        self.other = get_user_model().objects.create_user(username="other")
        self.client.force_login(self.user)
        self.day = date(2024, 2, 29)
        self.session = WorkoutSession.objects.create(user=self.user, date=self.day)
        self.url = f"/workouts/{self.session.pk}/edit/"

    def test_profile_art_is_per_user_and_survives_older_forms(self):
        self.assertContains(self.client.get("/profile/"), 'href="#art-mountains"', count=2)
        self.assertContains(self.client.get("/profile/"), "<span>Beach</span>")
        for cover in Profile.Cover.values:
            response = self.client.post("/profile/", {"period": "week", "cover": cover}, follow=True)
            self.assertContains(response, f'id="cover-art" href="#art-{cover}"')
        self.client.post("/profile/", {"period": "month"})
        self.assertEqual(Profile.objects.get(user=self.user).cover, Profile.Cover.ORBIT)
        self.client.force_login(self.other)
        self.assertContains(self.client.get("/profile/"), 'id="cover-art" href="#art-mountains"')

    def test_unknown_profile_art_does_not_replace_saved_choice(self):
        profile = Profile.objects.create(user=self.user, cover=Profile.Cover.COAST)
        response = self.client.post("/profile/", {"period": "week", "cover": "unknown"})
        self.assertIn("cover", response.context["form"].errors)
        profile.refresh_from_db()
        self.assertEqual(profile.cover, Profile.Cover.COAST)

    def test_avatar_private_and_removable(self):
        raw = BytesIO()
        Image.new("RGB", (500, 400)).save(raw, "PNG")
        upload = SimpleUploadedFile("pic.png", raw.getvalue(), content_type="image/png")
        response = self.client.post("/profile/", {"photo": upload, "display_name": "Alex", "period": "month"}, follow=True)
        self.assertContains(response, "Profile saved")
        self.assertEqual(Image.open(BytesIO(self.client.get("/profile/avatar/").content)).size, (256, 256))
        self.assertEqual(self.client.get("/progress/").context["length"], 30)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get("/profile/avatar/").status_code, 404)
        self.client.force_login(self.user)
        self.client.post("/profile/", {"remove": "on", "period": "week"})
        self.assertFalse(Profile.objects.get().avatar)

    def test_invalid_photo(self):
        self.assertNotContains(self.client.get("/profile/"), "This field is required")
        response = self.client.post("/profile/", {"photo": SimpleUploadedFile("bad.png", b"bad"), "period":"week"})
        self.assertContains(response, "Choose a valid")
        self.assertFalse(Profile.objects.exists())

    def test_progress_scope(self):
        for person in [self.user, self.other]:
            meal = MealAttendance.objects.create(user=person, date=self.day, meal="LUNCH", status="EATEN")
            MealFood.objects.create(attendance=meal, name="Rice", calories=100)
        self.session.activities.create(kind="RUNNING", name="Run", distance_km=3)
        self.session.activities.create(kind="STRENGTH", name="Lift")
        response = self.client.get("/progress/", {"end": self.day})
        self.assertEqual([c["total"] for c in response.context["charts"]], [1, 100, 1, 3])
        self.assertEqual(response.context["length"], 7)
        self.client.logout()
        self.assertEqual(self.client.get("/progress/").status_code, 302)

    def test_edit_and_ownership(self):
        lift = self.session.activities.create(name="Squat", kind="STRENGTH")
        row = lift.sets.create(weight_kg=10, reps=8, set_number=1)
        run = self.session.activities.create(name="Run", kind="RUNNING", distance_km=2)
        lap = run.laps.create(distance_km=2, seconds=600)
        self.assertContains(self.client.get(self.url), "Edit workout")
        data = {"date":self.day, "title":"Legs", f"lift-{lift.pk}-name":"Front squat",
                f"set-{row.pk}-weight_kg":"22.5", f"set-{row.pk}-reps":"0",
                f"lap-{lap.pk}-distance_km":"3", f"lap-{lap.pk}-seconds":"902"}
        self.assertEqual(self.client.post(self.url, data).status_code, 200)
        self.session.refresh_from_db()
        self.assertEqual(self.session.title, "Workout")
        data[f"set-{row.pk}-reps"] = "6"
        self.assertEqual(self.client.post(self.url, data).status_code, 302)
        row.refresh_from_db()
        run.refresh_from_db()
        self.assertEqual((row.weight_kg, row.reps, run.distance_km, run.elapsed), (22.5, 6, 3, "15:02"))
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(self.url, data).status_code, 404)

    def test_progress_calendar(self):
        self.session.activities.create(name="Walk", kind="WALKING")
        response = self.client.get("/progress/", {"date": self.day, "period": "month"})
        self.assertEqual(response.context["start"], date(2024, 1, 31))
        self.assertEqual(response.context["week_days"][3]["dots"], ["unmarked", "workout"])
        self.assertContains(response, 'href="?date=2024-03-01&amp;period=month"')
        self.assertContains(response, 'href="?date=2024-03-07&amp;period=month"')
        self.assertContains(response, "gcal-picker-dropdown")
        self.assertEqual(response.context["charts"][2]["bars"][-1]["day"], self.day)
