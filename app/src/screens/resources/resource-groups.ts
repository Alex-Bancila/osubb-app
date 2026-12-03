import { normalizeSearch } from '../../lib/member-search';
import { inTreeOrder } from '../../lib/work-filter';
import type { MyGroup } from '../../queries/my-groups';
import type { Group } from '../../queries/reference';
import type { Resource } from '../../queries/resources';

/**
 * The Groups the viewer adds Resources in (decision 12): every active Group
 * for BC and the Moderator (`everywhere`); otherwise each active Group where
 * they hold a Manager or Responsible position, on it or on a Group above it
 * (`my_groups` lists both). Never the Organization Group below BC: it has
 * no such position, so only BC and the Moderator write there (decision 13).
 * Presentation only — `create_resource` decides again.
 */
export function resourceWriteGroups(
  groups: readonly Group[],
  mine: readonly MyGroup[],
  everywhere: boolean,
): Group[] {
  const managed = new Set(
    mine
      .filter(
        (group) =>
          group.group_role === 'manager' || group.group_role === 'responsible',
      )
      .map((group) => group.id),
  );
  return inTreeOrder(
    groups.filter(
      (group) =>
        group.status === 'active' &&
        (everywhere || (managed.has(group.id) && !group.is_organization)),
    ),
    groups,
  );
}

/** The name a Group goes by on Resurse: the Organization Group is OSUBB. */
export function resourceGroupName(
  group: Pick<Group, 'name' | 'is_organization'>,
): string {
  return group.is_organization ? 'OSUBB' : group.name;
}

export type ResourceSection = {
  groupId: number;
  group: Group | undefined;
  resources: Resource[];
};

/**
 * The Resources under their Group headings: OSUBB first, then the tree by
 * name (one order for every viewer); inside a Group the server's order,
 * newest first. A Group the viewer cannot name (not in their Groups read)
 * comes last, under its id.
 */
export function resourceSections(
  resources: readonly Resource[],
  groups: ReadonlyMap<number, Group> | undefined,
): ResourceSection[] {
  const byGroup = new Map<number, Resource[]>();
  for (const resource of resources) {
    const list = byGroup.get(resource.groupId) ?? [];
    list.push(resource);
    byGroup.set(resource.groupId, list);
  }
  const all = [...(groups?.values() ?? [])];
  const known = inTreeOrder(
    all.filter((group) => byGroup.has(group.id)),
    all,
  );
  const unknown = [...byGroup.keys()]
    .filter((id) => !groups?.has(id))
    .sort((a, b) => a - b);
  return [
    ...known.map((group) => ({
      groupId: group.id,
      group,
      resources: byGroup.get(group.id) ?? [],
    })),
    ...unknown.map((groupId) => ({
      groupId,
      group: undefined,
      resources: byGroup.get(groupId) ?? [],
    })),
  ];
}

/**
 * Whether a Resource answers the search: its title, its description, its
 * Form's title or its address, blind to case and diacritics ("stat" finds
 * "Statutul"); an empty search matches every one.
 */
export function matchesResourceSearch(
  resource: Resource,
  needle: string,
): boolean {
  if (!needle) return true;
  return normalizeSearch(
    [resource.title, resource.description, resource.form?.title, resource.url]
      .filter(Boolean)
      .join(' '),
  ).includes(needle);
}

/** The address's host, shown under a Resource without a description. */
export function addressHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}
