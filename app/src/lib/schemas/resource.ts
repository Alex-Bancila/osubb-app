import { z } from 'zod';
import { CommandError, commandReason } from '../command-reasons';
import { charLength } from '../normalize';
import { isId, optionalText, requiredText } from './text';

/** What a Resource opens (decision 14): an external address or a Form. */
export const RESOURCE_TARGETS = ['url', 'form'] as const;
export type ResourceTarget = (typeof RESOURCE_TARGETS)[number];

/**
 * A Resource as `private.normalize_resource_input` stores it (R67, #1237): a
 * Group, a plain title of 3–240 characters, an optional plain description of
 * at most 600, and exactly one thing to open — an `http://` or `https://`
 * address of at most 4096 characters, or a Form. The address rule is the
 * server's to the letter (a case-sensitive prefix), as on an Attached Link.
 * The half the form does not show is dropped, so only one is ever sent.
 */
export const resourceSchema = z
  .object({
    groupId: z.number().nullable().refine(isId, 'resource_group_required'),
    title: requiredText({
      required: 'title_required',
      min: 3,
      tooShort: 'title_too_short',
      max: 240,
      tooLong: 'title_too_long',
    }),
    description: optionalText({
      max: 600,
      tooLong: 'resource_description_too_long',
    }),
    target: z.enum(RESOURCE_TARGETS),
    url: z.string().trim(),
    formId: z.number().nullable(),
    minLevel: z.number().int(),
  })
  .superRefine((draft, ctx) => {
    const issue = (path: 'url' | 'formId', message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (draft.target === 'url') {
      if (draft.url === '') issue('url', 'resource_url_required');
      else if (charLength(draft.url) > 4096)
        issue('url', 'resource_url_too_long');
      else if (!/^https?:\/\//.test(draft.url))
        issue('url', 'resource_url_invalid');
    } else if (!isId(draft.formId)) issue('formId', 'resource_form_required');
  })
  .transform((draft) => ({
    groupId: draft.groupId as number,
    title: draft.title,
    description: draft.description,
    url: draft.target === 'url' ? draft.url : null,
    formId: draft.target === 'form' ? draft.formId : null,
    minLevel: draft.minLevel,
  }));

/** Where each reason `create_resource` / `update_resource` (or this schema) raises is shown. */
export const fieldForReason: Readonly<Record<string, string>> = {
  resource_group_required: 'groupId',
  resource_manage_forbidden: 'groupId',
  group_archived: 'groupId',
  title_required: 'title',
  title_too_short: 'title',
  title_too_long: 'title',
  resource_description_too_long: 'description',
  resource_url_required: 'url',
  resource_url_invalid: 'url',
  resource_url_too_long: 'url',
  link_url_invalid: 'url',
  link_url_too_long: 'url',
  resource_form_required: 'formId',
  form_not_found: 'formId',
  form_archived: 'formId',
  // R69: a Group's Form placed outside its Group and those below it.
  form_outside_group: 'formId',
  invalid_resource_min_level: 'minLevel',
  resource_min_level_below_group: 'minLevel',
  resource_min_level_above_actor: 'minLevel',
};

/**
 * The server refuses a Resource's link with the Attached Link reasons, whose
 * copy says "Adresa". Resurse calls it a link (2026-12-04), so a refusal
 * reads in the form's own words, as the schema's check does.
 */
const RESOURCE_REASON: Readonly<Record<string, string>> = {
  link_url_invalid: 'resource_url_invalid',
  link_url_too_long: 'resource_url_too_long',
};

/** A failed save, with a link reason renamed for Resurse. */
export function resourceFailure(failure: unknown): unknown {
  const reason =
    failure instanceof CommandError ? failure.reason : commandReason(failure);
  const renamed = reason === undefined ? undefined : RESOURCE_REASON[reason];
  return renamed === undefined
    ? failure
    : new CommandError({ message: renamed }, '');
}
