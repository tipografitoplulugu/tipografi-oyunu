/* Bu şablon derleme sırasında CACHE_VERSION ve PRECACHE_URLS ile doldurulur. */
const CACHE_PREFIX = 'tipografi-sozlugu-v';
const CACHE_VERSION = '__CACHE_VERSION__';
const PRECACHE_URLS = __PRECACHE_URLS__;
const PRECACHE_INTEGRITY = __PRECACHE_INTEGRITY__;
const PRECACHE_CONCURRENCY = 5;

function getIndexUrl() {
  return new URL('index.html', self.registration.scope).href;
}

async function precacheAll(cache, urls) {
  let nextIndex = 0;
  let firstError = null;
  const workerCount = Math.min(PRECACHE_CONCURRENCY, urls.length);

  async function worker() {
    while (firstError === null) {
      const idx = nextIndex;
      if (idx >= urls.length) return;
      nextIndex += 1;
      const rel = urls[idx];
      try {
        const url = new URL(rel, self.registration.scope).href;
        // Dağıtım sırasında eski HTML veya hatalı bir 200 yanıtı kurulumu bozmamalı.
        const response = await fetch(new Request(url, {
          cache: 'reload',
          integrity: PRECACHE_INTEGRITY[rel],
        }));
        if (!response || !response.ok) {
          throw new Error(
            `Önbellek indirilemedi (${response ? response.status : 'yanıt yok'}): ${rel}`
          );
        }
        await cache.put(url, response);
      } catch (err) {
        if (firstError === null) firstError = err;
        return;
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  if (firstError !== null) {
    throw firstError;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      try {
        await precacheAll(cache, PRECACHE_URLS);
      } catch (error) {
        await caches.delete(CACHE_VERSION);
        throw error;
      }

      // İlk kurulumda (aktif controller yokken) hemen etkinleş;
      // güncellemede aktif sürümü ve mini testi kesmemek için waiting durumunda kal.
      if (!self.registration.active) {
        await self.skipWaiting();
      }
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_VERSION)
          .map(async (key) => {
            // Cache Storage aynı kökendeki farklı GitHub Pages yolları arasında ortaktır.
            const cache = await caches.open(key);
            if (await cache.match(getIndexUrl(), { ignoreVary: true })) {
              await caches.delete(key);
            }
          })
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scopeUrl = new URL(self.registration.scope);
  const scopeBasePath = scopeUrl.pathname.endsWith('/')
    ? scopeUrl.pathname
    : `${scopeUrl.pathname}/`;
  const scopeNoSlash = scopeBasePath.slice(0, -1) || '/';

  const inScope =
    url.pathname.startsWith(scopeBasePath) || url.pathname === scopeNoSlash;
  if (!inScope) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        // Sürüm bütünlüğü: etkin SW yalnızca kendi önbelleğindeki HTML'i sunar;
        // ağdan gelen farklı sürümün HTML'ini mevcut önbelleğe ASLA yazmaz.
        const cache = await caches.open(CACHE_VERSION);
        const cachedIndex = await cache.match(getIndexUrl(), { ignoreVary: true });
        if (cachedIndex) return cachedIndex;

        const cachedExact = await cache.match(request, { ignoreVary: true });
        if (cachedExact) return cachedExact;

        return fetch(request);
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      if (cached) return cached;

      // Önbellekte olmayan bir isteği ağdan döndür; ancak farklı bir sürüme ait
      // olabileceğinden etkin sürümün önbelleğine yazma.
      return fetch(request);
    })()
  );
});
