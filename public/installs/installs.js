// Shows the steps for the device this page is opened on. Without this script
// the page still works: every device's steps are open.
(() => {
  const agent = navigator.userAgent;
  const isIos =
    /iphone|ipad|ipod/i.test(agent) ||
    // iPadOS reports itself as a Mac with touch.
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const device = isIos ? "ios" : /android/i.test(agent) ? "android" : "pc";
  // Pages opened inside WhatsApp, Instagram, Facebook... cannot install.
  const isInApp =
    /; wv\)|FBAN|FBAV|Instagram/.test(agent) ||
    (isIos && !/safari\//i.test(agent));

  const guides = document.getElementById("guides");
  const status = document.getElementById("status");
  const mine = guides.querySelector(`[data-device="${device}"]`);
  const button = mine.querySelector("[data-install]");
  const say = (message) => {
    status.textContent = message;
    status.hidden = false;
  };

  guides.prepend(mine);
  guides.querySelectorAll("details").forEach((guide) => {
    guide.open = guide === mine;
  });
  // The browser's own install dialog works only through a button, and only
  // once the browser offers it. Until then the steps are the way.
  document.querySelectorAll("[data-install]").forEach((item) => {
    item.hidden = true;
  });

  if (isInApp) {
    const note = mine.querySelector("[data-in-app]");
    if (note) note.hidden = false;
    document.getElementById("open-chrome").href =
      `intent://${location.host}/installs#Intent;scheme=https;package=com.android.chrome;end`;
  }
  if (
    window.matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true
  ) {
    say("Connect is already installed on this device.");
  }

  let offer = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    if (!button) return;
    event.preventDefault();
    offer = event;
    button.hidden = false;
  });
  button?.addEventListener("click", async () => {
    const current = offer;
    offer = null;
    button.hidden = true;
    await current?.prompt();
  });
  window.addEventListener("appinstalled", () => {
    say(
      device === "android"
        ? "Installed. Open Connect from your home screen and sign in."
        : "Installed. Open Connect from your apps and sign in.",
    );
  });
})();
