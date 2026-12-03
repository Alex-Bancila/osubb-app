import { describe, expect, it } from 'vitest';
import { normalizeSearch } from '../../lib/member-search';
import type { MyGroup } from '../../queries/my-groups';
import type { Group } from '../../queries/reference';
import type { Resource } from '../../queries/resources';
import {
  addressHost,
  matchesResourceSearch,
  resourceGroupName,
  resourceSections,
  resourceWriteGroups,
} from './resource-groups';

function group(id: number, name: string, extra: Partial<Group> = {}): Group {
  return {
    id,
    name,
    short: name,
    color: null,
    category: 'department',
    path: [1, id],
    parent_id: 1,
    min_level: 0,
    status: 'active',
    is_organization: false,
    ...extra,
  };
}
const OSUBB = group(1, 'Organizația', {
  path: [1],
  parent_id: null,
  is_organization: true,
  category: 'organization',
});
const IT = group(5, 'IT');
const WEB = group(8, 'Echipa Web', { path: [1, 5, 8], parent_id: 5 });
const PR = group(6, 'Imagine & PR');
const OLD = group(9, 'Proiect încheiat', { status: 'archived' });
const ALL = [PR, WEB, OSUBB, OLD, IT];

function mine(each: Group, role: MyGroup['group_role']): MyGroup {
  return {
    id: each.id,
    name: each.name,
    short: each.short ?? '',
    color: each.color ?? '',
    category: each.category,
    path: each.path,
    min_level: each.min_level,
    status: each.status,
    is_organization: each.is_organization,
    group_role: role,
    automatic: false,
    explicit: true,
  };
}

function resource(id: number, groupId: number, extra: Partial<Resource> = {}) {
  return {
    id,
    groupId,
    title: `Resursa ${id}`,
    description: null,
    url: null,
    form: null,
    minLevel: 0,
    canManage: false,
    canReadResponses: false,
    createdBy: 'x',
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...extra,
  } satisfies Resource;
}

describe('resourceWriteGroups (decisions 12–13)', () => {
  it('gives a Manager or Responsible their active Groups, in tree order, never the Organization Group', () => {
    const mineList = [
      mine(OSUBB, 'manager'),
      mine(IT, 'manager'),
      // Inherited from IT: `my_groups` lists the Group below too.
      mine(WEB, 'manager'),
      mine(PR, 'member'),
      mine(OLD, 'responsible'),
    ];
    expect(
      resourceWriteGroups(ALL, mineList, false).map((each) => each.id),
    ).toEqual([5, 8]);
  });

  it('gives BC and the Moderator every active Group, OSUBB first', () => {
    expect(resourceWriteGroups(ALL, [], true).map((each) => each.id)).toEqual([
      1, 6, 5, 8,
    ]);
  });

  it('gives a member of Groups nothing', () => {
    expect(resourceWriteGroups(ALL, [mine(IT, 'member')], false)).toEqual([]);
  });
});

describe('resourceSections', () => {
  it('heads the Resources by Group in tree order, keeping the server order inside one', () => {
    const groups = new Map(ALL.map((each) => [each.id, each]));
    const sections = resourceSections(
      [resource(3, 5), resource(1, 1), resource(2, 5), resource(4, 77)],
      groups,
    );
    expect(
      sections.map((section) => [
        section.groupId,
        section.group?.name,
        section.resources.map((each) => each.id),
      ]),
    ).toEqual([
      [1, 'Organizația', [1]],
      [5, 'IT', [3, 2]],
      // A Group the viewer cannot name comes last.
      [77, undefined, [4]],
    ]);
  });

  it('lists every Resource under its id while the Groups are unknown', () => {
    expect(
      resourceSections([resource(1, 5), resource(2, 3)], undefined).map(
        (section) => section.groupId,
      ),
    ).toEqual([3, 5]);
  });
});

describe('the rest', () => {
  it('names the Organization Group OSUBB', () => {
    expect(resourceGroupName(OSUBB)).toBe('OSUBB');
    expect(resourceGroupName(IT)).toBe('IT');
  });

  it('matches a search on the title, description, Form or address', () => {
    const item = resource(1, 5, {
      title: 'Statutul',
      description: 'Regulile organizației',
      url: 'https://www.osubb.ro/statut.pdf',
    });
    const withForm = resource(2, 5, {
      form: {
        instanceId: 4,
        formId: 7,
        title: 'Înscriere la training',
        mode: 'separate',
        answersStoppedAt: null,
        answered: false,
      },
    });
    expect(matchesResourceSearch(item, '')).toBe(true);
    expect(matchesResourceSearch(item, normalizeSearch('STAT'))).toBe(true);
    expect(matchesResourceSearch(item, normalizeSearch('organizatiei'))).toBe(
      true,
    );
    expect(matchesResourceSearch(item, normalizeSearch('osubb.ro'))).toBe(true);
    expect(matchesResourceSearch(withForm, normalizeSearch('inscriere'))).toBe(
      true,
    );
    expect(matchesResourceSearch(item, normalizeSearch('training'))).toBe(
      false,
    );
  });

  it('shows the host of an address, without www', () => {
    expect(addressHost('https://www.osubb.ro/statut.pdf')).toBe('osubb.ro');
    expect(addressHost('http://docs.example.org:8080/a')).toBe(
      'docs.example.org:8080',
    );
    expect(addressHost('not an address')).toBe('not an address');
  });
});
