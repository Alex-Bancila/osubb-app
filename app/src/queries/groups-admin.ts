import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { memberRoleLabel } from '../components/member/member-identity';
import { useAuth } from '../lib/auth';
import { CommandError } from '../lib/command-reasons';
import type { Database, Json } from '../lib/database.types';
import { supabase } from '../lib/supabase';
import { jsonCount, jsonObject } from './delete-for-good';
import { fetchMyGroups, type MyGroup } from './my-groups';
import { keys } from './keys';
import { readAllRows } from './read-all';

/**
 * The reads and the commands behind Administrare.
 *
 * Everything here is a Group command (#582, #583) or a plain read of a table
 * RLS already filters. Nothing in this file writes `groups` or `group_members`
 * directly: a direct client write to a Group table is a bug, not a shortcut.
 */

type GroupRow = Database['public']['Tables']['groups']['Row'];

/** A Group as the management surface shows it: every setting, plus its size. */
export type AdminGroup = Pick<
  GroupRow,
  | 'id'
  | 'name'
  | 'short'
  | 'color'
  | 'category'
  | 'path'
  | 'parent_id'
  | 'min_level'
  | 'status'
  | 'is_organization'
  | 'is_private'
  | 'manager_title'
  | 'responsible_title'
  | 'automatic_membership'
  | 'accepts_applications'
  | 'application_level'
  | 'competes_in_cup'
  | 'counts_toward_parent_cup'
  | 'shared_work_visibility'
  | 'application_form_label'
  | 'application_form_url'
> & {
  /**
   * The members of the Group (#929, ruling R32): its roster, its Automatic
   * Membership and every active BC member and Moderator.
   */
  memberCount: number;
};

const GROUP_FIELDS =
  'id, name, short, color, category, path, parent_id, min_level, status, is_organization, is_private, manager_title, responsible_title, automatic_membership, accepts_applications, application_level, competes_in_cup, counts_toward_parent_cup, shared_work_visibility, application_form_label, application_form_url';

export async function fetchAdminGroups(): Promise<AdminGroup[]> {
  const [groups, memberships] = await Promise.all([
    readAllRows((from, to) =>
      supabase.from('groups').select(GROUP_FIELDS).order('id').range(from, to),
    ),
    // The members of every Group (#929, ruling R32): roster rows, Automatic
    // Membership and the membri de drept, one row each, under the roster rule.
    readAllRows((from, to) =>
      supabase
        .rpc('group_roster', {})
        .select('group_id, member_id')
        .order('group_id')
        .order('member_id')
        .range(from, to),
    ),
  ]);
  const counts = new Map<number, number>();
  for (const row of memberships)
    counts.set(row.group_id, (counts.get(row.group_id) ?? 0) + 1);
  return groups.map((group) => ({
    ...(group as Omit<AdminGroup, 'memberCount'>),
    memberCount: counts.get(group.id) ?? 0,
  }));
}

/**
 * Every Group the caller may read, with its settings. RLS is the only filter —
 * the browser asks for no level or roster branch and receives exactly the rows
 * `groups_read` admits, which for BC and Moderator is the whole tree.
 */
export function useAdminGroups() {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.groups.tree(memberId),
    queryFn: memberId ? fetchAdminGroups : skipToken,
  });
}

/**
 * The caller's effective Group Roles (`my_groups()`, ruling R14), read live
 * rather than from the `group_ids` claim: a Member appointed after signing in
 * would otherwise wait up to an hour for their own Group to appear.
 */
export function useMyGroupRoles() {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.groups.mine(memberId),
    queryFn: memberId ? fetchMyGroups : skipToken,
  });
}

export type GroupRole = 'manager' | 'responsible' | 'member';

/**
 * Why a member belongs to the Group (#929, ruling R32): a roster row, the
 * Group's Automatic Membership, or their BC/Moderator Role (membri de drept).
 * Only a roster row can be removed or given a Group Role here.
 */
export type MembershipSource = 'roster' | 'automatic' | 'board';

