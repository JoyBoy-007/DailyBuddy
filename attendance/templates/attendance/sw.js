{% load static %}
// Cache only public assets. Private entries stay in the account-scoped queue.
const icon = "{% static 'attendance/together-192.png' %}";
const offline = "{% static 'attendance/offline.html' %}";
const queue = "{% static 'attendance/meal_queue.js' %}";
const meals = "{% static 'attendance/offline_meals.js' %}";
const styles = "{% static 'attendance/sync.css' %}";
const log = "{% static 'attendance/offline_log.js' %}";
const catalog = "/offline/foods/";
importScripts(queue);
const assets = [offline, icon, queue, meals, styles, log];
const prefix = "dailybuddy-offline-";
const version = prefix + "3.1-" + assets.join(":");

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll(assets);
    try { await cache.add(catalog); } catch { /* Manual macros still work. */ }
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
  if (url.pathname === catalog) {
    event.respondWith(caches.match(catalog, { cacheName: version }).then(hit => hit || fetch(request)));
  } else if (assets.includes(url.pathname) && url.pathname !== offline) {
    event.respondWith(caches.match(url.pathname, { cacheName: version }).then(hit => hit || fetch(request)));
  } else if (request.mode === "navigate" && !url.pathname.startsWith("/admin/")) {
    // Never cache authenticated responses or replay submissions. A new release
    // takes effect on navigation without reloading a partially filled form.
    event.respondWith(fetch(request).catch(async () => {
      const page = await caches.match(offline, { cacheName: version });
      if (!page) return Response.error();
      const html = (await page.text()).replace("__DAILYBUDDY_ICON__", icon)
        .replace("__QUEUE__", queue).replace("__MEALS__", meals).replace("__STYLES__", styles).replace("__LOG__", log);
      return new Response(html, { headers: {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
      } });
    }));
  }
});

self.addEventListener("sync", event => {
  if (event.tag !== "dailybuddy-meals") return;
  event.waitUntil((async () => {
    try {
      await MealQueue.flush();
    } finally {
      const pages = await self.clients.matchAll({ type: "window" });
      pages.forEach(page => page.postMessage("meal-sync"));
    }
  })());
});
