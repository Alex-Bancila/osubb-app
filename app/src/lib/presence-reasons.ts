/**
 * Why a Member present at an Event received no points (R67 decision 15,
 * #1240): `event_presence_entries.no_points_reason`, the first that applies,
 * judged by `private.presence_points_outcomes` in this order. The server
 * returns only the code; the app owns every sentence, here and nowhere else,
 * so the Member's page (#1242) and the managers' list (#1241) say the same
 * thing.
 *
 * DRAFT: the four sentences are #1242's issue body, word for word, and wait
 * for Alex's correction. The managers' list says the same in the third
 * person, since a manager reads it about someone else.
 */
export const NO_POINTS_REASONS = [
  'no_points_set',
  'set_by_you',
  'bc_or_moderator',
  'not_awardable',
] as const;

export type NoPointsReason = (typeof NO_POINTS_REASONS)[number];

/** What the Member reads about their own Presence. */
export const NO_POINTS_REASON_TEXT: Readonly<Record<NoPointsReason, string>> =
  {
    no_points_set: 'Evenimentul nu acordă puncte.',
    set_by_you: 'Nu primești puncte pentru că tu ai stabilit punctajul.',
    bc_or_moderator: 'Membrii BC și Moderatorul nu primesc puncte de prezență.',
    not_awardable:
      'Cine a stabilit punctajul nu îți poate acorda puncte în acest grup.',
  };

/** The same reasons on a Member's row of the managers' list. */
export const NO_POINTS_REASON_LIST_TEXT: Readonly<
  Record<NoPointsReason, string>
> = {
  no_points_set: 'Evenimentul nu acordă puncte.',
  set_by_you: 'Punctajul l-a stabilit chiar acest membru.',
  bc_or_moderator: 'Membrii BC și Moderatorul nu primesc puncte de prezență.',
  not_awardable:
    'Cine a stabilit punctajul nu îi poate acorda puncte în acest grup.',
};

/** A stored value the page knows, else null (an unknown code is not shown). */
export function noPointsReason(value: unknown): NoPointsReason | null {
  return (NO_POINTS_REASONS as readonly unknown[]).includes(value)
    ? (value as NoPointsReason)
    : null;
}

/** The Member's sentence for a raw column value; null when unknown. */
export function noPointsReasonText(value: unknown): string | null {
  const reason = noPointsReason(value);
  return reason === null ? null : NO_POINTS_REASON_TEXT[reason];
}

/** The managers' list's sentence for a raw column value; null when unknown. */
export function noPointsReasonListText(value: unknown): string | null {
  const reason = noPointsReason(value);
  return reason === null ? null : NO_POINTS_REASON_LIST_TEXT[reason];
}

/**
 * Told before saving to whoever sets the points (spec §C: they will receive
 * none themselves, the `set_by_you` rule). A draft for Alex with the rest.
 */
export const PRESENCE_SETTER_NOTICE =
  'Tu stabilești punctajul, așa că nu primești puncte de prezență la acest eveniment.';
