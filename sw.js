const CACHE_NAME = 'sgm-optimizer-v21';
const CORE_ASSETS = [
  './',
  './index.html',
  './modifiers.html',
  './raid.html',
  './styles.css',
  './manifest.json',
  './src/i18n.js',
  './src/solver.js',
  './src/card-model.js',
  './src/card.js',
  './src/app.js',
  './data/variants.js',
  './data/raid-bosses.json',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  // 图标与立绘素材：Cache-First（首次加载后离线秒开）
  if (url.pathname.includes('/data/icons/') || url.pathname.includes('/data/art/')) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return res;
      }))
    );
    return;
  }

  // 页面与脚本：Network-First（确保版本更新即时生效，离线时回退缓存）
  event.respondWith(
    fetch(request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return res;
    }).catch(() => caches.match(request, { ignoreSearch: true }))
  );
});
