import { describe, expect, it } from 'vitest';
import swTemplate from '../pwa/sw-template.js?raw';

interface MockResponse {
  url: string;
  body: string;
  ok: boolean;
  status: number;
  type: string;
  vary?: string;
  clone(): MockResponse;
}

function makeResponse(
  url: string,
  body: string,
  ok = true,
  status = 200,
  vary?: string
): MockResponse {
  return {
    url,
    body,
    ok,
    status,
    type: 'basic',
    vary,
    clone() {
      return makeResponse(this.url, this.body, this.ok, this.status, this.vary);
    },
  };
}

function createCacheStorage() {
  const store = new Map<string, Map<string, { res: MockResponse; origin?: string }>>();
  return {
    store,
    async open(name: string) {
      let bucket = store.get(name);
      if (!bucket) {
        bucket = new Map();
        store.set(name, bucket);
      }
      return {
        async put(req: string | { url: string; headers?: { origin?: string } }, res: MockResponse) {
          const key = typeof req === 'string' ? req : req.url;
          const origin = typeof req === 'string' ? undefined : req.headers?.origin;
          bucket!.set(key, { res: res.clone(), origin });
        },
        async match(
          req: string | { url: string; headers?: { origin?: string } },
          options?: { ignoreSearch?: boolean; ignoreVary?: boolean }
        ) {
          const rawKey = typeof req === 'string' ? req : req.url;
          const reqOrigin = typeof req === 'string' ? undefined : req.headers?.origin;
          const matchesVary = (entry: { res: MockResponse; origin?: string }) => {
            if (options?.ignoreVary) return true;
            if (entry.res.vary?.toLowerCase() === 'origin') {
              return entry.origin === reqOrigin;
            }
            return true;
          };

          const exact = bucket!.get(rawKey);
          if (exact && matchesVary(exact)) return exact.res.clone();
          if (options?.ignoreSearch) {
            const cleanKey = rawKey.split('?')[0];
            for (const [k, v] of bucket!.entries()) {
              if (k.split('?')[0] === cleanKey && matchesVary(v)) return v.res.clone();
            }
          }
          return undefined;
        },
      };
    },
    async keys() {
      return Array.from(store.keys());
    },
    async delete(name: string) {
      return store.delete(name);
    },
  };
}

function instantiateSW(options: {
  cacheVersion: string;
  precacheUrls: string[];
  caches: ReturnType<typeof createCacheStorage>;
  fetchImpl: (req: { url: string; mode?: string; method?: string; cache?: string; integrity?: string }) => Promise<MockResponse>;
  hasActiveWorker: boolean;
  integrity?: Record<string, string>;
}) {
  const listeners = new Map<string, (event: unknown) => void>();
  let skipWaitingCalled = 0;
  let clientsClaimCalled = 0;

  const selfMock = {
    location: { origin: 'https://example.github.io' },
    registration: {
      scope: 'https://example.github.io/tipografi-oyunu/',
      active: options.hasActiveWorker ? {} : null,
    },
    skipWaiting: async () => {
      skipWaitingCalled += 1;
    },
    clients: {
      claim: async () => {
        clientsClaimCalled += 1;
      },
    },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners.set(type, handler);
    },
  };

  class MockRequest {
    url: string;
    cache?: string;
    integrity?: string;
    method: string;
    mode?: string;
    constructor(url: string, init?: RequestInit) {
      this.url = url;
      this.cache = init?.cache;
      this.integrity = init?.integrity;
      this.method = init?.method ?? 'GET';
      this.mode = init?.mode;
    }
  }

  const code = swTemplate
    .replace('__CACHE_VERSION__', options.cacheVersion)
    .replace('__PRECACHE_INTEGRITY__', JSON.stringify(options.integrity ?? {}))
    .replace('__PRECACHE_URLS__', JSON.stringify(options.precacheUrls));

  const factory = new Function('self', 'caches', 'fetch', 'Request', 'URL', code);
  factory(selfMock, options.caches, options.fetchImpl, MockRequest, URL);

  return {
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get clientsClaimCalled() {
      return clientsClaimCalled;
    },
    async install() {
      let promise: Promise<unknown> = Promise.resolve();
      listeners.get('install')?.({
        waitUntil: (p: Promise<unknown>) => {
          promise = p;
        },
      });
      await promise;
    },
    async activate() {
      let promise: Promise<unknown> = Promise.resolve();
      listeners.get('activate')?.({
        waitUntil: (p: Promise<unknown>) => {
          promise = p;
        },
      });
      await promise;
    },
    async sendMessage(data: unknown) {
      listeners.get('message')?.({ data });
    },
    async fetch(
      url: string,
      mode = 'cors',
      headers?: { origin?: string }
    ): Promise<MockResponse | undefined> {
      let result: Promise<MockResponse> | undefined;
      listeners.get('fetch')?.({
        request: { url, method: 'GET', mode, headers },
        respondWith: (p: Promise<MockResponse>) => {
          result = p;
        },
      });
      return result ? await result : undefined;
    },
  };
}

