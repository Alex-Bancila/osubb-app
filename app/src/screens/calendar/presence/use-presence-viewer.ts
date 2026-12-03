import { useAuth } from '../../../lib/auth';
import { useCapabilities } from '../../../lib/capabilities';
import { useEventFormOptions } from '../../../queries/event-creation';
import {
  managesEvent,
  readsEventAttendance,
} from '../../../queries/event-edit';
import { awardsInEventGroup } from '../../../queries/event-presence';
import type { EventPresentation } from '../../../queries/events';

/** What the viewer may do with an Event's Presence; presentation only. */
export type PresenceViewer = {
  /** Still reading who they are: show nothing yet. */
  pending: boolean;
  /**
   * Who they are could not be read (no cached answer): say so, with
   * `retry`, rather than wait or refuse.
   */
  failed: boolean;
  /** Asks again for what failed. */
  retry: () => void;
  /**
   * Reads who was present: whoever reads the Event's RSVPs (decision 19,
   * R61) — its managers and every BCE and above.
   */
  reads: boolean;
  /**
   * Runs it: the code, Scoate din prezență, Redeschide, stopping, and the
   * Răspunsuri of its loc (`private.can_manage_event`).
   */
  manages: boolean;
  /** Changes the points (`private.can_award_in_group`). */
  awards: boolean;
};

/**
 * The viewer's part in an Event's Presence, from the reads the Calendar
 * already holds (capabilities and the Event form's Groups). Every command
 * and read decides again on the server.
 */
export function usePresenceViewer(
  event: Pick<EventPresentation, 'groupId' | 'group' | 'createdBy'> | null,
): PresenceViewer {
  const memberId = useAuth().session?.user.id;
  const capabilities = useCapabilities();
  const options = useEventFormOptions();
  const retry = () => {
    if (capabilities.isError) void capabilities.refetch();
    if (options.isError) void options.refetch();
  };
  const none = { reads: false, manages: false, awards: false, retry };
  if (!event) return { pending: true, failed: false, ...none };
  if (capabilities.data === undefined) {
    const failed = capabilities.isError;
    return { pending: !failed, failed, ...none };
  }
  const reads = readsEventAttendance(event, {
    memberId,
    capabilities: capabilities.data,
    options: options.data,
  });
  // Below BCE, whether one manages it waits for the Groups they hold.
  const bc = capabilities.data.createTopLevelGroups;
  const optionsMissing = options.data === undefined && !bc;
  if (optionsMissing && options.isError)
    return { pending: false, failed: true, ...none };
  const pending = optionsMissing && options.isPending;
  const viewer = options.data
    ? { memberId, capabilities: capabilities.data, options: options.data }
    : null;
  const manages = bc || (viewer !== null && managesEvent(event, viewer));
  // BC award anywhere: they need no Groups read to change the points.
  const awards = awardsInEventGroup(event, {
    capabilities: capabilities.data,
    options: options.data ?? { groups: [] },
  });
  return {
    pending,
    failed: false,
    retry,
    reads: reads || manages,
    manages,
    awards,
  };
}
