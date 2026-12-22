(() => {
  const storageKey = "dailybuddy.navState";
  const root = document.documentElement;
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const supportsViewTransition = "onpagereveal" in window && typeof CSS !== "undefined" &&
    CSS.supports && CSS.supports("view-transition-name", "site-topbar");

  function readState() {
    try {
      const raw = sessionStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveState(state) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore storage errors (private mode / disabled storage).
    }
  }

  function clearState() {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore.
    }
  }

  // Apply direction synchronously before first paint so View Transitions slide cleanly.
  const incoming = readState();
  if (incoming && incoming.dir && !reduced()) {
    root.dataset.navDir = incoming.dir;
    if (!supportsViewTransition) {
      root.dataset.tabAnim = incoming.dir;
    }
  }

  // Ensure cross-document View Transitions get the right direction too.
  window.addEventListener("pagereveal", event => {
    if (event.viewTransition) {
      delete root.dataset.tabAnim;
    }
  });

  function tabIndex(link, links) {
    return links.indexOf(link);
  }

  const prefetched = new Set();
  function prefetch(href) {
    if (!href || prefetched.has(href)) return;
    prefetched.add(href);
    const hint = document.createElement("link");
    hint.rel = "prefetch";
    hint.href = href;
    document.head.appendChild(hint);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const nav = document.querySelector(".site-nav");
    if (!nav) {
      clearState();
      return;
    }

    const links = Array.from(nav.querySelectorAll("a"));
    const active = nav.querySelector("a.is-active");
    if (!links.length || !active) {
      clearState();
      return;
    }

    // Create sliding active-tab pill inside .site-nav
    const indicator = document.createElement("span");
    indicator.className = "nav-indicator";
    indicator.setAttribute("aria-hidden", "true");
    nav.prepend(indicator);
    nav.classList.add("has-nav-indicator");

    const measure = el => {
      const navRect = nav.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return {
        x: rect.left - navRect.left,
        y: rect.top - navRect.top,
        w: rect.width,
        h: rect.height,
      };
    };

    const place = (metrics, instant = false) => {
      if (instant) {
        indicator.style.transition = "none";
      }
      indicator.style.width = `${metrics.w}px`;
      indicator.style.height = `${metrics.h}px`;
      indicator.style.transform = `translate3d(${metrics.x}px, ${metrics.y}px, 0)`;
      indicator.style.opacity = "1";
      if (instant) {
        // Force style flush so the next update animates smoothly.
        void indicator.offsetWidth;
        indicator.style.transition = "";
      }
    };

    const currentMetrics = measure(active);
    const activeIdx = tabIndex(active, links);
    const prev = readState();
    clearState();

    // If coming from a sibling tab, start the pill at the old tab and glide to the new one.
    if (prev && !reduced() && typeof prev.index === "number" && links[prev.index] && prev.index !== activeIdx) {
      place(measure(links[prev.index]), true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          place(currentMetrics, false);
        });
      });
    } else {
      place(currentMetrics, true);
    }

    // Clean up fallback entrance attribute after animation settles
    if (root.dataset.tabAnim) {
      setTimeout(() => { delete root.dataset.tabAnim; }, 520);
    }

    // Record navigation direction & start pill glide on click
    links.forEach((link, idx) => {
      link.addEventListener("pointerenter", () => prefetch(link.href), { passive: true });
      link.addEventListener("focus", () => prefetch(link.href), { passive: true });
      link.addEventListener("click", event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        const target = new URL(link.href, window.location.href);
        if (target.origin !== window.location.origin) return;
        if (target.pathname === window.location.pathname && target.search === window.location.search) {
          return;
        }
        const dir = idx > activeIdx ? "forward" : idx < activeIdx ? "back" : "";
        if (dir) {
          root.dataset.navDir = dir;
        }
        saveState({ index: activeIdx, dir });
        if (!reduced()) {
          place(measure(link), false);
        }
      });
    });

    // Keep indicator aligned when resizing or switching mobile wrap layout
    let resizeRaf;
    window.addEventListener("resize", () => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => place(measure(active), true));
    });

    // Reset pill cleanly when restored from bfcache (Back/Forward button)
    window.addEventListener("pageshow", event => {
      if (event.persisted) {
        delete root.dataset.tabAnim;
        place(measure(active), true);
      }
    });
  });
})();
