import { z } from 'zod';

/** The lowest rank level that sees a note, by name. */
export const MINIMUM_ROLE_LEVEL = {
  recrut: 0,
  voluntar: 1,
  activ: 2,
  vot: 3,
  bce: 5,
  bc: 6,
  moderator: 9,
} as const;

export type MinimumRole = keyof typeof MINIMUM_ROLE_LEVEL;

const MINIMUM_ROLES = Object.keys(MINIMUM_ROLE_LEVEL) as [
  MinimumRole,
  ...MinimumRole[],
];

/**
 * Every key of `Capabilities`. `note-schema.test.ts` fails to compile if one
 * is missing or unknown: this file is also compiled for Node (`vite-plugin.ts`
 * imports it from `vite.config.ts`), where `lib/capabilities.ts` and the app
 * it imports cannot be.
 */
export const LINK_CAPABILITIES = [
  'managesAnyGroup',
  'manageTasks',
  'seeDirectory',
  'seeLeadership',
  'manageRoles',
  'provisionMembers',
  'createTopLevelGroups',
  'administer',
  'manageDeals',
  'manageDealsTeam',
  'pickDealsCoordinator',
] as const;

/** `<yyyy-mm-dd>-<slug>.json`; group 1 is the date. */
export const NOTE_FILE_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9-]+\.json$/;

export const releaseNoteFileSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(80),
    body: z.string().trim().min(1).max(300),
    minimumRole: z.enum(MINIMUM_ROLES),
    /**
     * An in-app path only: one slash, never `//` or `/\`, and no control
     * character (a URL parser drops a tab or a line break, so `/\t/x` would
     * become `//x`, another site).
     */
    link: z
      .string()
      .regex(
        // oxlint-disable-next-line no-control-regex -- refusing them is the point.
        /^\/(?![/\\])[^\u0000-\u001f\u007f]*$/,
        'link must be an in-app path',
      )
      .optional(),
    /** Shown **Vezi** only to a Member who has this capability. */
    linkCapability: z.enum(LINK_CAPABILITIES).optional(),
  })
  .refine(
    (note) => note.linkCapability === undefined || note.link !== undefined,
    {
      message: 'linkCapability needs a link',
      path: ['linkCapability'],
    },
  );

export type ReleaseNoteFile = z.infer<typeof releaseNoteFileSchema>;
