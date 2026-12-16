import { describe, expect, it } from 'vitest';
import type { MinimumRole } from './note-schema.ts';
import {
  decide,
  groupByRelease,
  markThrough,
  reaches,
  unseen,
} from './select.ts';
import type { ReleaseNote } from './types.ts';

function note(
  id: string,
  arrived: string,
  minimumRole: MinimumRole = 'recrut',
  release: string | null = null,
): ReleaseNote {
  return { id, title: id, body: id, minimumRole, arrived, release };
}

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-02T10:00:00.000Z';
const T3 = '2026-12-03T10:00:00.000Z';

describe('reaches', () => {
  it('compares the Member level with the note minimum role', () => {
    expect(reaches(note('a', T1, 'bc'), 1)).toBe(false);
    expect(reaches(note('a', T1, 'recrut'), 1)).toBe(true);
    expect(reaches(note('a', T1, 'voluntar'), 1)).toBe(true);
    expect(reaches(note('a', T1, 'bc'), 9)).toBe(true);
  });
});

describe('unseen', () => {
  it('keeps notes that arrived after seenThrough', () => {
    const notes = [note('c', T3), note('b', T2), note('a', T1)];
    expect(unseen(notes, T1).map((n) => n.id)).toEqual(['c', 'b']);
  });

  it('does not count a note that arrived exactly at seenThrough', () => {
    expect(unseen([note('a', T1)], T1)).toEqual([]);
  });

  it('compares instants, not strings (Postgres +00 form)', () => {
    const notes = [note('b', T2), note('a', T1)];
    expect(unseen(notes, '2026-12-01 10:00:00+00')).toEqual([notes[0]]);
    expect(unseen(notes, '2026-12-02 10:00:00+00')).toEqual([]);
  });
});

describe('markThrough', () => {
  it('is the newest arrived whatever the order', () => {
    expect(markThrough([note('a', T1), note('c', T3), note('b', T2)])).toBe(T3);
  });
  it('is null without notes', () => {
    expect(markThrough([])).toBeNull();
  });
});

describe('groupByRelease', () => {
  it('puts null first, then dates descending, keeping note order', () => {
    const notes = [
      note('a', T3, 'recrut', '2026-12-07'),
      note('b', T3, 'recrut', null),
      note('c', T2, 'recrut', '2026-12-20'),
      note('d', T1, 'recrut', '2026-12-07'),
    ];
    const groups = groupByRelease(notes);
    expect(groups.map((g) => g.release)).toEqual([
      null,
      '2026-12-20',
      '2026-12-07',
    ]);
    expect(groups[2]?.notes.map((n) => n.id)).toEqual(['a', 'd']);
  });
  it('is empty for no notes', () => {
    expect(groupByRelease([])).toEqual([]);
  });
});

describe('decide', () => {
  const notes = [note('c', T3, 'bc'), note('b', T2, 'recrut'), note('a', T1)];

  it('waits while seenThrough is not loaded', () => {
    expect(decide(notes, undefined, 9)).toEqual({ kind: 'wait' });
  });

  it('is silent through the newest note for a newcomer', () => {
    expect(decide(notes, null, 1)).toEqual({ kind: 'silent', through: T3 });
  });

  it('is none for a newcomer with no notes', () => {
    expect(decide([], null, 1)).toEqual({ kind: 'none' });
  });

  it('is none when nothing is unseen', () => {
    expect(decide(notes, T3, 9)).toEqual({ kind: 'none' });
  });

  it('is silent when unseen notes all lie above the Member', () => {
    expect(decide(notes, T2, 1)).toEqual({ kind: 'silent', through: T3 });
  });

  it('shows only reaching notes but moves through the newest of all unseen', () => {
    const d = decide(notes, T1, 1);
    expect(d.kind).toBe('show');
    if (d.kind !== 'show') return;
    expect(d.groups.flatMap((g) => g.notes.map((n) => n.id))).toEqual(['b']);
    expect(d.through).toBe(T3);
  });

  it('shows a bc note to a Moderator', () => {
    const d = decide(notes, T1, 9);
    expect(d.kind).toBe('show');
    if (d.kind !== 'show') return;
    expect(d.groups.flatMap((g) => g.notes.map((n) => n.id))).toEqual([
      'c',
      'b',
    ]);
  });

  it('works with a Postgres-form seenThrough', () => {
    expect(decide(notes, '2026-12-03 10:00:00+00', 9)).toEqual({
      kind: 'none',
    });
  });
});
