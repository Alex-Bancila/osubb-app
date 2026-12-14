import { expect, it } from 'vitest';
import {
  expectMapComplete,
  expectRoutable,
  issues,
} from '../../test/schema-issues';
import { announcementSchema, fieldForReason } from './announcement';

const valid = {
  title: 'Titlu',
  body: 'Corp',
  groupId: 3,
  links: [] as { label: string; url: string }[],
  deadline: '2099-10-02T20:59:00.000Z' as string | null,
};
const check = (patch: Partial<typeof valid>) => {
  const result = announcementSchema.safeParse({ ...valid, ...patch });
  expectRoutable(result, fieldForReason);
  return issues(result);
};

it('trims every text, as announcements_guard_text does', () => {
  expect(
    announcementSchema.parse({
      ...valid,
      title: '  Titlu  ',
      body: ` ${'b'.repeat(4000)} `,
      links: [
        { label: `  ${'l'.repeat(120)}  `, url: '  https://osubb.ro/f  ' },
        { label: '', url: ' ' },
      ],
    }),
  ).toEqual({
    title: 'Titlu',
    body: 'b'.repeat(4000),
    groupId: 3,
    links: [{ label: 'l'.repeat(120), url: 'https://osubb.ro/f' }],
    deadline: '2099-10-02T20:59:00.000Z',
  });
  // #909: a future Termen passes as the ISO instant the form produced.
  expect(
    announcementSchema.parse({ ...valid, deadline: '2099-10-02T20:59:00.000Z' })
      .deadline,
  ).toBe('2099-10-02T20:59:00.000Z');
});

// R60: the body is Formatted Text, at most 4000 characters as the reader sees
// them and 8000 as stored -- private.require_formatted_text_length's rule.
it('measures the body as Formatted Text (R60)', () => {
  // 7200 stored (7199 trimmed), 2399 visible.
  expect(check({ body: '**a** '.repeat(1200) })).toEqual([]);
  expect(check({ body: 'a'.repeat(4001) })).toEqual(['body: body_too_long']);
  // 8005 stored, only 1601 visible.
  expect(check({ body: '**a**'.repeat(1601) })).toEqual([
    'body: body_too_long',
  ]);
});

it.each([
  [{ title: ' \t ' }, ['title: title_required']],
  [{ title: '  ab  ' }, ['title: title_too_short']],
  [{ title: 't'.repeat(241) }, ['title: title_too_long']],
  [{ body: '   ' }, ['body: body_required']],
  [{ body: 'b'.repeat(4001) }, ['body: body_too_long']],
  [{ groupId: null as never }, ['groupId: announcement_group_required']],
  [
    { links: [{ label: 'l'.repeat(121), url: 'https://osubb.ro' }] },
    ['links.0.label: link_label_too_long'],
  ],
  [
    {
      links: [
        { label: 'Program', url: 'https://osubb.ro/p' },
        { label: 'Formular', url: 'osubb.ro/formular' },
      ],
    },
    ['links.1.url: link_url_invalid'],
  ],
  // R46: up to ten Attached Links.
  [
    { links: Array(11).fill({ label: 'Formular', url: 'https://osubb.ro' }) },
    ['links: too_many_links'],
  ],
  // #909: announcements_guard_deadline's rule, and a wall time Romania skips.
  [{ deadline: '2020-01-01T10:00:00.000Z' }, ['deadline: deadline_in_past']],
  [{ deadline: '' }, ['deadline: deadline_invalid']],
  // R71: every Announcement has a Termen.
  [{ deadline: null }, ['deadline: announcement_deadline_required']],
])('refuses %j with the guard’s reason', (patch, expected) => {
  expect(check(patch)).toEqual(expected);
});

it('maps every reason the announcement guard raises to its field', () => {
  expectMapComplete(
    fieldForReason,
    ['title', 'body', 'groupId', 'links', 'deadline'],
    [
      'title_required',
      'title_too_short',
      'title_too_long',
      'body_required',
      'body_too_long',
      'link_label_too_long',
      'link_url_invalid',
      'link_url_too_long',
      'too_many_links',
      'deadline_in_past',
      'announcement_deadline_required',
    ],
  );
});
