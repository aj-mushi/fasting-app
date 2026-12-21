// Offline support: the app shell is cached so the app opens without a connection.
// Bump VERSION whenever you change any file below so phones pick up the update.
const VERSION = 'v53';
const CACHE = `fasting-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/brand.js',
  './js/bell.js',
  './js/themebtn.js',
  './js/lib/schedule.js',
  './js/lib/nudges.js',
  './js/lib/zones.js',
  './js/lib/ramadan.js',
  './js/lib/today.js',
  './js/lib/extras.js',
  './js/lib/badges.js',
  './js/lib/review.js',
  './js/lib/importer.js',
  './js/lib/report.js',
  './js/lib/onboarding.js',
  './js/onboarding.js',
  './js/theme.js',
  './js/db.js',
  './js/server.js',
  './js/sync.js',
  './js/native.js',
  './js/ticktick.js',
  './js/health.js',
  './js/ui.js',
  './js/refresh.js',
  './js/lock.js',
  './js/icons.js',
  './js/lib/time.js',
  './js/lib/units.js',
  './js/lib/initials.js',
  './js/lib/stats.js',
  './js/lib/food.js',
  './js/lib/reminders.js',
  './js/lib/analytics.js',
  './js/lib/challenges.js',
  './js/lib/foods.js',
  './js/lib/health.js',
  './js/lib/activity.js',
  './js/lib/pull.js',
  './js/lib/mood.js',
  './js/lib/greetings.js',
  './js/lib/lock.js',
  './js/lib/insights.js',
  './js/insights.js',
  './js/views/fast.js',
  './js/views/activity.js',
  './js/views/log.js',
  './js/views/explore.js',
  './js/views/weight.js',
  './js/views/water.js',
  './js/views/food.js',
  './js/views/mood.js',
  './js/views/analytics.js',
  './js/views/settings.js',
  './js/views/targets.js',
  './js/views/food-add.js',
  './js/views/idea.js',
  './js/views/prefs.js',
  './js/views/grocery.js',
  './js/views/share.js',
  './js/views/ramadan.js',
  './js/views/review.js',
  './js/views/export.js',
  './js/views/import.js',
  './js/lib/day.js',
  './js/lib/widgets.js',
  './js/lib/ideas.js',
  './js/lib/grocery.js',
  './js/lib/body.js',
  './js/lib/nutrition.js',
  './fonts/open-sans-latin.woff2',
  './fonts/manrope-latin.woff2',
  './icons/funga-192.png',
  './icons/funga-touch-180.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fasting-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Same-origin GETs: network first (so updates show up), cache as fallback when offline.
// The app's API (/api/...) and anything cross-origin always go straight to the network.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? caches.match('./index.html'))),
  );
});

// Reminder notifications sent by the server (worker/index.js). iOS requires that every push
// shows a notification, so fall back to a generic one if the payload is unreadable.
self.addEventListener('push', (e) => {
  let msg = {};
  try { msg = e.data?.json() ?? {}; } catch { /* keep defaults */ }
  e.waitUntil(self.registration.showNotification(msg.title || 'Funga', {
    body: msg.body || '',
    tag: msg.tag || 'fast',
    icon: './icons/funga-192.png',
    badge: './icons/funga-192.png',
    data: { url: msg.url || './#/fast' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || './#/fast', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if ('focus' in w) { await w.focus(); if ('navigate' in w) await w.navigate(target).catch(() => {}); return; }
    }
    await clients.openWindow(target);
  })());
});
