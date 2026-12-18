// Service Worker: Cache-first für die App-Shell (statische Assets),
// NETZWERK-ONLY für /api/* (Login, Daten — niemals cachen!).
const CACHE = 'traningsapp-v35'; // bei jedem Release bumpen — sonst serviert der alte SW stale Assets
const ASSETS = ['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png']; // KEIN index.html — Navigation ist network-first

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // API und Non-GET strikt über Netzwerk — keine gecachten Daten/Logins
  if (req.method !== 'GET' || req.url.startsWith(self.location.origin + '/api')) return;
  if (!req.url.startsWith(self.location.origin)) return;
  // Seitenaufrufe (Navigation) network-first — sonst siehst du nach Updates ewig die alte App
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
