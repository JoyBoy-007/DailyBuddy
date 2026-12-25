window.OfflineUI = (() => {
  const main = document.querySelector("main");
  const input = document.querySelector("#offline-date");
  const widget = document.querySelector(".gcal-widget");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  const tabs = [...document.querySelectorAll(".site-nav a")];
  const add = document.querySelector("[data-panel=offline-food]");
  const panels = {
    meals: ["offline-slots", "Meals & nutrition", "/"],
    workout: ["offline-workout", "Your workouts", "/workouts/"],
    progress: ["offline-history", "Your progress", "/progress/"],
    friends: ["offline-unavailable", "Weekly leaderboard", "/friends/"],
    food: ["offline-food", "Food details", "/?offline=food"],
  };
  const saved = new Map();
  let current;

  function route() {
    if (location.pathname.endsWith("/foods/") || new URL(location.href).searchParams.get("offline") === "food") return "food";
    return Object.keys(panels).find(key => panels[key][2] === location.pathname) || "meals";
  }

  function locationFor(key) {
    const url = new URL(panels[key][2], location.origin);
    url.searchParams.set("date", input.value);
    return url;
  }

  function show(key, push = true) {
    current = key;
    const [panel, title] = panels[key];
    for (const [id] of Object.values(panels)) document.getElementById(id).hidden = id !== panel;
    for (const tab of tabs) {
      const selected = tab.pathname === locationFor(key).pathname;
      tab.classList.toggle("is-active", selected);
      if (selected) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    main.querySelector("h1").textContent = title;
    document.title = title + " · DailyBuddy";
    widget.hidden = key === "friends";
    add.hidden = key !== "meals";
    if (push) history.pushState(null, "", locationFor(key));
    document.querySelector("#reconnect").href = locationFor(key);
    if (push) window.scrollTo(0,0);
  }

  function selectDate(value, updateUrl = true) {
    input.value = value;
    if (!input.value || input.value.length !== 10 || +input.value.slice(0,4) < 1901 || +input.value.slice(0,4) > 9998) input.value = today;
    const date = new Date(input.value + "T12:00:00Z");
    const format = options => date.toLocaleDateString("en-GB", {timeZone:"UTC", ...options});
    widget.dataset.selectedDate = main.dataset.swipeDate = input.value;
    widget.dataset.today = today;
    widget.querySelector(".gcal-month-title").textContent = format({month:"long", year:"numeric"});
    document.querySelector(".day-head h2").textContent = format({weekday:"long", day:"numeric", month:"long"});
    widget.querySelector(".gcal-btn-today").classList.toggle("is-active", today === input.value);
    widget.querySelectorAll(".gcal-btn-today,.gcal-picker-jump-today").forEach(link => link.href = "?date=" + today);
    widget.querySelectorAll(".gcal-nav-group a").forEach((link,i) => {
      link.href = "?date=" + new Date(+date + (i ? 1 : -1)*86400000).toISOString().slice(0,10);
    });
    widget.dispatchEvent(new Event("calendar-date"));
    if (updateUrl) {
      const url = locationFor(current);
      history.replaceState(null, "", url);
      document.querySelector("#reconnect").href = url;
    }
    input.dispatchEvent(new Event("change"));
  }

  function restore() {
    selectDate(new URL(location.href).searchParams.get("date") || today, false);
    show(route(), false);
  }
  restore();
  window.addEventListener("popstate", restore);
  widget.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link) return;
    event.preventDefault();
    selectDate(new URL(link.href).searchParams.get("date"));
  });
  for (const tab of tabs) tab.addEventListener("click", event => {
    if (document.querySelector("#offline-log").hidden) return;
    event.preventDefault();
    show(Object.keys(panels).find(key => panels[key][2] === tab.pathname));
  });
  document.querySelector("#back-meals").onclick = () => show("meals");
  add.onclick = () => show("food");
  for (const button of document.querySelectorAll(".food-action")) {
    button.onclick = () => {
      document.querySelector("#offline-food select").value = button.closest("article").id;
      show("food");
    };
  }

  function totals(pending, snapshot) {
    const day = input.value;
    const entries = pending.filter(item => item.date === day);
    const foods = entries.filter(item => item.fields && !item.conflict)
      .map(item => new URLSearchParams(item.fields)).filter(fields => fields.get("action") === "food");
    const sum = key => Number(foods.reduce((n,fields) => n + Number(fields.get(key)),0).toFixed(1));
    const index = snapshot?.days.indexOf(day) ?? -1;
    const calories = index >= 0 ? snapshot.charts[1].values[index] : null;
    const ring = document.querySelector(".energy-ring");
    ring.querySelector("strong").textContent = calories !== null ? Math.round(calories) : foods.length ? sum("calories") : "—";
    ring.querySelector("span").textContent = calories !== null ? "kcal saved" : "kcal pending";
    document.querySelector(".target-status").textContent = calories !== null && foods.length ?
      sum("calories") + " kcal pending separately" : calories === null && !foods.length ? "No saved totals for this day" : "";
    document.querySelectorAll(".macro-breakdown dd").forEach((el,i) => {
      el.textContent = foods.length ? sum(["protein_g","carbs_g","fat_g"][i]) + " g" : "—";
    });
    const slots = entries.filter(item => item.meal);
    document.querySelector(".day-head span").textContent = slots.length + " pending";
    for (const row of document.querySelectorAll(".meal-card")) {
      const item = slots.find(entry => entry.meal === row.id);
      row.dataset.saved = saved.get(day + row.id) || "";
      const status = item?.status || row.dataset.saved;
      const count = foods.filter(f => f.get("meal") === row.id).length;
      const state = status ? status === "EATEN" ? "Eaten" : "Skipped" : "";
      row.querySelector("p").textContent = [
        state, item ? item.conflict ? "Review change" : "Pending sync" : state ? "Synced" : "",
        count ? count + " food pending" : ""
      ].filter(Boolean).join(" · ") || "Status unavailable offline";
    }
    const online = navigator.onLine;
    document.querySelector("#connection").textContent = online ? "Online" : "Offline";
    document.querySelector("#reconnect").textContent = online ? "Open online view" : "Try again";
  }
  return { selectDate, totals, confirmed(item) { saved.set(item.date + item.meal, item.status); } };
})();
