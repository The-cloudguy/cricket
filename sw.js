// Keeps a copy of the app on the phone, so it opens with no internet and no Wi-Fi.
// The build fills in the version and the files. A new version takes over as soon as all its files are
// here; until then, or without internet, the old one keeps working. phone/link.js shows it.
const VERSION = '79405ae59b52';
const NAME = `cricket-${VERSION}`;
const FILES = ["./","./app.js","./screens.js","./avatar.js","./style.css","./archivo.woff2","./icon.svg","./rules.js","./auction.js","./scoring.js","./tournament.js","./stats.js","./state.js","./understand.js","./backup.js","./past.js","./scorecard.js","./link.js","./zlib.js","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-full.png","./icon-180.png","./xlsx.js"];

self.addEventListener('install', (e) => {
  // The version in the address keeps an older copy, held somewhere on the way, from being mixed in.
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(`${f}?v=${VERSION}`, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('cricket-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(NAME).then(async (c) => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
