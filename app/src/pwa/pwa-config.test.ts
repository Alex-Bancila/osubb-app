import { describe, expect, it } from 'vitest';
import { createPwaOptions } from './pwa-config';
import {
  fitsPrecache,
  isCacheableEditorChunk,
  isEditorChunk,
  NAVIGATION_DENYLIST,
  precachedPaths,
  shellNamesBuild,
  supabaseOriginPattern,
} from './sw-routes';

describe('PWA build options', () => {
  it('builds our own service worker from src/pwa/sw.ts (ADR-0010)', () => {
    const options = createPwaOptions();
    expect(options.strategies).toBe('injectManifest');
    expect(options.srcDir).toBe('src/pwa');
    expect(options.filename).toBe('sw.ts');
    expect(options.registerType).toBe('prompt');
    expect(options).not.toHaveProperty('workbox');
  });

  it('precaches only the static shell, its stylesheet and its theme script', () => {
    expect(createPwaOptions().injectManifest.globPatterns).toEqual([
      'index.html',
      'splash.css',
      'theme-init.js',
      'assets/*.{js,css,woff2,png,svg,ico}',
    ]);
  });

  it('leaves the Formatted Text editor, the Presence QR, both downloads and their .xlsx writer out of the precache (R60, R67, R70, R72)', () => {
    expect(createPwaOptions().injectManifest.globIgnores).toEqual([
      'assets/FormattedTextEditor-*.js',
      'assets/PresenceQr-*.js',
      'assets/ResponsesDownload-*.js',
      'assets/EvaluationDownload-*.js',
      'assets/XlsxWriter-*.js',
    ]);
  });

  it('publishes the Romanian install manifest with the app icon', () => {
    const options = createPwaOptions();
    expect(options.manifest).toMatchObject({
      name: 'OSUBB',
      short_name: 'OSUBB',
      lang: 'ro',
      display: 'standalone',
      theme_color: '#ED2025',
      background_color: '#FFFFFF',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', purpose: 'any' },
        {
          src: '/icon-maskable-192.png',
          sizes: '192x192',
          purpose: 'maskable',
        },
        {
          src: '/icon-maskable-512.png',
          sizes: '512x512',
          purpose: 'maskable',
        },
      ],
    });
  });
});

