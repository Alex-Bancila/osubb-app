import { ClipboardCheck, MessageSquareText } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { backLinkState } from '../../../components/layout/back-link-state';
import { buttonVariants } from '../../../components/ui/button';
import { cn } from '../../../lib/utils';
import type { EventPresentation } from '../../../queries/events';
import { responsesPath } from '../../forms/form-paths';
import { presenceListPath } from './presence-paths';
import { usePresenceViewer } from './use-presence-viewer';

/**
 * **Prezență** and **Răspunsuri** on an Event that records Presence (R67
 * §D page 7, Direction 4's links): pages of their own, never tabs on the
 * card. Prezență for whoever reads who came — the Event's managers and every
 * BCE and above; Răspunsuri, the loc's answers, for its managers (BC and the
 * Moderator among them).
 */
export function EventPresenceLinks({ event }: { event: EventPresentation }) {
  // Most Events record none: their cards ask nothing.
  const presence = event.presence ?? null;
  return presence === null ? null : (
    <PresenceLinks event={event} formInstanceId={presence.formInstanceId} />
  );
}

function PresenceLinks({
  event,
  formInstanceId,
}: {
  event: EventPresentation;
  formInstanceId: number;
}) {
  const location = useLocation();
  const viewer = usePresenceViewer(event);
  if (!viewer.reads) return null;
  const state = backLinkState(location, 'Calendar');
  const link = cn(
    buttonVariants({ variant: 'outline', size: 'sm' }),
    'min-h-11',
  );
  return (
    <nav className="event-presence-links" aria-label="Prezența evenimentului">
      <Link to={presenceListPath(event.id)} state={state} className={link}>
        <ClipboardCheck aria-hidden="true" />
        Prezență
      </Link>
      {viewer.manages && (
        <Link to={responsesPath(formInstanceId)} state={state} className={link}>
          <MessageSquareText aria-hidden="true" />
          Răspunsuri
        </Link>
      )}
    </nav>
  );
}
