import { beforeEach, expect, it, vi } from 'vitest';
import { CommandError } from '../lib/command-reasons';

const api = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: api }));

import {
  explicitRoster,
  fetchAdminGroups,
  fetchAppointableMembers,
  fetchGroupRoster,
  groupAuthority,
  isProtectedGroup,
  readGroupArchivePreview,
  runGroupCommand,
} from './groups-admin';
import type { MyGroup } from './my-groups';
import { mayEndPosition } from '../screens/administrare/group-tree';

beforeEach(() => {
  api.rpc.mockReset();
  api.from.mockReset();
  api.rpc.mockResolvedValue({ data: { id: 1 }, error: null });
});

/**
 * A PostgREST builder that answers whatever `rows` the table name maps to —
 * and the `group_roster` read (#929) from `rows.group_roster`, recording the
 * arguments it was called with.
 */
function tables(rows: Record<string, unknown[]>) {
  const builderFor = (name: string) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      range: (from: number) =>
        Promise.resolve({
          data: from === 0 ? (rows[name] ?? []) : [],
          error: null,
        }),
    };
    return builder;
  };
  api.from.mockImplementation((table: string) => builderFor(table));
  api.rpc.mockImplementation((name: string) => builderFor(name));
}

it('sends every Administrare write through its own command, nulls included', async () => {
  await runGroupCommand({
    kind: 'create',
    name: '  Amfiteatru  ',
    category: 'team',
    parentId: null,
    minLevel: null,
    managerId: null,
    color: '  ',
    short: null,
    isPrivate: true,
  });
  expect(api.rpc).toHaveBeenLastCalledWith('create_group', {
    p_name: 'Amfiteatru',
    p_category: 'team',
    p_parent_id: null,
    p_min_level: null,
    p_manager_id: null,
    p_color: null,
    p_short: null,
    p_is_private: true,
  });

  await runGroupCommand({
    kind: 'settings',
    groupId: 3,
    name: 'Amfiteatru',
    managerTitle: 'Coordonator Principal',
    responsibleTitle: '  Responsabil de Proiect ',
    acceptsApplications: true,
    applicationLevel: 1,
    sharedWorkVisibility: false,
    minLevel: 3,
    applicationFormLabel: 'Formular de înscriere',
    applicationFormUrl: 'https://forms.example.org/amfiteatru',
    confirmRemovals: true,
  });
  expect(api.rpc).toHaveBeenLastCalledWith('update_group', {
    p_group_id: 3,
    p_name: 'Amfiteatru',
    p_manager_title: 'Coordonator Principal',
    // #962: the Responsible position's name, trimmed.
    p_responsible_title: 'Responsabil de Proiect',
    p_accepts_applications: true,
    p_application_level: 1,
    p_shared_work_visibility: false,
    p_min_level: 3,
    p_application_form_label: 'Formular de înscriere',
    p_application_form_url: 'https://forms.example.org/amfiteatru',
    p_confirm_removals: true,
  });

  // A full-state replace: a blank or cleared name is sent as null, never
  // dropped from the body.
  await runGroupCommand({
    kind: 'settings',
    groupId: 3,
    name: 'Amfiteatru',
    managerTitle: null,
    responsibleTitle: '   ',
    acceptsApplications: false,
    applicationLevel: null,
    sharedWorkVisibility: false,
    minLevel: 3,
    applicationFormLabel: null,
    applicationFormUrl: null,
    confirmRemovals: false,
  });
  expect(api.rpc).toHaveBeenLastCalledWith(
    'update_group',
    expect.objectContaining({
      p_manager_title: null,
      p_responsible_title: null,
    }),
  );

  await runGroupCommand({
    kind: 'structure',
    groupId: 3,
    category: 'department',
    competesInCup: true,
    countsTowardParentCup: false,
    automaticMembership: false,
    minLevel: 0,
    color: '#C8102E',
    short: 'EDU',
    isOrganization: false,
    isPrivate: false,
    confirmRemovals: false,
  });
  expect(api.rpc).toHaveBeenLastCalledWith('update_group_structure', {
    p_group_id: 3,
    p_category: 'department',
    p_competes_in_cup: true,
    p_counts_toward_parent_cup: false,
    p_automatic_membership: false,
    p_min_level: 0,
    p_color: '#C8102E',
    p_short: 'EDU',
    p_is_organization: false,
    p_is_private: false,
    p_confirm_removals: false,
  });

  await runGroupCommand({ kind: 'archive', groupId: 3 });
  expect(api.rpc).toHaveBeenLastCalledWith('archive_group', { p_group_id: 3 });

  await runGroupCommand({ kind: 'unarchive', groupId: 3 });
  expect(api.rpc).toHaveBeenLastCalledWith('unarchive_group', {
    p_group_id: 3,
  });

  await runGroupCommand({ kind: 'addMember', groupId: 3, memberId: 'm-1' });
  expect(api.rpc).toHaveBeenLastCalledWith('add_group_member', {
    p_group_id: 3,
    p_member_id: 'm-1',
  });

  await runGroupCommand({ kind: 'removeMember', groupId: 3, memberId: 'm-1' });
  expect(api.rpc).toHaveBeenLastCalledWith('remove_group_member', {
    p_group_id: 3,
    p_member_id: 'm-1',
  });

  await runGroupCommand({
    kind: 'setRole',
    groupId: 3,
    memberId: 'm-1',
    groupRole: 'responsible',
    positionTitle: ' Responsabil Logistică ',
  });
  expect(api.rpc).toHaveBeenLastCalledWith('set_group_role', {
    p_group_id: 3,
    p_member_id: 'm-1',
    p_group_role: 'responsible',
    p_position_title: 'Responsabil Logistică',
  });
});

