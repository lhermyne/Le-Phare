const home = self.registration.scope;
const offline = new URL('hors-ligne.html', home).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open('phare-v1').then(cache => cache.add(offline)));
});

// Ne jamais retenir une édition périmée dans le cache de l’application.
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match(offline)));
  }
});