/** One member of the Group, with everything the Roster and Roluri tabs show. */
export type RosterEntry = {
  memberId: string;
  name: string;
  avatarColor: string | null;
  groupRole: GroupRole;
  positionTitle: string | null;
  source: MembershipSource;
  /** Membership Status (ruling R22): deactivation never edits a roster. */
  status: string;
  /** The OSUBB Role id (`bc`, `moderator`, …). */
  roleId: string | null;
  /** The Role's name, or the Member's Board Title when they hold one (#963). */
  roleLabel: string;
  /** The member's own Level — what a raised Minimum Level is compared against. */
  level: number;
};

function asGroupRole(value: string | null): GroupRole {
  return value === 'manager' || value === 'responsible' ? value : 'member';
}

function asSource(value: string): MembershipSource {
  return value === 'automatic' || value === 'board' ? value : 'roster';
}

/** The explicit roster rows alone: what Roluri and Setări act on. */
export function explicitRoster(roster: readonly RosterEntry[]): RosterEntry[] {
  return roster.filter((entry) => entry.source === 'roster');
}

export async function fetchGroupRoster(
  groupId: number,
): Promise<RosterEntry[]> {
  const memberships = await readAllRows((from, to) =>
    supabase
      .rpc('group_roster', { p_group_id: groupId })
      .select('member_id, group_role, position_title, source')
      .order('member_id')
      .range(from, to),
  );
  if (!memberships.length) return [];
  const [profiles, roles] = await Promise.all([
    readAllRows((from, to) =>
      supabase
        .from('profiles_directory')
        .select('id, full_name, status, avatar_color, role, board_title')
        .order('id')
        .range(from, to),
    ),
    readAllRows((from, to) =>
      supabase
        .from('roles')
        .select('id, name, level')
        .order('id')
        .range(from, to),
    ),
  ]);
  const profileById = new Map(profiles.map((row) => [row.id, row]));
  const roleById = new Map(roles.map((row) => [row.id, row]));
  return memberships
    .map((row) => {
      const profile = profileById.get(row.member_id);
      const role = profile?.role ? roleById.get(profile.role) : undefined;
      return {
        memberId: row.member_id,
        name: profile?.full_name ?? 'Membru',
        avatarColor: profile?.avatar_color ?? null,
        groupRole: asGroupRole(row.group_role),
        positionTitle: row.position_title,
        source: asSource(row.source),
        status: profile?.status ?? '—',
        roleId: profile?.role ?? null,
        roleLabel: memberRoleLabel(role?.name, profile?.board_title),
        level: role?.level ?? 0,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'ro'));
}

export function useGroupRoster(groupId: number | null) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.groups.roster(groupId ?? 0, memberId),
    queryFn:
      memberId && groupId !== null
        ? () => fetchGroupRoster(groupId)
        : skipToken,
  });
}

/** A member an Appointment may name: what the picker searches through. */
export type AppointableMember = {
  memberId: string;
  name: string;
  /** Shown before the full name wherever the Member is named (R5). */
  nickname?: string | null;
  avatarColor: string | null;
  status: string;
  roleId: string | null;
  /** The Role's name, or the Member's Board Title when they hold one (#963). */
  roleLabel: string;
  level: number;
  /**
   * The Universitate (R58), which decides whether Drept de Vot can be offered;
   * absent is as unknown as null.
   */
  university?: string | null;
};

export async function fetchAppointableMembers(): Promise<AppointableMember[]> {
  const [profiles, roles] = await Promise.all([
    readAllRows((from, to) =>
      supabase
        .from('profiles_directory')
        .select(
          'id, full_name, nickname, status, avatar_color, role, board_title, university',
        )
        .order('id')
        .range(from, to),
    ),
    readAllRows((from, to) =>
      supabase
        .from('roles')
        .select('id, name, level')
        .order('id')
        .range(from, to),
    ),
  ]);
  const roleById = new Map(roles.map((row) => [row.id, row]));
  return profiles
    .flatMap((profile) => {
      if (!profile.id) return [];
      const role = profile.role ? roleById.get(profile.role) : undefined;
      return [
        {
          memberId: profile.id,
          name: profile.full_name ?? 'Membru',
          nickname: profile.nickname,
          avatarColor: profile.avatar_color,
          status: profile.status ?? '—',
          roleId: profile.role,
          roleLabel: memberRoleLabel(role?.name, profile.board_title),
          level: role?.level ?? 0,
          university: profile.university,
        },
      ];
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'ro'));
}

