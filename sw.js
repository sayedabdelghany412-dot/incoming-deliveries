// INCOMING DELIVERIES CONTROL SYSTEM - service worker
// Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Caches ONLY the application shell (HTML/CSS/JS/fonts) so the app installs and opens fast.
// Database requests (Supabase) are never cached: data is always read from and written to the cloud.
const CACHE = 'idcs-shell-v1.1.0';
const SHELL = ['./', './index.html', './css/app.css', './js/app.js', './js/api.js', './js/store.js', './js/util.js', './js/ui.js', './js/actions.js',
  './js/columns.js', './js/charts.js', './js/metrics.js', './js/export.js', './js/i18n.js', './js/i18n-ar.js', './js/importer.js',
  './vendor/supabase.js', './vendor/chart.umd.js', './manifest.webmanifest', './icons/icon.svg'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/js/config.js')) return; // network only
  // network first, fall back to the cached shell when offline
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
