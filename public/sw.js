/* فلوسي — service worker: يفتح التطبيق ويشتغل من غير نت. */

const VERSION = 'v1';
const PAGES_CACHE = `falousi-pages-${VERSION}`;
// Build files are content-hashed, so this cache is never purged: an older page
// that is still cached keeps finding its own chunks.
const ASSETS_CACHE = 'falousi-assets';
const DATA_CACHE = 'falousi-data';

// كل صفحات التطبيق، عشان تفتح أوفلاين من أول مرة.
const ROUTES = [
  '/',
  '/transactions',
  '/centers',
  '/lessons',
  '/obligations',
  '/investments',
  '/book',
  '/surplus',
  '/owed',
  '/settings',
  // صفحات السناتر الأربعة (المعرّفات ثابتة في التطبيق).
  '/centers/src_farouk',
  '/centers/src_manara',
  '/centers/src_roya',
  '/centers/src_4geeks',
];

const STATIC_FILES = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

const OFFLINE_HTML = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>فلوسي — مفيش نت</title>
<style>
  html,body{margin:0;height:100%;background:#f9fafb;color:#111827;
    font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;display:flex;
    align-items:center;justify-content:center;text-align:center}
  .box{padding:24px;max-width:320px}
  .icon{font-size:44px}
  h1{font-size:18px;margin:12px 0 6px}
  p{font-size:14px;color:#6b7280;margin:0;line-height:1.7}
  a{display:inline-block;margin-top:18px;background:#059669;color:#fff;
    text-decoration:none;padding:10px 18px;border-radius:12px;font-size:14px}
</style></head>
<body><div class="box">
  <div class="icon">📶</div>
  <h1>مفيش نت دلوقتي</h1>
  <p>الصفحة دي ما اتفتحتش قبل كده على الجهاز، فمحتاجة نت أول مرة.</p>
  <a href="/">الرئيسية</a>
</div></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES_CACHE);
      const assets = await caches.open(ASSETS_CACHE);
      // كل ملف لوحده، عشان لو واحد فشل الباقي يتحفظ عادي.
      await Promise.all(
        ROUTES.map(async (route) => {
          try {
            const res = await fetch(new Request(route, { cache: 'reload' }));
            if (res && res.ok) await pages.put(route, res.clone());
          } catch {
            /* اتحفظ في التحديث الجاي */
          }
        })
      );
      await Promise.all(
        STATIC_FILES.map(async (file) => {
          try {
            const res = await fetch(new Request(file, { cache: 'reload' }));
            if (res && res.ok) await assets.put(file, res.clone());
          } catch {
            /* مش مشكلة */
          }
        })
      );
      // ملفات الـbuild (JS/CSS) اللي الصفحات محتاجاها — من غيرها الصفحة تفتح فاضية.
      const buildFiles = new Set();
      for (const route of ROUTES) {
        try {
          const page = await pages.match(route);
          if (!page) continue;
          const html = await page.clone().text();
          for (const match of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)) {
            buildFiles.add(match[1].replace(/&amp;/g, '&'));
          }
        } catch {
          /* نتخطاها */
        }
      }
      await Promise.all(
        [...buildFiles].map(async (file) => {
          try {
            if (await assets.match(file)) return;
            const res = await fetch(new Request(file, { cache: 'reload' }));
            if (res && (res.ok || res.type === 'opaque')) await assets.put(file, res.clone());
          } catch {
            /* مش مشكلة */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGES_CACHE, ASSETS_CACHE, DATA_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('falousi-') && !keep.has(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

/** ملفات ثابتة: من الكاش على طول، ولو مش موجودة نجيبه ونسجله. */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
  return res;
}

/** أول حاجة: من الكاش بسرعة، وفي نفس الوقت بنحدّثه لو النت شغال. */
async function staleWhileRevalidate(request, cacheName, cacheKey) {
  const cache = await caches.open(cacheName);
  const key = cacheKey || request;
  const hit = await cache.match(key);
  const network = fetch(request)
    .then((res) => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    })
    .catch(() => null);
  if (hit) return hit;
  const res = await network;
  if (res) return res;
  throw new Error('offline');
}

/** نت الأول، ولو النت واقف نرجع آخر نسخة محفوظة. */
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw new Error('offline');
  }
}

async function handleNavigation(request) {
  const cache = await caches.open(PAGES_CACHE);
  const url = new URL(request.url);
  const key = url.pathname + url.search;
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      await cache.put(key, res.clone());
      return res;
    }
    if (res && res.status < 500) return res;
  } catch {
    /* أوفلاين */
  }
  const hit = (await cache.match(key)) || (await cache.match(url.pathname));
  if (hit) return hit;
  // صفحة مش متخزنة: أقرب صفحة أب متخزنة (مثلاً /centers لو الصفحة اللي تحتها مش موجودة).
  const segments = url.pathname.split('/').filter(Boolean);
  for (let i = segments.length - 1; i > 0; i--) {
    const parent = '/' + segments.slice(0, i).join('/');
    const parentHit = await cache.match(parent);
    if (parentHit) return parentHit;
  }
  // وإلا الرئيسية، وإلا رسالة بسيطة.
  const home = await cache.match('/');
  if (home) return home;
  return new Response(OFFLINE_HTML, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** الصفحة بتبعتلنا الملفات اللي حمّلتها، عشان تتخزن قبل أول مرة أوفلاين. */
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'cache-assets' || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(ASSETS_CACHE);
      await Promise.all(
        data.urls.map(async (url) => {
          try {
            if (await cache.match(url)) return;
            const res = await fetch(url, { cache: 'reload' });
            if (res && (res.ok || res.type === 'opaque')) await cache.put(url, res.clone());
          } catch {
            /* مش مشكلة */
          }
        })
      );
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // خط عربي من جوجل: يتخزن عشان يبان أوفلاين زي الأونلاين.
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, ASSETS_CACHE).catch(() => Response.error()));
    return;
  }

  if (url.origin !== self.location.origin) return;

  // أسعار الذهب والدولار: آخر سعر معروف لو النت واقف.
  if (url.pathname === '/api/rates') {
    event.respondWith(
      networkFirst(request, DATA_CACHE).catch(
        () =>
          new Response(JSON.stringify({ error: 'rates_unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
          })
      )
    );
    return;
  }

  // ملفات الـbuild والأيقونات والخطوط.
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(png|jpg|jpeg|svg|webp|ico|woff2?|ttf|css|js)$/.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request, ASSETS_CACHE).catch(() => Response.error()));
    return;
  }

  // بيانات التنقل بين الصفحات (RSC) — تتنقل بين الصفحات أوفلاين.
  if (url.searchParams.has('_rsc') || request.headers.get('RSC') === '1') {
    event.respondWith(
      staleWhileRevalidate(request, DATA_CACHE, url.pathname).catch(() => Response.error())
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  event.respondWith(
    staleWhileRevalidate(request, DATA_CACHE).catch(() => Response.error())
  );
});
