/**
 * Why a Member present at an Event received no points (R67 decision 15,
 * spec §C): `event_presence_entries.no_points_reason`, set when they send the
 * Event's Form and no completed Task is given, and written again by every
 * change of the points. The server judges the four in this order and keeps
 * the first that applies (#1240).
 *
 * The one place these sentences live: the Member reads one after "Prezența
 * ta este înregistrată." (#1242), and the managers' list shows it on the
 * Member's row (#1241). The wording is Alex's draft to approve; changing it
 * is a change to this file alone.
 */
/** Said to the Member once their code is taken, before the Form (spec §C). */
export const PRESENCE_RECORDED = 'Prezența ta este înregistrată.';

export const NO_POINTS_REASONS = [
  'no_points_set',
  'set_by_you',
  'bc_or_moderator',
  'not_awardable',
] as const;

export type NoPointsReason = (typeof NO_POINTS_REASONS)[number];

export const NO_POINTS_REASON_TEXT: Readonly<Record<NoPointsReason, string>> = {
  // The Event's Presence has no Dificultate and Nota.
  no_points_set: 'Evenimentul nu acordă puncte.',
  // The Member set the points themselves (points_set_by).
  set_by_you: 'Nu primești puncte pentru că tu ai stabilit punctajul.',
  // BC and the Moderator receive no Presence Task.
  bc_or_moderator: 'Membrii BC și Moderatorul nu primesc puncte de prezență.',
  // Whoever set the points cannot give this Member a completed Task in the
  // Event's Group (is_work_decider's rule, an archived Group, the Group's
  // Minimum Level, a setter no longer active).
  not_awardable:
    'Cine a stabilit punctajul nu îți poate acorda puncte în acest grup.',
};

/** A raw `no_points_reason` as one of the four; `null` for anything else. */
export function noPointsReason(value: unknown): NoPointsReason | null {
  return (NO_POINTS_REASONS as readonly unknown[]).includes(value)
    ? (value as NoPointsReason)
    : null;
}

/** The sentence for a raw `no_points_reason`; `null` when there is none. */
export function noPointsReasonText(value: unknown): string | null {
  const reason = noPointsReason(value);
  return reason ? NO_POINTS_REASON_TEXT[reason] : null;
}

/**
 * The same reasons on a Member's row of the managers' list (#1241), in the
 * third person, since a manager reads them about someone else.
 */
export const NO_POINTS_REASON_LIST_TEXT: Readonly<
  Record<NoPointsReason, string>
> = {
  no_points_set: 'Evenimentul nu acordă puncte.',
  set_by_you: 'Punctajul l-a stabilit chiar acest membru.',
  bc_or_moderator: 'Membrii BC și Moderatorul nu primesc puncte de prezență.',
  not_awardable:
    'Cine a stabilit punctajul nu îi poate acorda puncte în acest grup.',
};

/** The managers' list's sentence for a raw column value; null when unknown. */
export function noPointsReasonListText(value: unknown): string | null {
  const reason = noPointsReason(value);
  return reason ? NO_POINTS_REASON_LIST_TEXT[reason] : null;
}

/**
 * Told before saving to whoever sets the points (spec §C: they will receive
 * none themselves, the `set_by_you` rule). A draft for Alex with the rest.
 */
export const PRESENCE_SETTER_NOTICE =
  'Tu stabilești punctajul, așa că nu primești puncte de prezență la acest eveniment.';
