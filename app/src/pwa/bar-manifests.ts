import type { Plugin } from 'vite';

/**
 * The Android looks of the bar under the installed app that the app's own
 * manifest does not give. Since Chrome 153 Android paints that bar in the
 * manifest's `theme_color` (brand red in `pwa-config.ts`), and the page
 * cannot change it while it runs: only the manifest the installed app was
 * last updated from counts. So each look is its own copy of the manifest,
 * the same in everything but the colour, and the page links the one this
 * phone chose (`lib/bottom-bar.ts`, `public/theme-init.js`). Chrome picks it
 * up at its next check of the installed app, about once a day; an app
 * installed from Brave keeps the colour it was installed with.
 *
 * `null` leaves the colour out, and Android paints its own bar, light or
 * dark as the phone is.
 */
export const BAR_MANIFEST_THEME_COLORS = {
  graphite: '#1F1F24',
  phone: null,
} as const;

export type BarManifestLook = keyof typeof BAR_MANIFEST_THEME_COLORS;

const APP_MANIFEST = 'manifest.webmanifest';

export function barManifestFileName(look: BarManifestLook) {
  return `manifest-${look}.webmanifest`;
}

/**
 * The app's manifest, as vite-plugin-pwa wrote it, with the look's colour.
 * Everything else is kept as it is (name, icons, `start_url`, `scope`), so
 * Chrome takes it for the same installed app and only updates its colour.
 */
export function barManifest(appManifest: string, look: BarManifestLook) {
  const { theme_color: _red, ...rest } = JSON.parse(appManifest) as Record<
    string,
    unknown
  >;
  const color = BAR_MANIFEST_THEME_COLORS[look];
  return `${JSON.stringify(color ? { ...rest, theme_color: color } : rest)}\n`;
}

/**
 * Writes one manifest per look beside `manifest.webmanifest` on `vite
 * build`. Listed after `VitePWA` in `vite.config.ts` and `post` like it, so
 * the app's manifest is already in the bundle. Outside `assets/`, so the
 * service worker never precaches them, like the app's own.
 */
export function barManifestsPlugin(): Plugin {
  return {
    name: 'osubb-bar-manifests',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const app = bundle[APP_MANIFEST];
      if (app?.type !== 'asset')
        throw new Error(
          `bar manifests: no ${APP_MANIFEST} in the bundle to copy; is VitePWA listed before barManifestsPlugin() in vite.config.ts?`,
        );
      const source =
        typeof app.source === 'string'
          ? app.source
          : new TextDecoder().decode(app.source);
      for (const look of Object.keys(
        BAR_MANIFEST_THEME_COLORS,
      ) as BarManifestLook[]) {
        this.emitFile({
          type: 'asset',
          fileName: barManifestFileName(look),
          source: barManifest(source, look),
        });
      }
    },
  };
}
