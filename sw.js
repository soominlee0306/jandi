// Service worker for offline use.
// Opens instantly from the saved files and fetches new ones in the background when online
// (they show up the next time the app opens). Add any new file to ASSETS.

const CACHE = 'jandi-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/store.js',
  './js/dates.js',
  './js/stats.js',
  './js/wheel.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const fromNetwork = fetch(req)
      .then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(fromNetwork);
      return cached;
    }
    const res = await fromNetwork;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
    return Response.error();
  })());
});

// Settings → Check for updates: download every file and swap them in only if all succeed.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'refresh') return;
  const port = event.ports[0];
  event.waitUntil((async () => {
    try {
      const fresh = await Promise.all(ASSETS.map(async (url) => {
        const res = await fetch(url, { cache: 'reload' });
        if (!res.ok) throw new Error(url);
        return [url, res];
      }));
      const cache = await caches.open(CACHE);
      await Promise.all(fresh.map(([url, res]) => cache.put(url, res)));
      port?.postMessage({ ok: true });
    } catch {
      port?.postMessage({ ok: false });
    }
  })());
});
