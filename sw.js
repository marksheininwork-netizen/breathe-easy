// Offline support: the app shell is cached; forecasts require a network connection; cached readings are not treated as current.
const CACHE = "breathe-easy-v3-checkpoint.1";
const SHELL = ["./", "index.html", "roadmap.html", "css/style.css", "js/app.js?v=checkpoint-20261226", "js/risk.js", "js/api.js?v=checkpoint-20261226", "js/content.js", "js/chart.js", "js/compare.js?v=checkpoint-20261226", "icon.svg", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
