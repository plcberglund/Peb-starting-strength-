// Gör att appen startar utan nät. Filerna serveras från cachen direkt
// och hämtas samtidigt på nytt i bakgrunden. När den här filen ändras installeras
// en ny version, och appen laddar då om sig själv (se slutet av js/app.js).

const CACHE = 'peb-ss-v6';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/views.js',
  './js/program.js',
  './js/store.js',
  './js/device.js',
  './js/chart.js',
  './js/confetti.js',
  './js/util.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' går förbi webbläsarens egen cache, så att alla filer är från samma version.
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('peb-ss-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Uppdateringsknappen frågar med ?ping för att få veta om det finns nät på riktigt.
  if (url.searchParams.has('ping')) return;
  url.search = '';
  url.hash = '';

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(url.href);
      const fresh = fetch(url.href, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) cache.put(url.href, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(fresh);
        return cached;
      }
      const res = await fresh;
      if (res) return res;
      if (req.mode === 'navigate') {
        const shell = await cache.match(new URL('./index.html', self.location).href);
        if (shell) return shell;
      }
      return new Response('Ingen uppkoppling', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })(),
  );
});
