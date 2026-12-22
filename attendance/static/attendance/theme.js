(() => {
  const key = "dailybuddy.theme";
  const root = document.documentElement;
  let toggle;
  let themeTimer;

  function applyTheme(theme, animate = false) {
    const night = theme === "night";
    if (animate) {
      root.classList.add("theme-transitioning");
      clearTimeout(themeTimer);
      themeTimer = setTimeout(() => root.classList.remove("theme-transitioning"), 500);
    }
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
      applyTheme(root.dataset.theme === "night" ? "day" : "night", true);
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
