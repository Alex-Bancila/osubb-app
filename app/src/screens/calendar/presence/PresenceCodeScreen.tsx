import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { Button } from '../../../components/ui/button';
import { useAuth } from '../../../lib/auth';
import {
  formatBucharestShort,
  formatBucharestTime,
} from '../../../lib/calendar-time';
import { describeFailure } from '../../../lib/command-reasons';
import { useWakeLock } from '../../../lib/use-wake-lock';
import {
  presenceCodeWindow,
  presentCount,
  refusalOf,
  usePresenceCode,
  usePresenceEntries,
} from '../../../queries/event-presence';
import { useEvent } from '../../../queries/events';
import { useLiveChanges } from '../../../queries/live-changes';
import { routeId } from '../../forms/form-paths';
import { presenceListPath, presenceQrUrl } from './presence-paths';
import { presentLabel, spacedCode } from './presence-text';
import { usePresenceViewer } from './use-presence-viewer';

const PresenceQr = lazy(() => import('./PresenceQr'));

/** The count's fallback read, should the live channel drop. */
const COUNT_FALLBACK_MS = 30_000;

/** The time now, ticking each second while `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    // At once when a code first shows, then each second.
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

/**
 * The Presence Code screen (R67 §C, Direction 5): made for a projector and
 * read from the back of a room — the QR, the six digits under it, the
 * seconds until they change, and a live count of those present. The number
 * is asked again at each `expires_at`; outside the code's window it says
 * when the code opens or that it has closed. The screen stays awake while
 * a code shows. A page of its own, outside the app's frame: nothing on it
 * but what the room needs.
 */
export default function PresenceCodeScreen() {
  const { eventId: rawId } = useParams();
  const eventId = routeId(rawId);
  const { session } = useAuth();
  // Outside the shell, so the live count needs its own channel.
  useLiveChanges(session?.user.id);
  const event = useEvent(eventId);
  const data = event.data ?? null;
  const viewer = usePresenceViewer(data);
  const presence = data?.presence ?? null;
  const codeWindow = data ? presenceCodeWindow(data) : null;
  const runs = presence !== null && viewer.manages;
  const code = usePresenceCode(eventId, {
    enabled: runs,
    opensAt: codeWindow?.opensAt ?? null,
  });
  const entries = usePresenceEntries(eventId, {
    enabled: runs,
    refetchInterval: COUNT_FALLBACK_MS,
  });
  // A refused read keeps the last number in `data`: only a success shows it.
  const shown = code.status === 'success' ? code.data : undefined;
  useWakeLock(shown !== undefined);
  const now = useNow(shown !== undefined);

  let body;
  if (eventId === null || (event.data !== undefined && data === null))
    body = <Message>Evenimentul nu există sau nu îl poți vedea.</Message>;
  else if (event.isError && event.data === undefined)
    body = <Message>Nu am putut încărca evenimentul.</Message>;
  else if (data === null || viewer.pending)
    body = <Message status>Se încarcă…</Message>;
  else if (presence === null)
    body = <Message>Evenimentul nu are prezență cu cod.</Message>;
  else if (!viewer.manages)
    body = <Message>Codul îl arată cei care gestionează evenimentul.</Message>;
  else if (shown)
    body = (
      <CodeOnShow
        eventId={data.id}
        code={shown.code}
        secondsLeft={Math.max(
          0,
          Math.ceil((Date.parse(shown.expiresAt) - now) / 1000),
        )}
      />
    );
  else if (code.isError)
    body = (
      <Refused
        error={code.error}
        refusedAt={code.errorUpdatedAt}
        opensAt={codeWindow?.opensAt ?? null}
        closesAt={codeWindow?.closesAt ?? null}
        onRetry={() => void code.refetch()}
      />
    );
  else body = <Message status>Se încarcă codul…</Message>;

  const count = entries.data ? presentCount(entries.data) : null;
  return (
    <main
      data-slot="presence-code-screen"
      aria-labelledby="presence-code-title"
      className="flex min-h-dvh flex-col gap-6 bg-background px-4 py-4 text-foreground md:px-8 md:py-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={eventId === null ? '/calendar' : presenceListPath(eventId)}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Lista celor prezenți
        </Link>
        <div className="min-w-0 md:text-end">
          <h1
            id="presence-code-title"
            className="m-0 text-lg font-extrabold wrap-anywhere md:text-2xl"
          >
            {data?.title ?? 'Codul de prezență'}
          </h1>
          {data && (
            <p className="m-0 text-sm text-muted-foreground">
              {formatBucharestShort(data.startsAt)}
            </p>
          )}
        </div>
      </header>

      <div className="grid flex-1 place-items-center">{body}</div>

      <footer className="flex flex-wrap items-end justify-between gap-3">
        <p
          role="status"
          aria-live="polite"
          data-slot="presence-count"
          className="m-0 text-3xl font-extrabold tabular-nums md:text-5xl"
        >
          {count === null ? '' : presentLabel(count)}
        </p>
        {codeWindow && presence && presence.stoppedAt === null && (
          <p className="m-0 text-sm text-muted-foreground">
            Se poate arăta până la {formatBucharestTime(codeWindow.closesAt)}
          </p>
        )}
      </footer>
    </main>
  );
}

function Message({
  children,
  status = false,
}: {
  children: string;
  status?: boolean;
}) {
  return (
    <p
      role={status ? 'status' : 'alert'}
      className="m-0 max-w-xl text-center text-xl font-semibold md:text-3xl"
    >
      {children}
    </p>
  );
}

function CodeOnShow({
  eventId,
  code,
  secondsLeft,
}: {
  eventId: number;
  code: string;
  secondsLeft: number;
}) {
  return (
    <div className="grid justify-items-center gap-4">
      <Suspense
        fallback={
          <div
            aria-hidden="true"
            className="aspect-square w-[min(48vh,80vw)] rounded-lg bg-white"
          />
        }
      >
        <PresenceQr
          value={presenceQrUrl(globalThis.location.origin, eventId, code)}
          className="aspect-square w-[min(48vh,80vw)] rounded-lg"
        />
      </Suspense>
      <p
        data-slot="presence-code-digits"
        aria-label={`Codul ${code.split('').join(' ')}`}
        className="m-0 font-mono text-[clamp(3rem,min(12vw,12vh),8rem)] leading-none font-extrabold tracking-[0.08em] tabular-nums"
      >
        {spacedCode(code)}
      </p>
      <p className="m-0 text-lg text-muted-foreground tabular-nums md:text-2xl">
        Se schimbă în {secondsLeft} s
      </p>
    </div>
  );
}

function Refused({
  error,
  refusedAt,
  opensAt,
  closesAt,
  onRetry,
}: {
  error: unknown;
  /** When the server refused: before the window, or after it. */
  refusedAt: number;
  opensAt: Date | null;
  closesAt: Date | null;
  onRetry: () => void;
}) {
  const reason = refusalOf(error);
  if (reason === 'presence_not_open' && opensAt && closesAt)
    return (
      <Message>
        {refusedAt < opensAt.getTime()
          ? `Codul se poate arăta de la ${formatBucharestShort(opensAt)}.`
          : `Codul s-a închis la ${formatBucharestShort(closesAt)}.`}
      </Message>
    );
  if (reason !== null)
    return (
      <Message>
        {describeFailure(error, 'Codul nu se poate arăta acum.').message}
      </Message>
    );
  return (
    <div className="grid justify-items-center gap-4">
      <Message>Nu am putut citi codul. Verifică conexiunea.</Message>
      <Button type="button" variant="outline" onClick={onRetry}>
        Reîncearcă
      </Button>
    </div>
  );
}
