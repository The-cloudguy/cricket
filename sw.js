// Keeps a copy of the app on the phone, so it opens with no internet and no Wi-Fi.
// The build fills in the version and the files. A new version waits until the app is closed.
const NAME = 'cricket-5d55bed71e03';
const FILES = ["./","./app.js","./screens.js","./avatar.js","./style.css","./archivo.woff2","./icon.svg","./rules.js","./auction.js","./scoring.js","./tournament.js","./stats.js","./state.js","./understand.js","./backup.js","./past.js","./scorecard.js","./link.js","./zlib.js","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-full.png","./icon-180.png","./xlsx.js"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('cricket-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(NAME).then(async (c) => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
