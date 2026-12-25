(() => {
  const form = document.querySelector(".builder");
  const modes = form.querySelector(".builder-modes");
  const title = form.elements.title;
  let customName = title.value !== "Workout";
  title.addEventListener("input", () => { customName = Boolean(title.value.trim()); });

  function showFields() {
    const mode = modes.querySelector(":checked");
    if (!mode) return;
    if (!customName) title.value = mode.dataset.title;
    form.querySelectorAll("[data-activity]").forEach(group => {
      const inactive = !group.dataset.activity.split(" ").includes(mode.value);
      group.hidden = group.disabled = inactive;
    });
  }

  modes.hidden = false;
  modes.addEventListener("change", showFields);
  window.addEventListener("pageshow", showFields);
  showFields();
})();

document.querySelectorAll(".set-editor").forEach(editor => {
  const rows = editor.querySelector(".set-inputs");
  const add = editor.querySelector(".more-set");
  const preview = editor.nextElementSibling;
  add.hidden = false;

  function update() {
    let reps = 0, volume = 0;
    const count = rows.childElementCount;
    Array.from(rows.children).forEach((row, i) => {
      const number = Number(editor.dataset.offset) + i + 1;
      const [weight, times] = row.querySelectorAll("input");
      row.firstElementChild.textContent = number;
      weight.setAttribute("aria-label", "Set " + number + " weight (kg)");
      times.setAttribute("aria-label", "Set " + number + " reps");
      const remove = row.querySelector("button");
      remove.hidden = count === 1;
      remove.setAttribute("aria-label", "Remove set " + number);
      const n = times.validity.valid ? times.valueAsNumber || 0 : 0;
      reps += n;
      volume += (weight.validity.valid ? weight.valueAsNumber || 0 : 0) * n;
    });
    add.disabled = count >= 100;
    preview.textContent = count + (count === 1 ? " set" : " sets") + " · " + reps +
      " reps · " + Number(volume.toFixed(2)).toLocaleString() + " kg volume";
  }
  add.onclick = () => {
    const row = rows.lastElementChild.cloneNode(true);
    rows.append(row);
    if (row.animate && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      row.animate([
        { opacity: 0.3, transform: "translateY(-10px)" },
        { opacity: 1, transform: "translateY(0)" },
      ], { duration: 280, easing: "cubic-bezier(.22,1,.36,1)" });
    }
    update();
    const weight = row.querySelector("input");
    weight.focus();
    weight.select();
  };
  rows.addEventListener("click", event => {
    if (!event.target.matches(".remove-set")) return;
    event.target.closest(".set-input").remove();
    update();
    add.focus();
  });
  rows.addEventListener("input", update);
  update();
});

document.querySelectorAll("[data-repeat]").forEach(group => {
  const preview = group.nextElementSibling;
  const field = name => group.querySelector('[name="' + name + '"]');
  const number = name => field(name).valueAsNumber || 0;
  const toggle = group.previousElementSibling?.matches(".tracking-mode") ? group.previousElementSibling : null;
  if (toggle) {
    toggle.disabled = toggle.hidden = false;
    const fields = ["distance_km", "duration_minutes", "duration_seconds"].map(field);
    const drafts = {};
    let previous;
    function switchTracking() {
      const mode = toggle.querySelector(":checked").value;
      const continuous = mode === "distance";
      if (previous && previous !== mode) {
        drafts[previous] = fields.map(input => input.value);
        fields.forEach((input, i) => { input.value = drafts[mode]?.[i] ?? ""; });
      }
      previous = mode;
      group.classList.toggle("laps", !continuous);
      field("lap_count").disabled = continuous;
      field("lap_count").parentElement.hidden = continuous;
      const labels = continuous ? ["Distance (km)", "Minutes", "Seconds"] : ["Km per lap", "Min per lap", "Sec per lap"];
      fields.forEach((input, i) => { input.parentElement.firstChild.textContent = labels[i]; });
      fields[0].placeholder = continuous ? "5.00" : "0.40";
      update();
    }
    toggle.addEventListener("change", switchTracking);
    window.addEventListener("pageshow", switchTracking);
    switchTracking();
  }
  function update() {
    const continuous = field("lap_count").disabled;
    const count = continuous ? 1 : number("lap_count");
    const time = 60 * number("duration_minutes") + number("duration_seconds");
    const total = time * count;
    const distance = number("distance_km") * count;
    field("duration_minutes").setCustomValidity(time > 0 && total <= 86400 ? "" : "Enter a positive time, up to 24 hours total.");
    preview.textContent = count && time
      ? distance.toFixed(2) + " km · " + Math.floor(total / 60) + " min " + total % 60 + " sec"
      : continuous ? "Enter the total distance and time." : "Enter the distance and time for one lap.";
  }
  group.addEventListener("input", update);
  update();
});
