// Network-first for same-origin GETs (always get the latest files when online),
// cache fallback for offline. Cross-origin requests are not touched.
// BUILD_ASSETS: the build (vite.config.mjs → dist/sw.js) replaces the empty list below with every
// compiled file (JS chunks incl. lazy Cropper/SheetJS, CSS, fonts) so they are precached on install
// and the app — styles, fonts, crop and Excel — works offline after the first online visit.
// Kept empty in this source file; with an empty list the worker caches only the shell, as before.
const CACHE_NAME = 'tradelog-v4';
const SHELL = ['./', './index.html', './manifest.json'];
const BUILD_ASSETS = [];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => Promise.all([
    c.addAll(SHELL).catch(() => {}),
    c.addAll(BUILD_ASSETS).catch(() => {}),
  ])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)));
    // Hashed files of older builds (assets/*) that are no longer in BUILD_ASSETS are dropped.
    if (BUILD_ASSETS.length) {
      const keep = new Set(BUILD_ASSETS.map(a => new URL(a, self.location.href).href));
      const scope = new URL('./assets/', self.location.href).href;
      const cache = await caches.open(CACHE_NAME);
      for (const req of await cache.keys()) {
        if (req.url.startsWith(scope) && !keep.has(req.url)) await cache.delete(req);
      }
    }
  })());
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