it('raises a translated refusal that still carries the server reason', async () => {
  api.rpc.mockResolvedValue({
    data: null,
    error: { code: 'PT409', message: 'group_has_members_below_level' },
  });
  const failure = await runGroupCommand({
    kind: 'settings',
    groupId: 3,
    name: 'Amfiteatru',
    managerTitle: null,
    responsibleTitle: null,
    acceptsApplications: false,
    applicationLevel: null,
    sharedWorkVisibility: false,
    minLevel: 3,
    applicationFormLabel: null,
    applicationFormUrl: null,
    confirmRemovals: false,
  }).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(CommandError);
  expect((failure as CommandError).reason).toBe(
    'group_has_members_below_level',
  );
  expect((failure as CommandError).message).not.toMatch(/_/);
});

it('counts a Group by every member it has, automatic and de drept included (#929)', async () => {
  tables({
    groups: [
      { id: 1, name: 'Educațional', path: [1], parent_id: null },
      { id: 2, name: 'Logistică', path: [1, 2], parent_id: 1 },
      { id: 3, name: 'Adunarea Generală', path: [3], parent_id: null },
    ],
    group_roster: [
      { group_id: 1 },
      { group_id: 1 },
      { group_id: 2 },
      // The Adunarea Generală: two automatic members and one membru de drept.
      { group_id: 3 },
      { group_id: 3 },
      { group_id: 3 },
    ],
  });
  const groups = await fetchAdminGroups();
  expect(api.rpc).toHaveBeenCalledWith('group_roster', {});
  expect(groups.map((group) => [group.name, group.memberCount])).toEqual([
    ['Educațional', 2],
    ['Logistică', 1],
    ['Adunarea Generală', 3],
  ]);
});

