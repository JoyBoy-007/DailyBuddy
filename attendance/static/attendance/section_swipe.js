(() => {
  const section = document.querySelector("[data-swipe-section]");
  if (!section || !("ontouchstart" in window)) return;

  const order = ["meals", "workouts", "menu"];
  const paths = { meals: "/", workouts: "/workouts/", menu: "/menu/" };
  let start = null;

  const selectedDate = () => {
    const current = new URL(window.location.href);
    return section.dataset.swipeDate || current.searchParams.get("date") || new Date().toISOString().slice(0, 10);
  };

  const mondayFor = (isoDate) => {
    const day = new Date(`${isoDate}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  };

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

    const currentSection = section.dataset.swipeSection;
    const currentIndex = order.indexOf(currentSection);
    const destination = order[currentIndex + (dx < 0 ? 1 : -1)];
    if (!destination) return;

    const day = selectedDate();
    const url = new URL(paths[destination], window.location.origin);
    if (destination === "menu") {
      url.searchParams.set("week", section.dataset.swipeWeek || mondayFor(day));
    } else {
      url.searchParams.set("date", currentSection === "menu" ? (section.dataset.swipeWeek || mondayFor(day)) : day);
    }
    window.location.assign(url.toString());
  }, { passive: true });

  section.addEventListener("touchcancel", () => { start = null; }, { passive: true });
})();
