import { useMemo } from 'react';
import { useCapability } from '../../../lib/capabilities';
import { useMyGroupRoles } from '../../../queries/my-groups';
import { useGroups, type Group } from '../../../queries/reference';
import {
  resourceGroupName,
  resourceWriteGroups,
} from '../../resources/resource-groups';

/**
 * The Groups the viewer writes Forms in (R69 decision 1): a Resource's rule,
 * to the letter — every active Group for BC and the Moderator, the
 * Organization Group included; otherwise each active Group where they hold
 * a Manager or Responsible position, on it or above it, never the
 * Organization Group. Presentation only: `create_form` decides again.
 */
export function formWriteGroups(
  groups: readonly Group[],
  mine: Parameters<typeof resourceWriteGroups>[1],
  everywhere: boolean,
): Group[] {
  return resourceWriteGroups(groups, mine, everywhere);
}

/** The name a Form's Group goes by: the Organization Group is OSUBB. */
export function formGroupName(
  group: Pick<Group, 'name' | 'is_organization'>,
): string {
  return resourceGroupName(group);
}

/**
 * The Group a copy goes into: the original's when the copier writes there
 * (R69 §B), else the only one they write in, else none until chosen.
 */
export function duplicateGroupId(
  original: { groupId: number },
  groups: readonly Pick<Group, 'id'>[],
): number | null {
  if (groups.some((group) => group.id === original.groupId))
    return original.groupId;
  return groups.length === 1 ? (groups[0]?.id ?? null) : null;
}

/** A Form's Group as its card names it, from the Forms read. */
export function formGroupLabel(form: {
  groupName: string | null;
  organization: boolean;
}): string {
  if (form.organization) return 'OSUBB';
  return form.groupName ?? 'Alt grup';
}

/**
 * Whether a Form may go on an item of `group` (R69 decision 2): an
 * Organization Group Form anywhere, any other on items of its Group and the
 * Groups below it. No Group chosen yet: every Form is offered, and the
 * choice decides. Presentation only: the server refuses with
 * `form_outside_group`.
 */
export function formReaches(
  form: { groupId: number; organization: boolean },
  group: Pick<Group, 'path'> | undefined,
): boolean {
  if (form.organization || group === undefined) return true;
  return group.path.includes(form.groupId);
}

/**
 * Whether the viewer may place a Form they read (R67, R69): BC and the
 * Moderator any; anyone else only at or above its Minimum Level. A Form's
 * writers read it whatever its Level, but placing still asks the Level
 * (`place_announcement_form`, `place_resource_form`, Presence). Presentation
 * only: the server decides again.
 */
export function mayPlaceForm(
  form: { minLevel: number },
  actorLevel: number,
): boolean {
  return actorLevel >= 6 || form.minLevel <= actorLevel;
}

/**
 * The Groups the viewer writes Forms in, in tree order, and whether that is
 * known yet (the capability, the Groups and the viewer's Group Roles have
 * answered; a failed read counts as answered).
 */
export function useFormWriteGroups(): {
  groups: Group[];
  known: boolean;
  byId: ReadonlyMap<number, Group> | undefined;
} {
  const anyGroup = useCapability('managesAnyGroup');
  const bc = useCapability('manageRoles');
  const everywhere = bc.data === true;
  const writesAny = anyGroup.data === true || everywhere;
  const groups = useGroups();
  const mine = useMyGroupRoles();
  const list = useMemo(
    () =>
      writesAny
        ? formWriteGroups(
            [...(groups.data?.values() ?? [])],
            mine.data ?? [],
            everywhere,
          )
        : [],
    [writesAny, groups.data, mine.data, everywhere],
  );
  const answered = (query: { data?: unknown; isError?: boolean }) =>
    query.data !== undefined || query.isError === true;
  const known =
    answered(anyGroup) &&
    answered(bc) &&
    (!writesAny || (answered(groups) && answered(mine)));
  return { groups: list, known, byId: groups.data };
}
