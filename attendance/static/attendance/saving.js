(() => {
  const notice = document.createElement("div");
  notice.className = "save-notice";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  document.body.append(notice);
  let timer;
  document.addEventListener("submit", event => {
    const form = event.target;
    if (event.defaultPrevented || form.method !== "post") return;
    if (form.getAttribute("aria-busy") === "true") {
      event.preventDefault();
      return;
    }
    if (!navigator.onLine && !["127.0.0.1", "localhost"].includes(location.hostname)) {
      event.preventDefault();
      notice.textContent = "You’re offline. Reconnect and try again.";
      notice.hidden = false;
      return;
    }
    form.setAttribute("aria-busy", "true");
    timer = setTimeout(() => {
      notice.textContent = form.enctype === "multipart/form-data" ? "Processing…" : "Working…";
      notice.hidden = false;
    }, 300);
  });
  window.addEventListener("pageshow", () => {
    clearTimeout(timer);
    notice.hidden = true;
    document.querySelectorAll('form[aria-busy="true"]').forEach(form => form.removeAttribute("aria-busy"));
  });
})();
