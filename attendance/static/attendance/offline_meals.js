(() => {
  const key = "dailybuddy.activeAccount";
  const historyKey = "dailybuddy.progress.v1";
  const shell = document.querySelector("#offline-log");
  const account = document.querySelector('meta[name="dailybuddy-account"]');
  let owner;
  try {
    owner = shell ? localStorage.getItem(key) : account?.content;
    if (!shell) {
      if (!owner || owner !== localStorage.getItem(key)) localStorage.removeItem(historyKey);
      if (owner) localStorage.setItem(key, owner);
      else localStorage.removeItem(key);
    }
  } catch { return; }
  if (!owner || !window.indexedDB || !window.MealQueue) return;
  const active = () => localStorage.getItem(key) === owner;
  const dateInput = shell?.querySelector("#offline-date");
  const dashboard = document.querySelector('[data-swipe-section="meals"]');
  const date = () => dateInput?.value || dashboard?.dataset.swipeDate;
  const meals = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER"];
  const label = text => text[0] + text.slice(1).toLowerCase();
  const bar = document.createElement("aside");
  bar.className = "meal-sync";
  bar.hidden = true;
  bar.setAttribute("aria-live", "polite");
  const header = document.querySelector(".topbar");
  if (shell) shell.after(bar);
  else if (header) header.after(bar);
  else document.body.prepend(bar);
  let pending = [];
  let syncing = false;
  let message = "";
  let retry;
  let failures = 0;
  let changed = false;
  const progress = document.querySelector('[data-swipe-section="progress"]');
  const historyPanel = document.querySelector("#offline-history");
  const manager = document.createElement("details");
  manager.className = "sync-manager";
  manager.id = "sync-storage";
  const heading = document.createElement("summary");
  const controls = document.createElement("div");
  manager.append(heading, controls);
  if (progress || shell) {
    manager.open = !!shell && location.pathname.startsWith("/progress/");
    bar.after(manager);
    if (!shell) manager.append(bar);
  }
  let snapshot;
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey));
    if (saved?.owner === owner) snapshot = saved;
  } catch { localStorage.removeItem(historyKey); }
  let historyMessage = "";
  let generation = 0;
  let length = 7;

  function renderHistory() {
    if (!active()) return;
    controls.replaceChildren();
    const note = document.createElement("p");
    note.textContent = snapshot
      ? "Last saved on this device · " + new Date(snapshot.updated).toLocaleString()
      : "Save 90 days of daily totals on this browser for offline use. Only use this on a private device.";
    controls.append(note);
    const download = button(snapshot ? "Refresh history" : "Save offline history", () => downloadHistory(true));
    download.disabled = !navigator.onLine;
    controls.append(download);
    if (snapshot) controls.append(button("Remove history", () => {
      generation++;
      localStorage.removeItem(historyKey);
      snapshot = null;
      historyMessage = "Removed this device’s copy. Pending entries are unchanged.";
      renderHistory();
    }));
    if (historyMessage) controls.append(document.createTextNode(" " + historyMessage));
    if (!historyPanel) return;
    OfflineUI.totals(pending, snapshot);
    historyPanel.replaceChildren();
    if (!snapshot) {
      historyPanel.textContent = "No saved history. Connect and select Save offline history in Sync & storage.";
      return;
    }
    const { days, charts } = snapshot;
    const end = days.indexOf(date());
    const range = document.createElement("p");
    range.textContent = "Saved dates · " + days[0] + " – " + days.at(-1);
    historyPanel.append(range);
    if (end < 0) {
      historyPanel.append(button("Show latest saved day", () => {
        OfflineUI.selectDate(days.at(-1));
      }));
      return;
    }
    for (const size of [7, 30]) {
      const option = button(size + " days", () => { length = size; renderHistory(); });
      option.setAttribute("aria-pressed", String(length === size));
      historyPanel.append(option);
    }
    const start = Math.max(0, end - length + 1);
    range.textContent = days[start] + " – " + days[end] + " · Saved totals only";
    const selected = document.createElement("p");
    const format = (value, unit) => Number(value.toFixed(2)) + " " +
      (value === 1 && ["sessions", "meals"].includes(unit) ? unit.slice(0,-1) : unit);
    selected.textContent = date() + " · " + charts.map(c => format(c.values[end], c.unit)).join(" · ");
    historyPanel.append(selected);
    const grid = document.createElement("section");
    grid.className = "trends";
    historyPanel.append(grid);
    for (const chart of charts) {
      const values = chart.values.slice(start, end + 1);
      const max = Math.max(...values) || 1;
      const card = document.createElement("article");
      const total = values.reduce((a,b) => a+b, 0);
      card.className = "trend card";
      const title = document.createElement("h2");
      title.textContent = chart.title;
      const number = document.createElement("strong");
      number.textContent = Number(total.toFixed(2));
      const art = document.getElementById("art-" + chart.unit);
      if (art) card.append(art.content.cloneNode(true));
      card.append(title, number, " " + format(total, chart.unit).split(" ")[1]);
      const bars = document.createElement("div");
      values.forEach((value, i) => {
        const day = days[start+i];
        const bar = document.createElement("i");
        bar.style.height = Math.max(3, 100*value/max) + "%";
        if (!value) bar.className = "empty";
        bar.title = day + " · " + value + " " + chart.unit;
        bar.setAttribute("role","img");
        bar.setAttribute("aria-label",bar.title);
        bars.append(bar);
      });
      card.append(bars);
      grid.append(card);
    }
  }

  async function downloadHistory(manual = false) {
    if (!active() || !navigator.onLine || (!snapshot && !manual)) return;
    const token = ++generation;
    if (manual) { historyMessage = "Saving…"; renderHistory(); }
    try {
      const res = await fetch("/offline/history/", {cache:"no-store", redirect:"error"});
      if (!res.ok) throw new Error();
      const next = await res.json();
      if (!active() || token !== generation || next.owner !== owner) return;
      if (!manual && !localStorage.getItem(historyKey)) return;
      localStorage.setItem(historyKey, JSON.stringify(next));
      snapshot = next;
      historyMessage = "";
    } catch {
      if (token !== generation) return;
      historyMessage = "History could not update. Check your connection, sign-in and storage.";
    }
    renderHistory();
  }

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
    if (shell) OfflineUI.totals(pending, snapshot);
    const count = pending.length;
    const conflicts = pending.filter(item => item.conflict);
    const review = conflicts.length;
    heading.textContent = "Sync & storage · " + (syncing ? "Syncing" : navigator.onLine ? "Online" : "Offline")
      + " · " + count + " pending" + (review ? " · " + review + " to review" : "");
    if (review) manager.open = true;
    bar.hidden = !count && !message && !changed && (navigator.onLine || !!shell);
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
    if (count > review && !syncing && navigator.onLine) bar.append(button("Retry", sync));
    for (const item of pending) {
      const line = document.createElement("div");
      const conflict = item.conflict;
      line.textContent = item.date + " · " + (item.summary || (label(item.meal) + " · " + label(item.status)));
      if (item.fields && conflict) {
        line.append(" · " + conflict.error);
        const fields = new URLSearchParams(item.fields);
        if (fields.get("action") === "food" && fields.has("attendance_id") && conflict.missing) {
          line.append(button("Reattach food", () => {
            if (!confirm("Add this food to " + fields.get("meal") + " on " + item.date +
              "? If the meal is missing it will be created as eaten.")) return;
            fields.delete("attendance_id");
            fields.set("mark_eaten", "yes");
            resolveConflict(item, [...fields]);
          }));
        } else line.append(button("Retry entry", () => resolveConflict(item, item.fields)));
      }
      else if (conflict) {
        line.append(conflict.invalid ? " · Invalid date or meal" :
          " · Online: " + label(conflict.status));
        if (conflict.imports) line.append(" · Change this online to review menu foods.");
        else if (!conflict.invalid) line.append(button("Use mine", () => resolveConflict(item)));
      }
      const discard = conflict && !item.fields && !conflict.invalid ? "Keep online" : conflict ? "Discard local" : "Undo";
      if (!syncing && (!navigator.onLine || conflict)) line.append(button(discard, async () => {
        if (!active() || (conflict && !confirm("Discard this device’s pending change for " + item.date + "?"))) return;
        try {
          await MealQueue.settle(item);
          pending = pending.filter(entry => entry.id !== item.id);
          message = "";
          await refresh();
          if (conflict && navigator.onLine) {
            changed = true;
            draw();
          }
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

  async function resolveConflict(item, fields) {
    if (!active() || syncing) return;
    try {
      await MealQueue.resolve(item, fields);
      message = "";
      await refresh();
      if (navigator.onLine) sync();
      else background();
    } catch { storageError(); }
  }

  async function refresh() {
    const next = await MealQueue.list(owner);
    for (const item of pending) {
      if (item.conflict || next.some(other => item.fields ? other.id === item.id :
        other.date === item.date && other.meal === item.meal)) continue;
      changed = true;
      if (item.fields) continue;
      if (shell) OfflineUI.confirmed(item);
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
      if (!result) downloadHistory();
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
    document.querySelector("#offline-info").hidden = true;
    dateInput.onchange = () => { draw(); renderHistory(); };
    for (const meal of meals) {
      const row = document.getElementById(meal);
      for (const status of ["EATEN", "SKIPPED"]) {
        const choice = button(label(status), () => {
          if (!dateInput.reportValidity()) return;
          if (status === "EATEN" && !confirm("Mark " + label(meal) +
              " eaten without importing menu foods?")) return;
          save(date(), meal, status);
        });
        choice.className = "choice " + status.toLowerCase() + "-choice";
        choice.setAttribute("aria-label", "Mark " + label(meal) + " " + status.toLowerCase());
        row.querySelector(".meal-actions").append(choice);
      }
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
      localStorage.removeItem(historyKey);
    }
  });
  window.addEventListener("storage", event => {
    if (event.key === historyKey && active()) {
      const next = JSON.parse(event.newValue);
      snapshot = next?.owner === owner ? next : null;
      if (!snapshot) generation++;
      renderHistory();
    }
    if (event.key === key && !active()) {
      // Do not request an authenticated page while another tab is logging out.
      document.body.textContent = "Account changed. Reopen DailyBuddy to continue.";
    }
  });
  window.addEventListener("pageshow", event => {
    if (!active()) location.reload();
    else if (event.persisted) {
      const saved = JSON.parse(localStorage.getItem(historyKey));
      snapshot = saved?.owner === owner ? saved : null;
      renderHistory();
      update();
    }
  });
  const update = async () => {
    const before = generation;
    await sync();
    if (generation === before) downloadHistory();
  };
  window.addEventListener("online", () => { renderHistory(); update(); });
  window.addEventListener("offline", () => { message = ""; draw(); renderHistory(); });
  navigator.serviceWorker?.addEventListener("message", event => {
    if (event.data === "meal-sync") update();
  });
  renderHistory();
  update();
})();
