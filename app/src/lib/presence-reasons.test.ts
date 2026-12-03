import { describe, expect, it } from 'vitest';
import {
  NO_POINTS_REASONS,
  NO_POINTS_REASON_TEXT,
  noPointsReason,
  noPointsReasonText,
} from './presence-reasons';

describe('the no-points reasons (R67 decision 15)', () => {
  it('knows the four codes the server writes, in its judging order', () => {
    // event_presence_entries_no_points_reason_ck, #1240.
    expect(NO_POINTS_REASONS).toEqual([
      'no_points_set',
      'set_by_you',
      'bc_or_moderator',
      'not_awardable',
    ]);
  });

  it.each(NO_POINTS_REASONS)('gives %s one sentence of its own', (reason) => {
    expect(noPointsReason(reason)).toBe(reason);
    expect(noPointsReasonText(reason)).toBe(NO_POINTS_REASON_TEXT[reason]);
    expect(NO_POINTS_REASON_TEXT[reason]).toMatch(/\.$/);
  });

  it('never gives two reasons the same sentence', () => {
    const sentences = Object.values(NO_POINTS_REASON_TEXT);
    expect(new Set(sentences).size).toBe(NO_POINTS_REASONS.length);
  });

  it.each([null, undefined, '', 'rate_limited', 42])(
    'reads %s as no reason',
    (value) => {
      expect(noPointsReason(value)).toBeNull();
      expect(noPointsReasonText(value)).toBeNull();
    },
  );
});