describe('Service Worker atomik sürüm güncellemesi (Hata 1)', () => {
  const BASE = 'https://example.github.io/tipografi-oyunu/';
  const URLS_A = ['index.html', 'assets/app-A.js', 'manifest.webmanifest'];
  const URLS_B = ['index.html', 'assets/app-B.js', 'manifest.webmanifest'];

  it('sunucu eski HTML döndürürse yeni sürüm kurulmaz ve çalışan önbellek korunur', async () => {
    const caches = createCacheStorage();
    const active = await caches.open('tipografi-sozlugu-vA');
    await active.put(BASE + 'index.html', makeResponse(BASE + 'index.html', 'A'));
    const sw = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vB',
      precacheUrls: URLS_B,
      integrity: { 'index.html': 'sha256-indexB' },
      caches,
      hasActiveWorker: true,
      fetchImpl: async (req) => {
        // Fetch, beklenen bütünlük değeri verilmişse farklı içeriği reddeder.
        if (req.url.endsWith('index.html') && req.integrity === 'sha256-indexB') {
          throw new TypeError('Eski HTML');
        }
        return makeResponse(req.url, 'A');
      },
    });
    await expect(sw.install()).rejects.toThrow('Eski HTML');
    expect(await caches.keys()).toEqual(['tipografi-sozlugu-vA']);
    expect((await active.match(BASE + 'index.html'))?.body).toBe('A');
  });

  it('aynı alan adında başka bir alt yola kurulu oyunun çevrimdışı dosyaları silinmez', async () => {
    const caches = createCacheStorage();
    const other = await caches.open('tipografi-sozlugu-vOther');
    const url = 'https://example.github.io/deneme/index.html';
    await other.put(url, makeResponse(url, 'Başka kurulum'));
    const sw = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vB',
      precacheUrls: URLS_B,
      caches,
      hasActiveWorker: true,
      fetchImpl: async (req) => makeResponse(req.url, 'B'),
    });
    await sw.install();
    await sw.activate();
    expect(await caches.keys()).toContain('tipografi-sozlugu-vOther');
  });

  it('yarım kalan B güncellemesinde A önbelleği kirlenmez ve A çevrimdışı bütün olarak açılır', async () => {
    const caches = createCacheStorage();

    const filesA: Record<string, string> = {
      [`${BASE}index.html`]: '<script src="assets/app-A.js"></script>A',
      [`${BASE}assets/app-A.js`]: 'console.log("A")',
      [`${BASE}manifest.webmanifest`]: '{"name":"A"}',
    };

    const swA = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vA',
      precacheUrls: URLS_A,
      caches,
      hasActiveWorker: false,
      fetchImpl: async (req) => {
        const body = filesA[req.url];
        if (!body) throw new Error(`404 ${req.url}`);
        return makeResponse(req.url, body);
      },
    });

    await swA.install();
    expect(swA.skipWaitingCalled).toBe(1);
    await swA.activate();

    // Ağ B'ye geçmiş olsa bile etkin A sürümü kendi HTML'ini döndürür, önbelleğini ezmez
    const swANav = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vA',
      precacheUrls: URLS_A,
      caches,
      hasActiveWorker: true,
      fetchImpl: async (req) => {
        if (req.url === BASE || req.url === `${BASE}index.html`) {
          return makeResponse(req.url, '<script src="assets/app-B.js"></script>B');
        }
        throw new Error('offline');
      },
    });

    const navResWhileOnlineB = await swANav.fetch(BASE, 'navigate');
    expect(navResWhileOnlineB?.body).toContain('app-A.js');

    // B kurulumu sırasında JS indirilemezse B önbelleği temizlenir ve install hata verir
    const swBFail = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vB',
      precacheUrls: URLS_B,
      caches,
      hasActiveWorker: true,
      fetchImpl: async (req) => {
        if (req.url.endsWith('assets/app-B.js')) {
          throw new Error('bağlantı kesildi');
        }
        return makeResponse(req.url, '<script src="assets/app-B.js"></script>B');
      },
    });

    await expect(swBFail.install()).rejects.toThrow('bağlantı kesildi');
    expect(swBFail.skipWaitingCalled).toBe(0);
    expect(await caches.keys()).toEqual(['tipografi-sozlugu-vA']);

    // Tamamen çevrimdışı yenilemede A'nın HTML ve JS'i birlikte eksiksiz açılır
    const offlineHtml = await swANav.fetch(BASE, 'navigate');
    const offlineJs = await swANav.fetch(`${BASE}assets/app-A.js`);
    expect(offlineHtml?.body).toContain('app-A.js');
    expect(offlineJs?.body).toBe('console.log("A")');
  });

  it('B tüm dosyaları indiğinde aktif A sürümünü beklemeden kesmez; onay sonrası B geçer ve A silinir', async () => {
    const caches = createCacheStorage();

    const filesA: Record<string, string> = {
      [`${BASE}index.html`]: '<script src="assets/app-A.js"></script>A',
      [`${BASE}assets/app-A.js`]: 'console.log("A")',
      [`${BASE}manifest.webmanifest`]: '{"name":"A"}',
    };
    const filesB: Record<string, string> = {
      [`${BASE}index.html`]: '<script src="assets/app-B.js"></script>B',
      [`${BASE}assets/app-B.js`]: 'console.log("B")',
      [`${BASE}manifest.webmanifest`]: '{"name":"B"}',
    };

    const swA = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vA',
      precacheUrls: URLS_A,
      caches,
      hasActiveWorker: false,
      fetchImpl: async (req) => makeResponse(req.url, filesA[req.url]),
    });
    await swA.install();
    await swA.activate();

    const swB = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vB',
      precacheUrls: URLS_B,
      caches,
      hasActiveWorker: true,
      fetchImpl: async (req) => makeResponse(req.url, filesB[req.url]),
    });

    await swB.install();
    // Etkin sürüm varken waiting durumunda kalmalı (aktif mini testi kesmez)
    expect(swB.skipWaitingCalled).toBe(0);
    expect((await caches.keys()).sort()).toEqual(['tipografi-sozlugu-vA', 'tipografi-sozlugu-vB']);

    // Kullanıcı güncellemeye izin verdiğinde SKIP_WAITING ve activate çalışır
    await swB.sendMessage({ type: 'SKIP_WAITING' });
    expect(swB.skipWaitingCalled).toBe(1);
    await swB.activate();
    expect(swB.clientsClaimCalled).toBe(1);
    expect(await caches.keys()).toEqual(['tipografi-sozlugu-vB']);

    // B çevrimdışı olarak kendi HTML ve JS'ini döndürür
    const bHtml = await swB.fetch(BASE, 'navigate');
    const bJs = await swB.fetch(`${BASE}assets/app-B.js`);
    expect(bHtml?.body).toContain('app-B.js');
    expect(bJs?.body).toBe('console.log("B")');
  });

  it('paralel önbellekleme yapar ve tek bir dosya başarısız olursa yeni önbelleği siler (Faz 5 #18)', async () => {
    const urls = Array.from({ length: 20 }, (_, i) => `assets/file-${i}.svg`);
    const caches = createCacheStorage();
    let maxInFlight = 0;
    let inFlight = 0;

    const swFast = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vfast',
      precacheUrls: urls,
      caches,
      hasActiveWorker: false,
      fetchImpl: async (req) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 40));
        inFlight -= 1;
        return makeResponse(req.url, '<svg/>');
      },
    });

    const start = Date.now();
    await swFast.install();
    const elapsed = Date.now() - start;

    expect(maxInFlight).toBeGreaterThanOrEqual(4);
    expect(maxInFlight).toBeLessThanOrEqual(6);
    expect(elapsed).toBeLessThan(350);

    // Tek dosya 404 verirse tüm yeni önbellek silinmeli
    const cachesFail = createCacheStorage();
    const swPartialFail = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vpartial',
      precacheUrls: urls,
      caches: cachesFail,
      hasActiveWorker: true,
      fetchImpl: async (req) => {
        if (req.url.endsWith('file-7.svg')) {
          return makeResponse(req.url, 'missing', false, 404);
        }
        return makeResponse(req.url, '<svg/>');
      },
    });

    await expect(swPartialFail.install()).rejects.toThrow();
    expect(await cachesFail.keys()).toEqual([]);
  });

  it('Vary: Origin başlığıyla önbelleğe alınan varlıkları Origin başlığı taşıyan crossorigin istekle eşleştirir (ignoreVary)', async () => {
    const caches = createCacheStorage();
    const sw = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vvary',
      precacheUrls: ['index.html', 'assets/app.js', 'assets/app.css'],
      caches,
      hasActiveWorker: false,
      fetchImpl: async (req) => {
        if (req.url.endsWith('index.html')) {
          return makeResponse(req.url, '<html>ok</html>', true, 200, 'Origin');
        }
        if (req.url.endsWith('app.js')) {
          return makeResponse(req.url, 'console.log("ok")', true, 200, 'Origin');
        }
        if (req.url.endsWith('app.css')) {
          return makeResponse(req.url, 'body{}', true, 200, 'Origin');
        }
        throw new Error(`Beklenmeyen ağ isteği (çevrimdışı): ${req.url}`);
      },
    });

    await sw.install();
    await sw.activate();

    // Çevrimdışı yenilemede vite'ın crossorigin etiketleri Origin başlığı gönderir
    const swOffline = instantiateSW({
      cacheVersion: 'tipografi-sozlugu-vvary',
      precacheUrls: ['index.html', 'assets/app.js', 'assets/app.css'],
      caches,
      hasActiveWorker: true,
      fetchImpl: async (req) => {
        throw new Error(`Çevrimdışı ağ isteği yapılmamalı: ${req.url}`);
      },
    });

    const htmlRes = await swOffline.fetch(BASE, 'navigate', { origin: 'https://example.github.io' });
    const jsRes = await swOffline.fetch(`${BASE}assets/app.js`, 'cors', {
      origin: 'https://example.github.io',
    });
    const cssRes = await swOffline.fetch(`${BASE}assets/app.css`, 'cors', {
      origin: 'https://example.github.io',
    });

    expect(htmlRes?.body).toBe('<html>ok</html>');
    expect(jsRes?.body).toBe('console.log("ok")');
    expect(cssRes?.body).toBe('body{}');
  });
});
