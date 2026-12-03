import { useId } from 'react';
import { SubHeading } from '../../components/layout';
import type { EventPresentation } from '../../queries/events';
import { useMyPresenceEntry } from '../../queries/my-presence';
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
 *
 * The Event's Presence comes with the Event (`event.presence`, #1256): every
 * Event read embeds it and a change of `event_presence` refreshes every
 * Event read, so stopping Presence hides the code on an open card.
 */
export function EventPresenceMember({ event }: { event: EventPresentation }) {
  const headingId = useId();
  const entry = useMyPresenceEntry(event.id);
  const own = entry.data;
  const now = usePresenceClock((at) => presenceClockNeeded(event, own, at));
  // An Event that records Presence not stopped, published and not cancelled,
  // takes a code only inside its window (decision 17); the server says so
  // again if the page is wrong.
  const showCode =
    own === null &&
    event.presence != null &&
    event.presence.stoppedAt === null &&
    event.approvalStatus === 'approved' &&
    event.cancelledAt === null &&
    presenceCodeOpen(event, now);

  if (!own && !showCode) return null;

  return (
    <section
      data-slot="event-presence-member"
      aria-labelledby={headingId}
      className="mt-4 grid gap-2 border-t border-(--border-soft) pt-3"
    >
      <SubHeading as="h4" variant="label" id={headingId}>
        Prezența ta
      </SubHeading>
      {own ? (
        <PresenceStatus entry={own} now={now} />
      ) : (
        <PresenceCodeForm eventId={event.id} />
      )}
    </section>
  );
}
