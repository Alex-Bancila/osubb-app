import { useId } from 'react';
import type { EventPresentation } from '../../queries/events';
import {
  useEventPresence,
  useMyPresenceEntry,
} from '../../queries/my-presence';
import { PresenceCodeForm } from './PresenceCodeForm';
import { presenceClockNeeded, presenceCodeOpen } from './presence-model';
import { PresenceStatus } from './PresenceStatus';
import { usePresenceClock } from './use-presence-clock';

/**
 * Presence on the Event's card, for the Member (R67 §D page 8, #1242):
 * while its code may be given, the six digits to type; once given, their
 * own Presence — the Form owed until the day it closes, then closed, or
 * sent with the points or the reason there are none. Nothing on an Event
 * that records no Presence, or outside its window for someone who never
 * gave the code.
 */
export function EventPresenceMember({ event }: { event: EventPresentation }) {
  const headingId = useId();
  const entry = useMyPresenceEntry(event.id);
  const own = entry.data;
  const now = usePresenceClock((at) => presenceClockNeeded(event, own, at));
  // An Event that is published and not cancelled takes a code only inside
  // its window (decision 17); the server says so again if the page is wrong.
  const takesCode =
    own === null &&
    event.approvalStatus === 'approved' &&
    event.cancelledAt === null &&
    presenceCodeOpen(event, now);
  const presence = useEventPresence(event.id, takesCode);
  const showCode =
    takesCode && presence.data != null && presence.data.stoppedAt === null;

  if (!own && !showCode) return null;

  return (
    <section
      data-slot="event-presence-member"
      aria-labelledby={headingId}
      className="mt-4 grid gap-2 border-t border-(--border-soft) pt-3"
    >
      <h4 id={headingId} className="m-0 text-sm font-extrabold">
        Prezența ta
      </h4>
      {own ? (
        <PresenceStatus entry={own} now={now} />
      ) : (
        <PresenceCodeForm eventId={event.id} />
      )}
    </section>
  );
}
