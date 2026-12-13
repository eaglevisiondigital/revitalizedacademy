(() => {
  "use strict";

  const help = document.getElementById("install-help");
  const install = document.getElementById("install");
  const manual = document.getElementById("install-manual");
  let prompt;

  if (navigator.standalone) help.hidden = true;

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    prompt = event;
    install.hidden = false;
    manual.hidden = true;
  });

  window.addEventListener("appinstalled", () => {
    help.hidden = true;
  });

  install.addEventListener("click", async () => {
    const event = prompt;
    if (!event) return;
    prompt = undefined;
    install.hidden = true;
    try {
      const result = await event.prompt();
      help.hidden = result.outcome === "accepted";
    } catch {
      help.hidden = false;
    } finally {
      manual.hidden = help.hidden;
    }
  });
})();
