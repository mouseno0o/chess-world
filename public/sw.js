/* Chess World service worker — caches the app so it works offline. */
const VERSION = 'cw-v16';
const ASSETS = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'css/style.css',
  'js/chess.js', 'js/ai.js', 'js/ai-worker.js', 'js/universe.js', 'js/pieces.js', 'js/board.js', 'js/lessons.js', 'js/puzzles.js',
  'js/core.js', 'js/game.js', 'js/views.js', 'js/train.js', 'js/conquest.js', 'js/conquest-map.js', 'js/conquest-ui.js', 'js/p2p.js', 'js/main.js',
  'img/icon.svg', 'img/icon-192.png', 'img/icon-512.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/') || url.origin !== location.origin) return;
  // Network first (so updates arrive quickly), falling back to the cache when offline.
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
