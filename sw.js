/* Lets the installed app open without internet. It caches the app's own files only;
   customer records are in IndexedDB and never pass through here.
   Network first, so a new version is picked up as soon as the phone is online. */
const CACHE = 'samreshmicro-v2';
const FILES = ['./', 'index.html', 'css/styles.css', 'js/engine.js', 'js/store.js', 'js/charts.js', 'js/app.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['400', '500', '700'].flatMap(w => [`fonts/anek-latin-latin-${w}.woff2`, `fonts/anek-latin-latin-ext-${w}.woff2`]),
  'fonts/rozha-one-latin-400.woff2', 'fonts/rozha-one-latin-ext-400.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || Response.error())));
});
