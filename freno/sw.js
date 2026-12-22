/* Primero la red, la caché de respaldo. ignoreSearch porque cada intento llega
   con una dirección distinta, y por eso tampoco se guarda la dirección completa. */
const CACHE = 'freno-2';
const ASSETS = ['./', './assets/styles.css', './assets/reglas.js', './assets/app.js', './assets/icon.svg',
  './assets/fuentes/outfit-latin.woff2'];

self.addEventListener('install', e =>
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())));

/* Solo borra cachés propias: el origen se comparte con las otras apps. */
self.addEventListener('activate', e =>
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(x => x.startsWith('freno-') && x !== CACHE).map(x => caches.delete(x))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) {
      const copia = r.clone(), clave = e.request.url.split('?')[0];
      e.waitUntil(caches.open(CACHE).then(c => c.put(clave, copia)));
    }
    return r;
  }).catch(() => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }))));
});
