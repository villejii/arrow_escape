// Pohja: vite.config.ts täyttää version ja tiedostolistan buildissä.
const CACHE = 'nuolipako-e592e8da7c75';
const FILES = ["./","assets/index-qokzfcQr.js","assets/index-disxC7U4.css","apple-touch-icon.png","icon-192.png","icon-512.png","icon-maskable-512.png","manifest.webmanifest"];

self.addEventListener('install', (e) => {
  // cache: 'reload' ohittaa GitHub Pagesin 10 minuutin selainvälimuistin.
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('nuolipako-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Välimuisti ensin: peli aukeaa heti ja ilman verkkoa. Uusi versio latautuu
// taustalla ja on käytössä seuraavalla avauksella.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(
    caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true, ignoreVary: true })).then((hit) => hit || fetch(e.request)),
  );
});
