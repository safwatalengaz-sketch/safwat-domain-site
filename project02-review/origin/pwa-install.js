(() => {
  const button = document.getElementById("install-safwat");
  const help = document.getElementById("install-safwat-help");
  if (!button || !help) return;

  const media = matchMedia("(display-mode: standalone)");
  const installed = () => media.matches || navigator.standalone === true;
  const iphoneSafari = /iPhone|iPod/.test(navigator.userAgent) &&
    /Version\/[\d.]+.*Safari\//.test(navigator.userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
  let prompt;
  const refresh = () => {
    button.hidden = location.pathname !== "/" || installed() || !(prompt || iphoneSafari);
  };
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    prompt = event;
    refresh();
  });
  window.addEventListener("appinstalled", () => { prompt = undefined; refresh(); });
  window.addEventListener("popstate", refresh);
  window.navigation?.addEventListener("currententrychange", refresh);
  media.addEventListener("change", refresh);
  button.addEventListener("click", async () => {
    if (!prompt) {
      if (iphoneSafari && typeof help.showModal === "function") help.showModal();
      return;
    }
    const pending = prompt;
    prompt = undefined;
    refresh();
    try { await pending.prompt(); } catch { /* The browser may withdraw the prompt. */ }
  });
  let path = location.pathname;
  if (iphoneSafari) setInterval(() => {
    if (path !== location.pathname) { path = location.pathname; refresh(); }
  }, 750);
  refresh();

  if ("serviceWorker" in navigator && location.origin === "https://safwatalengaz.com") {
    navigator.serviceWorker.register("/pwa-worker.js", {scope: "/", updateViaCache: "none"})
      .catch(error => console.warn("تعذّر تشغيل تحديثات الموقع", error.name));
  }
})();
