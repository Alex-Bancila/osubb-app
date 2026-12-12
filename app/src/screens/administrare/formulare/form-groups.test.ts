import { describe, expect, it, vi } from 'vitest';

// form-groups reads capabilities and auth, which import the Supabase client.
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

import type { Group } from '../../../queries/reference';
import {
  duplicateGroupId,
  formGroupLabel,
  formReaches,
  formWriteGroups,
  mayPlaceForm,
} from './form-groups';
import { formReaders, instanceModeHint, instanceModeLabel } from './form-text';

function group(id: number, path: number[], extra: Partial<Group> = {}): Group {
  return {
    id,
    name: `G${id}`,
    short: null,
    color: null,
    category: 'department',
    path,
    parent_id: path.length > 1 ? (path[path.length - 2] ?? null) : null,
    min_level: 0,
    status: 'active',
    is_organization: false,
    ...extra,
  };
}

const ORG = group(1, [1], { is_organization: true, name: 'Organizația' });
const IT = group(5, [1, 5]);
const WEB = group(7, [1, 5, 7]);
const PR = group(6, [1, 6]);

describe('formReaches (R69 decision 2)', () => {
  it('puts an Organization Form anywhere, a Group’s Form only in its Group and below', () => {
    const org = { groupId: ORG.id, organization: true };
    const itForm = { groupId: IT.id, organization: false };
    for (const where of [ORG, IT, WEB, PR])
      expect(formReaches(org, where)).toBe(true);
    expect(formReaches(itForm, IT)).toBe(true);
    expect(formReaches(itForm, WEB)).toBe(true);
    expect(formReaches(itForm, PR)).toBe(false);
    expect(formReaches(itForm, ORG)).toBe(false);
    // No Group chosen yet: every Form stays on offer.
    expect(formReaches(itForm, undefined)).toBe(true);
  });
});

describe('duplicateGroupId (R69 §B)', () => {
  it('keeps the original’s Group where the copier writes, else their only Group, else asks', () => {
    expect(duplicateGroupId({ groupId: IT.id }, [ORG, IT])).toBe(IT.id);
    expect(duplicateGroupId({ groupId: ORG.id }, [IT])).toBe(IT.id);
    expect(duplicateGroupId({ groupId: ORG.id }, [IT, PR])).toBeNull();
    expect(duplicateGroupId({ groupId: ORG.id }, [])).toBeNull();
  });
});

describe('a Form’s Group in words (R69 decision 5)', () => {
  it('calls the Organization Group OSUBB and an unreadable Group “Alt grup”', () => {
    expect(
      formGroupLabel({ groupName: 'Organizația', organization: true }),
    ).toBe('OSUBB');
    expect(formGroupLabel({ groupName: 'IT', organization: false })).toBe('IT');
    expect(formGroupLabel({ groupName: null, organization: false })).toBe(
      'Alt grup',
    );
  });

  it('names who reads a single set by the Form’s Group, and stays vague while it is unknown', () => {
    expect(formReaders(true)).toBe('BC și Moderatorul');
    expect(formReaders(false)).toBe('conducerea grupului, BC și Moderatorul');
    expect(formReaders(undefined)).toBe('cei care scriu formularul');
    expect(instanceModeLabel('single', true)).toBe(
      'Un singur set de răspunsuri · doar BC',
    );
    expect(instanceModeLabel('single', false)).toBe(
      'Un singur set de răspunsuri · doar conducerea grupului',
    );
    expect(instanceModeLabel('separate', false)).toBe(
      'Răspunsuri separate pe fiecare loc',
    );
    expect(instanceModeHint('single', false)).toMatch(
      /Le citesc doar conducerea grupului, BC și Moderatorul\.$/,
    );
  });
});

describe('formWriteGroups (R69 decision 1)', () => {
  it('gives BC every active Group with the Organization’s, and a Group Manager theirs and those below', () => {
    const all = [ORG, IT, WEB, PR];
    expect(formWriteGroups(all, [], true).map((each) => each.id)).toEqual([
      1, 5, 7, 6,
    ]);
    // my_groups() answers effective Group Roles: leading IT leads WEB too.
    const managesIt = [
      { id: IT.id, group_role: 'manager' },
      { id: WEB.id, group_role: 'manager' },
      { id: PR.id, group_role: 'member' },
    ] as unknown as Parameters<typeof formWriteGroups>[1];
    expect(
      formWriteGroups(all, managesIt, false).map((each) => each.id),
    ).toEqual([5, 7]);
  });
});

describe('mayPlaceForm (R67, R69)', () => {
  it('places a Form at or below the placer’s Level, and any Form for BC and the Moderator', () => {
    expect(mayPlaceForm({ minLevel: 2 }, 2)).toBe(true);
    // A writer reads their Form above their Level, but cannot place it.
    expect(mayPlaceForm({ minLevel: 5 }, 3)).toBe(false);
    expect(mayPlaceForm({ minLevel: 6 }, 6)).toBe(true);
    expect(mayPlaceForm({ minLevel: 6 }, 9)).toBe(true);
  });
});
