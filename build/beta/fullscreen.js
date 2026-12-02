/* RBC27 mobile fullscreen controls for the Vercel beta only.
   Installed iOS Home Screen apps are already browser-chrome-free; ordinary
   iPhone Safari cannot fullscreen arbitrary HTML/canvas content. */
(() => {
  "use strict";
  const urlPath = location.pathname;
  if (urlPath !== "/play" && urlPath !== "/" && urlPath !== "/beta/index.html") return;

  const ua = navigator.userAgent || "";
  const ios = /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints) > 1);
  const android = /Android/i.test(ua);
  if (!ios && !android) return;

  const standalone = () => Boolean(navigator.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: fullscreen)")?.matches);
  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const enterFullscreen = document.documentElement.requestFullscreen ||
    document.documentElement.webkitRequestFullscreen;
  const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
  const canFullscreen = () => Boolean(enterFullscreen &&
    (document.fullscreenEnabled !== false || document.webkitFullscreenEnabled === true));

  function protectFromGameControls(node) {
    for (const type of ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"]) {
      node.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
    }
  }
  function showInstallHelp() {
    if (document.getElementById("rbc27-install-help")) return;
    const cover = document.createElement("div");
    cover.id = "rbc27-install-help";
    cover.setAttribute("role", "presentation");
    Object.assign(cover.style, {
      position: "fixed", inset: "0", zIndex: "2147483646",
      background: "rgba(0,0,0,.78)", display: "grid", placeItems: "center",
      padding: "max(18px, env(safe-area-inset-top, 0px)) 18px",
      fontFamily: "system-ui, sans-serif", color: "#f7fbff"
    });
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "rbc27-install-title");
    Object.assign(dialog.style, {
      background: "#17243a", border: "1px solid #7e94b8",
      borderRadius: "14px", width: "min(100%, 390px)", padding: "22px",
      boxShadow: "0 10px 48px #000a", lineHeight: "1.6", maxHeight: "85dvh", overflowY: "auto"
    });
    const heading = document.createElement("h2");
    heading.id = "rbc27-install-title";
    heading.textContent = ios ? "Fullscreen on iPhone" : "Fullscreen on Android";
    Object.assign(heading.style, { fontSize: "21px", margin: "0 0 10px" });
    const info = document.createElement("p");
    info.textContent = ios
      ? "iPhone Safari cannot hide its toolbars using a webpage button. Open RBC27 in Safari, tap Share, select Add to Home Screen, enable Open as Web App, then tap Add. Launch RBC27 from its new Home Screen icon. To avoid your key being bound to the Safari tab instead, install the app BEFORE activating your tester key."
      : "Your browser did not allow fullscreen. In Chrome, open the menu, choose Install app or Add to Home screen, then launch RBC27 using its new icon.";
    Object.assign(info.style, { color: "#d9e3f5", fontSize: "14px", margin: "0 0 18px" });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Got it";
    Object.assign(close.style, {
      border: "none", borderRadius: "8px", background: "#79a9ff", color: "#081629",
      fontSize: "15px", fontWeight: "800", padding: "12px 18px", width: "100%",
      cursor: "pointer"
    });
    const dismiss = () => { cover.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (event) => { if (event.key === "Escape") dismiss(); };
    close.addEventListener("click", dismiss);
    cover.addEventListener("click", (event) => { if (event.target === cover) dismiss(); });
    document.addEventListener("keydown", onKey);
    dialog.append(heading, info, close);
    cover.appendChild(dialog);
    protectFromGameControls(cover);
    document.body.appendChild(cover);
    close.focus();
  }

  function createGameButton() {
    if (standalone() || document.getElementById("rbc27-fullscreen-button")) return;
    const style = document.createElement("style");
    style.textContent = [
      "#rbc27-fullscreen-button{position:fixed;z-index:2147483645;",
      "top:calc(env(safe-area-inset-top, 0px) + 9px);",
      "right:calc(env(safe-area-inset-right, 0px) + 9px);",
      "min-height:36px;max-width:145px;padding:6px 11px;",
      "background:rgba(11,20,38,.87);color:#fff;border:1px solid #9dbcf0;",
      "border-radius:9px;font:700 12px system-ui,sans-serif;",
      "cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
      "#rbc27-fullscreen-button:focus-visible{outline:2px solid #fff;outline-offset:2px}",
      "html:fullscreen,html:-webkit-full-screen{background:#000}"
    ].join("");
    document.head.appendChild(style);
    const button = document.createElement("button");
    button.id = "rbc27-fullscreen-button";
    button.type = "button";
    button.setAttribute("aria-label", "Toggle mobile fullscreen");
    const update = () => {
      button.textContent = fullscreenElement() ? "Exit fullscreen" : "⛶ Fullscreen";
      if (standalone()) button.hidden = true;
    };
    button.addEventListener("click", () => {
      // No async work before requestFullscreen: a direct tap is required.
      if (fullscreenElement() && exitFullscreen) {
        Promise.resolve(exitFullscreen.call(document)).catch(showInstallHelp);
      } else if (canFullscreen()) {
        try {
          Promise.resolve(enterFullscreen.call(document.documentElement))
            .then(update).catch(showInstallHelp);
        } catch { showInstallHelp(); }
      } else {
        showInstallHelp();
      }
    });
    protectFromGameControls(button);
    document.body.appendChild(button);
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    update();
  }

  function createLoginTip() {
    // iOS Home Screen apps can use separate storage from Safari. Warn BEFORE
    // first-use activation, or a tester may lock their key to the browser tab.
    if (!ios || standalone() || document.getElementById("rbc27-ios-install-tip")) return;
    const tip = document.createElement("p");
    tip.id = "rbc27-ios-install-tip";
    tip.style.fontSize = "13px";
    tip.style.color = "#e7d59a";
    tip.textContent = "Using iPhone? Install RBC27 to your Home Screen BEFORE entering your key to play without the Safari toolbar. ";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "How to install";
    Object.assign(button.style, {
      display: "inline-block", width: "auto", minHeight: "34px", margin: "6px 0",
      padding: "5px 10px", fontSize: "13px", fontWeight: "700",
      background: "#324d76", color: "#fff", borderRadius: "6px"
    });
    button.addEventListener("click", showInstallHelp);
    tip.appendChild(button);
    const form = document.getElementById("beta-form");
    if (form) form.before(tip);
  }

  function init() {
    if (urlPath === "/play") createGameButton();
    else createLoginTip();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
