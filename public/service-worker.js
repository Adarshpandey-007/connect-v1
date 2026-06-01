// Connect V4 Service Worker — Phase 13
// Version must be bumped on every deployment to bust the old cache.
const APP_VERSION = '4.13.0';
const CACHE_NAME = `connect-v4-cache-${APP_VERSION}`;
const URLS_TO_CACHE = [
  '/',
  '/login',
  '/manifest.json',
  '/icon.svg'
];

self.addEventListener('install', (event) => {
  console.log(`[SW] Installing Connect v${APP_VERSION}`);
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(URLS_TO_CACHE);
      })
  );
  // Force the new service worker to activate immediately
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  console.log(`[SW] Activating Connect v${APP_VERSION}`);
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          // Delete ALL old caches that don't match the current version
          if (cacheName !== CACHE_NAME) {
            console.log(`[SW] Deleting old cache: ${cacheName}`);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  // Take control of all clients immediately (no page reload needed)
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Skip non-GET requests (POST, PUT, DELETE should never be cached)
  if (event.request.method !== 'GET') return;

  // Skip WebSocket upgrade requests (LiveKit uses WSS)
  if (event.request.url.startsWith('wss://')) return;

  // Skip API routes — they must always go to the server
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/')) return;

  // Network-first strategy for all other requests
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Cache successful responses for offline fallback
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request).then((response) => {
          if (response) {
            return response;
          }
          // For navigation requests, fall back to the cached root page
          if (event.request.mode === 'navigate') {
            return caches.match('/');
          }
        });
      })
  );
});
