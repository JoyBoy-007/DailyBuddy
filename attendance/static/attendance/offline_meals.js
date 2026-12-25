(() => {
  const key = "dailybuddy.activeAccount";
  const shell = document.querySelector("#offline-log");
  const account = document.querySelector('meta[name="dailybuddy-account"]');
  let owner;
  try {
    owner = shell ? localStorage.getItem(key) : account?.content;
    if (!shell) {
      if (owner) localStorage.setItem(key, owner);
      else localStorage.removeItem(key);
    }
  } catch { return; }
  if (!owner || !window.indexedDB || !window.MealQueue) return;
  const active = () => localStorage.getItem(key) === owner;
  const dateInput = shell?.querySelector("input");
  const dashboard = document.querySelector('[data-swipe-section="meals"]');
  const date = () => dateInput?.value || dashboard?.dataset.swipeDate;
  const meals = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER"];
  const label = text => text[0] + text.slice(1).toLowerCase();
  const bar = document.createElement("aside");
  bar.className = "meal-sync";
  bar.hidden = true;
  bar.setAttribute("aria-live", "polite");
  const header = document.querySelector(".topbar");
  if (shell) shell.before(bar);
  else if (header) header.after(bar);
  else document.body.prepend(bar);
  let pending = [];
  let syncing = false;
  let message = "";
  let retry;
  let failures = 0;
  let changed = false;

  function button(text, handler) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = text;
    el.onclick = handler;
    return el;
  }

  function storageError() {
    bar.hidden = false;
    bar.textContent = "Device storage unavailable. Reconnect and save again.";
  }

  function draw() {
    if (!active()) return;
    const count = pending.length;
    const conflicts = pending.filter(item => item.conflict);
    bar.hidden = !shell && navigator.onLine && !count && !message && !changed;
    const state = message || (syncing ? "Syncing…" : !navigator.onLine ? "Offline" :
      conflicts.length ? "Review changes" : count ? "Waiting to sync" : "All changes synced");
    bar.replaceChildren(state + (count ? " · " + count + " pending" : ""));
    if (changed && navigator.onLine) {
      const link = document.createElement("a");
      link.href = shell ? "/?date=" + date() : location.href;
      link.textContent = shell ? "Open dashboard" : "Refresh";
      bar.append(" · ", link);
    }
    if (!shell && !navigator.onLine) {
      const log = document.createElement("a");
      const day = date() || new URL(location.href).searchParams.get("date") || "";
      log.href = "/?offline=log&date=" + encodeURIComponent(day);
      log.textContent = "Log food or workout";
      bar.append(log);
    }
    if (count && !syncing && navigator.onLine) bar.append(button("Retry", sync));
    for (const item of pending) {
      const line = document.createElement("div");
      const conflict = item.conflict;
      line.textContent = item.date + " · " + (item.summary || (label(item.meal) + " · " + label(item.status)));
      if (item.fields && conflict) line.append(" · " + conflict.error);
      else if (conflict) {
        line.append(conflict.invalid ? " · Invalid date or meal" :
          " · Online: " + label(conflict.status));
        if (conflict.imports) line.append(" · Change this online to review menu foods.");
        else if (!conflict.invalid) line.append(button("Use mine", () =>
          save(item.date, item.meal, item.status, conflict.base)));
      }
      if (!syncing && (!navigator.onLine || conflict)) line.append(button(conflict ? "Discard local" : "Undo", async () => {
        try {
          await MealQueue.settle(item);
          pending = pending.filter(entry => entry.id !== item.id);
          message = "";
          await refresh();
        } catch { storageError(); }
      }));
      bar.append(line);
    }
    for (const meal of meals) {
      const item = pending.find(entry => entry.date === date() && entry.meal === meal);
      const row = shell ? document.getElementById(meal) : document.getElementById("meal-" + meal);
      if (!row) continue;
      if (dashboard) {
        const detail = row.querySelector(".meal-info p");
        if (detail) {
          detail.dataset.original ??= detail.textContent;
          detail.textContent = item ? label(item.status) + " · Pending sync" : detail.dataset.original;
        }
      }
      for (const status of ["EATEN", "SKIPPED"]) {
        const choice = row.querySelector("." + status.toLowerCase() + "-choice");
        if (!choice) continue;
        choice.classList.toggle("selected", item ? item.status === status : row.dataset.saved === status);
        choice.setAttribute("aria-pressed", String(choice.classList.contains("selected")));
      }
      row.querySelectorAll(".clear-choice").forEach(el => { el.disabled = !!item || !navigator.onLine; });
    }
  }

  async function refresh() {
    const next = await MealQueue.list(owner);
    for (const item of pending) {
      if (item.conflict || next.some(other => item.fields ? other.id === item.id :
        other.date === item.date && other.meal === item.meal)) continue;
      changed = true;
      if (item.fields) continue;
      const row = dashboard && document.getElementById("meal-" + item.meal);
      if (row && item.date === date()) {
        row.dataset.saved = item.status;
        row.classList.toggle("is-eaten", item.status === "EATEN");
        row.classList.toggle("is-skipped", item.status === "SKIPPED");
        row.dataset.base = "";
        const detail = row.querySelector(".meal-info p");
        if (detail) detail.dataset.original = label(item.status) + " · Synced";
      }
    }
    pending = next;
    draw();
  }

  function background() {
    navigator.serviceWorker?.ready.then(reg => reg.sync?.register("dailybuddy-meals")).catch(() => {});
  }

  async function sync() {
    if (!active() || syncing) return;
    clearTimeout(retry);
    syncing = true;
    try {
      await refresh();
      if (!pending.length || !navigator.onLine) return;
      message = "";
      draw();
      const result = await MealQueue.flush(owner);
      failures = 0;
      if (result === "login") message = "Sign back in to this account to sync.";
      await refresh();
      if (!pending.length) message = "All changes synced";
      else if (!result && pending.some(item => !item.conflict)) retry = setTimeout(sync, 500);
    } catch {
      if (!pending.length) { storageError(); syncing = false; return; }
      message = "Sync failed";
      if (!failures) background();
      retry = setTimeout(sync, Math.min(60000, 3000 * 2 ** failures++));
    } finally {
      if (syncing) { syncing = false; draw(); }
    }
  }

  async function save(day, meal, status, base = "") {
    if (!active()) return;
    try {
      await MealQueue.put({ owner, date: day, meal, status, base });
      message = "";
      await refresh();
      if (navigator.onLine) sync();
      else background();
    } catch { storageError(); }
  }

  OfflineLog.init({ shell, owner, active, dateInput, onSave: async () => {
    message = "";
    await refresh();
    if (navigator.onLine) sync();
    else background();
  } });

  if (shell) {
    shell.hidden = false;
    document.querySelector("#offline-info").textContent =
      "Logging for the last account signed in on this device. Changes sync when you reconnect.";
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
    dateInput.value = new URL(location.href).searchParams.get("date") || today;
    if (!dateInput.value) dateInput.value = today;
    dateInput.onchange = draw;
    for (const meal of meals) {
      const row = document.createElement("div");
      row.id = meal;
      row.append(label(meal));
      for (const status of ["EATEN", "SKIPPED"]) {
        const choice = button(label(status), () => {
          if (!dateInput.reportValidity()) return;
          if (status === "EATEN" && !confirm("Mark " + label(meal) +
              " eaten without importing menu foods?")) return;
          save(date(), meal, status);
        });
        choice.className = status.toLowerCase() + "-choice";
        choice.setAttribute("aria-label", "Mark " + label(meal) + " " + status.toLowerCase());
        row.append(choice);
      }
      shell.querySelector("#offline-slots").append(row);
    }
  }

  if (dashboard) {
    dashboard.querySelectorAll(".meal-card").forEach(row => {
      row.dataset.saved = row.classList.contains("is-eaten") ? "EATEN" :
        row.classList.contains("is-skipped") ? "SKIPPED" : "";
    });
    dashboard.addEventListener("submit", async event => {
      const form = event.target;
      const row = form.closest(".meal-card");
      if (!row || event.defaultPrevented) return;
      const meal = form.elements.meal.value;
      const queued = pending.some(item => item.date === date() && item.meal === meal);
      const status = form.querySelector('input[name="status"]')?.value || event.submitter?.value;
      const simple = (status === "SKIPPED" && row.dataset.imports !== "yes") ||
        (status === "EATEN" && event.submitter?.value === "attendance");
      if (!active()) {
        event.preventDefault();
        location.replace("/");
        return;
      }
      if (navigator.onLine && !queued && !simple) return;
      event.preventDefault();
      if (row.dataset.sending) return;
      if (navigator.onLine && !queued && simple && active()) {
        // Preserve the dashboard's confirmation animation and normal redirect.
        // If the network drops mid-submit, queue the same non-destructive intent.
        row.dataset.sending = "yes";
        const body = new FormData(form);
        body.set("base", row.dataset.base);
        body.set("notify", "1");
        body.set("owner", owner);
        body.set("status", status);

        try {
          const reply = await fetch("/attendance/sync/", {
            method: "POST", body,
            redirect: "error", signal: AbortSignal.timeout?.(15000),
          });
          if (reply.ok && (await reply.json()).status === status) {
            location.assign("/?date=" + date());
            return;
          }
        } catch {
          // The server may already have saved the change. Sync is idempotent.
        } finally {
          delete row.dataset.sending;
        }
      }
      form.inert = false;
      form.closest("dialog")?.close();
      if (queued && navigator.onLine) {
        message = "Sync or discard the pending change first";
        draw();
        return;
      }
      if (status === "UNMARKED" || (status === "SKIPPED" && row.dataset.imports === "yes")) {
        message = "Reconnect to change saved foods or clear a meal.";
        draw();
        return;
      }
      if (status === "EATEN" && event.submitter?.value !== "attendance" &&
          !confirm("Menu import requires a connection. Mark eaten only and keep existing foods?")) return;
      save(date(), meal, status, row.dataset.base);
    });
  }

  document.addEventListener("submit", event => {
    if (!event.defaultPrevented && navigator.onLine && event.target.action === location.origin + "/logout/") {
      localStorage.removeItem(key);
    }
  });
  window.addEventListener("storage", event => {
    if (event.key === key && !active()) {
      // Do not request an authenticated page while another tab is logging out.
      document.body.textContent = "Account changed. Reopen DailyBuddy to continue.";
    }
  });
  window.addEventListener("pageshow", event => {
    if (!active()) location.reload();
    else if (event.persisted) sync();
  });
  window.addEventListener("online", sync);
  window.addEventListener("offline", () => { message = ""; draw(); });
  navigator.serviceWorker?.addEventListener("message", event => {
    if (event.data === "meal-sync") sync();
  });
  sync();
})();
