/* Payday service worker: network first, so a new version always arrives; the cache is only a fallback when offline. */
var CACHE = 'payday-app-v1';
var SHELL = ['./', 'index.html', 'css/style.css', 'js/config.js', 'js/logic.js', 'js/themes.js', 'js/charts.js', 'js/store.js', 'js/cloud.js', 'js/lock.js', 'js/ui.js', 'js/wizard.js', 'js/screens.js', 'js/actions.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;            // never touch Google or font requests, nor any data call
  e.respondWith(fetch(r).then(function (res) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, copy); }); return res; }).catch(function () { return caches.match(r); }));
});
