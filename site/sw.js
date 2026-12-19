// ChessReview Service Worker — veille et signalement de synchronisation en arrière-plan
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

async function notifyClientsSync() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'chessreview:bg-sync' });
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'chessreview-sync') event.waitUntil(notifyClientsSync());
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'chessreview-periodic-sync') event.waitUntil(notifyClientsSync());
});
