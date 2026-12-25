(() => {
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .catch(error => console.warn("DailyBuddy offline screen unavailable", error));
  }

  const panel = document.querySelector(".install-panel");
  if (!panel) return;
  const button = panel.querySelector("#install-app");
  const help = panel.querySelector("#install-help");
  let pending;

  if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) {
    panel.hidden = true;
    return;
  }
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    pending = event;
    button.hidden = false;
    help.hidden = true;
  });
  window.addEventListener("appinstalled", () => {
    pending = null;
    panel.hidden = true;
  });
  button.addEventListener("click", async () => {
    if (!pending) return;
    const event = pending;
    pending = null;
    button.hidden = true;
    help.hidden = false;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") panel.hidden = true;
    } catch {
      help.open = true;
    }
  });
})();
