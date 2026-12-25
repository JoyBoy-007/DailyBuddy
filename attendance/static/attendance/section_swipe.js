(() => {
  const section = document.querySelector("[data-swipe-section]");
  if (!section) return;

  const tabs = Array.from(section.querySelectorAll(".site-nav a[href]"));

  let start = null;

  section.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1 || event.target.closest(
      "a, button, input, select, textarea, label, [contenteditable='true'], .gcal-widget, .date-picker"
    )) {
      start = null;
      return;
    }
    start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });

  section.addEventListener("touchend", (event) => {
    if (!start || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.25) return;

    const active = tabs.findIndex(tab => tab.getAttribute("aria-current") === "page");
    if (active < 0) return;
    const destination = tabs[active + (dx < 0 ? 1 : -1)];
    if (!destination) return;

    // Reuse the tab animation and carry the date across the leaderboard.
    const original = destination.href;
    const url = new URL(original);
    const day = section.dataset.swipeDate || new URL(window.location.href).searchParams.get("date");
    if (day) url.searchParams.set("date", day);
    destination.href = url.href;
    destination.click();
    destination.href = original;
  }, { passive: true });

  section.addEventListener("touchcancel", () => { start = null; }, { passive: true });
})();
