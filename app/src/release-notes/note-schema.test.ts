import { describe, expect, it } from 'vitest';
import type { Capability } from '../lib/capabilities';
import {
  LINK_CAPABILITIES,
  NOTE_FILE_NAME,
  releaseNoteFileSchema,
} from './note-schema';

/* `LINK_CAPABILITIES` is exactly the keys of `Capabilities`: an unknown name
   or a missing one fails to compile. Checked here, not in `note-schema.ts`,
   which is also compiled for Node. */
LINK_CAPABILITIES satisfies readonly Capability[];
type MissingCapability = Exclude<
  Capability,
  (typeof LINK_CAPABILITIES)[number]
>;
const everyCapabilityListed: [MissingCapability] extends [never]
  ? true
  : never = true;
void everyCapabilityListed;

const full = {
  title: 'Taskuri noi',
  body: 'Acum poți filtra Taskurile.',
  minimumRole: 'activ',
  link: '/taskuri',
  linkCapability: 'manageTasks',
};

describe('releaseNoteFileSchema', () => {
  it('accepts a full note', () => {
    expect(releaseNoteFileSchema.safeParse(full).success).toBe(true);
  });

  it('accepts a body of exactly 300 characters', () => {
    expect(
      releaseNoteFileSchema.safeParse({ ...full, body: 'a'.repeat(300) })
        .success,
    ).toBe(true);
  });

  it('accepts a note without link', () => {
    const { link: _l, linkCapability: _c, ...rest } = full;
    expect(releaseNoteFileSchema.safeParse(rest).success).toBe(true);
  });

  it.each([
    ['a title of 81 characters', { ...full, title: 'a'.repeat(81) }],
    ['a body of 301 characters', { ...full, body: 'a'.repeat(301) }],
    ['an empty body after trim', { ...full, body: '   ' }],
    ['an unknown role', { ...full, minimumRole: 'responsabil' }],
    ['an absolute link', { ...full, link: 'https://x.ro' }],
    ['a protocol-relative link', { ...full, link: '//evil' }],
    ['a backslash link', { ...full, link: '/\\evil' }],
    ['a link with a tab', { ...full, link: '/\t/evil' }],
    ['a link with a carriage return', { ...full, link: '/\r/evil' }],
    ['a link with a line break', { ...full, link: '/\n/evil' }],
    ['linkCapability without link', { ...full, link: undefined }],
    ['an unknown key', { ...full, extra: 1 }],
  ])('rejects %s', (_name, value) => {
    expect(releaseNoteFileSchema.safeParse(value).success).toBe(false);
  });
});

describe('every file in app/release-notes', () => {
  it('parses', () => {
    const files = import.meta.glob('../../release-notes/*.json', {
      eager: true,
      import: 'default',
    });
    for (const [path, value] of Object.entries(files)) {
      expect(path.split('/').pop()).toMatch(NOTE_FILE_NAME);
      expect(() => releaseNoteFileSchema.parse(value)).not.toThrow();
    }
  });
});
