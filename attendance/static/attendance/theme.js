(() => {
  const key = "dailybuddy.theme";
  const root = document.documentElement;
  let toggle;

  function applyTheme(theme) {
    const night = theme === "night";
    root.dataset.theme = night ? "night" : "day";
    if (toggle) {
      toggle.setAttribute("aria-checked", String(night));
      toggle.title = night ? "Switch to day mode" : "Switch to night mode";
    }
  }

  function restoreTheme() {
    try {
      applyTheme(localStorage.getItem(key));
    } catch {
      // The switch still works on this page when browser storage is disabled.
      applyTheme(root.dataset.theme);
    }
  }

  // Set the palette before the browser paints the page.
  restoreTheme();
  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.querySelector(".theme-switch");
    if (!toggle) return;
    applyTheme(root.dataset.theme);
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      applyTheme(root.dataset.theme === "night" ? "day" : "night");
      try {
        localStorage.setItem(key, root.dataset.theme);
      } catch {
        // Keep the selected palette until the next navigation.
      }
    });
  });
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restoreTheme();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) restoreTheme();
  });
})();