export function useAppointableMembers(enabled = true) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.groups.appointable(memberId),
    queryFn: memberId && enabled ? fetchAppointableMembers : skipToken,
    staleTime: 5 * 60_000,
  });
}

/**
 * Every write Administrare makes, as the command it calls. One union rather
 * than seven hooks, so a screen cannot invent an eighth way to change a Group.
 */
export type GroupCommand =
  | {
      kind: 'create';
      name: string;
      category: string;
      parentId: number | null;
      minLevel: number | null;
      managerId: string | null;
      color: string | null;
      short: string | null;
      /** A Private Group (#757, ruling R25). A Child Group of a private
       *  parent is private whatever this says; the server copies it down. */
      isPrivate: boolean;
    }
  | {
      kind: 'settings';
      groupId: number;
      name: string;
      managerTitle: string | null;
      /** What the Group calls its Group Responsible position (#962). */
      responsibleTitle: string | null;
      acceptsApplications: boolean;
      applicationLevel: number | null;
      sharedWorkVisibility: boolean;
      minLevel: number;
      /** The application form link (#697), edited in the settings form's
       *  "Formular de înscriere" fields (#698). update_group is a full-state
       *  replace: both null clears it, so a save always sends the pair. */
      applicationFormLabel: string | null;
      applicationFormUrl: string | null;
      confirmRemovals: boolean;
    }
  | {
      kind: 'structure';
      groupId: number;
      category: string;
      competesInCup: boolean;
      countsTowardParentCup: boolean;
      automaticMembership: boolean;
      minLevel: number;
      color: string | null;
      short: string | null;
      isOrganization: boolean;
      /** The Private Group setting (#756). A full-state replace: a save that
       *  does not mean to change it sends the stored value. */
      isPrivate: boolean;
      confirmRemovals: boolean;
    }
  /** R68 (#1267): privacy alone, for a BCE leader below their Home Group. */
  | { kind: 'privacy'; groupId: number; isPrivate: boolean }
  | { kind: 'archive'; groupId: number }
  /** #1110 (ruling R65): the Group and its archived subtree return. */
  | { kind: 'unarchive'; groupId: number }
  | { kind: 'addMember'; groupId: number; memberId: string }
  | { kind: 'removeMember'; groupId: number; memberId: string }
  | {
      kind: 'setRole';
      groupId: number;
      memberId: string;
      groupRole: GroupRole;
      positionTitle: string | null;
    };

/**
 * How a screen runs a Group command: `true` when it saved. With `onFailure`
 * the refusal goes back to the form that asked, which shows it under the
 * field it belongs to (ruling R8), instead of above the page.
 */
export type RunGroupCommand = (
  command: GroupCommand,
  onFailure?: (failure: unknown) => void,
) => Promise<boolean>;

const FALLBACK = 'Nu am putut salva schimbarea. Reîncearcă.';

function trimmed(value: string | null): string | null {
  const text = value?.trim();
  return text ? text : null;
}

export async function runGroupCommand(command: GroupCommand) {
  const result = await callCommand(command);
  if (result.error) throw new CommandError(result.error, FALLBACK);
  return result.data;
}

/*
 * `as never` on the argument objects, deliberately: the generated Args types
 * mark every parameter non-null, because Supabase's generator has no way to
 * say "this one accepts null". These commands do — a null `p_manager_title`
 * or `p_responsible_title` clears that display name, a null `p_application_level` is only valid while
 * Applications are off (#731: the "same as Minimum Level" option sends the
 * Minimum Level itself, never null), a null `p_parent_id` means a top-level
 * Group — and sending
 * `undefined` instead would drop the key from the JSON body, which for a
 * full-state command is a different request. The cast is the lie the generated
 * type forces; the values below are the truth.
 */
