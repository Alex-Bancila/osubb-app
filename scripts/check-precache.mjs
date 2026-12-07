// The built worker precaches every file the built app page names.
//   node scripts/check-precache.mjs <dist dir>
//
// The worker refuses an app page that names a file missing from its precache
// list (`shellNamesBuild`, 2026-12-07): such a page is taken for an older
// build's. A file the build leaves off the list would therefore fail every
// install, and every Member would stay on the build they run without a word.
// Workbox leaves a file off with only a warning, for one past its 2 MiB
// limit or one matched by `globIgnores`, so the build checks it here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { precachedPaths, shellNamesBuild } from "../app/src/pwa/sw-routes.ts";

const dist = process.argv[2] ?? "dist";
const worker = readFileSync(join(dist, "sw.js"), "utf8");
const page = readFileSync(join(dist, "index.html"), "utf8");

// vite-plugin-pwa injects the manifest as JSON: [{"revision":…,"url":"…"}].
const precached = precachedPaths(
  [...worker.matchAll(/"url":"([^"]+)"/g)].flatMap((match) =>
    match[1] ? [match[1]] : [],
  ),
);
const named = [
  ...page.matchAll(/\b(?:src|href)="\/?(assets\/[^"?#]+)"/g),
].flatMap((match) => (match[1] ? [match[1]] : []));

const problems = [];
if (!precached.has("index.html")) problems.push("index.html is not precached");
if (!named.some((asset) => asset.endsWith(".js")))
  problems.push("the page names no script under /assets/");
const missing = named.filter((asset) => !precached.has(asset));
if (missing.length) problems.push(`not precached: ${missing.join(", ")}`);

if (problems.length || !shellNamesBuild(page, precached)) {
  console.error(
    "The worker would refuse this build's own app page:\n" +
      problems.map((problem) => `- ${problem}`).join("\n"),
  );
  process.exit(1);
}
console.log(
  `The worker precaches index.html and all ${named.length} files it names.`,
);
