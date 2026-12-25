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
const ui = {
  THEME: "{% static 'attendance/theme.js' %}",
  BASE: "{% static 'attendance/dashboard.css' %}",
  PALETTE: "{% static 'attendance/theme.css' %}",
  OVERVIEW: "{% static 'attendance/overview.css' %}",
  CALENDAR: "{% static 'attendance/google_calendar.css' %}",
  CALENDAR_JS: "{% static 'attendance/google_calendar.js' %}",
  FOOD: "{% static 'attendance/meals.css' %}",
  WORKOUT: "{% static 'attendance/builder.css' %}",
  FONT: "{% static 'attendance/font.css' %}",
  DIARY: "{% static 'attendance/diary.css' %}",
  PERSONAL: "{% static 'attendance/personal.css' %}",
  TRAILS: "{% static 'attendance/trails.svg' %}",
  BRAND: "{% static 'attendance/together.svg' %}",
  SWIPE: "{% static 'attendance/section_swipe.js' %}",
  SHELL: "{% static 'attendance/offline_ui.js' %}",
  QUEUE: queue, MEALS: meals, STYLES: styles, LOG: log,
};
// Render public fragments without the request, user or any personal records.
const fragments = {
  WORKOUT_INTRO: "{% filter escapejs %}{% include 'attendance/workout_intro.html' with offline=True only %}{% endfilter %}",
  ART_MEALS: "{% filter escapejs %}{% include 'attendance/chart_art.html' with unit='meals' only %}{% endfilter %}",
  ART_KCAL: "{% filter escapejs %}{% include 'attendance/chart_art.html' with unit='kcal' only %}{% endfilter %}",
  ART_SESSIONS: "{% filter escapejs %}{% include 'attendance/chart_art.html' with unit='sessions' only %}{% endfilter %}",
  ART_KM: "{% filter escapejs %}{% include 'attendance/chart_art.html' with unit='km' only %}{% endfilter %}",
  NAV: "{% filter escapejs %}{% include 'attendance/navigation.html' with offline=True only %}{% endfilter %}",
  SWITCH: "{% filter escapejs %}{% include 'attendance/theme_switch.html' only %}{% endfilter %}",
  WEEK: "{% filter escapejs %}{% include 'attendance/calendar_nav.html' only %}{% endfilter %}",
  BREAKFAST: "{% filter escapejs %}{% include 'attendance/meal_icon.html' with slot='BREAKFAST' only %}{% endfilter %}",
  LUNCH: "{% filter escapejs %}{% include 'attendance/meal_icon.html' with slot='LUNCH' only %}{% endfilter %}",
  SNACKS: "{% filter escapejs %}{% include 'attendance/meal_icon.html' with slot='SNACKS' only %}{% endfilter %}",
  DINNER: "{% filter escapejs %}{% include 'attendance/meal_icon.html' with slot='DINNER' only %}{% endfilter %}",
};
const assets = [offline, icon, ...Object.values(ui)];
const prefix = "dailybuddy-offline-";
const version = prefix + "4-" + assets.join(":");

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
      const parts = { ...ui, ...fragments };
      const html = (await page.text()).replace(/__([A-Z_]+)__/g, (match, name) => parts[name] || match);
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
