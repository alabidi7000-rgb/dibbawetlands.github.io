/**
 * رَفيف دِبّا | RAFEF DIBBA — Lightweight Network-First Service Worker
 * Enables native "Add to Home Screen / Install App" on Android & keeps updates fresh.
 */
const CACHE_NAME = 'rafef-dibba-shell-v2';
const SHELL_ASSETS = [
  './manifest.webmanifest',
  './assets/brand/rafef-dibba-emblem.png',
  './assets/brand/icon-192.png',
  './assets/brand/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Always bypass HTTP cache on HTML navigations so mobile & iPad PWA updates appear immediately
  const isNav = event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  const fetchReq = isNav ? new Request(event.request, { cache: 'no-cache' }) : event.request;

  event.respondWith(
    fetch(fetchReq)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
