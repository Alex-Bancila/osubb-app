import type { VitePWAOptions } from 'vite-plugin-pwa';
import {
  APPLE_TOUCH_ICON,
  FAVICONS,
  MANIFEST_ICONS,
  NOTIFICATION_BADGE,
} from './app-icons.ts';

/**
 * The service worker is our own `src/pwa/sw.ts` (ADR-0010, #704): Web Push
 * needs `push` and `notificationclick` handlers, which `generateSW` cannot
 * carry. The plugin still injects the precache manifest; the routing rules
 * that used to live here (navigation fallback, `/auth/*` link denylist,
 * network-only Supabase) are in `sw.ts` and `sw-routes.ts`.
 */
function createInjectManifestOptions() {
  return {
    /* `theme-init.js` is the blocking theme script `index.html` loads from
       `<head>` (#770): an offline start needs it as much as the shell. The
       Cloudflare `_headers` file matches none of these and stays out. */
    globPatterns: [
      'index.html',
      'splash.css',
      'theme-init.js',
      'assets/*.{js,css,woff2,png,svg,ico}',
    ],
    /* The Formatted Text editor (R60, §C) is fetched by the first form that
       needs it and cached then (`sw.ts`): publishing needs the network
       anyway, and no member pays for it on install. The Presence Code's QR
       (R67, #1241) is the same: only an Event's managers ever load it. So is
       the download of a Form's Responses (R70, #1279): only Răspunsuri's
       readers load it, and only when they download. The download of a Role
       Evaluation (R72, #1286) is BC's and the Moderator's alone, and the
       .xlsx writer both downloads share is its own chunk (`vite.config.ts`). */
    globIgnores: [
      'assets/FormattedTextEditor-*.js',
      'assets/PresenceQr-*.js',
      'assets/ResponsesDownload-*.js',
      'assets/EvaluationDownload-*.js',
      'assets/XlsxWriter-*.js',
    ],
  } satisfies VitePWAOptions['injectManifest'];
}

function createPwaOptions() {
  return {
    strategies: 'injectManifest',
    srcDir: 'src/pwa',
    filename: 'sw.ts',
    registerType: 'prompt',
    /* Precached beside the manifest icons (which the plugin adds itself): the
       tab icons, the iOS icon and the push badge, so an offline start and a
       push to a closed app still find them. Paths are relative to public/. */
    includeAssets: [
      ...FAVICONS.map(({ href }) => href),
      APPLE_TOUCH_ICON,
      NOTIFICATION_BADGE,
    ].map((href) => href.slice(1)),
    manifest: {
      name: 'OSUBB',
      short_name: 'OSUBB',
      description: 'Aplicația internă OSUBB',
      lang: 'ro',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#ED2025',
      background_color: '#FFFFFF',
      icons: [...MANIFEST_ICONS],
    },
    injectManifest: createInjectManifestOptions(),
  } satisfies Partial<VitePWAOptions>;
}

export { createInjectManifestOptions, createPwaOptions };
