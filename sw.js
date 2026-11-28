/* sw.js - offline cache */
const CACHE = 'laserbox-v5';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/style.css',
  './js/geometry.js', './js/boxes.js', './js/view3d.js', './js/importer.js', './js/text.js', './js/export.js',
  './js/nesting.js', './js/livinghinge.js', './js/presets.js', './js/app.js',
  './vendor/hb.js', './vendor/hbjs.js', './vendor/hb.wasm',
  './fonts/Amiri.ttf', './fonts/Cairo.ttf',
  './icons/icon-192.png', './icons/icon-512.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
