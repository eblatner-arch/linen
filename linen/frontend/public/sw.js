const CACHE_NAME = 'linen-assets-v4';

self.addEventListener('install', () => {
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
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache API, SSE, manifest, sw, or HTML navigations so upgrades are always fresh
  if (
    req.mode === 'navigate' ||
    url.pathname.includes('/api/') ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.endsWith('/sw.js')
  ) {
    return;
  }

  // Cache-first + silent background refresh for immutable Vite assets and Google Fonts
  const isImmutableAsset =
    url.pathname.includes('/assets/') ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isImmutableAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) {
          fetch(req)
            .then((fresh) => {
              if (fresh && (fresh.ok || fresh.type === 'opaque')) {
                cache.put(req, fresh.clone());
              }
            })
            .catch(() => {});
          return cached;
        }
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone());
          }
          return res;
        } catch (err) {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Icons and other static files: network first, fallback to cache
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// ---------- Native Web Push (iOS 16.4+ Standalone PWA & Desktop) ----------
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Linen',
    body: 'You have a gentle reminder.',
    tab: 'today',
    tag: 'linen',
    url: './?tab=today',
  };
  try {
    if (event.data) {
      payload = { ...payload, ...event.data.json() };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  const tab = payload.tab || 'today';
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Linen', {
      body: payload.body || '',
      icon: './icon-192.png?v=3',
      badge: './icon-192.png?v=3',
      tag: payload.tag || 'linen',
      renotify: true,
      data: {
        tab,
        url: payload.url || `./?tab=${tab}`,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const tab = data.tab || 'today';
  const targetUrl = new URL(`./?tab=${encodeURIComponent(tab)}`, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
          client.postMessage({ type: 'LINEN_NAVIGATE', tab });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
