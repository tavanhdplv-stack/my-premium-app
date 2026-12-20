// Service Worker for PreOrder PWA & Real-time Chat / Order Notifications
const CACHE_NAME = 'preorder-pwa-v4';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// Handle Incoming System Notifications via Service Worker Message
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, options } = event.data;
    event.waitUntil(self.registration.showNotification(title, options));
  }
});

// Support Server Web Push payloads if configured
self.addEventListener('push', (event) => {
  try {
    const payload = event.data ? event.data.json() : {};
    const title = payload.title || '🔔 ແຈ້ງເຕືອນໃໝ່ - PreOrder';
    const options = {
      body: payload.body || 'ມີຂໍ້ຄວາມ ຫຼື ອໍເດີໃໝ່ເຂົ້າມາ',
      icon: '/icon-192.png',
      badge: '/icon.png',
      tag: payload.tag || 'preorder-push',
      renotify: true,
      vibrate: [250, 100, 250],
      data: payload.data || { url: '/' },
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch (e) {
    // Ignore malformed push payload
  }
});

// Handle Notification Clicks (Focuses the app & jumps to exact chat/tab immediately)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const rawTargetUrl = typeof data.url === 'string' && data.url ? data.url : '/';
  let targetUrl = '/';
  try {
    const resolved = new URL(rawTargetUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.href;
    }
  } catch {
    targetUrl = '/';
  }
  const convoId = data.convoId;
  const tab = data.tab || (convoId ? 'chat' : undefined);
  const search = data.search;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.postMessage({
            type: 'NOTIFICATION_CLICK',
            tab,
            convoId,
            search,
          });
          if (convoId) {
            client.postMessage({ type: 'SELECT_CONVERSATION', convoId });
          }
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
