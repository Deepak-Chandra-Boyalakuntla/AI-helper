const SHELL_CACHE = 'resqnet-shell-v1';
const DATA_CACHE = 'resqnet-data-v1';
const TILE_CACHE = 'resqnet-map-tiles-v1';
const MAX_CACHED_TILES = 150;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
];

const CACHEABLE_API_PATHS = [
  '/api/alerts',
  '/api/shelters',
  '/api/emergency-contacts',
  '/api/map/shelters',
  '/api/map/incidents',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, DATA_CACHE, TILE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimTileCache() {
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  if (keys.length > MAX_CACHED_TILES) {
    const excess = keys.length - MAX_CACHED_TILES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept or fake live health/connectivity checks
  if (url.pathname === '/api/health') return;

  // 1. Navigation (SPA routes): Network-first with cached /index.html fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          return res;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || Response.error();
        })
    );
    return;
  }

  // 2. Same-origin static assets & Vite chunks: Stale-while-revalidate
  if (url.origin === self.location.origin && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/ws')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // 3. Selected read-only safety/shelter/alert APIs: Network-first with cached fallback
  if (url.origin === self.location.origin && CACHEABLE_API_PATHS.some((p) => url.pathname === p)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (!cached) {
            return new Response(JSON.stringify({ detail: 'Offline and no cached data available' }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return cached;
        })
    );
    return;
  }

  // 4. Bounded caching of previously viewed OpenStreetMap tiles & Leaflet CSS (respecting storage limits)
  const isOsmTile = url.hostname.endsWith('tile.openstreetmap.org');
  const isLeafletCss = url.hostname === 'unpkg.com' && url.pathname.includes('leaflet');
  if (isOsmTile || isLeafletCss) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) {
            await cache.put(req, res.clone());
            if (isOsmTile) trimTileCache();
          }
          return res;
        } catch {
          return cached || Response.error();
        }
      })
    );
  }
});
