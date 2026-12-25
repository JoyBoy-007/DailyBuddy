import json

from django.contrib.staticfiles import finders
from django.test import SimpleTestCase
from PIL import Image


class InstallTests(SimpleTestCase):
    def test_manifest_and_icons(self):
        with open(finders.find("attendance/site.webmanifest"), encoding="utf-8") as file:
            manifest = json.load(file)
        self.assertEqual(manifest["display"], "standalone")
        for key in ("scope", "start_url", "id"):
            self.assertEqual(manifest[key], "/")
        self.assertEqual({icon["sizes"] for icon in manifest["icons"]}, {"192x192", "512x512"})
        for icon in manifest["icons"]:
            with Image.open(finders.find("attendance/" + icon["src"])) as image:
                self.assertEqual(image.size, tuple(map(int, icon["sizes"].split("x"))))

    def test_worker_is_public_and_revalidated(self):
        response = self.client.get("/sw.js")
        self.assertEqual(response.status_code, 200)
        self.assertIn("javascript", response["Content-Type"])
        self.assertIn("no-cache", response["Cache-Control"])
        self.assertContains(response, "/static/attendance/offline.html")
        self.assertContains(response, "/static/attendance/together-192.png")
        self.assertNotIn("sessionid", response.cookies)
