// Service worker : fonctionnement hors ligne.
// - Met en cache l'application (fichiers statiques) à l'installation.
// - Ne met JAMAIS en cache de données utilisateur (elles sont dans IndexedDB,
//   chiffrées) et ne contacte aucun autre domaine.
// - BUILD est remplacé à chaque construction (scripts/build.sh) : un nouveau
//   BUILD = un nouveau cache = une mise à jour proposée à l'utilisateur.

const BUILD = 'dev';
const CACHE = `interim-${BUILD}`;

// Liste vérifiée par tests/static.test.js (tout fichier de www/ doit y figurer).
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/main.js',
  'js/app.js',
  'js/session.js',
  'js/store.js',
  'js/crypto-client.js',
  'js/crypto-worker.js',
  'js/config.js',
  'js/relay.js',
  'js/lib/autofill.js',
  'js/lib/calendar-import.js',
  'js/lib/csv.js',
  'js/lib/dates.js',
  'js/lib/filters.js',
  'js/lib/hours.js',
  'js/lib/ics.js',
  'js/lib/markdown.js',
  'js/lib/model.js',
  'js/lib/obsidian.js',
  'js/lib/overlap.js',
  'js/lib/reminders.js',
  'js/lib/sync.js',
  'js/lib/time.js',
  'js/lib/validate.js',
  'js/ui/backup-io.js',
  'js/ui/components.js',
  'js/ui/dom.js',
  'js/ui/fill.js',
  'js/ui/format.js',
  'js/ui/icons.js',
  'js/ui/notify.js',
  'js/ui/share.js',
  'js/ui/updates.js',
  'js/ui/views/backup.js',
  'js/ui/views/calendar.js',
  'js/ui/views/dashboard.js',
  'js/ui/views/directory.js',
  'js/ui/views/entries.js',
  'js/ui/views/export.js',
  'js/ui/views/import.js',
  'js/ui/views/lock.js',
  'js/ui/views/missions.js',
  'js/ui/views/profile.js',
  'js/ui/views/settings.js',
  'js/ui/views/share.js',
  'js/ui/views/stats.js',
  'wasm/crypto_core.js',
  'wasm/crypto_core_bg.wasm',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })));
    // Mise à jour automatique : dès que la nouvelle version est entièrement en
    // cache, elle remplace l'ancienne. La page décide ensuite quand recharger
    // (tout de suite si l'app est verrouillée, sinon au prochain verrouillage).
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('interim-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === 'navigate' ? 'index.html' : request;
    if (BUILD === 'dev') {
      // En développement : le réseau d'abord, pour voir les modifications.
      try { return await fetch(request); } catch { return (await cache.match(key, { ignoreSearch: true })) ?? Response.error(); }
    }
    // Navigation : toujours la page de l'application (les routes sont dans le #).
    return (await cache.match(key, { ignoreSearch: true })) ?? fetch(request);
  })());
});

// Toucher une notification de rappel : ouvre (ou ramène) l'application.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) return all[0].focus();
    return self.clients.openWindow('./');
  })());
});
