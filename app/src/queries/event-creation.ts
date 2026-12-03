import {
  type QueryClient,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { fetchCapabilities, type Capabilities } from '../lib/capabilities';
import { useAuth } from '../lib/auth';
import { inTreeOrder } from '../lib/work-filter';
import type { Database } from '../lib/database.types';
import { supabase } from '../lib/supabase';
import { readAllRows } from './read-all';
import type {
  EventDraft,
  EventFormCampaign,
  EventFormGroup,
  EventFormOptions,
} from '../screens/calendar/event-form-model';
import { announcementOrigins } from '../screens/announcements/announcement-origins';
import { fetchCampaigns } from './campaigns';
import { keys } from './keys';
import { fetchMyGroups, type MyGroup } from './my-groups';

type GroupRow = Pick<
  Database['public']['Tables']['groups']['Row'],
  'id' | 'name' | 'path' | 'min_level' | 'status' | 'is_organization'
>;

function toFormGroup(group: GroupRow): EventFormGroup {
  return {
    id: group.id,
    name: group.name,
    path: group.path,
    minLevel: group.min_level,
    isOrganization: group.is_organization,
  };
}

/**
 * Compute kind UI options from live server reads. This is not authorization:
 * create_event performs the same decision again inside one transaction.
 */
export function buildEventFormOptions(
  capabilities: Capabilities,
  mine: readonly MyGroup[],
  readable: readonly GroupRow[],
  campaigns: readonly EventFormCampaign[] = [],
): EventFormOptions {
  // One order for every viewer: OSUBB first, then the tree by name (F-15).
  const active = inTreeOrder(
    readable.filter((group) => group.status === 'active'),
    readable,
  );
  const managedIds = new Set(
    mine
      .filter(
        (group) =>
          group.status === 'active' &&
          (group.group_role === 'manager' ||
            group.group_role === 'responsible'),
      )
      .map((group) => group.id),
  );

  const groups = active.filter(
    (group) =>
      capabilities.createTopLevelGroups ||
      managedIds.has(group.id) ||
      (group.is_organization && capabilities.managesAnyGroup),
  );

  return {
    groups: groups.map(toFormGroup),
    groupNames: active.map((group) => ({ id: group.id, name: group.name })),
    campaigns: [...campaigns],
    // #909: the compose sheet's own Origin rule, so the Event form offers
    // "Creează și un anunț" exactly where "Anunț nou" would let them publish.
    announceGroupIds: announcementOrigins(
      readable,
      mine,
      capabilities.createTopLevelGroups === true,
    ).map((group) => group.id),
  };
}

export async function fetchEventFormOptions(): Promise<EventFormOptions> {
  const [capabilities, mine, groups, campaigns] = await Promise.all([
    fetchCapabilities(),
    fetchMyGroups(),
    readAllRows((from, to) =>
      supabase
        .from('groups')
        .select('id,name,path,min_level,status,is_organization')
        .order('id')
        .range(from, to),
    ),
    // Only an active Campaign may be attached (#691); the Group rule is
    // eventCampaignsFor's, applied once a Group is chosen.
    fetchCampaigns().then((rows) =>
      rows
        .filter((campaign) => campaign.is_active)
        .map(({ id, name, group_id }) => ({ id, name, group_id })),
    ),
  ]);
  return buildEventFormOptions(
    capabilities,
    mine,
    groups as GroupRow[],
    campaigns,
  );
}

export function useEventFormOptions() {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.events.formOptions(memberId),
    queryFn: memberId ? fetchEventFormOptions : skipToken,
  });
}

export async function createEvent(draft: EventDraft) {
  const args = {
    p_title: draft.title,
    p_type: draft.type,
    p_group_id: draft.groupId,
    p_starts_at: draft.startsAt,
    p_ends_at: draft.endsAt,
    p_location: draft.location,
    p_capacity: draft.capacity,
    p_description: draft.description,
    p_min_level: draft.minLevel,
    p_campaign_id: draft.campaignId,
    p_announce: draft.announce,
    p_all_day: draft.allDay,
    // R67 (#1239): Presence in the same transaction; a refusal there leaves
    // no Event behind.
    ...(draft.presence
      ? {
          p_presence_form_id: draft.presence.formId,
          p_presence_difficulty: draft.presence.difficulty,
          p_presence_rating: draft.presence.rating,
        }
      : {}),
  };
  // PostgreSQL accepts NULL for optional values while generated optional RPC
  // properties omit nullability. Keep that generated-type mismatch local.
  const { data, error } = await supabase.rpc(
    'create_event',
    args as unknown as Database['public']['Functions']['create_event']['Args'],
  );
  if (error) throw error;
  return data;
}

export function createEventMutationOptions(client: QueryClient) {
  return {
    mutationFn: createEvent,
    onSuccess: (_created: unknown, draft: EventDraft) =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.events.all }),
        // #909: the Announcement published with it belongs in Anunțuri now.
        draft.announce
          ? client.invalidateQueries({ queryKey: keys.announcements.all })
          : undefined,
      ]),
  };
}

export function useCreateEvent() {
  const client = useQueryClient();
  return useMutation(createEventMutationOptions(client));
}
