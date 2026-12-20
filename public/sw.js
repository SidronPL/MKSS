// Service worker: tylko pliki aplikacji (kod). Dane użytkownika są w IndexedDB, nie w cache.
const CACHE = 'war8-v4';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest']))); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // sieć najpierw (aktualizacje), cache przy braku zasięgu
  e.respondWith(
    fetch(req.mode === 'navigate' ? new Request(req, { cache: 'no-cache' }) : req) // strona zawsze sprawdzana na serwerze (omija cache HTTP)
      .then((res) => { if (res.ok) { const kopia = res.clone(); caches.open(CACHE).then((c) => c.put(req, kopia)); } return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html'))),
  );
});
