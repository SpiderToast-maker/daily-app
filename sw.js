// App shell cache so the app opens offline. Bump CACHE when files change.
const CACHE = 'daily-v5';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/lib/store.js', 'js/lib/gym.js', 'js/lib/ics.js', 'js/lib/courses.js',
  'js/ui/dom.js', 'js/ui/gym.js', 'js/ui/schedule.js', 'js/ui/learn.js', 'js/ui/settings.js',
  'data/cs231n.json', 'data/comm-interfaces.json',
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
  // Stale-while-revalidate: open instantly from cache, refresh the cache in the background.
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
