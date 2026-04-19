const APP_SHELL_CACHE_NAME = 'parkwhere-app-shell-v1';
const RUNTIME_CACHE_NAME = 'parkwhere-runtime-v1';
const APP_SHELL_FILES = [
  '/',
  '/manifest.webmanifest',
  '/ParkWhere.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

function isAppShellRequest(requestUrl, request) {
  if (request.method !== 'GET') {
    return false;
  }

  if (request.mode === 'navigate') {
    return true;
  }

  if (requestUrl.origin !== self.location.origin) {
    return false;
  }

  if (requestUrl.pathname.startsWith('/api/')) {
    return false;
  }

  return ['document', 'script', 'style', 'image', 'font'].includes(request.destination);
}

async function handleAppShellRequest(event) {
  const request = event.request;
  const requestUrl = new URL(request.url);

  if (request.mode === 'navigate') {
    try {
      const networkResponse = await fetch(request);
      const cache = await caches.open(RUNTIME_CACHE_NAME);
      await cache.put(request, networkResponse.clone());
      return networkResponse;
    } catch {
      const cachedResponse = await caches.match(request);
      return cachedResponse || caches.match('/');
    }
  }

  const cachedResponse = await caches.match(request);
  if (cachedResponse) {
    event.waitUntil((async () => {
      try {
        const networkResponse = await fetch(request);
        const cache = await caches.open(RUNTIME_CACHE_NAME);
        await cache.put(request, networkResponse.clone());
      } catch {
        // Ignore background refresh failures.
      }
    })());
    return cachedResponse;
  }

  const networkResponse = await fetch(request);
  if (requestUrl.origin === self.location.origin) {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    await cache.put(request, networkResponse.clone());
  }

  return networkResponse;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_SHELL_CACHE_NAME);
    await cache.addAll(APP_SHELL_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheKeys = await caches.keys();
    await Promise.all(
      cacheKeys
        .filter((cacheKey) => cacheKey !== APP_SHELL_CACHE_NAME && cacheKey !== RUNTIME_CACHE_NAME)
        .map((cacheKey) => caches.delete(cacheKey)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);

  if (!isAppShellRequest(requestUrl, event.request)) {
    return;
  }

  event.respondWith(handleAppShellRequest(event));
});

self.addEventListener('push', (event) => {
  const payload = (() => {
    if (!event.data) {
      return {};
    }

    try {
      return event.data.json();
    } catch {
      return {
        body: event.data.text(),
      };
    }
  })();

  const title = payload.title || 'ParkWhere notification';
  const options = {
    body: payload.body || 'You have a new parking update.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || 'parkwhere-notification',
    data: {
      notificationId: payload.notificationId || null,
      url: payload.url || '/',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = event.notification?.data?.url || '/';
  const notificationId = event.notification?.data?.notificationId || null;
  const destinationUrl = new URL(targetUrl, self.location.origin);

  if (notificationId && destinationUrl.origin === self.location.origin) {
    destinationUrl.searchParams.set('notificationReadId', notificationId);
  }

  const destination = destinationUrl.href;

  // WindowClient.navigate() has very limited cross-browser support and fails
  // silently on Safari/iOS. The most reliable approach is:
  //   1. If a tab is already at the exact URL, focus it.
  //   2. Otherwise use openWindow(), which is universally supported and opens
  //      (or re-activates) the PWA at the correct URL on all platforms.
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const exactMatch = clients.find((c) => c.url === destination);
      if (exactMatch && 'focus' in exactMatch) {
        return exactMatch.focus();
      }

      return self.clients.openWindow(destination);
    }),
  );
});