// Guarda os arquivos do app para funcionar offline.
// Mostra a versão guardada e, em segundo plano, baixa a nova (aparece na próxima vez que abrir).
const CACHE = 'vinnni-v4';
const FILES = ['./', 'index.html', 'style.css', 'engine.js', 'harmonia.js', 'midi.js', 'songs.js', 'musica.js', 'app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(e.request);
    const fresh = fetch(e.request).then(r => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    }).catch(() => cached);
    return cached || fresh;
  }));
});
