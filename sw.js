/* Primero la red; la copia guardada solo se usa sin conexión. Los datos privados no pasan por aquí. */
const CACHE = 'panel-v4';
const SHELL = ['./', 'index.html', 'estilo.css', 'github.js', 'inicio.js', 'nucleo.js', 'vistas.js', 'slides.js', 'practicar.js', 'calc.js', 'calcui.js', 'manifest.json', 'icon.svg'];
const EXTERNAL = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('panel-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const external = EXTERNAL.includes(url.hostname);
  if (e.request.method !== 'GET' || (url.origin !== self.location.origin && !external)) return;
  // GitHub Pages deja guardar 10 min: lo propio se pregunta siempre, para ver los cambios al recargar
  e.respondWith((external ? fetch(e.request) : fetch(e.request, {cache:'no-cache'})).then(res => {
    if (res.ok || res.type === 'opaque'){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, {ignoreSearch:true})));
});
