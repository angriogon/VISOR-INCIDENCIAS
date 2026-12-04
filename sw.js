// Service worker del Panel de Despacho.
// Sube VERSION cada vez que publiques cambios para que la app instalada se actualice.
const VERSION = 'despacho-v1.60.0';
const SHELL = [
  './',
  './index.html',
  './dia.js',
  './herramientas.js',
  './edicion.js',
  './panel.js',
  './app.js',
  './coord.js',
  './prioridades.js',
  './alta.js',
  './analisis.js',
  './almacen.js',
  './ajustes.js',
  './styles.css',
  './manifest.webmanifest',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];
const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' = pedirlos al servidor, no a la caché del navegador (GitHub Pages la guarda 10 min):
    // si no, una versión nueva podía guardarse con archivos de la anterior.
    await cache.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    // La librería de Excel se guarda para poder importar sin conexión.
    try { await cache.add(new Request(XLSX_URL, { mode: 'cors' })); } catch (e) { /* se reintenta al usarla */ }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // Mapa (mosaicos, búsqueda de direcciones) y el servidor (⚙ › Servidor): no se guardan en la caché de la app
  if (/\.ts\.net[:/]|tile\.openstreetmap\.org|nominatim\.openstreetmap\.org|router\.project-osrm\.org/.test(req.url)) return;

  // Páginas: la de esta misma versión. La nueva llega con la actualización, junto a su código: así nunca se mezclan
  // una página nueva y un código antiguo (el código antiguo podría no encontrar lo que busca y no arrancar).
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION), guardada = await cache.match('./index.html');
      if (guardada) return guardada;
      const fresh = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (fresh.ok) cache.put('./index.html', fresh.clone());
      return fresh;
    })());
    return;
  }

  // Actualización completa: directo a la red
  if (req.cache === 'reload') return;

  // Resto (iconos, librería, fuentes): primero caché, si no, red y se guarda.
  event.respondWith((async () => {
    const cache = await caches.open(VERSION), cached = await cache.match(req);
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    } catch (e) {
      return cached || Response.error();
    }
  })());
});

// Clic en un aviso de Windows: trae Despacho al frente (o lo abre) en "Mi día".
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = all.find(c => c.url.startsWith(self.registration.scope));
    if (win) { await win.focus(); win.postMessage({ type: 'show-dia' }); }
    else await self.clients.openWindow('./#dia');
  })());
});