describe('service worker cache boundary', () => {
  it('keeps every Supabase API surface network-only, and nothing else', () => {
    const pattern = supabaseOriginPattern('https://project.supabase.co');
    if (!pattern) throw new Error('Missing Supabase route');

    for (const path of [
      '/rest/v1/tasks',
      '/auth/v1/token',
      '/realtime/v1/websocket',
      '/functions/v1/send-push',
    ]) {
      expect(pattern.test(`https://project.supabase.co${path}`)).toBe(true);
    }
    expect(pattern.test('https://example.com/rest/v1/tasks')).toBe(false);
    expect(
      pattern.test('https://project.supabase.co.evil.test/rest/v1/tasks'),
    ).toBe(false);
  });

  it('installs without a Supabase route when the build carried no URL', () => {
    expect(supabaseOriginPattern(undefined)).toBeNull();
    expect(supabaseOriginPattern('')).toBeNull();
    expect(supabaseOriginPattern('not a url')).toBeNull();
  });

  it('caches the Formatted Text editor’s chunk on first use, from this origin only (R60)', () => {
    const origin = 'https://app.osubb.ro';
    const chunk = (href: string) => isEditorChunk(new URL(href), origin);

    expect(chunk(`${origin}/assets/FormattedTextEditor-B3x_k-9Q.js`)).toBe(
      true,
    );

    expect(
      chunk('https://cdn.example.com/assets/FormattedTextEditor-a1.js'),
    ).toBe(false);
    expect(chunk(`${origin}/assets/FormattedText-a1.js`)).toBe(false);
    expect(chunk(`${origin}/assets/FormattedTextEditor-a1.css`)).toBe(false);
    expect(chunk(`${origin}/assets/index-a1.js`)).toBe(false);
    expect(chunk(`${origin}/x/assets/FormattedTextEditor-a1.js`)).toBe(false);
    // R67 (#1241): the Presence Code's QR, by the same rule.
    expect(chunk(`${origin}/assets/PresenceQr-Dk3_a1.js`)).toBe(true);
    expect(chunk(`${origin}/assets/PresenceQr-Dk3_a1.css`)).toBe(false);
    expect(chunk('https://cdn.example.com/assets/PresenceQr-a1.js')).toBe(
      false,
    );
    // R70 (#1279): the download of a Form's Responses, by the same rule.
    expect(chunk(`${origin}/assets/ResponsesDownload-Bq9_x2.js`)).toBe(true);
    expect(chunk(`${origin}/assets/ResponsesDownload-Bq9_x2.css`)).toBe(false);
    // R72 (#1286): the download of a Role Evaluation and the writer both share.
    expect(chunk(`${origin}/assets/EvaluationDownload-C1d_e2.js`)).toBe(true);
    expect(chunk(`${origin}/assets/XlsxWriter-Fq0-a9.js`)).toBe(true);
    expect(chunk(`${origin}/assets/XlsxWriter-Fq0-a9.css`)).toBe(false);
    expect(chunk(`${origin}/assets/xlsx-Fq0-a9.js`)).toBe(false);
  });

  it('keeps an answer for the editor’s chunk only when it is a script (R60)', () => {
    const answer = (status: number, type?: string) =>
      isCacheableEditorChunk(
        new Response(null, {
          status,
          headers: type ? { 'content-type': type } : {},
        }),
      );

    expect(answer(200, 'application/javascript')).toBe(true);
    expect(answer(200, 'application/javascript; charset=utf-8')).toBe(true);
    expect(answer(200, 'text/javascript')).toBe(true);

    // After a Release, Pages answers a removed chunk with the app's page.
    expect(answer(200, 'text/html; charset=utf-8')).toBe(false);
    expect(answer(200, 'application/javascript-x')).toBe(false);
    expect(answer(200)).toBe(false);
    expect(answer(404, 'application/javascript')).toBe(false);
    expect(answer(503, 'text/javascript')).toBe(false);
  });

  describe('the precache keeps only this build’s own files (2026-12-07)', () => {
    const origin = 'https://app.osubb.ro';
    const precached = precachedPaths([
      { url: 'index.html', revision: 'new' },
      { url: 'assets/index-NEW.js', revision: null },
      { url: 'assets/index-NEW.css', revision: null },
      { url: 'assets/jsx-runtime-NEW.js', revision: null },
      'icon-192.png',
    ]);
    const page = (...assets: string[]) =>
      [
        '<!doctype html><html><head>',
        '<script src="/theme-init.js"></script>',
        '<link rel="stylesheet" href="/splash.css">',
        ...assets.map((asset) =>
          asset.endsWith('.css')
            ? `<link rel="stylesheet" crossorigin href="/${asset}">`
            : `<script type="module" crossorigin src="/${asset}"></script>`,
        ),
        '</head><body><div id="root"></div></body></html>',
      ].join('\n');
    const answer = (status: number, type: string | null, body = '') =>
      new Response(body, {
        status,
        headers: type ? { 'content-type': type } : {},
      });
    const fits = (path: string, response: Response) =>
      fitsPrecache(new URL(path, origin), response, precached);
    const newPage = page(
      'assets/index-NEW.js',
      'assets/jsx-runtime-NEW.js',
      'assets/index-NEW.css',
    );

    it('reads the manifest’s addresses without a leading slash', () => {
      expect([...precachedPaths(['/a.js', { url: 'b.css' }])]).toEqual([
        'a.js',
        'b.css',
      ]);
    });

    it('takes a page that names only files on the list', () => {
      expect(shellNamesBuild(newPage, precached)).toBe(true);
      expect(
        shellNamesBuild(newPage.replace(/"\//g, '"'), precached),
        'relative addresses',
      ).toBe(true);
    });

    it('refuses an older build’s page, or a page that loads no script', () => {
      expect(
        shellNamesBuild(
          page('assets/index-OLD.js', 'assets/index-NEW.css'),
          precached,
        ),
      ).toBe(false);
      expect(
        shellNamesBuild(
          page('assets/index-NEW.js', 'assets/gone-OLD.js'),
          precached,
        ),
      ).toBe(false);
      expect(shellNamesBuild(page('assets/index-NEW.css'), precached)).toBe(
        false,
      );
      expect(
        shellNamesBuild('<html><body>Not found</body></html>', precached),
      ).toBe(false);
    });

    it('takes a script, a stylesheet or an image that is what its name says', async () => {
      expect(
        await fits(
          '/assets/index-NEW.js',
          answer(200, 'application/javascript'),
        ),
      ).toBe(true);
      expect(
        await fits(
          '/assets/index-NEW.css',
          answer(200, 'text/css; charset=utf-8'),
        ),
      ).toBe(true);
      expect(await fits('/icon-192.png', answer(200, 'image/png'))).toBe(true);
      expect(await fits('/icon-192.png', answer(200, null))).toBe(true);
    });

    it('refuses the app page in place of a file, and any failure', async () => {
      // What Pages in SPA mode sends for an address it does not have.
      expect(
        await fits(
          '/assets/index-NEW.js',
          answer(200, 'text/html; charset=utf-8', newPage),
        ),
      ).toBe(false);
      expect(
        await fits('/assets/index-NEW.css', answer(200, 'TEXT/HTML', newPage)),
      ).toBe(false);
      expect(
        await fits(
          '/assets/index-NEW.js',
          answer(404, 'application/javascript'),
        ),
      ).toBe(false);
      expect(
        await fits(
          '/assets/index-NEW.js',
          answer(503, 'application/javascript'),
        ),
      ).toBe(false);
    });

    it('takes the app page only when it is this build’s', async () => {
      expect(
        await fits(
          '/index.html',
          answer(200, 'text/html; charset=utf-8', newPage),
        ),
      ).toBe(true);
      // The previous deployment's page, kept under the new revision, held a
      // browser on the old build.
      expect(
        await fits(
          '/index.html',
          answer(200, 'text/html', page('assets/index-OLD.js')),
        ),
      ).toBe(false);
      expect(
        await fits(
          '/index.html',
          answer(200, 'application/javascript', newPage),
        ),
      ).toBe(false);
      expect(await fits('/index.html', answer(500, 'text/html', newPage))).toBe(
        false,
      );
    });

    it('leaves the page’s body unread for the cache', async () => {
      const response = answer(200, 'text/html', newPage);
      expect(await fits('/index.html', response)).toBe(true);
      expect(response.bodyUsed).toBe(false);
      expect(await response.text()).toBe(newPage);
    });
  });

  it('keeps emailed-link landings out of the navigation fallback', () => {
    const denied = (path: string) =>
      NAVIGATION_DENYLIST.some((pattern) => pattern.test(path));

    expect(denied('/auth/callback')).toBe(true);
    expect(denied('/auth/callback/')).toBe(true);
    expect(denied('/auth/callback?code=magic-link-code')).toBe(true);
    // The click-to-confirm page (#768) is never served from cache either.
    expect(denied('/auth/confirm')).toBe(true);
    expect(denied('/auth/confirm/')).toBe(true);
    expect(denied('/auth/confirm?token_hash=abc&type=invite')).toBe(true);

    expect(denied('/calendar')).toBe(false);
    expect(denied('/auth/confirmed')).toBe(false);
    expect(denied('/auth')).toBe(false);
  });
});
