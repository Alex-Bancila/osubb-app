import { expect, it } from 'vitest';
import { expectRoutable, issues } from '../../test/schema-issues';
import { dealFieldForReason, dealSchema } from './deal';

const valid = {
  title: 'Reducere',
  body: 'Corp',
  deadline: '2099-10-02T20:59:00.000Z' as string | null,
  links: [] as { label: string; url: string }[],
  code: null as string | null,
};
const check = (patch: Partial<typeof valid>) => {
  const result = dealSchema.safeParse({ ...valid, ...patch });
  expectRoutable(result, dealFieldForReason);
  return issues(result);
};

// R60: a Deal's body is Formatted Text, at most 4000 characters as the reader
// sees them and 8000 as stored -- private.require_formatted_text_length's rule.
it('measures the body as Formatted Text (R60)', () => {
  // 3600 stored (3599 trimmed), 1199 visible.
  expect(check({ body: '**a** '.repeat(1200) })).toEqual([]);
  expect(dealSchema.parse({ ...valid, body: '**a** '.repeat(1200) }).body).toBe(
    '**a** '.repeat(1200).trim(),
  );
  expect(check({ body: 'a'.repeat(4001) })).toEqual(['body: body_too_long']);
  // 4005 stored, only 801 visible.
  expect(check({ body: '**a**'.repeat(1601) })).toEqual([
    'body: body_too_long',
  ]);
  expect(check({ body: '   ' })).toEqual(['body: body_required']);
});

// R71: every Deal has a Termen, like every Announcement.
it('refuses a Deal without a Termen', () => {
  expect(check({ deadline: null })).toEqual([
    'deadline: announcement_deadline_required',
  ]);
  expect(check({ deadline: '' })).toEqual(['deadline: deadline_invalid']);
});
