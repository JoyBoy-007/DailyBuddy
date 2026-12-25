(() => {
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const saved = document.querySelector(".messages .success");
  const tag = saved && [...saved.classList].find(name => name.startsWith("saved-"));
  const card = tag && document.getElementById("meal-" + tag.slice(6));

  // The server adds the receipt only after a successful attendance update.
  function reveal(element, play) {
    if (!element || !motion.matches) return;
    if (!("IntersectionObserver" in window)) return play();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (motion.matches) play();
    });
    observer.observe(element);
  }

  reveal(card, () => card.classList.add("just-saved"));

  const ring = document.querySelector(".energy-ring");
  const arc = ring?.querySelector("circle[pathLength], circle[stroke-dasharray]");
  if (!arc) return;
  const end = parseFloat(arc.getAttribute("stroke-dasharray"));
  let start = 0;
  // Keep just the last displayed percentage in this tab, across Django redirects.
  try {
    const key = "dailybuddy.lastRing";
    const previous = JSON.parse(sessionStorage.getItem(key));
    const scope = ring.dataset.progressKey;
    if (previous?.scope === scope && Number.isFinite(previous.value)) start = previous.value;
    sessionStorage.setItem(key, JSON.stringify({scope, value: end}));
  } catch {
    // The server-rendered value still works with storage disabled.
  }
  if (start === end || !arc.animate) return;
  reveal(ring, () => {
    const fill = arc.animate([
      {strokeDasharray: start + " 100"},
      {strokeDasharray: end + " 100"}
    ], {duration: 900, easing: "cubic-bezier(.22,.75,.22,1)"});
    const stop = () => fill.cancel();
    motion.addEventListener("change", stop);
    fill.finished.catch(() => {}).finally(() => motion.removeEventListener("change", stop));
  });
})();
