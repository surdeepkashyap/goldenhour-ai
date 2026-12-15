const CACHE_NAME = "goldenhour-static-v2";
const PRECACHE_URLS = ["/", "/demo", "/er-dashboard", "/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // NEVER cache dynamic API endpoints, SSE streams, or third-party map tiles in SW cache
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  // Network-first for HTML navigation & scripts, falling back to cache when offline
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (
          response &&
          response.ok &&
          (url.pathname === "/" ||
            url.pathname === "/demo" ||
            url.pathname === "/er-dashboard" ||
            url.pathname.startsWith("/_next/static/") ||
            url.pathname.startsWith("/assets/"))
        ) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match("/")))
  );
});
