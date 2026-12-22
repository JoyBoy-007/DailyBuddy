from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase

from .models import MessGroup, WeeklyMenu, MealAttendance, MealFood


class MenuPrivacyTests(TestCase):
    week = "2030-01-07"

    def setUp(self):
        self.owner, self.member, self.other = Client(), Client(), Client()
        for i, client in enumerate((self.owner, self.member, self.other)):
            client.force_login(get_user_model().objects.create_user(username=f"student{i}"))

    def post(self, client, action, **data):
        return client.post("/menu/", {"week_start": self.week, "action": action, **data})

    def save(self, client, name, scope="private"):
        return self.post(client, "save", scope=scope, **{"entry-0-LUNCH": name})

    def group(self):
        self.post(self.owner, "create_group", name="Hostel A")
        group = MessGroup.objects.get()
        self.post(self.member, "join_group", code=group.code.lower())
        return group

    def test_private_users_and_guests(self):
        guest = Client()
        for client, dish in [(self.other, "PrivateDish"), (guest, "GuestDish")]:
            self.save(client, dish)
            self.assertContains(client.get("/", {"date": self.week}), dish)
            self.assertNotContains(self.owner.get("/menu/", {"week": self.week}), dish)
            self.assertNotContains(Client().get("/", {"date": self.week}), dish)
        self.assertEqual(self.post(guest, "create_group", name="Test").status_code, 403)

    def test_member_access_and_leaving(self):
        self.save(self.member, "PrivateDish")
        group = self.group()
        self.save(self.owner, "Rice", group.pk)
        page = self.member.get("/menu/", {"week": self.week})
        self.assertContains(page, "Rice")
        for text in ("PrivateDish", "Save weekly menu", group.code):
            self.assertNotContains(page, text)
        self.assertEqual(self.save(self.member, "Tamper", group.pk).status_code, 403)
        self.assertEqual(self.post(self.member, "analyze", scope=group.pk).status_code, 403)
        self.assertEqual(self.save(self.other, "Tamper", group.pk).status_code, 403)
        self.assertEqual(self.save(self.owner, "OldForm").status_code, 403)
        self.assertContains(self.member.get("/", {"date": self.week}), "Rice")
        self.assertNotContains(self.other.get("/", {"date": self.week}), "Rice")
        data = dict(date=self.week, meal="LUNCH", status="EATEN", source="menu",
                    menu_snapshot="Rice", dish="0", amount_0="1")
        self.other.post("/attendance/update/", data)
        self.assertFalse(MealAttendance.objects.exists())
        self.member.post("/attendance/update/", data)
        food = MealFood.objects.get()
        self.assertEqual(food.name, "Rice")
        self.assertContains(self.member.get(f"/attendance/{food.attendance_id}/foods/"), "planned-food-chip")
        self.assertEqual(self.owner.get(f"/attendance/{food.attendance_id}/foods/").status_code, 404)
        self.post(self.member, "leave_group", group_id=group.pk)
        self.assertContains(self.member.get("/", {"date": self.week}), "PrivateDish")
        self.assertNotContains(self.member.get("/", {"date": self.week}), "Rice")
        self.assertTrue(MealFood.objects.exists())

    def test_code_rotation_and_close(self):
        group = self.group()
        self.post(self.owner, "rotate_code", group_id=group.pk)
        self.post(self.other, "join_group", code=group.code)
        self.assertEqual(group.members.count(), 2)
        self.assertEqual(self.post(self.member, "close_group", group_id=group.pk).status_code, 403)
        self.post(self.owner, "close_group", group_id=group.pk)
        self.assertFalse(group.members.exists())
        self.assertFalse(MessGroup.objects.filter(active=True).exists())

    def test_photo_access(self):
        with TemporaryDirectory() as root, self.settings(MEDIA_ROOT=root):
            group = self.group()
            menu = WeeklyMenu.objects.create(group=group, week_start=self.week,
                photo=SimpleUploadedFile("menu.jpg", b"test"))
            url = f"/menu/{menu.pk}/photo/"
            self.assertEqual(self.other.get(url).status_code, 404)
            self.assertEqual(self.other.get(menu.photo.url).status_code, 404)
            response = self.member.get(url)
            self.assertEqual(b"".join(response.streaming_content), b"test")
            self.post(self.member, "leave_group", group_id=group.pk)
            self.assertEqual(self.member.get(url).status_code, 404)