function callCommand(command: GroupCommand) {
  switch (command.kind) {
    case 'create':
      return supabase.rpc('create_group', {
        p_name: command.name.trim(),
        p_category: command.category,
        p_parent_id: command.parentId,
        p_min_level: command.minLevel,
        p_manager_id: command.managerId,
        p_color: trimmed(command.color),
        p_short: trimmed(command.short),
        p_is_private: command.isPrivate,
      } as never);
    case 'settings':
      return supabase.rpc('update_group', {
        p_group_id: command.groupId,
        p_name: command.name.trim(),
        p_manager_title: trimmed(command.managerTitle),
        p_responsible_title: trimmed(command.responsibleTitle),
        p_accepts_applications: command.acceptsApplications,
        p_application_level: command.applicationLevel,
        p_shared_work_visibility: command.sharedWorkVisibility,
        p_min_level: command.minLevel,
        p_application_form_label: command.applicationFormLabel,
        p_application_form_url: command.applicationFormUrl,
        p_confirm_removals: command.confirmRemovals,
      } as never);
    case 'structure':
      return supabase.rpc('update_group_structure', {
        p_group_id: command.groupId,
        p_category: command.category,
        p_competes_in_cup: command.competesInCup,
        p_counts_toward_parent_cup: command.countsTowardParentCup,
        p_automatic_membership: command.automaticMembership,
        p_min_level: command.minLevel,
        p_color: trimmed(command.color),
        p_short: trimmed(command.short),
        p_is_organization: command.isOrganization,
        p_is_private: command.isPrivate,
        p_confirm_removals: command.confirmRemovals,
      } as never);
    case 'privacy':
      return supabase.rpc('set_group_private', {
        p_group_id: command.groupId,
        p_is_private: command.isPrivate,
      });
    case 'archive':
      return supabase.rpc('archive_group', { p_group_id: command.groupId });
    case 'unarchive':
      return supabase.rpc('unarchive_group', { p_group_id: command.groupId });
    case 'addMember':
      return supabase.rpc('add_group_member', {
        p_group_id: command.groupId,
        p_member_id: command.memberId,
      });
    case 'removeMember':
      return supabase.rpc('remove_group_member', {
        p_group_id: command.groupId,
        p_member_id: command.memberId,
      });
    case 'setRole':
      return supabase.rpc('set_group_role', {
        p_group_id: command.groupId,
        p_member_id: command.memberId,
        p_group_role: command.groupRole,
        p_position_title: trimmed(command.positionTitle),
      } as never);
  }
}

/**
 * Runs one command and refreshes everything a Group change can touch: the
 * tree and rosters, the caller's own Groups and capability row (appointing
 * yourself out of a Group changes what you may do), the Task form's Group
 * options, and the profile's Group list.
 */
export function useGroupCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: runGroupCommand,
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.groups.all }),
        client.invalidateQueries({ queryKey: keys.reference.all }),
        client.invalidateQueries({ queryKey: keys.profile.all }),
        client.invalidateQueries({ queryKey: keys.members.all }),
        client.invalidateQueries({ queryKey: keys.tasks.all }),
        client.invalidateQueries({ queryKey: ['capabilities'] }),
      ]),
  });
}

/* ---------------------------------------------------------------- authority */

/**
 * What the caller may do in one Group, exactly as the commands decide it
 * (#582, #583). Nothing here is a security control — every command asks again
 * on the server; this is what keeps the screen from offering a button that can
 * only be refused.
 */
export type GroupAuthority = {
  /** `require_group_work_manager`: roster Appointment and removal. */
  manageWork: boolean;
  /** `require_group_manager`: settings, Child Groups, Group Responsibles. */
  manageGroup: boolean;
  /** Structure is BC's and the Moderator's everywhere. */
  editStructure: boolean;
  /** A Group Manager is appointed one level up (root: BC/Moderator). */
  appointManager: boolean;
  /**
   * A top-level Group is archived by BC/Moderator, a Child by its Managers —
   * and unarchived by the same people (#1110, ruling R65).
   */
  archive: boolean;
  /** A root's Minimum Level is BC's; a Child's belongs to its Managers. */
  editMinLevel: boolean;
  /**
   * R68 (#1267): the viewer's powers here come only from the BCE Reach, not
   * from BC or a Group Manager position, so a holder at BCE rank or above is
   * neither demoted nor removed by them (`group_leader_protected`).
   */
  reachOnly: boolean;
  /** R68: privacy alone (`set_group_private`), for a BCE leader in the Reach. */
  switchPrivacy: boolean;
  /** A private Child Group under this one: BC, or a BCE leader here or above. */
  createPrivateChild: boolean;
};

const leads = (role: string | undefined) =>
  role === 'manager' || role === 'responsible';

