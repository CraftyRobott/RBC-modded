(() => {
  // Keep local desktop/Electron and normal development builds completely unchanged.
  if (location.pathname !== "/play") return;

  // Fail closed visually while the server checks activation and returns the tester name.
  const cover = document.createElement("div");
  cover.id = "rbc27-beta-cover";
  Object.assign(cover.style, { position: "fixed", inset: "0", zIndex: "2147483646",
    background: "#0a1120", color: "#dce7ff", display: "grid", placeItems: "center",
    font: "700 16px system-ui", textAlign: "center", padding: "20px" });
  cover.textContent = "Verifying tester access…";
  document.documentElement.appendChild(cover);

  function androidWebViewTick() {
    if (!/Android/i.test(navigator.userAgent) ||
        document.getElementById("rbc27-android-tick")) return;
    // Extremely small compositor animation. This is best-effort, NOT a guarantee
    // that Android will disable power-saving or WebView throttling.
    const style = document.createElement("style");
    style.textContent = "@keyframes rbc27-tick{from{transform:translate3d(0,0,0)}to{transform:translate3d(.45px,0,0)}}" +
      "#rbc27-android-tick{position:fixed;top:0;left:0;width:1px;height:1px;" +
      "pointer-events:none;opacity:.001;background:#fff;z-index:0;" +
      "will-change:transform;animation:rbc27-tick 1s linear infinite alternate}";
    document.head.appendChild(style);
    const pixel = document.createElement("div");
    pixel.id = "rbc27-android-tick";
    pixel.setAttribute("aria-hidden", "true");
    document.documentElement.appendChild(pixel);
  }
  async function verify() {
    const response = await fetch("/api/beta/session", { credentials: "same-origin", cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      // Expiration or a missing cookie is NOT proof a tester was revoked.
      // The endpoint supplies the distinction after server verification.
      const failure = await response.json().catch(() => ({}));
      const reason = failure.reason === "revoked" ? "revoked" : "login";
      location.replace("/?reason=" + reason);
      return null;
    }
    if (!response.ok) throw new Error("Session verification unavailable");
    return response.json();
  }
  let loaded = false;
  async function startOrCheck() {
    try {
      const session = await verify();
      if (!session) return;
      if (!loaded) {
        androidWebViewTick();
        loaded = true;
      }
      cover.remove();
    } catch {
      cover.textContent = "Unable to verify your beta access. Reconnect to the internet and reload.";
      document.documentElement.appendChild(cover);
    }
  }
  startOrCheck();
  // Revocation takes effect while the tester is playing, not only after restart.
  setInterval(() => { if (document.visibilityState === "visible") startOrCheck(); }, 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") startOrCheck();
  });
})();
