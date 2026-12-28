'use strict';
const CACHE_NAME = 'erp-pwa-shell-v3';
const PRECACHE_URLS = [
  '/app-boot.html',
  '/app-config.js',
  '/manifest.json',
  '/mts-icon-192.png',
  '/mts-icon-512.png',
  '/pwa-install.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }

  // Never intercept API calls or cross-origin discovery probes
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Navigation requests: Network-First so employees ALWAYS get the latest server UI;
  // fallback to cached /app-boot.html auto-discovery bootloader if server restarted or tunnel rotated!
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res.status === 502 || res.status === 503 || res.status === 504 || res.status === 530) {
            return caches.match('/app-boot.html').then((boot) => boot || res);
          }
          return res;
        })
        .catch(() => caches.match('/app-boot.html').then((boot) => boot || Response.error()))
    );
    return;
  }

  // Static shell assets: Network-First with cache fallback
  if (PRECACHE_URLS.includes(url.pathname) || url.pathname === '/offline-tw.css') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
  }
});

// Background OS Notifications (Android Chrome, iPhone iOS 16.4+ PWA, Windows/Mac)
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try { payload = event.data.json(); } catch { payload = { body: event.data.text() }; }
  }
  const title = String(payload.title || 'MTS International ERP');
  const options = {
    body: String(payload.body || payload.message || 'يوجد تحديث جديد في النظام'),
    icon: payload.icon || '/mts-icon-192.png',
    badge: payload.badge || '/mts-icon-192.png',
    tag: payload.tag || ('mts-erp-' + Date.now()),
    renotify: true,
    dir: 'rtl',
    lang: 'ar',
    vibrate: [200, 100, 200],
    data: {
      url: payload.url || '/',
      module: payload.module || 'dashboard',
      notifId: Number(payload.notifId || 0),
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = String(data.url || '/');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          try {
            client.postMessage({ type: 'ERP_OPEN_MODULE', module: data.module || 'dashboard', notifId: Number(data.notifId || 0) });
          } catch {}
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
