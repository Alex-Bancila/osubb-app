import { Link } from 'react-router';
import { CheckCircle2, CircleSlash } from 'lucide-react';
import { cn } from 'cn';
import { buttonVariants } from '../../components/ui/button';
import { formatPointCount } from '../../lib/format';
import {
  NO_POINTS_REASON_TEXT,
  PRESENCE_RECORDED,
} from '../../lib/presence-reasons';
import {
  usePresencePoints,
  type MyPresenceEntry,
} from '../../queries/my-presence';
import { formAnswerPath } from '../forms/form-paths';
import { formClosingDay, presenceState } from './presence-model';

/** What the Form gave: the points, or the sentence for the reason (#1240). */
function PresenceResult({ entry }: { entry: MyPresenceEntry }) {
  const points = usePresencePoints(entry.taskId);
  if (entry.taskId !== null) {
    if (points.data !== undefined)
      return (
        <p data-slot="presence-points" className="m-0 font-semibold">
          Ai primit {formatPointCount(points.data)} pentru prezență.
        </p>
      );
    return (
      <p className="m-0 text-muted-foreground">
        {points.isError ? 'Punctele nu s-au încărcat.' : 'Se încarcă punctele…'}
      </p>
    );
  }
  return (
    <p data-slot="presence-no-points" className="m-0">
      {entry.noPointsReason
        ? NO_POINTS_REASON_TEXT[entry.noPointsReason]
        : 'Nu ai primit puncte pentru prezență.'}
    </p>
  );
}

/**
 * The Member's own Presence at one Event (R67 §D page 8, #1242): present,
 * then the Form owed with the day it closes, closed unsent, or sent with the
 * points or the reason there are none; or taken off the list. On the Event
 * it links to the Form; on the Form's page (`onFormPage`) the Form is below.
 */
export function PresenceStatus({
  entry,
  now,
  onFormPage = false,
}: {
  entry: MyPresenceEntry;
  now: number;
  onFormPage?: boolean;
}) {
  const state = presenceState(entry, now);
  const form =
    entry.formInstanceId !== null
      ? formAnswerPath(entry.formInstanceId, {
          kind: 'event',
          id: entry.eventId,
        })
      : null;
  // The Response stays the Member's to reread, taken off the list or not.
  const reread = !onFormPage && entry.formSentAt && form && (
    <Link
      to={form}
      className="self-start font-medium text-foreground underline underline-offset-4"
    >
      Recitește răspunsul
    </Link>
  );

  if (state === 'removed')
    return (
      <div
        data-slot="presence-status"
        data-state={state}
        className="grid gap-1"
      >
        <p className="m-0 flex items-start gap-2 font-semibold">
          <CircleSlash
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          />
          Ai fost scos din lista celor prezenți la acest eveniment.
        </p>
        <p className="m-0 text-sm text-muted-foreground">
          Nu primești puncte pentru prezența la el.
        </p>
        {reread}
      </div>
    );

  return (
    <div
      data-slot="presence-status"
      data-state={state}
      className="grid gap-1.5 text-sm"
    >
      <p className="m-0 flex items-start gap-2 font-semibold text-(--success)">
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {PRESENCE_RECORDED}
      </p>
      {state === 'done' && (
        <>
          <PresenceResult entry={entry} />
          {reread}
        </>
      )}
      {state === 'owed' && entry.formOpenUntil && (
        <>
          <p className="m-0">
            {onFormPage ? 'Trimite formularul' : 'Completează formularul'} până
            la sfârșitul zilei de{' '}
            <time dateTime={entry.formOpenUntil}>
              {formClosingDay(entry.formOpenUntil)}
            </time>
            .
          </p>
          {!onFormPage && form && (
            <Link
              to={form}
              className={cn(
                buttonVariants({ size: 'sm' }),
                'self-start no-underline',
              )}
            >
              Completează formularul
            </Link>
          )}
        </>
      )}
      {state === 'closed' && (
        <p className="m-0 text-muted-foreground">
          {entry.formOpenUntil ? (
            <>
              Formularul s-a închis la sfârșitul zilei de{' '}
              <time dateTime={entry.formOpenUntil}>
                {formClosingDay(entry.formOpenUntil)}
              </time>
              , fără răspunsul tău.
            </>
          ) : (
            'Formularul s-a închis fără răspunsul tău.'
          )}
        </p>
      )}
    </div>
  );
}
