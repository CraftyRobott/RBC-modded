const CACHE_NAME = "rbc-modded-offline-v1";
const BASE = new URL("./", self.registration.scope);
const GAME_FILES = [
  "build/index.html",
  "build/poki-sdk.js",
  "build/html5game/Achievements.txt",
  "build/html5game/Charities.txt",
  "build/html5game/Cities_CO.txt",
  "build/html5game/Colleges.txt",
  "build/html5game/Editor.json",
  "build/html5game/EpilogueValues_CO.txt",
  "build/html5game/Hobbies_CO.txt",
  "build/html5game/LanguageUS.txt",
  "build/html5game/LanguageUS_CO.txt",
  "build/html5game/MajorMinor_CO.txt",
  "build/html5game/Names_F0.txt",
  "build/html5game/Names_F1.txt",
  "build/html5game/Names_L.txt",
  "build/html5game/PlayerRecords.txt",
  "build/html5game/ProTeams_CO.txt",
  "build/html5game/RetroBowl.js",
  "build/html5game/RetroBowl_texture_0.png",
  "build/html5game/RetroBowl_texture_1.png",
  "build/html5game/RetroBowl_texture_2.png",
  "build/html5game/RetroBowl_texture_3.png",
  "build/html5game/Shopping.txt",
  "build/html5game/Teams.txt",
  "build/html5game/Traits_CO.txt",
  "build/html5game/snd_audible.ogg",
  "build/html5game/snd_audience_dis.ogg",
  "build/html5game/snd_audience_fg.ogg",
  "build/html5game/snd_audience_idle.ogg",
  "build/html5game/snd_beep.ogg",
  "build/html5game/snd_beep2.ogg",
  "build/html5game/snd_bounce.ogg",
  "build/html5game/snd_click.ogg",
  "build/html5game/snd_co_brass1.ogg",
  "build/html5game/snd_co_brass2.ogg",
  "build/html5game/snd_co_brass3.ogg",
  "build/html5game/snd_co_brass4.ogg",
  "build/html5game/snd_drink.ogg",
  "build/html5game/snd_error.ogg",
  "build/html5game/snd_kick.ogg",
  "build/html5game/snd_oof1.ogg",
  "build/html5game/snd_oof2.ogg",
  "build/html5game/snd_oof3.ogg",
  "build/html5game/snd_post.ogg",
  "build/html5game/snd_purchase.ogg",
  "build/html5game/snd_starrating.ogg",
  "build/html5game/snd_success.ogg",
  "build/html5game/snd_tackle.ogg",
  "build/html5game/snd_throw.ogg",
  "build/html5game/snd_timeout.ogg",
  "build/html5game/splash.png",
  "build/html5game/test_content.js",
  "build/html5game/test_content.txt",
  "build/html5game/test_full_build.txt",
  "build/html5game/uph_poki.js",
  "build/html5game/sound/worklets/audio-worklet.js",
  "build/html5game/v2/Competitions_CO.txt",
  "build/html5game/v2/Conferences_CO.txt",
  "build/html5game/v2/Rounds_CO.txt",
  "build/html5game/v2/Schedule_CO.txt",
  "build/html5game/v2/Teams_CO.txt",
  "build/html5game/v2/uniforms_default_CO.txt"
];
const SHELL_FILES = ["./","./index.html","./manifest.json"];
const absolute = path => new URL(path, BASE).toString();
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_FILES.map(absolute));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("rbc-modded-offline-") && key !== CACHE_NAME) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("message", event => {
  const port = event.ports && event.ports[0];
  const reply = data => { try { port && port.postMessage(data); } catch {} };
  if (event.data?.type === "STATUS") {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      let cached = 0, bytes = 0, totalBytes = 0;
      for (const path of GAME_FILES) {
        const url = absolute(path);
        const response = await cache.match(url);
        if (response) { cached++; const blob = await response.clone().blob(); bytes += blob.size; }
      }
      reply({type:"STATUS",cached,total:GAME_FILES.length,bytes,totalBytes:23490494});
    })());
  }
  if (event.data?.type === "DOWNLOAD_GAME") {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      let done = 0, bytes = 0, failed = 0;
      for (const path of GAME_FILES) {
        const url = absolute(path);
        try {
          let response = null;
          try {
            response = await fetch(url, {cache:"reload"});
            if (!response.ok) throw new Error("HTTP " + response.status);
            await cache.put(url, response.clone());
          } catch (networkError) {
            response = await cache.match(url);
            if (!response) throw networkError;
          }
          const blob = await response.clone().blob(); bytes += blob.size;
        } catch (error) { failed++; }
        done++;
        reply({type:"PROGRESS",done,total:GAME_FILES.length,bytes,totalBytes:23490494});
      }
      reply({type:"COMPLETE",done,total:GAME_FILES.length,bytes,totalBytes:23490494,failed});
    })());
  }
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && new URL(request.url).pathname.startsWith(new URL(BASE).pathname)) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      if (request.mode === "navigate") return (await cache.match(absolute("./index.html"))) || Response.error();
      return Response.error();
    }
  })());
});
