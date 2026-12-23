// TradeLog service worker (Aşama 2, Kart 8: güvenli güncelleme akışı — A2-07).
//
// BUILD_ASSETS / BUILD_ID: the build (vite.config.mjs → dist/sw.js) replaces the two empty values
// below with every compiled file (JS chunks incl. lazy Cropper/SheetJS, CSS, fonts) and a hash of
// the whole build (index.html included). Kept empty in this source file; with an empty list the
// worker precaches only the shell. Because BUILD_ID changes with every build, dist/sw.js changes
// byte-wise whenever anything (even only index.html) changes, so the browser installs a new worker.
//
// Update flow (why it is safe to deploy a new build while a tab is open on the old one):
//  1. install: the new build's assets are precached FIRST, then the shell (index.html …), both with
//     cache:'reload' (bypasses a stale HTTP cache). The cache therefore never holds a new index.html
//     whose chunks are missing. If precaching fails the install fails and the old worker keeps
//     serving (the browser retries on the next visit) — no half-filled cache gets activated.
//  2. activate: hashed files under assets/ are kept for ONE extra build (current ∪ previous; the
//     previous list is stored in the cache under PRECACHE_RECORD). An open tab of the previous
//     build can still lazy-load its Excel/crop chunks after the new worker took control, even
//     though GitHub Pages no longer serves them; older builds' files are dropped.
//  3. fetch: assets/* are content-hashed (immutable) → cache-first. Everything else same-origin →
//     network-first with cache fallback when offline. index.html / navigations are NOT written to
//     the cache at runtime: the offline shell is always the one precached together with its assets.
//  4. The page (src/pwa/sw-update.js) shows "Yeni sürüm hazır — YENİLE" when a new worker takes
//     control of an already-controlled tab; nothing is reloaded automatically (no data loss).
// The worker never touches IndexedDB/localStorage (user data). Cross-origin requests are not touched.
const CACHE_NAME = 'tradelog-v4';
const SHELL = ['./', './index.html', './manifest.json'];
const BUILD_ASSETS = [];
const BUILD_ID = '';
const PRECACHE_RECORD = './__tradelog-precache.json';

const href = (p) => new URL(p, self.location.href).href;
const ASSETS_SCOPE = href('./assets/');
const HTML_URLS = new Set([href('./'), href('./index.html')]);
const fresh = (p) => new Request(p, { cache: 'reload' });

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(BUILD_ASSETS.map(fresh));
    await cache.addAll(SHELL.map(fresh));
  })());
  self.skipWaiting();
});

async function readRecord(cache) {
  try {
    const res = await cache.match(PRECACHE_RECORD);
    return res ? await res.json() : null;
  } catch (_) { return null; }
}

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)));
    if (!BUILD_ASSETS.length) return;
    const cache = await caches.open(CACHE_NAME);
    const prev = await readRecord(cache);
    // No record (first install, or a worker from before Kart 8): delete nothing this time.
    if (prev && Array.isArray(prev.assets)) {
      const keep = new Set([...BUILD_ASSETS, ...(prev.buildId === BUILD_ID ? [] : prev.assets)].map(href));
      for (const req of await cache.keys()) {
        if (req.url.startsWith(ASSETS_SCOPE) && !keep.has(req.url)) await cache.delete(req);
      }
    }
    await cache.put(PRECACHE_RECORD, new Response(JSON.stringify({ buildId: BUILD_ID, assets: BUILD_ASSETS }),
      { headers: { 'Content-Type': 'application/json' } }));
  })());
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.url.startsWith(ASSETS_SCOPE)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  const isHtml = req.mode === 'navigate' || HTML_URLS.has(url.origin + url.pathname);
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && !isHtml) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: isHtml }).then(r => r || caches.match('./index.html')))
  );
});
