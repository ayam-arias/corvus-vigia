// Deja la aplicación de guardias disponible sin señal. Siempre intenta primero la versión publicada.
const CAJA = 'guardias-v1';
const BASE = ['ronda.html', 'guardias.webmanifest', 'css/vigia.css', 'lib/leaflet.css', 'lib/leaflet.js', 'lib/peerjs.min.js', 'js/ronda.js', 'js/red.js', 'js/datos.js', 'js/geo.js', 'js/ui.js', 'fonts/Archivo.woff2', 'img/logo.png', 'img/favicon.png', 'img/app-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('guardias-') && x !== CAJA).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CAJA), copia = await c.match(e.request, { ignoreSearch: true });
    const red = fetch(e.request).then(r => { if (r.ok && copia) c.put(e.request, r.clone()); return r; });
    if (!copia) return red;
    // con señal muy débil no se espera más de 4 segundos
    return Promise.race([red.then(r => r.ok ? r : copia), new Promise(ok => setTimeout(ok, 4000, copia))]).catch(() => copia);
  })());
});
