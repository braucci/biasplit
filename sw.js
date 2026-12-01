/* BiaSplit — service worker (funzionamento offline)
 *
 * Strategia "prima la rete": quando c'è connessione ogni file dell'app è
 * rivalidato con il server (cache: 'no-cache' → richiesta condizionale,
 * risposta 304 leggera se non è cambiato), così pagina, stili e script
 * appartengono sempre alla stessa versione. La copia locale serve solo
 * offline o se la rete non risponde entro 4 s.
 *
 * Il precache usa cache: 'reload' per scavalcare la cache HTTP del browser
 * (GitHub Pages dichiara max-age=600): altrimenti, subito dopo un rilascio,
 * potrebbe archiviare stili e script della versione precedente.
 *
 * Ad ogni rilascio aggiornare CACHE insieme a VERSION in js/core.js.
 * © 2026 B. Raucci — MIT */

const CACHE = 'biasplit-v1.3.0';
const SHELL = [
  './',
  './index.html',
  './css/style.css',
  './js/core.js',
  './js/render.js',
  './js/app.js',
  './js/ui.js',
  './js/mosaic.js',
  './js/mosaic-render.js',
  './js/mosaic-ui.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('biasplit-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(networkFirst(req, url));
  else if (FONT_HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(req));
});

/** Prima la rete (rivalidata), poi la copia locale. */
async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  const key = url.origin + url.pathname;          // chiave senza query né frammento
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), NETWORK_TIMEOUT_MS);
  try {
    // Si usa l'URL e non la Request: una richiesta di navigazione non può
    // essere ricostruita con opzioni diverse.
    const res = await fetch(key, { cache: 'no-cache', credentials: 'same-origin', signal: ctrl.signal });
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(key)) || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
    return hit || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

/** Font: la copia locale se c'è, altrimenti la rete (e la si conserva). */
async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) await cache.put(req, res.clone());
    return res;
  } catch {
    return Response.error();
  }
}
