// Service worker: de app werkt ook zonder bereik langs het veld.
// Verhoog VERSION bij elke nieuwe versie, dan halen telefoons de nieuwe bestanden op.
const VERSION = 'coach-v0.48.9';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/soft.css',
  'vendor/preact-htm.js',
  'js/app.js',
  'js/theme.js',
  'js/store.js',
  'js/zones.js',
  'js/tour.js',
  'js/planner.js',
  'js/match.js',
  'js/ui.js',
  'js/motion.js',
  'js/profiles.js',
  'js/compute.js',
  'js/worker.js',
  'js/worker-core.js',
  'js/refresh.js',
  'js/planview.js',
  'js/playtime.js',
  'js/intro.js',
  'js/clubs.js',
  'js/quotes.js',
  'js/splash.js',
  'js/reveal.js',
  'js/teamswitch.js',
  'js/season.js',
  'js/newseason.js',
  'js/guests.js',
  'js/news.js',
  'js/ploegen.js',
  'js/ploegenui.js',
  'img/start.webp',
  'js/screens/home.js',
  'js/screens/live.js',
  'js/screens/wedstrijd.js',
  'js/screens/plan.js',
  'js/screens/gameplan.js',
  'js/ownplanner.js',
  'js/screens/afloop.js',
  'js/screens/seizoen.js',
  'js/screens/takenplanner.js',
  'js/taken.js',
  'js/speeldag.js',
  'js/screens/dagcheck.js',
  'js/screens/slotpicker.js',
  'js/screens/berichtvorm.js',
  'js/screens/team.js',
  'js/screens/spelers.js',
  'fonts/nunito-latin-500-normal.woff2',
  'fonts/nunito-latin-600-normal.woff2',
  'fonts/nunito-latin-700-normal.woff2',
  'fonts/nunito-latin-800-normal.woff2',
  'fonts/nunito-latin-900-normal.woff2',
  'fonts/inter-latin-600-normal.woff2',
  'fonts/inter-latin-700-normal.woff2',
  'fonts/inter-latin-800-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' = altijd vers van de server, nooit uit de browsercache (anders kan een nieuwe versie oude bestanden meenemen)
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    // alleen onze eigen oude versies weg (v0.48.7): andere apps op ulfberth-nl.github.io gebruiken dezelfde opslag
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('coach-v') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // De uitlegpagina (en haar plaatjes) wordt gedeeld als link: altijd eerst vers van de server, de opslag alleen zonder bereik.
  // Anders blijft een telefoon die de app al kent een oude uitleg tonen.
  if (/\/installeren\.(html|js)$/.test(url.pathname) || url.pathname.includes('/uitleg/') || url.pathname.endsWith('/og-image.jpg')) {
    event.respondWith(
      fetch(url.href, { cache: 'no-cache' }).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(url.pathname, copy)); }
        return res;
      }).catch(() => caches.match(url.pathname).then((hit) => hit || caches.match(req, { ignoreSearch: true })))
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match('index.html')))
  );
});
