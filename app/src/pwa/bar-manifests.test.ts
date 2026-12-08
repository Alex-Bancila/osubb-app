import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  barManifest,
  barManifestFileName,
  barManifestsPlugin,
} from './bar-manifests';

/** The shape vite-plugin-pwa writes: the manifest as JSON, one line. */
const APP_MANIFEST = JSON.stringify({
  name: 'OSUBB',
  short_name: 'OSUBB',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  lang: 'ro',
  theme_color: '#ED2025',
  background_color: '#FFFFFF',
  icons: [{ src: '/icon-192.png', sizes: '192x192', purpose: 'any' }],
});

type Emitted = { type: string; fileName: string; source: string };

/** Runs the plugin's `generateBundle` over a bundle, as Vite would. */
function emittedFor(bundle: Record<string, unknown>) {
  const emitted: Emitted[] = [];
  const generateBundle = barManifestsPlugin().generateBundle as unknown as (
    this: { emitFile: (file: Emitted) => string },
    options: unknown,
    bundle: unknown,
  ) => void;
  generateBundle.call(
    {
      emitFile: (file) => {
        emitted.push(file);
        return file.fileName;
      },
    },
    {},
    bundle,
  );
  return emitted;
}

describe('the Android bottom-bar manifests', () => {
  it('names one manifest per look the installed app cannot paint itself', () => {
    expect(barManifestFileName('graphite')).toBe(
      'manifest-graphite.webmanifest',
    );
    expect(barManifestFileName('phone')).toBe('manifest-phone.webmanifest');
  });

  it('paints Grafit with the graphite colour and changes nothing else', () => {
    expect(JSON.parse(barManifest(APP_MANIFEST, 'graphite'))).toEqual({
      ...JSON.parse(APP_MANIFEST),
      theme_color: '#1F1F24',
    });
  });

  it('leaves the colour out for Ca telefonul, so Android paints its own bar', () => {
    const { theme_color: _red, ...rest } = JSON.parse(APP_MANIFEST) as Record<
      string,
      unknown
    >;
    const phone = JSON.parse(barManifest(APP_MANIFEST, 'phone')) as Record<
      string,
      unknown
    >;
    expect(phone).not.toHaveProperty('theme_color');
    expect(phone).toEqual(rest);
  });

  describe('the build plugin', () => {
    it('writes both manifests beside the one vite-plugin-pwa wrote', () => {
      const emitted = emittedFor({
        'manifest.webmanifest': {
          type: 'asset',
          fileName: 'manifest.webmanifest',
          source: APP_MANIFEST,
        },
      });
      expect(emitted.map((file) => [file.type, file.fileName])).toEqual([
        ['asset', 'manifest-graphite.webmanifest'],
        ['asset', 'manifest-phone.webmanifest'],
      ]);
      expect(JSON.parse(emitted[0]?.source ?? '{}')).toMatchObject({
        theme_color: '#1F1F24',
        start_url: '/',
      });
    });

    it('fails the build when there is no app manifest to copy', () => {
      expect(() => emittedFor({})).toThrow(/manifest\.webmanifest/);
    });

    it('runs in a build, after vite-plugin-pwa has written its manifest', () => {
      const plugin = barManifestsPlugin();
      expect(plugin.apply).toBe('build');
      // vite-plugin-pwa writes its manifest in a `post` generateBundle; a
      // later `post` plugin in the list sees it in the bundle.
      expect(plugin.enforce).toBe('post');
      const config = readFileSync(path.resolve('vite.config.ts'), 'utf8');
      const pwa = config.indexOf('VitePWA(');
      const bars = config.indexOf('barManifestsPlugin()');
      expect(pwa).toBeGreaterThan(-1);
      expect(bars).toBeGreaterThan(pwa);
    });
  });
});
