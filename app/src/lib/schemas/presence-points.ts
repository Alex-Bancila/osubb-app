import { z } from 'zod';
import { reasonText } from './reason';

/** The points an Event's Presence carries now: both or neither. */
export type CurrentPresencePoints = {
  difficulty: number | null;
  rating: number | null;
};

/**
 * **Schimbă punctele** (R67 decision 18, #1241), as
 * `set_event_presence_points` takes it: one Dificultate and one Nota for
 * everyone, or none, and the reason its Members are told — required, at
 * most 2000 characters. A change must change something: the same points,
 * or none where there were none, is refused here (`presence_points_unchanged`).
 */
export function presencePointsSchema(current: CurrentPresencePoints) {
  const hadPoints = current.difficulty !== null && current.rating !== null;
  return z
    .object({
      withPoints: z.boolean(),
      difficulty: z.string(),
      rating: z.string(),
      reason: reasonText,
    })
    .superRefine((values, ctx) => {
      const issue = (
        path: 'withPoints' | 'difficulty' | 'rating',
        message: string,
      ) => ctx.addIssue({ code: 'custom', path: [path], message });
      if (!values.withPoints) {
        if (!hadPoints) issue('withPoints', 'presence_points_unchanged');
        return;
      }
      if (values.difficulty === '') issue('difficulty', 'invalid_difficulty');
      if (values.rating === '') issue('rating', 'invalid_rating');
      if (
        hadPoints &&
        Number(values.difficulty) === current.difficulty &&
        Number(values.rating) === current.rating
      )
        issue('withPoints', 'presence_points_unchanged');
    })
    .transform((values) => ({
      points: values.withPoints
        ? {
            difficulty: Number(values.difficulty),
            rating: Number(values.rating),
          }
        : null,
      reason: values.reason,
    }));
}

/** Where each reason the schema or `set_event_presence_points` raises shows. */
export const fieldForPresencePointsReason: Readonly<Record<string, string>> = {
  presence_points_unchanged: 'withPoints',
  presence_points_incomplete: 'difficulty',
  invalid_difficulty: 'difficulty',
  invalid_rating: 'rating',
  reason_required: 'reason',
  reason_too_long: 'reason',
};
