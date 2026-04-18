self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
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

  const title = payload.title || 'ParkWhere';
  const options = {
    body: payload.body || 'You have a new parking update.',
    icon: payload.icon || '/favicon.ico',
    badge: payload.badge || '/favicon.ico',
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

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(destinationUrl.href);
          return client.focus();
        }
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(destinationUrl.href);
      }

      return undefined;
    }),
  );
});