// Network first, cache as fallback: testers get fixes as soon as they have signal,
// and the app still opens with none. Bump CACHE when the file list changes.
const CACHE = 'dairytrio-v17';
const FILES = ['./', 'index.html', 'styles.css', 'core.js', 'accounts.js', 'config.js', 'cloud.js', 'i18n.js', 'demo.js', 'bill-image.js', 'app.js',
  'fonts/anek-latin.woff2', 'fonts/nastaliq.woff2',
  'manifest.webmanifest', 'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dairytrio-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('index.html'))));
});

// A notification from the server, shown even when the app is closed.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* shown with the app name only */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Dairy Trio', { body: m.body || '', icon: 'icons/icon-192.png', tag: 'milk-today', renotify: true }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow('./'))));
});
