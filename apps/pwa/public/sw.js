/* global self, caches, clients, fetch, URL */

const CACHE_NAME = 'mg-pwa-shell-v1';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return response;
      });
    })
  );
});

function formatDefaultTitle(eventType) {
  switch (eventType) {
    case 'approval_needed':
      return 'Approval Needed';
    case 'quota_hit':
      return 'Account Quota Reached';
    case 'task_done':
    default:
      return 'Task Completed';
  }
}

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const eventType = data.eventType || 'task_done';
  const title = data.title || formatDefaultTitle(eventType);
  const body = data.body || 'Open Multi-Gravity Remote to review.';
  const targetUrl = data.url || './';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icon.svg',
      badge: './icon.svg',
      requireInteraction: eventType === 'approval_needed',
      data: {
        url: targetUrl,
        eventType,
        accountId: data.accountId,
        taskId: data.taskId,
      },
      tag: data.tag || `${eventType}:${data.taskId || 'default'}`,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const base = notifData.url || './';
  const focusUrl = new URL(base, self.location.origin);
  if (notifData.accountId) focusUrl.searchParams.set('accountId', String(notifData.accountId));
  if (notifData.taskId) focusUrl.searchParams.set('taskId', String(notifData.taskId));
  if (notifData.eventType) focusUrl.searchParams.set('eventType', String(notifData.eventType));

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('postMessage' in client) {
          client.postMessage({
            type: 'mg:notification-focus',
            accountId: notifData.accountId || null,
            taskId: notifData.taskId || null,
            eventType: notifData.eventType || null,
          });
        }
        if ('focus' in client) {
          return client.focus();
        }
      }
      return clients.openWindow(focusUrl.toString());
    })
  );
});
