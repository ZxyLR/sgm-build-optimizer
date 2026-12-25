const CACHE_PREFIX = 'sgm-optimizer-';
const CACHE_NAME = CACHE_PREFIX + 'v198';
const CORE_ASSETS = [
  './',
  './index.html',
  './es.html',
  './modifiers.html',
  './raid.html',
  './gallery.html',
  './designer.html',
  './tokens.css',
  './styles.css',
  './navigation.css',
  './page-headings.css',
  './desktop-workspace.css',
  './holographic-studio.css',
  './studio-mobile.css',
  './mobile-workspace.css',
  './mobile-skill-picker.css',
  './mobile-points-editor.css',
  './mobile-affix-picker.css',
  './manifest.json',
  './data/art/app-icon-192.png',
  './data/art/app-icon-512.png',
  './src/i18n.js',
  './src/locales.js',
  './src/i18n-es.js',
  './src/solver.js',
  './src/card-model.js',
  './src/default-loadout.js',
  './src/skill-badge.js',
  './src/result-view.js',
  './src/card-encode.js',
  './src/card-edition.js',
  './src/card.js',
  './src/mobile-point-copy.js',
  './src/mobile-skill-picker.js',
  './src/mobile-affix-picker.js',
  './src/mobile-points.js',
  './src/app-state.js',
  './src/app-moves.js',
  './src/app-solver.js',
  './src/app-presets.js',
  './src/app-ui.js',
  './src/app-mobile.js',
  './src/app-export.js',
  './src/app.js',
  './src/site-nav.js',
  './src/native-card.js',
  './src/relight-shaders.js',
  './src/relight-pipeline.js',
  './src/relight-card.js',
  './src/studio-workspace.js',
  // The gallery shell needs the module offline. Cache skill tables on use.
  './src/abilities.js',
  './src/abilities-update-91.js',
  './src/card-design.js',
  './src/gallery-i18n.js',
  './src/layer-i18n.js',
  './src/gallery.js',
  './src/designer-i18n.js',
  './src/designer.js',
  './src/raid-codex.js',
  './src/card-back-film.js',
  './src/card-back-frame.js',
  './src/card-back.js',
  './data/i18n/es.js',
  './data/i18n/modifiers-es.js',
  './data/locales/de.json',
  './data/locales/fr.json',
  './data/locales/ja.json',
  './data/locales/ko.json',
  './data/locales/pt-br.json',
  './data/locales/ru.json',
  './data/variants.js',
  './data/guides-core.json',
  './data/moves.json',
  './data/modifiers.json',
  './data/raid-bosses.json',
  './data/variant-easter-eggs.json',
  './data/variant-imprints.json',
  './data/art/card/BB1.webp',
  './data/art/card/BB2.webp',
  './data/art/card/BB3.webp',
  './data/art/card/SM.webp',
  './data/art/card/Assist.webp',
  './data/art/card/Power.webp',
  './data/art/card/Health.webp',
  './data/art/card/PortraitFrame.webp',
  './data/art/card/scenes/water.webp',
  './data/art/card/scenes/fire.webp',
  './data/art/card/scenes/wind.webp',
  './data/art/card/scenes/light.webp',
  './data/art/card/scenes/dark.webp',
  './data/art/card/scenes/neutral.webp',
  './data/art/official/DiamondLevel.png',
  './data/art/official/ElementalIconWater.png',
  './data/art/official/ElementalIconWind.png',
  './data/art/official/ElementalIconFire.png',
  './data/art/official/ElementalIconLight.png',
  './data/art/official/ElementalIconDark.png',
  './data/art/official/ElementalIconNeutral.png',
  './data/art/card/badge/BB1.webp',
  './data/art/card/badge/BB2.webp',
  './data/art/card/badge/BB3.webp',
  './data/art/card/badge/SM.webp',
  './data/art/card/badge/Assist.webp',
];
const CORE_URLS = new Set(CORE_ASSETS.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  const url = new URL(request.url);
  const cacheFirst = /\/data\/(icons|icons-hd|art|gbuffer)\//.test(url.pathname);
  url.search = '';
  event.respondWith(loadAsset(request, CORE_URLS.has(url.href) ? url.href : null, cacheFirst));
});

async function loadAsset(request, coreUrl, cacheFirst) {
  const cache = await caches.open(CACHE_NAME);
  const cached = async () => (await cache.match(request)) || (coreUrl && await cache.match(coreUrl));
  if (cacheFirst) {
    const hit = await cached();
    if (hit) return hit;
  }
  try {
    const response = await fetch(request);
    if (response.ok && response.status !== 206) {
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return (cacheFirst ? null : await cached()) || Response.error();
  }
}
