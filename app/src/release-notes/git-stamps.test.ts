// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assignReleases, parseAddLog, readGitStamps } from './git-stamps';

/* Literal output of `git log --first-parent --diff-filter=A --no-renames
   --format=@%H %cI --name-only -- app/release-notes`, newest first. */
const RE_ADDED = [
  '@s3 2026-12-12T09:00:00+02:00',
  '',
  'app/release-notes/2026-12-01-a.json',
  '@s2 2026-12-10T09:00:00+02:00',
  '',
  'app/release-notes/2026-12-10-b.json',
  '@s1 2026-12-01T12:30:00+02:00',
  '',
  'app/release-notes/2026-12-01-a.json',
  'app/release-notes/README.md',
  '',
].join('\n');

describe('parseAddLog', () => {
  it('keeps the first add of a file re-added later', () => {
    const adds = parseAddLog(RE_ADDED);
    expect(adds.get('2026-12-01-a')).toEqual({
      sha: 's1',
      arrived: '2026-12-01T10:30:00.000Z',
    });
    expect(adds.get('2026-12-10-b')).toEqual({
      sha: 's2',
      arrived: '2026-12-10T07:00:00.000Z',
    });
  });

  it('ignores files outside the directory', () => {
    const adds = parseAddLog(
      [
        '@s1 2026-12-01T10:00:00Z',
        '',
        'app/release-notes/README.md',
        'app/release-notes/drafts/2026-12-01-c.json',
        'app/src/2026-12-01-d.json',
        'app/release-notes/2026-12-01-a.json',
        '',
      ].join('\n'),
    );
    expect([...adds.keys()]).toEqual(['2026-12-01-a']);
  });

  it('on empty output is empty', () => {
    expect(parseAddLog('').size).toBe(0);
  });
});

describe('assignReleases', () => {
  const adds = new Map([
    ['a', { sha: 's1', arrived: '2026-12-01T10:00:00.000Z' }],
    ['b', { sha: 's2', arrived: '2026-12-10T10:00:00.000Z' }],
  ]);
  const releaseOf = (sha: string) => (sha === 's1' ? '2026-12-07' : null);

  it('dates a tagged note by its tag and an untagged one by currentReleaseDate', () => {
    expect(
      Object.fromEntries(assignReleases(adds, releaseOf, '2026-12-20')),
    ).toEqual({ a: '2026-12-07', b: '2026-12-20' });
    expect(Object.fromEntries(assignReleases(adds, releaseOf, null))).toEqual({
      a: '2026-12-07',
      b: null,
    });
  });
});

describe('readGitStamps', () => {
  let dir: string | null = null;
  const outsideRepository = () => {
    dir = mkdtempSync(path.join(tmpdir(), 'release-notes-'));
    return dir;
  };
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('returns an empty map outside a repository', () => {
    expect(readGitStamps(outsideRepository(), {}).size).toBe(0);
  });

  it('throws outside a repository when RELEASE_NOTES_REQUIRE_GIT=1', () => {
    expect(() =>
      readGitStamps(outsideRepository(), { RELEASE_NOTES_REQUIRE_GIT: '1' }),
    ).toThrow('Release Notes need the git history (fetch-depth: 0)');
  });
});