it('shows each Member beside their Membership Status and their own Level', async () => {
  // Deactivation never edits a roster (ruling R22), so an inactive Member is
  // still here — and their Level is what a raised Minimum Level compares to.
  tables({
    group_roster: [
      {
        member_id: 'b',
        group_role: 'manager',
        position_title: null,
        source: 'roster',
      },
      {
        member_id: 'a',
        group_role: 'member',
        position_title: null,
        source: 'roster',
      },
      // #929: an automatic member and a membru de drept carry no Group Role.
      {
        member_id: 'c',
        group_role: null,
        position_title: null,
        source: 'automatic',
      },
      {
        member_id: 'd',
        group_role: null,
        position_title: null,
        source: 'board',
      },
    ],
    profiles_directory: [
      {
        id: 'a',
        full_name: 'Ana Pop',
        status: 'inactiv',
        avatar_color: '#123456',
        role: 'voluntar',
      },
      {
        id: 'b',
        full_name: 'Bogdan Ion',
        status: 'activ',
        avatar_color: null,
        role: 'bce',
      },
      {
        id: 'c',
        full_name: 'Cezar Vot',
        status: 'activ',
        avatar_color: null,
        role: 'vot',
      },
      {
        id: 'd',
        full_name: 'Dana Birou',
        status: 'activ',
        avatar_color: null,
        role: 'bc',
        // #963: a Board Title names the Role; the Level stays the rank's.
        board_title: 'Președinte',
      },
    ],
    roles: [
      { id: 'voluntar', name: 'Voluntar', level: 1 },
      { id: 'vot', name: 'Voluntar cu Drept de Vot', level: 3 },
      { id: 'bce', name: 'BCE', level: 5 },
      { id: 'bc', name: 'BC', level: 6 },
    ],
  });
  const roster = await fetchGroupRoster(7);
  expect(api.rpc).toHaveBeenCalledWith('group_roster', { p_group_id: 7 });
  expect(roster).toEqual([
    {
      memberId: 'a',
      name: 'Ana Pop',
      avatarColor: '#123456',
      groupRole: 'member',
      positionTitle: null,
      source: 'roster',
      status: 'inactiv',
      roleId: 'voluntar',
      roleLabel: 'Voluntar',
      level: 1,
    },
    {
      memberId: 'b',
      name: 'Bogdan Ion',
      avatarColor: null,
      groupRole: 'manager',
      positionTitle: null,
      source: 'roster',
      status: 'activ',
      roleId: 'bce',
      roleLabel: 'BCE',
      level: 5,
    },
    {
      memberId: 'c',
      name: 'Cezar Vot',
      avatarColor: null,
      groupRole: 'member',
      positionTitle: null,
      source: 'automatic',
      status: 'activ',
      roleId: 'vot',
      roleLabel: 'Voluntar cu Drept de Vot',
      level: 3,
    },
    {
      memberId: 'd',
      name: 'Dana Birou',
      avatarColor: null,
      groupRole: 'member',
      positionTitle: null,
      source: 'board',
      status: 'activ',
      roleId: 'bc',
      roleLabel: 'Președinte',
      level: 6,
    },
  ]);
  // Roluri and Setări act on the explicit rows alone.
  expect(explicitRoster(roster).map((entry) => entry.memberId)).toEqual([
    'a',
    'b',
  ]);
});

it('names an appointable BC or BCE member by their Board Title, the Level staying the rank (#963)', async () => {
  const selects: string[] = [];
  const builder = (rows: unknown[]) => {
    const chain = {
      select: (columns: string) => {
        selects.push(columns);
        return chain;
      },
      order: () => chain,
      range: (from: number) =>
        Promise.resolve({ data: from === 0 ? rows : [], error: null }),
    };
    return chain;
  };
  api.from.mockImplementation((table: string) =>
    builder(
      table === 'roles'
        ? [
            { id: 'bce', name: 'BCE', level: 5 },
            { id: 'bc', name: 'BC', level: 6 },
          ]
        : [
            {
              id: 'c',
              full_name: 'Cristina Șerban',
              nickname: null,
              status: 'activ',
              avatar_color: null,
              role: 'bc',
              board_title: 'Președinte',
            },
            {
              id: 'b',
              full_name: 'Bogdan Ion',
              nickname: null,
              status: 'activ',
              avatar_color: null,
              role: 'bce',
              board_title: null,
            },
          ],
    ),
  );
  const members = await fetchAppointableMembers();
  expect(selects).toContainEqual(expect.stringContaining('board_title'));
  expect(
    members.map(({ memberId, roleId, roleLabel, level }) => ({
      memberId,
      roleId,
      roleLabel,
      level,
    })),
  ).toEqual([
    { memberId: 'b', roleId: 'bce', roleLabel: 'BCE', level: 5 },
    { memberId: 'c', roleId: 'bc', roleLabel: 'Președinte', level: 6 },
  ]);
});

