import { Link } from 'react-router';
import { ErrorState } from '../../components/states';
import { panelBoxClass } from '../../components/layout';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { useMyPresenceEntry } from '../../queries/my-presence';
import { presenceClockNeeded } from './presence-model';
import { presencePath } from './presence-paths';
import { PresenceStatus } from './PresenceStatus';
import { usePresenceClock } from './use-presence-clock';

/**
 * Presence above an Event's Form on the answer page (#1235's page, #1242):
 * "Prezența ta este înregistrată." with the day the Form closes, and once it
 * is sent the points or the reason there are none. A Member who gave no
 * code reads that the Form follows it; the page says why it takes no answer
 * from them in these words, not in the Announcement's.
 */
export function PresenceOnForm({ eventId }: { eventId: number }) {
  const entry = useMyPresenceEntry(eventId);
  // The Form owed turns closed at midnight on a page left open.
  const now = usePresenceClock((at) =>
    presenceClockNeeded(null, entry.data, at),
  );
  if (entry.isError && entry.data === undefined)
    return (
      <ErrorState
        error={entry.error}
        text="Nu am putut încărca prezența ta la eveniment."
        onRetry={() => void entry.refetch()}
        retrying={entry.isFetching}
      />
    );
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
    <div className={panelBoxClass}>
      <PresenceStatus entry={entry.data} now={now} onFormPage />
    </div>
  );
}
