import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { Capabilities } from '../lib/capabilities';
import { isoToBucharestWallTime } from '../lib/calendar-time';
import type { Database } from '../lib/database.types';
import { supabase } from '../lib/supabase';
import {
  ALL_DAY_UNTICK_END,
  ALL_DAY_UNTICK_START,
  type EventDraft,
  type EventFormCampaign,
  type EventFormOptions,
  type EventFormValues,
} from '../screens/calendar/event-form-model';
import type { EventPresentation } from './events';
import { keys } from './keys';
import type { Group } from './reference';

type ManagedEvent = Pick<
  EventPresentation,
  'groupId' | 'group' | 'createdBy' | 'cancelledAt'
>;

/**
 * Whether to offer **Editează** and **Anulează evenimentul** on this card —
 * the gate `update_event` and `cancel_event` apply, in the same order
 * (ADR-0008 amended by ADR-0009):
 *
 * - a cancelled Event is terminal (`event_cancelled`), so nobody is offered it;
 * - an Organization Group Event: its creator, or BCE, BC and the Moderator
 *   (level ≥ 5, `seeLeadership`; R68 point 11) — holding a Group Role below
 *   BCE, which is enough to *create* one, is not enough to edit someone
 *   else's;
 * - any other Group: BC/Moderator, or a Group Manager/Responsible of the
 *   Group or of a Group above it while it is active — exactly the Groups
 *   `buildEventFormOptions` offers for a new Event, so the two stay one rule.
 *
 * Presentation only: the command decides again inside its transaction.
 */
export function canManageEvent(
  event: ManagedEvent,
  viewer: EventManagerViewer,
): boolean {
  return event.cancelledAt === null && managesEvent(event, viewer);
}

export type EventManagerViewer = {
  memberId: string | undefined;
  capabilities: Pick<Capabilities, 'createTopLevelGroups'> &
    Partial<Pick<Capabilities, 'seeLeadership'>>;
  options: Pick<EventFormOptions, 'groups'>;
};

/**
 * Whether the viewer is one of this Event's managers — who, never what state
 * the Event is in. The server's `private.can_manage_event` (#934), which
 * `update_event`, `cancel_event` and the RSVP read all ask. A cancelled Event
 * keeps its managers, who still read its RSVP history (**Cine participă**).
 */
export function managesEvent(
  event: Omit<ManagedEvent, 'cancelledAt'>,
  viewer: EventManagerViewer,
): boolean {
  if (!viewer.memberId || !event.group) return false;
  if (viewer.capabilities.createTopLevelGroups) return true;
  if (event.group.is_organization)
    return (
      viewer.capabilities.seeLeadership === true ||
      (event.createdBy !== null && event.createdBy === viewer.memberId)
    );
  return viewer.options.groups.some((group) => group.id === event.groupId);
}

/**
 * Whether to offer **Șterge definitiv**: `delete_event`'s gate, the managers
 * less a BCE member on another author's Organization Group Event, which only
 * BC and the Moderator delete for good (R68 point 11, `event_delete_forbidden`).
 */
export function mayDeleteEvent(
  event: Omit<ManagedEvent, 'cancelledAt'>,
  viewer: EventManagerViewer,
): boolean {
  if (!managesEvent(event, viewer)) return false;
  if (viewer.capabilities.createTopLevelGroups || !event.group?.is_organization)
    return true;
  return event.createdBy !== null && event.createdBy === viewer.memberId;
}

export type EventAttendanceViewer = {
  memberId: string | undefined;
  capabilities: Pick<Capabilities, 'createTopLevelGroups' | 'seeLeadership'>;
  /** Not needed for a BCE and above, so a card need not wait for it. */
  options: Pick<EventFormOptions, 'groups'> | undefined;
};

/**
 * Whether the viewer reads every answer on this Event (**Cine participă**):
 * its managers (#934), and every BCE, BC member and the Moderator on every
 * Event they can read (R61, `seeLeadership` — the live rank BCE+). The
 * server's `event_attendance_read`. Reading grants nothing else: Editează and
 * Anulează stay with `managesEvent`.
 */
export function readsEventAttendance(
  event: Omit<ManagedEvent, 'cancelledAt'>,
  viewer: EventAttendanceViewer,
): boolean {
  if (!viewer.memberId) return false;
  if (viewer.capabilities.seeLeadership) return true;
  return (
    viewer.options !== undefined &&
    managesEvent(event, { ...viewer, options: viewer.options })
  );
}

/**
 * The edit form, prefilled from the Event as its card shows it. An all-day
 * Event (#1098, R63) shows its first and last day — the one before its
 * exclusive end — carrying the times an untick would give it. An Event that
 * already spans days was decided by its author: the box never ticks itself.
 * Its Presence (R67, #1241) needs the Form on its loc, which the Calendar
 * read does not carry: `presenceFormId`, read by the sheet first.
 */
