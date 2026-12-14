import { z } from 'zod';
import { attachedLinksSchema, linksFieldForReason } from './attached-link';
import { isId, requiredFormattedText, requiredText } from './text';

/**
 * The Termen of an Announcement or a Deal: required since ruling R71
 * (`announcement_deadline_required`), not in the past (#909, ruling R8:
 * `deadline_in_past`). The form holds an ISO instant, `null` for none yet, or
 * `''` for a wall-clock time that does not exist in Romania
 * (`deadline_invalid`); a valid one passes on as the instant. An edit holds
 * `UNCHANGED_TERMEN` for a Termen it leaves alone: R8 judges a Termen only
 * when it is set, so a stored one that has since passed is neither checked
 * nor sent.
 */
export const UNCHANGED_TERMEN = 'unchanged';

export function announcementTermen() {
  return z
    .string()
    .nullable()
    .transform((deadline, ctx) => {
      if (deadline === UNCHANGED_TERMEN) return deadline;
      if (deadline === null) {
        ctx.addIssue({
          code: 'custom',
          message: 'announcement_deadline_required',
        });
        return z.NEVER;
      }
      const time = deadline ? Date.parse(deadline) : Number.NaN;
      if (!Number.isFinite(time))
        ctx.addIssue({ code: 'custom', message: 'deadline_invalid' });
      else if (time < Date.now())
        ctx.addIssue({ code: 'custom', message: 'deadline_in_past' });
      return deadline;
    });
}

/**
 * An Announcement, as `announcements_guard_text` stores it (#673, ruling R8):
 * a title of 3–240 characters, a Formatted Text body of at most 4000 visible
 * and 8000 stored characters (ruling R60), up to ten Attached
 * Links (ruling R46), an Origin Group the author may publish from, and a
 * Termen (`announcementTermen`).
 */
export const announcementSchema = z.object({
  title: requiredText({
    required: 'title_required',
    min: 3,
    tooShort: 'title_too_short',
    max: 240,
    tooLong: 'title_too_long',
  }),
  body: requiredFormattedText({
    required: 'body_required',
    tooLong: 'body_too_long',
  }),
  groupId: z.number().nullable().refine(isId, 'announcement_group_required'),
  links: attachedLinksSchema,
  deadline: announcementTermen(),
});

/** Where each reason the announcement guard (or this schema) raises is shown. */
export const fieldForReason: Readonly<Record<string, string>> = {
  title_required: 'title',
  title_too_short: 'title',
  title_too_long: 'title',
  body_required: 'body',
  body_too_long: 'body',
  announcement_group_required: 'groupId',
  deadline_invalid: 'deadline',
  deadline_in_past: 'deadline',
  announcement_deadline_required: 'deadline',
  ...linksFieldForReason('links'),
};
