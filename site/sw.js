// Halocline Ambient offline cache: only the ambient app and the tank it runs are cached (cache-first, refreshed in
// the background); every other page of the site goes straight to the network.
const CACHE = 'halocline-ambient-v1';
const OWN = /\/(ambient\.html|ambient\.webmanifest|tank\/|media\/icon-|media\/favicon)/;
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['ambient.html', 'ambient.webmanifest', 'tank/showcase.html']).catch(() => {}))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('halocline-ambient-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !OWN.test(u.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: u.pathname.endsWith('showcase.html') });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
