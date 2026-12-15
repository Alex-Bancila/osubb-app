/**
 * The service worker's routing rules, outside `sw.ts` so Vitest can check
 * the cache boundary without a worker runtime.
 */

/**
 * Emailed-link landings — `/auth/callback` and the click-to-confirm page
 * `/auth/confirm` (#768) — must reach the network, never the cached shell.
 */
export const NAVIGATION_DENYLIST = [/^\/auth\/(?:callback|confirm)(?:[/?]|$)/];

/**
 * The Formatted Text editor's chunk (R60, §C): Vite's
 * `assets/FormattedTextEditor-<hash>.js`, left out of the precache
 * (`pwa-config.ts`) since only a form that publishes needs it, and kept in its
 * own cache from the first form that loads it. Same origin only. The
 * Presence Code's QR (`assets/PresenceQr-<hash>.js`, R67 #1241) follows the
 * same rule: only the code screen loads it. So does the download of a Form's
 * Responses (`assets/ResponsesDownload-<hash>.js`, R70 #1279), the download of
 * a Role Evaluation (`assets/EvaluationDownload-<hash>.js`, R72 #1286) and the
 * .xlsx writer they share (`assets/XlsxWriter-<hash>.js`).
 */
export function isEditorChunk(url: URL, origin: string): boolean {
  return (
    url.origin === origin &&
    /^\/assets\/(?:FormattedTextEditor|PresenceQr|ResponsesDownload|EvaluationDownload|XlsxWriter)-[\w-]+\.js$/.test(
      url.pathname,
    )
  );
}

/**
 * Whether an answer for the editor's chunk may go into its cache: a success,
 * and JavaScript. After a Release, Cloudflare Pages (in SPA mode: there is no
 * `404.html`) answers an old chunk's address with `index.html` and a 200;
 * cached under that address, the page would stand in for the script.
 */
export function isCacheableEditorChunk(response: Response): boolean {
  const type = response.headers.get('content-type') ?? '';
  return (
    response.ok &&
    /^(?:application|text)\/(?:x-)?javascript\s*(?:;|$)/i.test(type)
  );
}

/**
 * The precache list's addresses as the worker's manifest gives them
 * (`assets/index-<hash>.js`, `index.html`), without a leading slash.
 */
export function precachedPaths(
  manifest: ReadonlyArray<string | { url: string; revision?: string | null }>,
): Set<string> {
  return new Set(
    manifest.map((entry) =>
      (typeof entry === 'string' ? entry : entry.url).replace(/^\//, ''),
    ),
  );
}

/**
 * Whether an app page names only files of this worker's own build: every
 * `/assets/` file it loads is on the precache list, and at least one of them
 * is a script. An older build's page names files this list does not carry.
 */
export function shellNamesBuild(
  html: string,
  precached: ReadonlySet<string>,
): boolean {
  const assets = [
    ...html.matchAll(/\b(?:src|href)="\/?(assets\/[^"?#]+)"/g),
  ].flatMap((match) => (match[1] ? [match[1]] : []));
  return (
    assets.some((asset) => asset.endsWith('.js')) &&
    assets.every((asset) => precached.has(asset))
  );
}

/**
 * Whether an answer may stand in the precache for its address (2026-12-07).
 * Right after a Release, Cloudflare can still answer from the previous
 * deployment for a moment, while the new `sw.js` is already being installed.
 * The worker then receives the old app page for `index.html`, and the app
 * page in place of every new file: Pages in SPA mode answers an address it
 * does not have with `index.html` and a 200. Stored, those answers keep the
 * browser on the old build, or show a blank app, until a later worker
 * replaces them. So a stored answer must be a success; anything but a page
 * must not be HTML; and the page must name this build's own files.
 */
export async function fitsPrecache(
  url: URL,
  response: Response,
  precached: ReadonlySet<string>,
): Promise<boolean> {
  if (!response.ok) return false;
  const isHtml = /^text\/html\s*(?:;|$)/i.test(
    response.headers.get('content-type') ?? '',
  );
  if (!url.pathname.endsWith('.html')) return !isHtml;
  return isHtml && shellNamesBuild(await response.clone().text(), precached);
}

/**
 * Matches every request to the Supabase origin (REST, Auth, Realtime,
 * Functions), which the worker sends network-only: member data is never
 * cached. `null` when the build carried no usable URL, so the worker still
 * installs — without a route, those requests go to the network anyway.
 */
export function supabaseOriginPattern(supabaseUrl: string | undefined) {
  if (!supabaseUrl) return null;
  let origin: string;
  try {
    origin = new URL(supabaseUrl).origin;
  } catch {
    return null;
  }
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}(?:/|$)`);
}
