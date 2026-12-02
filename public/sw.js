// The build replaces these two markers (see precacheBuildAssets in vite.config.ts).
const BUILD_ASSETS = /*__BUILD_ASSETS__*/ [];
const BUILD_ID = /*__BUILD_ID__*/ "dev";
const CACHE = `balmbench-shell-${BUILD_ID}`;
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./favicon.svg", "./icons/icon.svg", "./brand/hnf-emblem.svg", "./brand/hnf-badge.svg", "./brand/hnf-lockup.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // The app bundle is required for offline use: if it cannot be cached, fail the install and keep the old worker.
      await cache.addAll(BUILD_ASSETS);
      await Promise.all(
        SHELL.map(async (url) => {
          try {
            await cache.add(url);
          } catch {
            /* A missing optional asset should not block offline use of the shell. */
          }
        }),
      );
      await self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  // Each build has its own cache, so old hashed bundles are dropped instead of piling up.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("balmbench-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        // Only a page navigation falls back to the app shell. A missing script must not be answered with HTML.
        if (request.mode === "navigate") {
          const index = (await caches.match("./index.html")) || (await caches.match("./"));
          if (index) return index;
        }
        return new Response("BalmBench is offline and this file is not cached yet.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }),
  );
});
