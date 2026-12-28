// Guarda las pantallas para abrir sin conexión. Con conexión usa siempre la versión más nueva.
const CAJA = 'mis-gastos';
const ARCHIVOS = ["./","nucleo.js","union.js","iconos.js","dibujos.js","fuentes/LICENCIA-GoogleSansFlex.txt","fuentes/LICENCIA-MaterialSymbols.txt","fuentes/fuentes.css","fuentes/iconos.woff2","fuentes/titulos.woff2","puente.js","manifest.webmanifest","icono-180.png","icono-192.png","icono-512.png"];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CAJA).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  // Nunca guarda respuestas de Mercado Pago ni del dólar.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const caja = await caches.open(CAJA);
    const guardado = () => caja.match(e.request, { ignoreSearch: true });
    try {
      const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
      if (r.ok) await caja.put(e.request, r.clone());
      return r.ok ? r : (await guardado()) || r;
    } catch (x) {
      return (await guardado()) || Response.error();
    }
  })());
});
