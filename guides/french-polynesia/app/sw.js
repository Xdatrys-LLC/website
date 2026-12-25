// Keeps the French Polynesia guide working from its home screen icon without signal (2026-12-16).
// "guide" in the cache is put there by index.html, only after download.js has allowed it.
const CACHE = "xd-guide-french-polynesia", BASE = "/guides/french-polynesia/app/";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add(BASE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname === BASE + "guide") {
    e.respondWith(caches.match(BASE + "guide").then((r) => r || Response.redirect(BASE + location.search, 302)));
  } else if (u.pathname === BASE) {
    e.respondWith(fetch(e.request).catch(() => caches.match(BASE)));
  }
});
