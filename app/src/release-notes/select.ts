import { MINIMUM_ROLE_LEVEL } from './note-schema.ts';
import type { ReleaseNote } from './types.ts';

/** Whether a Member of this rank level is a reader of the note. */
export function reaches(note: ReleaseNote, memberLevel: number): boolean {
  return memberLevel >= MINIMUM_ROLE_LEVEL[note.minimumRole];
}

/**
 * Notes that arrived after `seenThrough`. Instants are compared as instants:
 * Postgres writes `2026-12-04 15:22:22+00`, the build `...T...Z`.
 */
export function unseen(
  notes: readonly ReleaseNote[],
  seenThrough: string,
): ReleaseNote[] {
  const seen = Date.parse(seenThrough);
  return notes.filter((note) => Date.parse(note.arrived) > seen);
}

/** The newest `arrived` among the notes, or null without any. */
export function markThrough(notes: readonly ReleaseNote[]): string | null {
  let newest: ReleaseNote | null = null;
  for (const note of notes) {
    if (
      newest === null ||
      Date.parse(note.arrived) > Date.parse(newest.arrived)
    ) {
      newest = note;
    }
  }
  return newest === null ? null : newest.arrived;
}

export type ReleaseGroup = { release: string | null; notes: ReleaseNote[] };

/** Notes not yet in a Release first, then Releases newest first; note order kept. */
export function groupByRelease(notes: readonly ReleaseNote[]): ReleaseGroup[] {
  const groups = new Map<string | null, ReleaseNote[]>();
  for (const note of notes) {
    const group = groups.get(note.release);
    if (group) group.push(note);
    else groups.set(note.release, [note]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (a === b) return 0;
      if (a === null) return -1;
      if (b === null) return 1;
      return a < b ? 1 : -1;
    })
    .map(([release, grouped]) => ({ release, notes: grouped }));
}

export type GateDecision =
  | { kind: 'wait' }
  | { kind: 'none' }
  | { kind: 'silent'; through: string }
  | { kind: 'show'; groups: ReleaseGroup[]; through: string };

/**
 * `seenThrough`: `undefined` is not loaded yet, `null` is no row (a newcomer,
 * who starts silently at the newest note).
 */
export function decide(
  notes: readonly ReleaseNote[],
  seenThrough: string | null | undefined,
  memberLevel: number,
): GateDecision {
  if (seenThrough === undefined) return { kind: 'wait' };
  if (seenThrough === null) {
    const through = markThrough(notes);
    return through === null ? { kind: 'none' } : { kind: 'silent', through };
  }
  const fresh = unseen(notes, seenThrough);
  const through = markThrough(fresh);
  if (through === null) return { kind: 'none' };
  const readable = fresh.filter((note) => reaches(note, memberLevel));
  if (readable.length === 0) return { kind: 'silent', through };
  return { kind: 'show', groups: groupByRelease(readable), through };
}
