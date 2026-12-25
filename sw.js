// App shell cache so the app opens offline. Bump CACHE when files change.
const CACHE = 'daily-v18';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/lib/store.js', 'js/lib/profiles.js', 'js/lib/gym.js', 'js/lib/ics.js', 'js/lib/courses.js', 'js/lib/layout.js', 'js/lib/pin.js', 'js/lib/native.js', 'js/lib/themes.js', 'js/lib/rooms.js',
  'js/ui/dom.js', 'js/ui/tracker.js', 'js/ui/gym.js', 'js/ui/study.js', 'js/ui/schedule.js', 'js/ui/learn.js', 'js/ui/settings.js', 'js/ui/profiles.js', 'js/ui/campus.js',
  'data/cs231n.json', 'data/comm-interfaces.json', 'data/campus.json',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Network first, so a new version shows on the next open; the cache is only for offline.
  e.respondWith(caches.open(CACHE).then(cache =>
    fetch(e.request.url, { cache: 'no-cache' })
      .then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; })
      .catch(async () => (await cache.match(e.request, { ignoreSearch: true })) || Response.error())));
});
