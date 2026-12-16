// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  assignReleases,
  releaseDateFromEnv,
  parseAddLog,
  readGitStamps,
} from './git-stamps';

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
  it('keeps the newest add of a file re-added later', () => {
    const adds = parseAddLog(RE_ADDED);
    expect(adds.get('2026-12-01-a')).toEqual({
      sha: 's3',
      arrived: '2026-12-12T07:00:00.000Z',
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

describe('releaseDateFromEnv', () => {
  it.each([[undefined], [''], ['  ']])('is null for %j', (value) => {
    expect(releaseDateFromEnv({ RELEASE_NOTES_RELEASE_DATE: value })).toBe(
      null,
    );
  });

  it('reads a yyyy-mm-dd date', () => {
    expect(
      releaseDateFromEnv({ RELEASE_NOTES_RELEASE_DATE: '2026-12-20' }),
    ).toBe('2026-12-20');
  });

  it.each([['tomorrow'], ['2026-12-20T00:00:00Z'], ['20261220']])(
    'refuses %j, naming the variable',
    (value) => {
      expect(() =>
        releaseDateFromEnv({ RELEASE_NOTES_RELEASE_DATE: value }),
      ).toThrow('RELEASE_NOTES_RELEASE_DATE must be a yyyy-mm-dd date');
    },
  );

  it('fails readGitStamps even without history', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'release-notes-'));
    try {
      expect(() =>
        readGitStamps(dir, { RELEASE_NOTES_RELEASE_DATE: 'tomorrow' }),
      ).toThrow('RELEASE_NOTES_RELEASE_DATE');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('readGitStamps in a repository', () => {
  let root = '';
  const repo = () => path.join(root, 'repo');
  const shallow = () => path.join(root, 'shallow');

  /* Fixed author and committer instants, so every stamp is known; signing
     and hooks of the machine's own git config stay out of it. */
  const git = (cwd: string, args: string[], at = '2026-11-30T08:00:00Z') =>
    execFileSync(
      'git',
      ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args],
      {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at },
      },
    );
  const write = (name: string, title: string) =>
    writeFileSync(
      path.join(repo(), 'app/release-notes', name),
      JSON.stringify({ title, body: 'b', minimumRole: 'recrut' }),
    );
  const commit = (message: string, at: string) => {
    git(repo(), ['add', '-A']);
    git(repo(), ['commit', '-q', '-m', message], at);
  };

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), 'release-notes-git-'));
    mkdirSync(path.join(repo(), 'app/release-notes'), { recursive: true });
    git(repo(), ['init', '-q', '-b', 'main']);
    git(repo(), ['config', 'user.name', 'Test']);
    git(repo(), ['config', 'user.email', 'test@example.invalid']);
    git(repo(), ['config', 'core.autocrlf', 'false']);
    writeFileSync(path.join(repo(), 'app/release-notes/README.md'), 'notes');
    commit('init', '2026-11-30T08:00:00Z');

    // Note a: written on a branch on the 1st, merged into main on the 5th.
    git(repo(), ['checkout', '-q', '-b', 'feature']);
    write('2026-12-01-a.json', 'A');
    commit('add a', '2026-12-01T10:00:00Z');
    git(repo(), ['checkout', '-q', 'main']);
    git(
      repo(),
      ['merge', '-q', '--no-ff', 'feature', '-m', 'Merge feature'],
      '2026-12-05T10:00:00Z',
    );
    git(repo(), ['tag', 'release/2026-12-07-abc1234'], '2026-12-07T10:00:00Z');
    // A branch named like the tag: `refname:short` would read it as `tags/…`.
    git(repo(), ['branch', 'release/2026-12-07-abc1234']);

    // Reworded after it shipped, then note b, after the tag.
    write('2026-12-01-a.json', 'A, reworded');
    commit('reword a', '2026-12-08T10:00:00Z');
    write('2026-12-09-b.json', 'B');
    commit('add b', '2026-12-09T10:00:00Z');

    // Note c: added, removed, added again: the newest add counts.
    write('2026-12-10-c.json', 'C');
    commit('add c', '2026-12-10T10:00:00Z');
    rmSync(path.join(repo(), 'app/release-notes/2026-12-10-c.json'));
    commit('remove c', '2026-12-11T10:00:00Z');
    write('2026-12-10-c.json', 'C again');
    commit('add c again', '2026-12-12T10:00:00Z');

    git(root, [
      'clone',
      '-q',
      '--depth',
      '1',
      pathToFileURL(repo()).href,
      shallow(),
    ]);
  }, 60_000);

  afterAll(() => {
    if (root) rmSync(root, { recursive: true, force: true });
  });

  it('stamps a merged note at the merge, by its tag, and a later note by currentReleaseDate', () => {
    expect(
      Object.fromEntries(
        readGitStamps(repo(), { RELEASE_NOTES_RELEASE_DATE: '2026-12-20' }),
      ),
    ).toEqual({
      '2026-12-01-a': {
        arrived: '2026-12-05T10:00:00.000Z',
        release: '2026-12-07',
      },
      '2026-12-09-b': {
        arrived: '2026-12-09T10:00:00.000Z',
        release: '2026-12-20',
      },
      '2026-12-10-c': {
        arrived: '2026-12-12T10:00:00.000Z',
        release: '2026-12-20',
      },
    });
  });

  it('leaves a note after the last tag without Release when no date is given', () => {
    expect(readGitStamps(repo(), {}).get('2026-12-09-b')).toEqual({
      arrived: '2026-12-09T10:00:00.000Z',
      release: null,
    });
  });

  it('is empty for a shallow clone', () => {
    expect(readGitStamps(shallow(), {}).size).toBe(0);
  });

  it('throws for a shallow clone when RELEASE_NOTES_REQUIRE_GIT=1', () => {
    expect(() =>
      readGitStamps(shallow(), { RELEASE_NOTES_REQUIRE_GIT: '1' }),
    ).toThrow('Release Notes need the git history (fetch-depth: 0)');
  });
});
