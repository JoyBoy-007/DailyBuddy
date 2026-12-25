(() => {
  const widget = document.querySelector(".gcal-widget");
  const toggleBtn = document.getElementById("gcal-toggle-picker");
  const openBtn = document.getElementById("gcal-open-month");
  const dropdown = document.getElementById("gcal-picker-dropdown");
  const monthLabel = document.getElementById("gcal-picker-month-name");
  const grid = document.getElementById("gcal-picker-grid");
  const prevBtn = document.getElementById("gcal-picker-prev");
  const nextBtn = document.getElementById("gcal-picker-next");
  if (!widget || !dropdown) return;

  let selectedDate = widget.dataset.selectedDate;
  const dayLink = iso => `?date=${iso}${widget.dataset.query || ""}`;
  const todayDate = widget.dataset.today;
  const [selectedYear, selectedMonth] = selectedDate.split("-").map(Number);
  let viewYear = selectedYear;
  let viewMonth = selectedMonth - 1;

  // Keep week navigation working even if the server has stale view context.
  function renderWeek() {
    const selectedUtc = new Date(`${selectedDate}T00:00:00Z`);
    document.querySelectorAll(".gcal-week-nav").forEach((link, index) => {
      const weekDate = new Date(selectedUtc);
      weekDate.setUTCDate(weekDate.getUTCDate() + (index === 0 ? -7 : 7));
      link.href = dayLink(weekDate.toISOString().slice(0, 10));
    });

    // Render the weekday strip from the selected day if workout data did not
    // provide it (for example, when the development server has stale context).
    const weekStrip = widget.querySelector(".gcal-week-strip");
    if (weekStrip && !weekStrip.querySelector(".gcal-day-cell")) {
      const mondayOffset = (selectedUtc.getUTCDay() + 6) % 7;
      const todayUtc = new Date(`${todayDate}T00:00:00Z`);
      const weekdayNames = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
      for (let index = 0; index < 7; index++) {
        const day = new Date(selectedUtc);
        day.setUTCDate(day.getUTCDate() - mondayOffset + index);
        const isoDate = day.toISOString().slice(0, 10);
        const cell = document.createElement("a");
        cell.className = "gcal-day-cell";
        if (isoDate === selectedDate) cell.classList.add("is-selected");
        if (isoDate === todayUtc.toISOString().slice(0, 10)) cell.classList.add("is-today");
        cell.href = dayLink(isoDate);
        cell.setAttribute("role", "tab");
        cell.setAttribute("aria-selected", isoDate === selectedDate ? "true" : "false");
        cell.title = day.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

        const name = document.createElement("span");
        name.className = "gcal-day-name";
        name.textContent = weekdayNames[index];
        const number = document.createElement("span");
        number.className = "gcal-day-number";
        number.textContent = day.getUTCDate();
        const dots = document.createElement("span");
        dots.className = "gcal-meal-dots";
        dots.setAttribute("aria-hidden", "true");
        cell.append(name, number, dots);
        weekStrip.appendChild(cell);
      }
    }

  }
  renderWeek();
  widget.addEventListener("calendar-date", () => {
    selectedDate = widget.dataset.selectedDate;
    const [year, month] = selectedDate.split("-").map(Number);
    viewYear = year;
    viewMonth = month - 1;
    widget.querySelector(".gcal-week-strip").replaceChildren();
    toggleDropdown(false);
    renderWeek();
  });

  function renderMiniMonth() {
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    monthLabel.textContent = `${monthNames[viewMonth]} ${viewYear}`;
    grid.innerHTML = "";
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPreviousMonth = new Date(viewYear, viewMonth, 0).getDate();

    for (let index = firstDay - 1; index >= 0; index--) {
      const day = daysInPreviousMonth - index;
      const month = viewMonth === 0 ? 11 : viewMonth - 1;
      const year = viewMonth === 0 ? viewYear - 1 : viewYear;
      addDay(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`, day, true);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      addDay(`${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`, day, false);
    }
    const usedCells = firstDay + daysInMonth;
    const remaining = (7 - (usedCells % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      const month = viewMonth === 11 ? 0 : viewMonth + 1;
      const year = viewMonth === 11 ? viewYear + 1 : viewYear;
      addDay(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`, day, true);
    }
  }

  function addDay(isoDate, dayNumber, otherMonth) {
    const link = document.createElement("a");
    link.className = `gcal-picker-day${otherMonth ? " other-month" : ""}`;
    if (isoDate === todayDate) link.classList.add("today");
    if (isoDate === selectedDate) link.classList.add("selected");
    link.href = dayLink(isoDate);
    link.textContent = dayNumber;
    grid.appendChild(link);
  }

  function toggleDropdown(show) {
    const shouldShow = show === undefined ? dropdown.hasAttribute("hidden") : show;
    if (shouldShow) {
      renderMiniMonth();
      dropdown.removeAttribute("hidden");
      toggleBtn?.setAttribute("aria-expanded", "true");
    } else {
      dropdown.setAttribute("hidden", "");
      toggleBtn?.setAttribute("aria-expanded", "false");
    }
  }

  toggleBtn?.addEventListener("click", () => toggleDropdown());
  openBtn?.addEventListener("click", () => toggleDropdown());
  prevBtn?.addEventListener("click", () => {
    viewMonth--;
    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderMiniMonth();
  });
  nextBtn?.addEventListener("click", () => {
    viewMonth++;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    renderMiniMonth();
  });
  document.addEventListener("click", (event) => {
    if (!dropdown.contains(event.target) && !toggleBtn?.contains(event.target) && !openBtn?.contains(event.target)) {
      toggleDropdown(false);
    }
  });
})();
