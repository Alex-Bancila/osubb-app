// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readReleaseNotes } from './vite-plugin';

describe('readReleaseNotes', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  const notes = () => {
    dir = mkdtempSync(path.join(tmpdir(), 'release-notes-dir-'));
    writeFileSync(
      path.join(dir, '2026-12-01-a.json'),
      JSON.stringify({ title: 'A', body: 'b', minimumRole: 'recrut' }),
    );
    return dir;
  };

  it('dates a note without a git stamp by its file name', () => {
    const [note] = readReleaseNotes(notes(), new Map());
    expect(note?.arrived).toBe('2026-12-01T00:00:00.000Z');
    expect(note?.release).toBeNull();
  });

  it('fails when git has no stamp for a note and git is required, naming the file', () => {
    expect(() => readReleaseNotes(notes(), new Map(), true)).toThrow(
      'Release Note 2026-12-01-a.json: git has no stamp',
    );
  });

  it('accepts a stamped note when git is required', () => {
    const stamps = new Map([
      ['2026-12-01-a', { arrived: '2026-12-02T00:00:00.000Z', release: null }],
    ]);
    expect(readReleaseNotes(notes(), stamps, true)).toHaveLength(1);
  });
});
