(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const ease = "cubic-bezier(.22,1,.36,1)";
  if (!Element.prototype.animate) return;

  function animate(element, frames, duration, delay = 0) {
    if (reduced.matches) return;
    element.animate(frames, { duration, delay, easing: ease, fill: "backwards" });
  }

  // Leave real values visible without JS and animate only bars that have data.
  if (!reduced.matches && "IntersectionObserver" in window && document.querySelector(".bars")) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.querySelectorAll("i.logged").forEach((bar, i) => {
          animate(bar, [
            { transformOrigin: "bottom", transform: "scaleY(0)" },
            { transformOrigin: "bottom", transform: "scaleY(1)" },
          ], 520, i * 22);
        });
      }
    });
    document.querySelectorAll(".trends .bars").forEach(chart => observer.observe(chart));
  }

  const board = document.querySelector("[data-board]");
  if (!board) return;
  const rows = Array.from(board.querySelectorAll("[data-member]"));
  const key = "dailybuddy.standings";
  const id = board.dataset.board;

  function showStandings() {
    const positions = {};
    let previous = {};
    rows.forEach(({ dataset }, index) => {
      positions[dataset.member] = { index, rank: dataset.rank };
    });
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved?.id === id && saved.positions) previous = saved.positions;
      sessionStorage.setItem(key, JSON.stringify({ id, positions }));
    } catch {
      // Storage is optional. The server already rendered the final order.
    }
    if (reduced.matches) return;
    const height = rows[0]?.offsetHeight || 0;
    rows.forEach((row, index) => {
      const last = previous[row.dataset.member];
      const changed = last && last.rank !== row.dataset.rank;
      const shift = last ? Math.max(-2, Math.min(2, last.index - index)) * height : 10;
      const delay = last ? 0 : Math.min(index, 6) * 40;
      if (shift) {
        animate(row, [
          { opacity: 0.3, transform: "translateY(" + shift + "px)" },
          { opacity: 1, transform: "translateY(0)" },
        ], 420, delay);
      }
      if (changed) {
        animate(row.querySelector(".rank-badge"), [
          { transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" },
        ], 440, 150);
      }
      row.querySelectorAll(".meter .filled").forEach((segment, i) => {
        animate(segment, [{ opacity: 0 }, { opacity: 1 }], 250, delay + i * 50);
      });
    });
  }

  showStandings();
})();
