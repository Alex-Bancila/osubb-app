import { describeFailure, reasonCopy } from '../../lib/command-reasons';

/**
 * The Presence pages' own words (R67 §D page 8, #1242). Every refusal reads
 * as `command-reasons.ts` says it, except where the Member giving the code
 * needs a sentence of their own.
 */

/** Said once the code is taken, before the Form (spec §C). */
export const PRESENCE_RECORDED = 'Prezența ta este înregistrată.';

/**
 * Refusals the shared copy words for someone else:
 *
 * - `rate_limited` is the daily cap there; here it is ten wrong codes in an
 *   hour for one Event, so the Member waits, and not until tomorrow.
 * - `presence_removed` is the manager's "already removed" there; here it is
 *   the Member who was taken off the list.
 * - `event_not_found`: the QR's Event, never a page to reload.
 */
const PRESENCE_REFUSALS = new Map<string, string>([
  [
    'rate_limited',
    'Ai introdus prea multe coduri greșite. Mai poți încerca peste cel mult o oră.',
  ],
  [
    'presence_removed',
    'Ai fost scos din lista celor prezenți la acest eveniment, așa că nu mai poți da codul.',
  ],
  [
    'event_not_found',
    'Evenimentul nu există sau nu îl poți vedea, așa că nu îi poți da codul.',
  ],
]);

export const GIVE_CODE_FALLBACK = 'Nu am putut trimite codul. Reîncearcă.';

/** A refused code in the Presence pages' words, with the server's reason. */
export function presenceFailure(error: unknown): {
  reason: string | undefined;
  message: string;
} {
  const { reason, message } = describeFailure(error, GIVE_CODE_FALLBACK);
  return {
    reason,
    message: (reason && PRESENCE_REFUSALS.get(reason)) ?? message,
  };
}

/** The input's own check: the server's `invalid_presence_code`, in its words. */
export const CODE_SHAPE = /^\d{6}$/;

export const CODE_SHAPE_MESSAGE =
  reasonCopy('invalid_presence_code') ?? 'Codul de prezență are 6 cifre.';