it("carries each appointable Member's Universitate, for the Drept de Vot choice (R58)", async () => {
  const selects: string[] = [];
  const builder = (rows: unknown[]) => {
    const chain = {
      select: (columns: string) => {
        selects.push(columns);
        return chain;
      },
      order: () => chain,
      range: (from: number) =>
        Promise.resolve({ data: from === 0 ? rows : [], error: null }),
    };
    return chain;
  };
  const person = (id: string, university: string | null) => ({
    id,
    full_name: id.toUpperCase(),
    nickname: null,
    status: 'activ',
    avatar_color: null,
    role: 'voluntar',
    board_title: null,
    university,
  });
  api.from.mockImplementation((table: string) =>
    builder(
      table === 'roles'
        ? [{ id: 'voluntar', name: 'Voluntar', level: 1 }]
        : [person('a', 'Universitatea Babeș-Bolyai'), person('b', null)],
    ),
  );
  const members = await fetchAppointableMembers();
  expect(selects).toContainEqual(expect.stringContaining('university'));
  expect(
    members.map(({ memberId, university }) => ({ memberId, university })),
  ).toEqual([
    { memberId: 'a', university: 'Universitatea Babeș-Bolyai' },
    { memberId: 'b', university: null },
  ]);
});

function myGroup(id: number, role: string): MyGroup {
  return {
    id,
    name: `G${id}`,
    short: '',
    color: '',
    category: 'team',
    path: [id],
    min_level: 0,
    status: 'active',
    is_organization: false,
    group_role: role,
    explicit: true,
    automatic: false,
  };
}

it('offers exactly what each command would accept, per persona', () => {
  const root = { id: 1, parent_id: null };
  const child = { id: 2, parent_id: 1 };

  // BC / Moderator: everything, everywhere.
  const bc = groupAuthority(root, [], true);
  expect(bc).toEqual({
    manageWork: true,
    manageGroup: true,
    editStructure: true,
    appointManager: true,
    archive: true,
    editMinLevel: true,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: true,
  });

  // A top-level Group's Manager runs the Group, but structure stays BC's and
  // so does appointing the Group's own Manager and archiving a Department.
  const topManager = groupAuthority(root, [myGroup(1, 'manager')], false);
  expect(topManager).toEqual({
    manageWork: true,
    manageGroup: true,
    editStructure: false,
    appointManager: false,
    archive: false,
    editMinLevel: false,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: false,
  });

  // A Child Group's Manager owns the Child Group — including its Minimum
  // Level and archiving it — but its Manager is the parent's to appoint.
  expect(groupAuthority(child, [myGroup(2, 'manager')], false)).toEqual({
    manageWork: true,
    manageGroup: true,
    editStructure: false,
    appointManager: false,
    archive: true,
    editMinLevel: true,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: false,
  });

  // The parent's Manager appoints the Child Group's Manager.
  expect(
    groupAuthority(child, [myGroup(1, 'manager'), myGroup(2, 'manager')], false)
      .appointManager,
  ).toBe(true);

  // A Group Responsible is admitted to the Group's work, not its structure.
  expect(groupAuthority(child, [myGroup(2, 'responsible')], false)).toEqual({
    manageWork: true,
    manageGroup: false,
    editStructure: false,
    appointManager: false,
    archive: false,
    editMinLevel: false,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: false,
  });

  // An ordinary member of the Group may change nothing about it.
  expect(groupAuthority(child, [myGroup(2, 'member')], false)).toEqual({
    manageWork: false,
    manageGroup: false,
    editStructure: false,
    appointManager: false,
    archive: false,
    editMinLevel: false,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: false,
  });
});

/*
 * #1267 (ruling R68): at BCE rank or above, a Manager or Responsible
 * position puts every Group strictly below it in the viewer's Reach --
 * settings, appointments, Child Groups, archiving, privacy -- and never the
 * Home Group itself or a root.
 */
