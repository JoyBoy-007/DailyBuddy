{% load static %}
// Only public, versioned artwork and the generic connection screen belong here.
const icon = "{% static 'attendance/together-192.png' %}";
const offline = "{% static 'attendance/offline.html' %}";
const prefix = "dailybuddy-offline-";
const version = prefix + "1:" + offline + ":" + icon;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll([offline, icon]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === icon) {
    event.respondWith(caches.match(icon, { cacheName: version }).then(hit => hit || fetch(request)));
  } else if (request.mode === "navigate" && !url.pathname.startsWith("/admin/")) {
    // Never cache authenticated responses or replay submissions. A new release
    // takes effect on navigation without reloading a partially filled form.
    event.respondWith(fetch(request).catch(async () => {
      const page = await caches.match(offline, { cacheName: version });
      if (!page) return Response.error();
      const html = (await page.text()).replace("__DAILYBUDDY_ICON__", icon);
      return new Response(html, { headers: {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
      } });
    }));
  }
});
