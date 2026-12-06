const PREFIX = "safwat-public-brand-";
const CACHE = PREFIX + "61";
const assets = new Set(["apple-touch.png","icon-192.png","icon-512.png","maskable-512.png","favicon.png","share.png"]
  .map(name => "/brand/pwa-61/" + name));

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE)
    .map(name => caches.delete(name)));
  await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.destination !== "image" || url.origin !== self.location.origin ||
      url.search || !assets.has(url.pathname) || request.headers.has("authorization") || request.headers.has("range")) return;

  event.respondWith((async () => {
    const publicRequest = new Request(url.href, {credentials: "omit", redirect: "error"});
    const cache = await caches.open(CACHE).catch(() => null);
    const cached = await cache?.match(publicRequest).catch(() => null);
    if (cached) return cached;
    const response = await fetch(publicRequest);
    if (response.status === 200 && response.headers.get("content-type")?.startsWith("image/png") &&
        response.headers.get("cache-control")?.includes("immutable")) {
      await cache?.put(publicRequest, response.clone()).catch(() => {});
    }
    return response;
  })());
});