it('opens the BCE Reach below a Home Group, never on it (#1267)', () => {
  const root = { id: 1, parent_id: null };
  const child = { id: 2, parent_id: 1 };
  // my_groups() reports an inherited position on every Group below.
  const coordonator = [myGroup(1, 'responsible'), myGroup(2, 'responsible')];

  expect(groupAuthority(child, coordonator, false, true)).toEqual({
    manageWork: true,
    manageGroup: true,
    editStructure: false,
    appointManager: true,
    archive: true,
    editMinLevel: true,
    reachOnly: true,
    switchPrivacy: true,
    createPrivateChild: true,
  });

  // On the Home Group itself only the Group Responsible's own work, plus a
  // private Child Group under it.
  expect(groupAuthority(root, coordonator, false, true)).toEqual({
    manageWork: true,
    manageGroup: false,
    editStructure: false,
    appointManager: false,
    archive: false,
    editMinLevel: false,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: true,
  });

  // The same positions below BCE rank give nothing new.
  expect(groupAuthority(child, coordonator, false, false)).toMatchObject({
    manageGroup: false,
    appointManager: false,
    reachOnly: false,
    switchPrivacy: false,
    createPrivateChild: false,
  });

  // A Group Manager of the Child keeps their own powers, so nobody on it is
  // protected from them; BC switches privacy through Structura instead.
  expect(
    groupAuthority(
      child,
      [myGroup(1, 'responsible'), myGroup(2, 'manager')],
      false,
      true,
    ).reachOnly,
  ).toBe(false);
  expect(groupAuthority(child, [], true, true).switchPrivacy).toBe(false);
});

it('leaves a BCE-rank holder to whoever leads from above (#1267)', () => {
  expect(mayEndPosition({ level: 5 }, { reachOnly: true })).toBe(false);
  expect(mayEndPosition({ level: 6 }, { reachOnly: true })).toBe(false);
  expect(mayEndPosition({ level: 4 }, { reachOnly: true })).toBe(true);
  expect(mayEndPosition({ level: 6 }, { reachOnly: false })).toBe(true);
});

/*
 * #1129 (audit M5): the Groups archive_group and delete_group refuse with
 * PT409 group_protected, read by the page so it never offers Arhivează on
 * them: the Organization Group, an Automatic-Membership Group, the board
 * Group and the Adunarea Generala named in Setari, and every Group above one.
 */
it('names the protected Groups as the server does, a parent of one included (#1129)', () => {
  const row = (
    id: number,
    path: number[],
    extra: Partial<{
      is_organization: boolean;
      automatic_membership: boolean;
    }> = {},
  ) => ({
    id,
    path,
    is_organization: false,
    automatic_membership: false,
    ...extra,
  });
  const groups = [
    row(1, [1]),
    row(2, [1, 2]),
    row(3, [1, 2, 3], { automatic_membership: true }),
    row(5, [5], { is_organization: true }),
    row(7, [7]),
    row(8, [8]),
    row(9, [9]),
  ];
  const settings = new Map<string, string | null>([
    ['board_group_id', '7'],
    ['adunarea_generala_group_id', '8'],
    // A setting that names no Group is not read as one.
    ['email_daily_quota', '90'],
  ]);
  const protectedIds = groups
    .filter((group) => isProtectedGroup(group, groups, settings))
    .map((group) => group.id);
  // 1 and 2 hold the automatic Group 3 below them; 9 is an ordinary Group.
  expect(protectedIds).toEqual([1, 2, 3, 5, 7, 8]);

  // Without the settings the row flags still decide; the named Groups do not.
  expect(isProtectedGroup(row(7, [7]), groups, undefined)).toBe(false);
  expect(isProtectedGroup(row(5, [5]), groups, undefined)).toBe(true);
  // A setting that is not a number names nobody.
  expect(
    isProtectedGroup(
      row(9, [9]),
      groups,
      new Map([['board_group_id', 'nine']]),
    ),
  ).toBe(false);
  expect(
    isProtectedGroup(row(9, [9]), groups, new Map([['board_group_id', null]])),
  ).toBe(false);
});

/* #1149: the archive preview, as the dialog reads it. */
it("reads the archive preview's counts, strings included, and zero for anything else (#1149)", () => {
  expect(
    readGroupArchivePreview({ subgroups: 3, events: '2', applications: 1 }),
  ).toEqual({ subgroups: 3, events: 2, applications: 1 });
  expect(readGroupArchivePreview(null)).toEqual({
    subgroups: 0,
    events: 0,
    applications: 0,
  });
});
