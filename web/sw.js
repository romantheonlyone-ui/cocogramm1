/* Cocogramm service worker — офлайн-оболочка и быстрые ассеты */
const VERSION = 'cocogramm-v1.2.0-push2';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './js/config.js',
  './js/app.js',
  './js/icons.js',
  './assets/logo.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/fonts/nunito-variable.ttf',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/') || url.pathname.startsWith('/downloads/') || url.pathname === '/ws') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put('./index.html', copy)).catch(() => undefined);
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      });
    })
  );
});

/* ---------- push ---------- */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Cocogramm';
  const payload = data.data && typeof data.data === 'object' ? data.data : {};
  const chatId = data.chatId || payload.chatId || null;
  const targetUrl = data.url || payload.url || './';
  const options = {
    body: data.body || 'Новое сообщение',
    icon: './assets/icon-192.png',
    badge: './assets/icon-192.png',
    tag: data.tag || `cocogramm-${chatId || 'message'}`,
    renotify: true,
    data: { chatId, url: targetUrl },
    vibrate: [90, 50, 90],
    timestamp: Date.now(),
  };
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const focused = windows.some((client) => client.focused && client.url.startsWith(self.location.origin));
      if (focused) return;
      await self.registration.showNotification(title, options).catch(() => undefined);
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const chatId = event.notification.data?.chatId;
  const target = new URL(event.notification.data?.url || './', self.location.origin);
  if (chatId) target.searchParams.set('chat', chatId);
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if (chatId) client.postMessage({ type: 'open-chat', chatId });
          return client.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })()
  );
});
