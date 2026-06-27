/*
 * sw.js — Service Worker de NotaCal
 * ------------------------------------------------------------------
 * Cachea el "shell" de la app para apertura instantánea y uso offline.
 * Estrategia: cache-first para el shell; para todo lo demás, red con
 * fallback a caché. Sube CACHE_VERSION al cambiar archivos del shell.
 */
var CACHE_VERSION = 'notacal-v1';
var SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'parser.js',
  'calendar.js',
  'storage.js',
  'ai.js',
  'vendor/chrono.min.js',
  'manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      // addAll falla si algún recurso falla; usamos add tolerante.
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () { /* tolerante */ });
      }));
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE_VERSION) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // Solo gestionamos peticiones de mismo origen (no la API de Google ni IA).
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (res) {
        // Cachea copias de recursos del mismo origen.
        var copy = res.clone();
        caches.open(CACHE_VERSION).then(function (cache) { cache.put(req, copy).catch(function () {}); });
        return res;
      }).catch(function () {
        // Fallback offline a la portada.
        return caches.match('index.html');
      });
    })
  );
});
