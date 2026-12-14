/// <reference lib="webworker" />
/**
 * The OSUBB service worker (ADR-0002, ADR-0010, #704). Built by
 * vite-plugin-pwa in `injectManifest` mode: the plugin replaces
 * `self.__WB_MANIFEST` with the precache list from `pwa-config.ts`.
 *
 * It keeps what the generated worker did — precache the static shell, serve
 * it for navigations except the magic-link landing, never cache Supabase —
 * and adds Web Push: show an incoming Notification and open its link.
 */
import {
  addPlugins,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { ExpirationPlugin } from 'workbox-expiration';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';
import { NOTIFICATION_BADGE, NOTIFICATION_ICON } from './app-icons';
import { openTappedNotification, parsePushPayload } from './push-payload';
import { renewSubscription } from './push-renewal';
import {
  fitsPrecache,
  isCacheableEditorChunk,
  isEditorChunk,
  NAVIGATION_DENYLIST,
  precachedPaths,
  supabaseOriginPattern,
} from './sw-routes';

declare let self: ServiceWorkerGlobalScope;

// The plugin's injection point: Workbox fixes the name, and it may appear
// only once.
// oxlint-disable-next-line no-underscore-dangle
const manifest = self.__WB_MANIFEST;
const precached = precachedPaths(manifest);

/* A worker stores only this build's own files (2026-12-07, `fitsPrecache`).
   An install downloads past the browser's own cache, which also overwrites a
   wrong answer that cache kept. A wrong answer is refused: the install fails,
   the browser keeps the build it runs, and it tries again at its next check.
   A wrong answer an earlier worker stored is not used either: the install
   downloads that file again (Workbox would otherwise keep a file whose name
   did not change), and a page gets the network's answer instead. */
addPlugins([
  {
    requestWillFetch: async ({ request, event }) =>
      event.type === 'install'
        ? new Request(request, { cache: 'reload' })
        : request,
    cacheWillUpdate: async ({ request, response }) =>
      (await fitsPrecache(new URL(request.url), response, precached))
        ? response
        : null,
    cachedResponseWillBeUsed: async ({ request, cachedResponse }) =>
      cachedResponse &&
      (await fitsPrecache(new URL(request.url), cachedResponse, precached))
        ? cachedResponse
        : null,
  },
]);
precacheAndRoute(manifest);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: NAVIGATION_DENYLIST,
  }),
);

const supabaseRequests = supabaseOriginPattern(
  import.meta.env.VITE_SUPABASE_URL,
);
if (supabaseRequests) registerRoute(supabaseRequests, new NetworkOnly());

/* The Formatted Text editor is not precached (R60): the first form that opens
   it fetches it, and from then on it comes from its own cache. A file's name
   carries its hash, so a cached one never goes stale; the two newest are
   kept, the one in use and the one a new release brings. Only a script is
   kept: the page Pages sends for a chunk a Release removed is not. The
   Presence Code's QR (R67, #1241) and the download of a Form's Responses
   (R70, #1279) share the rule and the cache. */
registerRoute(
  ({ url }) => isEditorChunk(url, self.location.origin),
  new CacheFirst({
    cacheName: 'osubb-editor',
    plugins: [
      {
        cacheWillUpdate: async ({ response }) =>
          isCacheableEditorChunk(response) ? response : null,
      },
      // Two for each chunk: the editor's, the Presence QR's and the download's.
      new ExpirationPlugin({ maxEntries: 6 }),
    ],
  }),
);

/* `registerType: 'prompt'`: a new worker waits until the member accepts the
   update in PwaUpdatePrompt (or PrivacyGate reloads), whose
   `reloadToLatestVersion()` posts this. */
self.addEventListener('message', (event) => {
  if ((event.data as { type?: unknown } | null)?.type === 'SKIP_WAITING')
    void self.skipWaiting();
});

self.addEventListener('push', (event) => {
  let text: string | null = null;
  try {
    text = event.data?.text() ?? null;
  } catch {
    text = null;
  }
  const payload = parsePushPayload(text);
  if (!payload) return;

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body ?? undefined,
      icon: NOTIFICATION_ICON,
      badge: NOTIFICATION_BADGE,
      data: { link: payload.link, id: payload.id },
      tag: `osubb-${payload.id}`,
    }),
  );
});

/* #769: the push service expired or replaced the subscription. Subscribe
   again and hand the new one to any open window, which stores its row; with
   none open, the app's self-repair stores it at the next start. A failure
   here is left to that same self-repair. */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    renewSubscription(
      self.registration.pushManager,
      self.clients,
      event,
      import.meta.env.VITE_VAPID_PUBLIC_KEY,
    ).then(
      () => undefined,
      () => undefined,
    ),
  );
});

/* The tap writes nothing itself: it opens the target with the Notification's
   id, and the app marks that one Notification read on arrival (#1012, R37). */
self.addEventListener('notificationclick', (event) => {
  event.waitUntil(
    openTappedNotification(
      event.notification,
      self.clients,
      self.location.origin,
    ),
  );
});
