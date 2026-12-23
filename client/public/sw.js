const CACHE_VERSION = 'alpinesync-v21';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const API_CACHE = `${CACHE_VERSION}-api`;
const TILE_CACHE = `${CACHE_VERSION}-tiles`;
const FONT_CACHE = `${CACHE_VERSION}-fonts`;
const WEATHER_CACHE = `${CACHE_VERSION}-weather`;

const MAX_TILE_ENTRIES = 450;
const MAX_FONT_ENTRIES = 120;
const MAX_WEATHER_ENTRIES = 40;

const APP_SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest'];

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const removeCount = keys.length - maxEntries;
    await Promise.all(keys.slice(0, removeCount).map((k) => cache.delete(k)));
  } catch {
    // Ignore cache eviction errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_URLS.map((u) => new Request(u, { cache: 'reload' }))))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: false }))
      .then((clients) => {
        clients.forEach((client) => client.postMessage({ type: 'SW_UPDATED', version: CACHE_VERSION }));
      }),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cross-origin DEM, vector tiles & font glyphs (skip opaque responses)
  if (url.origin !== self.location.origin) {
    if (
      url.hostname === 'fonts.googleapis.com' ||
      url.hostname === 'fonts.gstatic.com' ||
      (url.hostname === 'tiles.openfreemap.org' && url.pathname.startsWith('/fonts'))
    ) {
      event.respondWith(
        caches.open(FONT_CACHE).then(async (cache) => {
          const cached = await cache.match(request);
          const networkFetch = fetch(request)
            .then((response) => {
              if (response.ok && response.type !== 'opaque') {
                void cache
                  .put(request, response.clone())
                  .then(() => trimCache(FONT_CACHE, MAX_FONT_ENTRIES));
              }
              return response;
            })
            .catch(() => cached || Response.error());
          return cached || networkFetch;
        }),
      );
      return;
    }

    if (url.hostname === 'tiles.mapterhorn.com' || url.hostname === 'tiles.openfreemap.org') {
      event.respondWith(
        caches.open(TILE_CACHE).then(async (cache) => {
          const cached = await cache.match(request);
          if (cached) return cached;
          try {
            const response = await fetch(request);
            if (response.ok && response.type !== 'opaque') {
              void cache.put(request, response.clone()).then(() => trimCache(TILE_CACHE, MAX_TILE_ENTRIES));
            }
            return response;
          } catch {
            return Response.error();
          }
        }),
      );
      return;
    }

    if (url.hostname === 'api.open-meteo.com') {
      event.respondWith(
        caches.open(WEATHER_CACHE).then(async (cache) => {
          const cached = await cache.match(request);
          const networkFetch = fetch(request)
            .then((response) => {
              if (response.ok && response.type !== 'opaque') {
                void cache
                  .put(request, response.clone())
                  .then(() => trimCache(WEATHER_CACHE, MAX_WEATHER_ENTRIES));
              }
              return response;
            })
            .catch(() => cached || Response.error());
          return cached || networkFetch;
        }),
      );
      return;
    }

    return;
  }

  // Network-first with cache fallback for API / resort pack endpoints
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(API_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({
              offline: true,
              error: 'Offline and no cached response available',
            }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        }),
    );
    return;
  }

  // Navigation requests: network-first (bypassing HTTP cache), fallback to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match('/index.html')) || Response.error()),
    );
    return;
  }

  // Immutable hashed Vite bundles: CacheFirst for instant cold start
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          void cache.put(request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  // Other same-origin static assets: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || networkFetch;
    }),
  );
});
