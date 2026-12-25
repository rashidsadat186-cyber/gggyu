/* Sultan PWA service worker — resilient offline shell */
const CACHE_PREFIX = 'sultan-pwa-';
const CACHE_NAME = 'sultan-pwa-20261225-v2';
const APP_SHELL = [
  './', './index.html', './manifest.webmanifest', './offline-bot.js',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  'https://www.gstatic.com/firebasejs/10.13.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.13.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore-compat.js',
  'https://fonts.googleapis.com/css2?family=Vazirmatn:wght@600;700;800;900&display=swap'
];
const CDN_HOSTS = new Set(['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com']);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async path => {
      try {
        const response = await fetch(path, { cache: 'reload' });
        if (response && (response.ok || response.type === 'opaque')) await cache.put(path, response);
      } catch (_) { /* Optional network assets must not block installation. */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function navigationFallback(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    let response;
    try { response = await fetch(request, { signal: controller.signal }); }
    finally { clearTimeout(timer); }
    if (response && response.ok) {
      await cache.put('./index.html', response.clone());
      return response;
    }
  } catch (_) { /* Use the saved app shell below. */ }
  return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Do not cache Firestore/Auth API data or user-specific database responses.
  if (url.origin !== self.location.origin) {
    if (!CDN_HOSTS.has(url.hostname) || /firestore|googleapis\.com\/v1/.test(url.href)) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) await cache.put(request, response.clone());
        return response;
      } catch (_) { return Response.error(); }
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(navigationFallback(request));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    } catch (_) { return Response.error(); }
  })());
});
