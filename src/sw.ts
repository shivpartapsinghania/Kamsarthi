/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { flushDiarySyncQueue, SYNC_TAG } from './lib/offlineSyncDb.ts';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

// Cache Google Fonts stylesheets and font files for low-bandwidth sites
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
  new StaleWhileRevalidate({
    cacheName: 'ks-google-fonts',
  })
);

// Cache static brand & generated workforce assets
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: 'ks-images-cache',
  })
);

// Public read endpoints (schemes, news, learning videos, open jobs) fall back to cache offline
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/api/schemes') ||
      url.pathname.startsWith('/api/learning') ||
      url.pathname.startsWith('/api/jobs') ||
      url.pathname.startsWith('/api/govt-info')),
  new NetworkFirst({
    cacheName: 'ks-public-api-cache',
    networkTimeoutSeconds: 4,
  })
);

// Native BackgroundSync API listener for queued attendance / work-diary mutations
self.addEventListener('sync', (event: any) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(
      (async () => {
        const result = await flushDiarySyncQueue();
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.postMessage({
            type: 'KS_BG_SYNC_RESULT',
            payload: result,
          });
        }
      })()
    );
  }
});

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
