// Connect V4 Service Worker — Phase 19
// Version must be bumped on every deployment to bust the old cache.
const APP_VERSION = '4.16.0';
const CACHE_NAME = `connect-v4-cache-${APP_VERSION}`;
const URLS_TO_CACHE = [
  '/',
  '/login',
  '/manifest.webmanifest',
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

const DB_NAME = 'connect-vault-cache';
const DB_VERSION = 1;

function getCachedFileFromIndexedDB(fileId) {
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files', { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains('keys')) {
        db.createObjectStore('keys', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction(['files', 'keys'], 'readonly');
        const filesStore = tx.objectStore('files');
        const keysStore = tx.objectStore('keys');

        const fileReq = filesStore.get(fileId);
        fileReq.onsuccess = () => {
          const cachedRecord = fileReq.result;
          if (!cachedRecord) {
            resolve(null);
            return;
          }

          const keyReq = keysStore.get('master-key');
          keyReq.onsuccess = async () => {
            const keyRecord = keyReq.result;
            if (!keyRecord || !keyRecord.key) {
              resolve(null);
              return;
            }

            try {
              const decryptedBuffer = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: cachedRecord.iv },
                keyRecord.key,
                cachedRecord.encryptedData
              );
              resolve({
                buffer: decryptedBuffer,
                type: cachedRecord.type,
                fileName: cachedRecord.fileName
              });
            } catch (err) {
              console.error('[SW] Decryption failed:', err);
              resolve(null);
            }
          };
          keyReq.onerror = () => resolve(null);
        };
        fileReq.onerror = () => resolve(null);
      } catch (err) {
        console.error('[SW] DB transaction failed:', err);
        resolve(null);
      }
    };
    request.onerror = () => resolve(null);
  });
}

function saveToIndexedDB(fileId, buffer, contentType) {
  const request = indexedDB.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains('files')) {
      db.createObjectStore('files', { keyPath: 'fileId' });
    }
    if (!db.objectStoreNames.contains('keys')) {
      db.createObjectStore('keys', { keyPath: 'id' });
    }
  };
  request.onsuccess = () => {
    const db = request.result;
    try {
      const tx = db.transaction(['files', 'keys'], 'readwrite');
      const filesStore = tx.objectStore('files');
      const keysStore = tx.objectStore('keys');

      const keyReq = keysStore.get('master-key');
      keyReq.onsuccess = async () => {
        let keyRecord = keyReq.result;
        let key;
        if (!keyRecord || !keyRecord.key) {
          try {
            key = await crypto.subtle.generateKey(
              { name: 'AES-GCM', length: 256 },
              true,
              ['encrypt', 'decrypt']
            );
            keysStore.put({ id: 'master-key', key });
          } catch (err) {
            console.error('[SW] Failed to generate key:', err);
            return;
          }
        } else {
          key = keyRecord.key;
        }

        try {
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const encryptedData = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            buffer
          );

          filesStore.put({
            fileId,
            encryptedData,
            iv,
            type: contentType,
            fileName: 'cached-preview',
            size: buffer.byteLength
          });
          console.log(`[SW] Cached & encrypted file: ${fileId}`);
        } catch (err) {
          console.error('[SW] Encryption failed:', err);
        }
      };
    } catch (err) {
      console.error('[SW] DB transaction failed:', err);
    }
  };
}

self.addEventListener('fetch', (event) => {
  // Skip non-GET requests (POST, PUT, DELETE should never be cached)
  if (event.request.method !== 'GET') return;

  // Skip WebSocket upgrade requests (LiveKit uses WSS)
  if (event.request.url.startsWith('wss://')) return;

  const url = new URL(event.request.url);

  // Intercept secure previews to check / write IndexedDB Cache
  if (url.pathname === '/api/vault/preview') {
    const fileId = url.searchParams.get('fileId');
    if (fileId) {
      event.respondWith(
        getCachedFileFromIndexedDB(fileId).then((cached) => {
          if (cached) {
            console.log(`[SW] Cache HIT for preview: ${fileId}`);
            return new Response(cached.buffer, {
              headers: {
                'Content-Type': cached.type,
                'Content-Length': cached.buffer.byteLength.toString(),
                'Cache-Control': 'public, max-age=3600'
              }
            });
          }
          
          return fetch(event.request).then((response) => {
            if (response.status === 200) {
              const responseClone = response.clone();
              responseClone.arrayBuffer().then((buffer) => {
                saveToIndexedDB(fileId, buffer, response.headers.get('Content-Type') || 'application/octet-stream');
              }).catch(e => console.error('[SW] Failed to extract buffer for cache:', e));
            }
            return response;
          });
        }).catch((err) => {
          console.error('[SW] Cache processing error:', err);
          return fetch(event.request);
        })
      );
      return;
    }
  }

  // Skip API routes — they must always go to the server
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

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: 'Connect', body: event.data.text() };
  }

  const title = data.title || 'Connect';
  const options = {
    body: data.body || 'New activity on Connect',
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: data.url || 'connect-notification',
    data: { url: data.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

