// Records are confidential, so they are never cached on the device. Only an offline notice is stored.
const CACHE = 'vbo-v1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/offline.html', '/icons/icon-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html'))); });
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch { /* shown with defaults */ }
  e.waitUntil(self.registration.showNotification(d.title || 'VRENCES Business OS', { body: d.body || 'You have a reminder', tag: d.tag, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', silent: false, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = new URL(e.notification.data?.url || '/', self.location.origin); if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => { const c = list.find((x) => 'focus' in x); if (c) { await c.focus(); return c.navigate(url.href).catch(() => self.clients.openWindow(url.href)); } return self.clients.openWindow(url.href); }));
});