/**
 * `bceRank` is the viewer's live rank at BCE or above (`seeLeadership`).
 * With it, a Manager or Responsible position on a Group puts every Group
 * strictly below it in the viewer's Reach (ruling R68): `my_groups()` reports
 * a position inherited from above, so the parent's row answers for the Child.
 */
export function groupAuthority(
  group: Pick<AdminGroup, 'id' | 'parent_id'>,
  myGroups: readonly MyGroup[] | undefined,
  createTopLevelGroups: boolean,
  bceRank = false,
): GroupAuthority {
  const roleOn = (groupId: number | null) =>
    groupId === null
      ? undefined
      : myGroups?.find((row) => row.id === groupId)?.group_role;
  const role = roleOn(group.id);
  const root = group.parent_id === null;
  const inReach = bceRank && !root && leads(roleOn(group.parent_id));
  const manageGroup = createTopLevelGroups || role === 'manager' || inReach;
  const parentManager =
    createTopLevelGroups || roleOn(group.parent_id) === 'manager' || inReach;
  return {
    manageWork:
      createTopLevelGroups || role === 'manager' || role === 'responsible',
    manageGroup,
    editStructure: createTopLevelGroups,
    appointManager: root ? createTopLevelGroups : parentManager,
    archive: root ? createTopLevelGroups : manageGroup,
    editMinLevel: root ? createTopLevelGroups : manageGroup,
    reachOnly: inReach && !createTopLevelGroups && role !== 'manager',
    switchPrivacy: inReach && !createTopLevelGroups,
    createPrivateChild: createTopLevelGroups || (bceRank && leads(role)),
  };
}

/**
 * The Groups `archive_group` and `delete_group` refuse with
 * `PT409 group_protected` (#1129, ruling R38): the Organization Group, an
 * Automatic-Membership Group, the board Group and the Adunarea Generală named
 * in Setări, and every Group above one of them — `private.is_protected_group`
 * read from the rows and the settings the page already holds, so it never
 * offers Arhivează on them. Presentation only: the command decides.
 */
export function isProtectedGroup(
  group: Pick<AdminGroup, 'id'>,
  groups: readonly Pick<
    AdminGroup,
    'id' | 'path' | 'is_organization' | 'automatic_membership'
  >[],
  settings: ReadonlyMap<string, string | null> | undefined,
): boolean {
  const named = new Set(
    ['board_group_id', 'adunarea_generala_group_id']
      .map((key) => settings?.get(key))
      .filter((value): value is string => /^[0-9]+$/.test(value ?? ''))
      .map(Number),
  );
  return groups.some(
    (row) =>
      row.path.includes(group.id) &&
      (row.is_organization || row.automatic_membership || named.has(row.id)),
  );
}

/* ------------------------------------------------------- Archive preview */

/**
 * What archiving a Group would act on (#1149, `group_archive_preview`): every
 * Group below it, the future Events of the subtree still standing and the
 * pending Applications -- what archive_group cancels, declines and archives,
 * and what Dezarhivează (ruling R65) never restores.
 */
export type GroupArchivePreview = {
  subgroups: number;
  events: number;
  applications: number;
};

export function readGroupArchivePreview(
  value: Json | undefined,
): GroupArchivePreview {
  const row = jsonObject(value);
  return {
    subgroups: jsonCount(row.subgroups),
    events: jsonCount(row.events),
    applications: jsonCount(row.applications),
  };
}

const ARCHIVE_PREVIEW_FAILED = 'Nu am putut verifica ce ar schimba arhivarea.';

export async function fetchGroupArchivePreview(
  groupId: number,
): Promise<GroupArchivePreview> {
  const { data, error } = await supabase.rpc('group_archive_preview', {
    p_group_id: groupId,
  });
  if (error) throw new CommandError(error, ARCHIVE_PREVIEW_FAILED);
  return readGroupArchivePreview(data);
}

/**
 * Read as the archive dialog opens and dropped when it closes (`gcTime: 0`),
 * so every opening sees the subtree as it stands now; the server refuses the
 * same callers `archive_group` refuses.
 */
export function useGroupArchivePreview(groupId: number) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.groups.archivePreview(groupId, memberId),
    queryFn: memberId ? () => fetchGroupArchivePreview(groupId) : skipToken,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}
