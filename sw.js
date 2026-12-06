const cacheName = 'finance-room-ui-9';
const shell = ['./', './index.html', './style.css?v=9', './app.mjs?v=9', './workspace.mjs?v=9',
  './ledger.mjs?v=9', './calendar.mjs?v=9', './schema.mjs?v=9', './crypto.mjs', './session.mjs', './demo.mjs', './firebase.mjs',
  './manifest.webmanifest', './icon.svg'];
const allowed = new Set(shell.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('finance-room-ui-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data === 'apply-update') void self.skipWaiting();
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !allowed.has(event.request.url)) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(event.request)) ||
    new Response('Finance Room richiede una connessione.', { status: 503 })));
});