export function eventFormValuesFor(
  event: EventPresentation,
  presenceFormId: number | null = null,
): EventFormValues {
  const presence = event.presence ?? null;
  const difficulty = presence?.difficulty ?? null;
  const rating = presence?.rating ?? null;
  const points = difficulty !== null && rating !== null;
  return {
    title: event.title,
    type: event.type,
    groupId: event.groupId,
    ...(event.allDay
      ? {
          startsAt: `${event.dayKey}T${ALL_DAY_UNTICK_START}`,
          endsAt: `${event.lastDayKey}T${ALL_DAY_UNTICK_END}`,
        }
      : {
          startsAt: isoToBucharestWallTime(event.startsAt),
          endsAt: event.endsAt ? isoToBucharestWallTime(event.endsAt) : '',
        }),
    location: event.location ?? '',
    capacity: event.capacity === null ? '' : String(event.capacity),
    description: event.description ?? '',
    minLevel: event.minLevel,
    campaignId: event.campaignId,
    allDay: event.allDay,
    allDayTouched: event.multiDay,
    announce: false,
    presence: presence !== null,
    presenceFormId: presence === null ? null : presenceFormId,
    presencePoints: points,
    presenceDifficulty: points ? String(difficulty) : '',
    presenceRating: points ? String(rating) : '',
  };
}

/**
 * The form's choices for editing this Event: the new-Event choices, plus what
 * the Event already carries and the server keeps — its own Group (an
 * Organization Event's creator may hold no Group Role any more) and its
 * Campaign when that Campaign has since gone inactive (a Campaign attached
 * before it was deactivated is preserved, #691).
 */
export function editEventFormOptions(
  options: EventFormOptions,
  event: EventPresentation,
  groups: ReadonlyMap<number, Group> | undefined,
  allCampaigns: readonly EventFormCampaign[] = [],
  /**
   * R68 (#1268): a BCE member editing another author's Organization Event
   * keeps it there (`update_event` answers `event_move_forbidden`), so its
   * Group is the only one offered.
   */
  keepGroup = false,
): EventFormOptions {
  let formGroups = keepGroup
    ? options.groups.filter((group) => group.id === event.groupId)
    : options.groups;
  const own = event.groupId === null ? undefined : groups?.get(event.groupId);
  if (own && !formGroups.some((group) => group.id === own.id))
    formGroups = [
      {
        id: own.id,
        name: own.name,
        path: own.path,
        minLevel: own.min_level,
        isOrganization: own.is_organization,
      },
      ...formGroups,
    ];

  let campaigns = options.campaigns;
  if (
    event.campaignId !== null &&
    !campaigns.some((campaign) => campaign.id === event.campaignId)
  ) {
    const kept = allCampaigns.find(
      (campaign) => campaign.id === event.campaignId,
    );
    if (kept)
      campaigns = [
        ...campaigns,
        { id: kept.id, name: kept.name, group_id: kept.group_id },
      ];
  }

  return { ...options, groups: formGroups, campaigns };
}

/**
 * The form shows minutes; a stored time may carry seconds. A time the member
 * did not touch is sent back exactly as stored, so a title edit is never read
 * as a new schedule (which would notify the Group). Ticking or unticking
 * **Toată ziua** is a new schedule, whatever the dates say (#1098).
 */
export function keepUntouchedTimes(
  draft: EventDraft,
  values: EventFormValues,
  initial: EventFormValues,
  event: Pick<EventPresentation, 'startsAt' | 'endsAt'>,
): EventDraft {
  if (values.allDay !== initial.allDay) return draft;
  return {
    ...draft,
    startsAt:
      values.startsAt === initial.startsAt ? event.startsAt : draft.startsAt,
    endsAt:
      values.endsAt === initial.endsAt && event.endsAt !== null
        ? event.endsAt
        : draft.endsAt,
  };
}

export async function updateEvent({
  eventId,
  draft,
}: {
  eventId: number;
  draft: EventDraft;
}) {
  // A full-state replace: every argument is written, so a null clears it.
  const args = {
    p_event_id: eventId,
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
    p_all_day: draft.allDay,
  };
  // As in createEvent: PostgreSQL takes NULL for the optional values, which
  // the generated optional RPC properties do not spell.
  const { data, error } = await supabase.rpc(
    'update_event',
    args as unknown as Database['public']['Functions']['update_event']['Args'],
  );
  if (error) throw error;
  return data;
}

export async function cancelEvent({
  eventId,
  reason,
}: {
  eventId: number;
  reason: string;
}) {
  const { data, error } = await supabase.rpc('cancel_event', {
    p_event_id: eventId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

/**
 * Every Event read hangs under `['events']`: the Calendar's windows, the
 * `?event=` landing and Acasă's Următorul eveniment all refetch.
 */
export function useUpdateEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateEvent,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.events.all }),
  });
}

export function useCancelEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: cancelEvent,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.events.all }),
  });
}
