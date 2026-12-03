import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { BackLink, Page, PageHeader, Panel } from '../../components/layout';
import { ErrorState, Loading } from '../../components/states';
import { PRESENCE_CODE_PARAM } from '../../lib/auth-destination';
import { formatBucharestShort } from '../../lib/calendar-time';
import { useEvent } from '../../queries/events';
import {
  useGivePresenceCode,
  useMyPresenceEntry,
} from '../../queries/my-presence';
import { ITEM_PAGE, routeId } from '../forms/form-paths';
import { PresenceCodeForm } from './PresenceCodeForm';
import { presenceClockNeeded } from './presence-model';
import { presenceFormPath } from './presence-paths';
import { PresenceStatus } from './PresenceStatus';
import { usePresenceClock } from './use-presence-clock';
import {
  PRESENCE_CODE_SHAPE,
  PRESENCE_CODE_SHAPE_MESSAGE,
  presenceFailure,
} from './presence-text';

/**
 * Gives the number the QR's address carries, once: the address loses it at
 * once, so a reload or a step back never gives it again (a stale number
 * would count as a wrong one). Signed out, the address never got here with
 * it: sign-in drops it (`safeAuthDestination`).
 */
function useCodeFromAddress(eventId: number | null) {
  const [params, setParams] = useSearchParams();
  const code = params.get(PRESENCE_CODE_PARAM);
  const give = useGivePresenceCode();
  const navigate = useNavigate();
  // A number that is not six digits is never sent: the form says so.
  const [failure, setFailure] = useState<string | null>(() =>
    code !== null && !PRESENCE_CODE_SHAPE.test(code)
      ? PRESENCE_CODE_SHAPE_MESSAGE
      : null,
  );
  const tried = useRef(false);
  const { mutate } = give;

  useEffect(() => {
    if (tried.current || eventId === null || code === null) return;
    tried.current = true;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(PRESENCE_CODE_PARAM);
        return next;
      },
      { replace: true },
    );
    if (!PRESENCE_CODE_SHAPE.test(code)) return;
    mutate(
      { eventId, code },
      {
        onSuccess: (given) =>
          void navigate(presenceFormPath(given.formInstanceId, eventId), {
            replace: true,
          }),
        onError: (error) => setFailure(presenceFailure(error).message),
      },
    );
  }, [code, eventId, mutate, navigate, setParams]);

  return {
    // The address still holds the number until the effect has taken it.
    giving: give.isPending || (eventId !== null && code !== null),
    failure,
  };
}

/**
 * `/prezenta/<event>?cod=<number>` (R67 §C, §D page 8, #1242): the address
 * the Presence Code's QR carries, opened by the phone's camera. Signed in,
 * it gives the number at once and goes on to the Event's Form. Without a
 * number — back from sign-in, when it is stale — or after a refusal, it asks
 * for the six digits on screen. A Member already present reads where they
 * stand.
 */
export default function PresenceScreen() {
  const { eventId: rawId } = useParams();
  const eventId = routeId(rawId);
  const { giving, failure } = useCodeFromAddress(eventId);
  const event = useEvent(eventId);
  const entry = useMyPresenceEntry(eventId);
  // The Form owed turns closed at midnight on a page left open.
  const now = usePresenceClock((at) =>
    presenceClockNeeded(null, entry.data, at),
  );
  const back = (
    <BackLink
      to={eventId === null ? '/calendar' : ITEM_PAGE.event.to(eventId)}
      label="Calendar"
    />
  );

  if (eventId === null || event.data === null)
    return (
      <Page width="reading">
        {back}
        <PageHeader eyebrow="Calendar" title="Prezență" />
        <p role="alert" className="m-0">
          Evenimentul nu există sau nu îl poți vedea, așa că nu îi poți da
          codul.
        </p>
      </Page>
    );

  if (giving)
    return (
      <Page width="reading" aria-label="Prezență">
        <Loading variant="page" label="Se înregistrează prezența…" />
      </Page>
    );

  if (event.isError && event.data === undefined)
    return (
      <Page width="reading">
        {back}
        <PageHeader eyebrow="Calendar" title="Prezență" />
        <ErrorState
          error={event.error}
          text="Nu am putut încărca evenimentul."
          onRetry={() => void event.refetch()}
          retrying={event.isFetching}
        />
      </Page>
    );

  if (entry.isError && entry.data === undefined)
    return (
      <Page width="reading">
        {back}
        <PageHeader eyebrow="Calendar" title="Prezență" />
        <ErrorState
          error={entry.error}
          text="Nu am putut încărca prezența ta la eveniment."
          onRetry={() => void entry.refetch()}
          retrying={entry.isFetching}
        />
      </Page>
    );

  if (event.data === undefined || entry.data === undefined)
    return (
      <Page width="reading" aria-label="Prezență">
        <Loading variant="page" label="Se încarcă evenimentul…" />
      </Page>
    );

  const own = entry.data;
  return (
    <Page width="reading" data-presence-state={own ? 'present' : 'code'}>
      {back}
      <PageHeader
        eyebrow="Calendar"
        title={event.data.title}
        description={
          <time dateTime={event.data.startsAt}>
            {formatBucharestShort(event.data.startsAt)}
          </time>
        }
      />
      <Panel title="Prezență">
        {own ? (
          <PresenceStatus entry={own} now={now} />
        ) : (
          <PresenceCodeForm
            // A new refusal of the address's number starts the form afresh.
            key={failure ?? 'code'}
            eventId={eventId}
            initialMessage={failure}
            autoFocus
            replace
          />
        )}
      </Panel>
    </Page>
  );
}
