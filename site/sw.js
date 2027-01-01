// ChessAnalyx Service Worker — veille, synchronisation en arrière-plan et secours hors-ligne.
const CACHE = 'chessanalyx-shell-v27';
const SHELL = [
  './', './index.html', './style.css', './premium.css', './responsive.css', './plans.js', './path.mjs', './bots-ui.mjs', './board-theme.mjs', './video-exporter.mjs', './watch.mjs', './vendor/chess.js', './mobile.css', './polish.css', './scene3d.js', './script.js', './play.mjs', './learn.mjs', './bot-profiles.mjs', './progress-utils.mjs', './puzzle-progress.mjs', './sounds.js', './ux.js', './city.html', './vendor/three/three.module.min.js', './cinema.mjs', './extension.html', './data/puzzles-seed.js', './vendor/stockfish/stockfish-19-lite-single.js', './vendor/stockfish/stockfish-19-lite-single.wasm', './manifest.webmanifest',
  './images/chessanalyx-mark.svg', './images/chessanalyx-mark-192.png', './images/chessanalyx-mark-512.png',
  './images/pieces/wn.svg', './images/pieces/staunton/wk.svg', './images/pieces/staunton/wq.svg', './images/pieces/staunton/wr.svg', './images/pieces/staunton/wb.svg', './images/pieces/staunton/wn.svg', './images/pieces/staunton/wp.svg', './images/pieces/staunton/bk.svg', './images/pieces/staunton/bq.svg', './images/pieces/staunton/br.svg', './images/pieces/staunton/bb.svg', './images/pieces/staunton/bn.svg', './images/pieces/staunton/bp.svg', './offline.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('chessanalyx-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function notifyClientsSync() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'chessanalyx:bg-sync' });
}

// Navigations : réseau d'abord (contenu toujours frais), secours sur le cache puis page hors-ligne.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, moteur, polices : jamais interceptés
  if (url.pathname.startsWith('/.netlify/')) return; // fonctions : toujours en direct
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {}); return res; })
        .catch(async () => (await caches.match('./index.html')) || (await caches.match('./offline.html')) || Response.error())
    );
    return;
  }
  // Ressources statiques same-origin : cache d'abord pour un démarrage instantané, mise à jour en arrière-plan.
  if (/\.(?:css|js|mjs|svg|png|jpg|jpeg|webp|ico|webmanifest|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => {
        const network = fetch(req).then(res => {
          if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
          return res;
        }).catch(() => cached || Response.error());
        // Code (JS/CSS) : réseau d'abord, pour ne jamais faire tourner une ancienne version après une mise à jour.
        return /\.(?:css|js|mjs)$/i.test(url.pathname) ? network : (cached || network);
      })
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'chessanalyx-sync' || event.tag === 'chessreview-sync') event.waitUntil(notifyClientsSync());
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'chessanalyx-periodic-sync') event.waitUntil(notifyClientsSync());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      const existing = clients.find(client => 'focus' in client);
      return existing ? existing.focus() : self.clients.openWindow('./#messages');
    })
  );
});
