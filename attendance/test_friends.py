from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from .models import Friendship, WorkoutActivity, WorkoutSession


class FriendsTests(TestCase):
    url = "/friends/"

    def setUp(self):
        self.a, self.b, self.c = [
            get_user_model().objects.create_user(username=name)
            for name in ("alpha", "beta", "outsider")
        ]

    def test_consent_and_removal(self):
        self.assertEqual(self.client.get(self.url).status_code, 302)
        self.client.force_login(self.a)
        self.client.post(self.url, {"action": "invite", "username": self.b.username})
        link = Friendship.objects.get()
        accept = {"action": "accept", "link": link.pk}
        remove = {"action": "remove", "link": link.pk}
        self.client.post(self.url, accept)
        self.assertEqual(len(self.client.get(self.url).context["rows"]), 1)
        self.client.force_login(self.c)
        self.assertEqual(self.client.post(self.url, remove).status_code, 404)
        self.assertEqual(self.client.post(self.url, accept).status_code, 404)
        self.client.force_login(self.b)
        self.client.post(self.url, {"action": "invite", "username": self.a.username})
        self.assertEqual(Friendship.objects.count(), 1)
        self.assertContains(self.client.get(self.url), "Accept")
        self.client.post(self.url, accept)
        self.assertEqual(len(self.client.get(self.url).context["rows"]), 2)
        self.client.force_login(self.c)
        self.assertNotContains(self.client.get(self.url), "alpha")
        self.client.force_login(self.a)
        self.client.post(self.url, remove)
        self.assertNotContains(self.client.get(self.url), "beta")

    def test_weekly_totals(self):
        today = timezone.localdate()
        Friendship.objects.create(lower=self.a, higher=self.b, sent_by_lower=True, accepted=True)
        for offset in (-7, 0, 0, 1):
            session = WorkoutSession.objects.create(
                user=self.b, date=today + timedelta(days=offset), notes="secret notes"
            )
            for kind in ("RUNNING", "WALKING"):
                WorkoutActivity.objects.create(session=session, kind=kind, name="private run", distance_km=2)
        WorkoutSession.objects.create(user=self.a, date=today)
        self.client.force_login(self.a)
        response = self.client.get(self.url)
        self.assertNotContains(response, "secret notes")
        self.assertNotContains(response, "private run")
        winner, second = response.context["rows"]
        self.assertEqual((winner["name"], winner["days"], winner["sessions"], winner["km"]),
                         ("beta", 1, 2, 8))
        self.assertEqual((second["days"], second["rank"]), (0, 2))
