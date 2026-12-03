import { describe, expect, it } from 'vitest';
import {
  expectMapComplete,
  expectRoutable,
  issues,
} from '../../test/schema-issues';
import {
  fieldForPresencePointsReason,
  presencePointsSchema,
  type CurrentPresencePoints,
} from './presence-points';

const WITH = { difficulty: 3, rating: 4 };
const NONE = { difficulty: null, rating: null };

function check(
  current: CurrentPresencePoints,
  values: Partial<{
    withPoints: boolean;
    difficulty: string;
    rating: string;
    reason: string;
  }>,
) {
  const result = presencePointsSchema(current).safeParse({
    withPoints: true,
    difficulty: '5',
    rating: '2',
    reason: 'Atelierul a durat dublu.',
    ...values,
  });
  expectRoutable(result, fieldForPresencePointsReason);
  return issues(result);
}

describe('presencePointsSchema (R67, #1241)', () => {
  it('sends new points, or none, with the trimmed reason', () => {
    expect(
      presencePointsSchema(WITH).parse({
        withPoints: true,
        difficulty: '5',
        rating: '2',
        reason: '  Atelierul a durat dublu.  ',
      }),
    ).toEqual({
      points: { difficulty: 5, rating: 2 },
      reason: 'Atelierul a durat dublu.',
    });
    expect(
      presencePointsSchema(WITH).parse({
        withPoints: false,
        difficulty: '3',
        rating: '4',
        reason: 'Fără puncte.',
      }),
    ).toEqual({ points: null, reason: 'Fără puncte.' });
  });

  it('asks for both pickers when points are ticked', () => {
    expect(check(NONE, { difficulty: '', rating: '' })).toEqual([
      'difficulty: invalid_difficulty',
      'rating: invalid_rating',
    ]);
  });

  it('refuses a change that changes nothing', () => {
    expect(check(WITH, { difficulty: '3', rating: '4' })).toEqual([
      'withPoints: presence_points_unchanged',
    ]);
    expect(check(NONE, { withPoints: false })).toEqual([
      'withPoints: presence_points_unchanged',
    ]);
    expect(check(WITH, { withPoints: false })).toEqual([]);
  });

  it('needs a reason of at most 2000 characters', () => {
    expect(check(WITH, { reason: '   ' })).toEqual(['reason: reason_required']);
    expect(check(WITH, { reason: 'x'.repeat(2001) })).toEqual([
      'reason: reason_too_long',
    ]);
  });

  it('routes every reason to a field the dialog shows', () => {
    expectMapComplete(
      fieldForPresencePointsReason,
      ['withPoints', 'difficulty', 'rating', 'reason'],
      [
        'presence_points_incomplete',
        'invalid_difficulty',
        'invalid_rating',
        'reason_required',
        'reason_too_long',
      ],
    );
  });
});
