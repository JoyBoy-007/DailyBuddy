(() => {
  const key = "dailybuddy.theme";
  const root = document.documentElement;
  let toggle;
  let themeTimer;
  let reveal;

  function switchPalette(theme) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !document.startViewTransition) {
      applyTheme(theme, !reduced);
      return;
    }
    const rect = toggle.getBoundingClientRect();
    root.style.setProperty("--switch-x", (rect.left + rect.width / 2) + "px");
    root.style.setProperty("--switch-y", (rect.top + rect.height / 2) + "px");
    root.classList.add("theme-reveal");
    reveal = document.startViewTransition(() => applyTheme(theme));
    reveal.finished.finally(() => {
      root.classList.remove("theme-reveal");
      reveal = null;
    });
  }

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
      if (reveal) return;
      const theme = root.dataset.theme === "night" ? "day" : "night";
      switchPalette(theme);
      try {
        localStorage.setItem(key, theme);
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
