import { execFileSync } from 'node:child_process';

/*
 * Node only: `vite-plugin.ts` reads it when the bundle is built. The app
 * never imports this file.
 */

/** The notes' folder, as a pathspec from the repository root. */
const NOTES_PATHSPEC = 'app/release-notes';

/** `app/release-notes/<id>.json`, directly in the folder; group 1 is the id. */
const NOTE_PATH = /^app\/release-notes\/([^/]+)\.json$/;

/** `release/<yyyy-mm-dd>-<sha>`; group 1 is the date. */
const RELEASE_TAG = /^release\/(\d{4}-\d{2}-\d{2})-/;

export type NoteAdd = { sha: string; arrived: string };

export type GitStamp = { arrived: string; release: string | null };

/**
 * Reads `git log --first-parent --diff-filter=A --no-renames
 * --format=@%H %cI --name-only -- app/release-notes` (newest first) into
 * each note's add, keyed by id. A file deleted and added again keeps its
 * **newest** add, so it shows again as new, as the Release report lists it. `arrived` is the
 * committer instant in UTC, so instants compare as strings.
 */
export function parseAddLog(output: string): Map<string, NoteAdd> {
  const adds = new Map<string, NoteAdd>();
  let commit: NoteAdd | null = null;
  for (const line of output.split(/\r?\n/)) {
    if (line.startsWith('@')) {
      const [sha = '', committed = ''] = line.slice(1).split(' ');
      commit = { sha, arrived: new Date(committed).toISOString() };
      continue;
    }
    const id = NOTE_PATH.exec(line)?.[1];
    // Newest first: the first block seen is the newest add, and it wins.
    if (id && commit && !adds.has(id)) adds.set(id, commit);
  }
  return adds;
}

/**
 * Each note's Release date: the one `releaseOf` finds for its add commit,
 * else `currentReleaseDate` (the production build runs before its own tag
 * exists, so the notes it carries take the day the tag will have).
 */
export function assignReleases(
  adds: Map<string, NoteAdd>,
  releaseOf: (sha: string) => string | null,
  currentReleaseDate: string | null,
): Map<string, string | null> {
  const releases = new Map<string, string | null>();
  for (const [id, { sha }] of adds)
    releases.set(id, releaseOf(sha) ?? currentReleaseDate);
  return releases;
}

function git(repoRoot: string, args: string[]) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    // stderr piped, not inherited: a failure is reported once, below.
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * `RELEASE_NOTES_RELEASE_DATE`, the day the production build's own tag will
 * carry. Unset, empty or blank is none (GitHub Actions passes an unset
 * variable as `''`); anything else must be a `yyyy-mm-dd` or the build
 * fails.
 */
export function releaseDateFromEnv(env: NodeJS.ProcessEnv): string | null {
  const value = env.RELEASE_NOTES_RELEASE_DATE?.trim();
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error(
      `RELEASE_NOTES_RELEASE_DATE must be a yyyy-mm-dd date, got ${JSON.stringify(env.RELEASE_NOTES_RELEASE_DATE)}.`,
    );
  return value;
}

/**
 * The date of the oldest `release/<yyyy-mm-dd>-…` tag whose history holds
 * `sha`, or `null`. One git call per commit. Tags are read by their full
 * name (`lstrip=2`): `refname:short` turns into `tags/release/…` when a
 * branch has the same name.
 */
function oldestReleaseContaining(repoRoot: string, sha: string) {
  const dates = git(repoRoot, [
    'for-each-ref',
    `--contains=${sha}`,
    '--sort=creatordate',
    '--format=%(refname:lstrip=2)',
    'refs/tags/release/',
  ])
    .split(/\r?\n/)
    .flatMap((tag) => RELEASE_TAG.exec(tag)?.[1] ?? []);
  return dates.length ? dates.reduce((a, b) => (b < a ? b : a)) : null;
}

function readStamps(repoRoot: string, releaseDate: string | null) {
  /* A shallow checkout runs `git log` without complaint but shows every note
     added in its one commit, after every tag: no history to stamp from. */
  if (
    git(repoRoot, ['rev-parse', '--is-shallow-repository']).trim() !== 'false'
  )
    throw new Error('the checkout is shallow');

  const adds = parseAddLog(
    git(repoRoot, [
      'log',
      '--first-parent',
      /* Explicit, although `--first-parent` implies it since git 2.31: a
         note's add is the merge commit that brought it onto `main`, and an
         older git without the option fails loudly instead of dropping it. */
      '--diff-merges=first-parent',
      '--diff-filter=A',
      '--no-renames',
      '--format=@%H %cI',
      '--name-only',
      '--',
      NOTES_PATHSPEC,
    ]),
  );

  // Several notes often share their add commit: one lookup each.
  const releaseBySha = new Map<string, string | null>();
  const releaseOf = (sha: string) => {
    if (!releaseBySha.has(sha))
      releaseBySha.set(sha, oldestReleaseContaining(repoRoot, sha));
    return releaseBySha.get(sha) ?? null;
  };

  const releases = assignReleases(adds, releaseOf, releaseDate);
  const stamps = new Map<string, GitStamp>();
  for (const [id, { arrived }] of adds)
    stamps.set(id, { arrived, release: releases.get(id) ?? null });
  return stamps;
}

/**
 * Each note's stamp from git, keyed by id: when it reached `main` and which
 * Release carried it. Without usable history (no git, not a repository, a
 * shallow checkout) it is empty and the notes fall back to their file
 * names' dates, unless `RELEASE_NOTES_REQUIRE_GIT=1` (the staging and
 * production builds), which fails instead.
 */
export function readGitStamps(
  repoRoot: string,
  env: NodeJS.ProcessEnv,
): Map<string, GitStamp> {
  // Checked before git, so a bad date fails the build even without history.
  const releaseDate = releaseDateFromEnv(env);
  try {
    return readStamps(repoRoot, releaseDate);
  } catch (cause) {
    if (env.RELEASE_NOTES_REQUIRE_GIT === '1')
      throw new Error('Release Notes need the git history (fetch-depth: 0)', {
        cause,
      });
    return new Map();
  }
}
