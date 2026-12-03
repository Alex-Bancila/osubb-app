import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { useMyPresenceEntry } from '../../queries/my-presence';
import { presencePath } from './presence-paths';
import { PresenceStatus } from './PresenceStatus';

/**
 * Presence above an Event's Form on the answer page (#1235's page, #1242):
 * "Prezența ta este înregistrată." with the day the Form closes, and once it
 * is sent the points or the reason there are none. A Member who gave no
 * code reads that the Form follows it; the page says why it takes no answer
 * from them in these words, not in the Announcement's.
 */
export function PresenceOnForm({ eventId }: { eventId: number }) {
  const entry = useMyPresenceEntry(eventId);
  const [now] = useState(() => Date.now());
  if (entry.data === undefined) return null;
  if (entry.data === null)
    return (
      <Alert data-slot="form-closed">
        <AlertTitle>Formularul se trimite după codul de prezență</AlertTitle>
        <AlertDescription>
          Îl completează cei care au dat la eveniment codul afișat sub QR.{' '}
          <Link
            to={presencePath(eventId)}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Dă codul de prezență
          </Link>
        </AlertDescription>
      </Alert>
    );
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <PresenceStatus entry={entry.data} now={now} onFormPage />
    </div>
  );
}
