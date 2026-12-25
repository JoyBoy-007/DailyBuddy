window.OfflineLog = (() => {
  const macros = ["calories", "protein_g", "carbs_g", "fat_g"];
  const units = {
    g: 1, gram: 1, grams: 1, kg: 1000, ml: 1, bowl: 200, bowls: 200,
    cup: 240, cups: 240, plate: 300, plates: 300, tbsp: 15, tablespoon: 15,
    tsp: 5, teaspoon: 5, piece: 50, pieces: 50, slice: 25, slices: 25,
  };
  const normalize = s => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let catalog;
  async function foods() {
    if (!catalog) catalog = await (await fetch("/offline/foods/")).json();
    return catalog;
  }

  async function estimate(form) {
    const fields = form.elements;
    const name = normalize(fields.namedItem("name").value);
    const portion = fields.serving.value.trim().toLowerCase();
    const info = form.querySelector("#estimate-result, #macro-lookup-status");
    try {
      const food = (await foods()).find(row =>
        [row.name, ...row.aliases.split(",")].some(alias => name && normalize(alias) === name));
      const match = /^(\d+(?:\.\d+)?)?\s*([a-z]+)?$/.exec(portion);
      if (!food || !match) throw new Error();
      const amount = Number(match[1] || 1);
      const unit = match[2] || "serving";
      const standard = food.serving_unit.toLowerCase();
      const weight = [standard, standard + "s", "serving", "servings", "portion", "portions"].includes(unit)
        ? Number(food.serving_grams) : units[unit];
      const grams = weight * amount;
      if (!Number.isFinite(grams) || grams <= 0 || amount > 10000) throw new Error();
      if (!portion) fields.serving.value = "1 " + food.serving_unit;
      for (const key of macros) fields[key].value = (Math.round(food[key] * grams / 10 + 1e-8) / 10).toFixed(1);
      info.textContent = food.name + " · " + Number(grams.toFixed(2)) + " g · Estimated locally";
      return true;
    } catch {
      info.textContent = "No offline estimate. Check the portion or enter your own macros.";
      return false;
    }
  }

  function setupShell(shell) {
    const food = shell.querySelector("#offline-food");
    const workout = shell.querySelector("#offline-workout");
    const fields = workout.elements;
    const rows = shell.querySelector("#sets");
    const add = shell.querySelector("#add-set");
    const tabs = shell.querySelectorAll("[data-panel]");
    for (const tab of tabs) tab.onclick = () => {
      for (const other of tabs) {
        other.setAttribute("aria-pressed", String(other === tab));
        document.getElementById(other.dataset.panel).hidden = other !== tab;
      }
    };
    if (location.pathname.startsWith("/workouts/")) tabs[2].click();
      if (location.pathname.startsWith("/progress/")) tabs[3].click();
    if (location.pathname.endsWith("/foods/")) tabs[1].click();
    shell.querySelector("#estimate").onclick = () => estimate(food);
    foods().then(list => {
      for (const row of list) document.getElementById("known-foods").append(new Option(row.name, row.name));
    }).catch(() => {});
    function modes() {
      const lift = fields.kind.value === "STRENGTH";
      const laps = fields.tracking.value === "laps";
      const strength = shell.querySelector("#lifting");
      const cardio = shell.querySelector("#cardio");
      strength.hidden = strength.disabled = !lift;
      cardio.hidden = cardio.disabled = lift;
      fields.lap_count.disabled = fields.lap_count.parentElement.hidden = !laps;
      shell.querySelector("#lap-help").textContent = laps ?
        "Enter distance and time for one lap." : "Enter the total distance and time.";
      add.disabled = rows.childElementCount >= 100;
      rows.querySelectorAll("button").forEach((button, i) => {
        button.hidden = rows.childElementCount === 1;
        button.setAttribute("aria-label", "Remove set " + (i + 1));
      });
    }
    fields.kind.onchange = fields.tracking.onchange = modes;
    add.onclick = () => {
      const next = rows.lastElementChild.cloneNode(true);
      rows.append(next);
      modes();
      next.querySelector("input").select();
    };
    rows.onclick = event => {
      if (event.target.matches("button") && rows.childElementCount > 1) {
        event.target.parentElement.remove();
        modes();
      }
    };
    modes();
    workout.onreset = () => {
      while (rows.childElementCount > 1) rows.lastElementChild.remove();
      queueMicrotask(modes);
    };
  }

  function init({ shell, owner, active, dateInput, onSave }) {
    if (shell) setupShell(shell);
    const foodForm = document.querySelector("#food-entry, #offline-food");
    if (foodForm) foodForm.addEventListener("input", event => {
      if ((!shell && navigator.onLine) || !["name", "serving"].includes(event.target.name)) return;
      for (const key of macros) foodForm.elements[key].value = "";
      foodForm.querySelector("#estimate-result, #macro-lookup-status").textContent = "Estimate macros or enter your own.";
    });

    // Capture the form before the normal online lookup or navigation starts.
    document.addEventListener("submit", async event => {
      const form = event.target;
      if ((!shell && navigator.onLine) || !form.matches("#offline-food,#offline-workout,#food-entry,.builder,.activity-form")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!active() || form.dataset.storing || (shell && !dateInput.reportValidity())) return;
      form.dataset.storing = "yes";
      let info = form.querySelector(".local-result");
      if (!info) {
        info = document.createElement("p");
        info.className = "local-result";
        info.setAttribute("role", "status");
        form.append(info);
      }
      try {
        const food = form === foodForm;
        if (food && !macros.some(key => form.elements[key].value !== "" &&
            (shell || form.elements[key].value !== form.elements[key].defaultValue))) {
          if (!await estimate(form) && !confirm("Save this food with zero macros? You can re-enter it later.")) return;
        }
        if (!form.reportValidity()) return;
        const data = new FormData(form);
        data.delete("csrfmiddlewaretoken");
        if (shell) data.set("date", dateInput.value);
        if (event.submitter?.name === "action") data.set("action", event.submitter.value);
        let summary;
        if (food) {
          data.set("action", "food");
          if (shell) data.set("mark_eaten", "yes");
          else {
            data.set("meal", form.dataset.meal);
            data.set("date", form.dataset.date);
            data.set("attendance_id", form.dataset.attendance);
          }
          for (const key of macros) if (!data.get(key)) data.set(key, "0");
          summary = data.get("meal") + " · " + data.get("name") + " " + (data.get("serving") || "") +
            " · " + data.get("calories") + " kcal · P " + data.get("protein_g") +
            "g / C " + data.get("carbs_g") + "g / F " + data.get("fat_g") + "g";
        } else {
          const kind = data.get("kind");
          const title = data.get("name") || (kind === "RUNNING" ? "Run" : kind === "WALKING" ? "Walk" : "Workout");
          if (shell) data.set("title", title);
          summary = data.get("name") || data.get("title") || title;
          const weights = data.getAll("weight_kg");
          const reps = data.getAll("reps");
          if (weights.length) summary += " · " + weights.map((w, i) => w + " kg × " + reps[i]).join(", ");
          if (data.has("distance_km")) {
            const count = Number(data.get("lap_count") || 1);
            const seconds = Number(data.get("duration_minutes")) * 60 + Number(data.get("duration_seconds"));
            if (!seconds || seconds * count > 86400 || count * data.get("distance_km") > 99999) {
              info.textContent = "Enter a positive time, up to 24 hours and 99,999 km total.";
              return;
            }
            summary += " · " + count + " × " + data.get("distance_km") + " km · " +
              Math.floor(seconds / 60) + "m " + seconds % 60 + "s each";
          }
        }
        if (!active()) return;
        await MealQueue.append(owner, [...data.entries()], summary);
        form.reset();
        if (food) {
          if (shell) form.elements.meal.value = data.get("meal");
          form.elements.namedItem("name").value = "";
          form.elements.serving.value = "";
          for (const key of macros) form.elements[key].value = "";
          form.querySelector("#estimate-result, #macro-lookup-status").textContent = "";
        }
        form.querySelectorAll(".set-inputs").forEach(rows => {
          while (rows.childElementCount > 1) rows.lastElementChild.remove();
          rows.querySelector("input")?.dispatchEvent(new Event("input", { bubbles: true }));
        });
        form.querySelectorAll("input:checked").forEach(input => input.dispatchEvent(new Event("change", { bubbles: true })));
        info.textContent = "Saved on this device.";
        await onSave();
      } catch {
        info.textContent = "Could not save on this device. Check available storage and retry.";
      } finally {
        delete form.dataset.storing;
      }
    }, true);
  }
  return { init, estimate };
})();
