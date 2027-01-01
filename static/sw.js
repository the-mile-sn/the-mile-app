'use strict';
const CACHE = 'the-mile-shell-v129-native-top';
const SHELL = ['/', '/style.css?v=146', '/app.js?v=151', '/logo.png', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/pdf-open.html', '/pdf-open.css', '/pdf-open.js'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  const networkFirst = request.mode === 'navigate' || ['/app.js','/style.css','/sw.js','/manifest.webmanifest','/admin-microcycles.js','/admin-microcycles.css','/jogador-v2.js','/jogador-v2.css','/jogador-v2.html','/chef.js','/chef.css','/chef-chat-demo.js','/chef-chat-demo.css','/chef'].includes(url.pathname);
  if (networkFirst) {
    event.respondWith(
      fetch(request).then(response => {
        // A missing static asset is never an offline shell. Do not cache a 404.
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then(r => r || caches.match('/')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) {}
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
  if (payload?.version === 2) {
    if (typeof payload.id !== 'string' || !/^[a-f0-9]{32}$/.test(payload.id)) return;
    const template = ["game","weight","birthday","document","assessment","menu"].includes(payload.kind) &&
      typeof payload.title === 'string' && payload.title.trim() && payload.title.length <= 120 &&
      typeof payload.body === 'string' && payload.body.trim() && payload.body.length <= 1000;
    const title = template ? payload.title : 'The Mile';
    const body = template ? payload.body : (payload.language === 'en-GB' ? 'You have a new notification.' : payload.language === 'es-ES' ? 'Tienes una nueva notificación.' : 'Tens uma nova notificação.');
    event.waitUntil(self.registration.showNotification(title, {
      body, icon:'/icon-192.png', badge:'/icon-192.png',
      tag:'mile-v2-'+payload.id, data:{notificationId:payload.id}
    }));
    return;
  }
  const title = String(payload.title || 'The Mile');
  const options = {body: String(payload.body || ''), icon: '/icon-192.png', badge: '/icon-192.png', tag: String(payload.id || 'mile-notification'), data: {url: '/'}};
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id = event.notification.data?.notificationId;
  const isV2 = typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
  const destination = new URL(isV2 ? '/?notification='+encodeURIComponent(id) : '/?view=notifications', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        try {
          const target = await client.navigate(destination);
          if (target) return target.focus();
        } catch (_) {
          if (!isV2) { try { return client.focus(); } catch (_) {} }
        }
      }
    }
    return self.clients.openWindow(destination);
  })());
});
