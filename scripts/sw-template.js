/* MINE NOTE service worker. Generated at build time from scripts/sw-template.js. */
const VERSION = "__VERSION__";
const SHELL = `mn-shell-${VERSION}`;
const PAGES = "mn-pages";
const ASSETS = "mn-assets";
const STATIC = "mn-static";
const ROUTES = ["/", "/documents", "/books", "/tutor", "/practice", "/library", "/progress", "/settings", "/offline"];
const PUBLIC_ASSETS = ["/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png", "/manifest.webmanifest", "/pdf.worker.min.mjs"];

// Collect the hashed JS/CSS/font files a page needs so the whole app shell works offline.
async function precacheRoute(cache, staticCache, route) {
  const res = await fetch(route, { cache: "no-store", credentials: "same-origin" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(route, res);
  const assets = new Set(html.match(/\/_next\/static\/[^"'\s\\)]+/g) || []);
  await Promise.all([...assets].map(async (u) => {
    if (await staticCache.match(u)) return;
    try { const r = await fetch(u); if (r.ok) await staticCache.put(u, r); } catch { /* ignore */ }
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const staticCache = await caches.open(STATIC);
    await Promise.all(ROUTES.map((r) => precacheRoute(cache, staticCache, r).catch(() => {})));
    await Promise.all(PUBLIC_ASSETS.map(async (u) => { try { const r = await fetch(u, { cache: "no-store" }); if (r.ok) await cache.put(u, r); } catch { /* ignore */ } }));
  })());
  // Do not skipWaiting automatically: the page shows an "update available" prompt instead,
  // so an update never reloads the app in the middle of writing.
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("mn-shell-") && k !== SHELL).map((k) => caches.delete(k)));
    // Pages cached by an old version reference old JS files; drop them so they are refetched.
    await caches.delete(PAGES);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "SKIP_WAITING") self.skipWaiting();
  if (msg.type === "WARM" && Array.isArray(msg.urls)) {
    // Cache pages of documents / notebooks so they open offline later.
    event.waitUntil((async () => {
      const cache = await caches.open(PAGES);
      const staticCache = await caches.open(STATIC);
      for (const u of msg.urls.slice(0, 400)) {
        if (await cache.match(u)) continue;
        try { await precacheRoute(cache, staticCache, u); } catch { /* offline or gone */ }
      }
    })());
  }
  if (msg.type === "VERSION" && event.ports[0]) event.ports[0].postMessage(VERSION);
});

async function networkFirstPage(request) {
  const url = new URL(request.url);
  const key = url.pathname;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(request, { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const cache = await caches.open(ROUTES.includes(key) ? SHELL : PAGES);
      cache.put(key, res.clone());
    }
    return res;
  } catch {
    const hit = (await caches.match(key, { ignoreSearch: true }));
    if (hit) return hit;
    return (await caches.match("/offline")) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function cacheFirst(request, cacheName) {
  const hit = await caches.match(request, { ignoreSearch: cacheName === ASSETS });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) (await caches.open(cacheName)).put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  const net = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch third-party requests
  if (url.pathname.startsWith("/api/")) return; // AI calls always go to the network
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return; // client navigations fall back to full page loads when offline

  if (request.mode === "navigate") { event.respondWith(networkFirstPage(request)); return; }
  if (url.pathname.startsWith("/_next/static/")) { event.respondWith(cacheFirst(request, STATIC)); return; }
  if (url.pathname.startsWith("/tesseract/")) { event.respondWith(cacheFirst(request, ASSETS)); return; }
  if (/\.(png|svg|ico|webmanifest|mjs|js|css|woff2?)$/.test(url.pathname)) { event.respondWith(staleWhileRevalidate(request)); return; }
});
