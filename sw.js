// Each time the app opens it takes the newest files, so testers get fixes as soon as they have signal.
// With no signal or a slow one it opens from the saved copy. Bump CACHE when the file list, a font or an icon changes.
const CACHE = 'dairytrio-v20';
// CODE changes between releases; fonts and icons hardly ever do.
const CODE = ['./', 'index.html', 'css/styles.css', 'js/core.js', 'js/accounts.js', 'js/config.js', 'js/cloud.js', 'js/i18n.js', 'js/demo.js', 'js/bill-image.js', 'js/app.js', 'manifest.webmanifest'];
const FILES = [...CODE, 'fonts/anek-latin.woff2', 'fonts/nastaliq.woff2', 'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dairytrio-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// On a weak signal a download can hang for a long time, so the app opens from the saved copy after 3 seconds.
const WAIT = 3000;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// Downloads all the code, and saves it only when every file has arrived, so two versions never mix.
// 'no-cache' asks the server whether a file changed; an unchanged one is not downloaded again.
async function download(late) {
  const got = await Promise.all(CODE.map(async (url) => {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(url);
    return [url, new Response(await res.blob(), res)];
  }));
  if (late()) await pause(5000);        // let a page that opened from the old copy finish reading it
  const cache = await caches.open(CACHE);
  await Promise.all(got.map(([url, res]) => cache.put(url, res)));
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // A page's own files come from the saved set that its page was opened with.
  if (e.request.mode !== 'navigate') {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
    return;
  }
  let tooLate = false;
  const update = download(() => tooLate).catch(() => {});    // no signal: keep what is saved
  e.waitUntil(update);                                       // carries on after the page has opened
  e.respondWith((async () => {
    await Promise.race([update, pause(WAIT).then(() => { tooLate = true; })]);
    return (await caches.match(e.request, { ignoreSearch: true })) || fetch(e.request).catch(() => caches.match('index.html'));
  })());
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
