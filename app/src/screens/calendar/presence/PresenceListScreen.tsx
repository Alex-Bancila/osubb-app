import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MonitorUp } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { BackLink } from '../../../components/layout/BackLink';
import { EmptyState } from '../../../components/layout/EmptyState';
import { ListRow, rowListClass } from '../../../components/layout/ListRow';
import { Page } from '../../../components/layout/Page';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Panel } from '../../../components/layout/Panel';
import { MemberName } from '../../../components/member/MemberName';
import {
  memberDisplayName,
  type MemberIdentity,
} from '../../../components/member/member-identity';
import { ErrorState, Loading } from '../../../components/states';
import { Alert, AlertDescription } from '../../../components/ui/alert';
import { Badge } from '../../../components/ui/badge';
import { buttonVariants } from '../../../components/ui/button';
import { ActionMenu } from '../../../components/ui/menu';
import { Toast } from '../../../components/ui/toast';
import {
  bucharestDayKey,
  formatBucharestShort,
  formatBucharestShortDay,
  formatBucharestTime,
} from '../../../lib/calendar-time';
import { previewPoints } from '../../../lib/difficulty-levels';
import { formatPointCount } from '../../../lib/format';
import { NO_POINTS_REASON_LIST_TEXT } from '../../../lib/presence-reasons';
import {
  formClosed,
  owingForm,
  presenceCodeWindow,
  presenceStates,
  presentCount,
  usePresenceEntries,
  type PresenceEntry,
} from '../../../queries/event-presence';
import {
  useEvent,
  type EventPresenceSummary,
  type EventPresentation,
} from '../../../queries/events';
import { useFormInstanceView } from '../../../queries/form-answers';
import { useMemberIdentities } from '../../../queries/member-identities';
import { useEvaluationScale } from '../../../queries/reference';
import { responsesPath, routeId } from '../../forms/form-paths';
import {
  ChangePointsDialog,
  RemovePresenceDialog,
  ReopenFormDialog,
  StopPresenceDialog,
} from './PresenceDialogs';
import {
  eventCardPath,
  presenceCodePath,
  presenceListPath,
} from './presence-paths';
import { formLastMinute, presentLabel } from './presence-text';
import { usePresenceViewer, type PresenceViewer } from './use-presence-viewer';

const UNKNOWN_MEMBER = 'Membru OSUBB';
const DAY = 24 * 60 * 60 * 1000;

/**
 * **Prezență** (R67 §D page 7, #1241): who came to an Event, in the three
 * states of decision 21 — Form sent with points, Form sent without points
 * (and why), code given only — and those taken off the list apart. Its
 * managers run it from here (the code, **Scoate din prezență**,
 * **Redeschide formularul**, stopping, the points); every BCE and above
 * reads the same list and none of the actions.
 */
export default function PresenceListScreen() {
  const { eventId: rawId } = useParams();
  const eventId = routeId(rawId);
  const event = useEvent(eventId);
  const data = event.data ?? null;
  const viewer = usePresenceViewer(data);
  const presence = data?.presence ?? null;
  const entries = usePresenceEntries(eventId, {
    enabled: presence !== null && viewer.reads,
  });
  const back = (
    <BackLink
      to={eventId === null ? '/calendar' : eventCardPath(eventId)}
      label="Calendar"
    />
  );
  const header = (title: string) => <PageHeader title={title} />;
  const notice = (text: string) => (
    <Page width="reading">
      {back}
      {header('Prezență')}
      <p role="alert" className="m-0">
        {text}
      </p>
    </Page>
  );

  if (eventId === null)
    return notice('Evenimentul nu există sau nu îl poți vedea.');
  if (event.isError && event.data === undefined)
    return (
      <Page width="reading">
        {back}
        {header('Prezență')}
        <ErrorState
          error={event.error}
          text="Nu am putut încărca evenimentul."
          onRetry={() => void event.refetch()}
          retrying={event.isFetching}
        />
      </Page>
    );
  if (data !== null && viewer.failed)
    return (
      <Page width="reading">
        {back}
        {header('Prezență')}
        <ErrorState
          text="Nu am putut verifica ce poți face la acest eveniment."
          onRetry={viewer.retry}
        />
      </Page>
    );
  if (event.data === undefined || (data !== null && viewer.pending))
    return (
      <Page aria-label="Prezență" width="reading">
        <Loading variant="page" label="Se încarcă prezența…" />
      </Page>
    );
  if (data === null)
    return notice('Evenimentul nu există sau nu îl poți vedea.');
  if (presence === null) return notice('Evenimentul nu are prezență cu cod.');
  if (!viewer.reads)
    return notice(
      'Lista celor prezenți o văd cei care gestionează evenimentul, BCE, BC și Moderatorul.',
    );

  return (
    <PresenceList
      event={data}
      presence={presence}
      viewer={viewer}
      back={back}
      entries={entries}
    />
  );
}

function PresenceList({
  event,
  presence,
  viewer,
  back,
  entries,
}: {
  event: EventPresentation;
  presence: EventPresenceSummary;
  viewer: PresenceViewer;
  back: ReactNode;
  entries: ReturnType<typeof usePresenceEntries>;
}) {
  const [receipt, setReceipt] = useState<string | null>(null);
  const scale = useEvaluationScale().data;
  const rows = useMemo(() => entries.data ?? [], [entries.data]);
  const states = presenceStates(rows);
  const memberIds = useMemo(() => {
    const ids = new Set(rows.map((entry) => entry.memberId));
    if (presence.pointsSetBy) ids.add(presence.pointsSetBy);
    return [...ids];
  }, [rows, presence.pointsSetBy]);
  const identities = useMemberIdentities(memberIds).data;
  const identity = (memberId: string): MemberIdentity =>
    identities?.get(memberId) ?? { memberId, fullName: UNKNOWN_MEMBER };
  const points =
    presence.difficulty !== null && presence.rating !== null
      ? previewPoints(scale, presence.difficulty, presence.rating)
      : null;
  const cancelled = event.cancelledAt !== null;
  const closed = useFormClosed(presence.formOpenUntil);
  const owed = owingForm(rows);
  const runs = viewer.manages && !cancelled;
  const showsCode =
    runs && presence.stoppedAt === null && event.approvalStatus === 'approved';

  return (
    <Page>
      {back}
      <PageHeader
        title={event.title}
        badge={<Badge>{presentLabel(presentCount(rows))}</Badge>}
        description={`Prezență · ${
          event.allDay
            ? formatBucharestShortDay(event.startsAt)
            : formatBucharestShort(event.startsAt)
        }`}
        actions={
          showsCode && (
            <Link
              to={presenceCodePath(event.id)}
              state={{
                from: { to: presenceListPath(event.id), label: 'Prezență' },
              }}
              className={buttonVariants({ variant: 'default' })}
            >
              <MonitorUp aria-hidden="true" />
              Arată codul
            </Link>
          )
        }
      />

      {receipt && (
        <Toast key={receipt} onClose={() => setReceipt(null)}>
          {receipt}
        </Toast>
      )}

      {runs && closed && owed > 0 && (
        <Alert data-slot="presence-form-closed">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Formularul s-a închis.{' '}
              {owed === 1
                ? 'Un membru prezent nu l-a trimis.'
                : `${owed} membri prezenți nu l-au trimis.`}
            </span>
            <ReopenFormDialog
              eventId={event.id}
              owed={owed}
              onDone={setReceipt}
            />
          </AlertDescription>
        </Alert>
      )}

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          {entries.isError && entries.data === undefined ? (
            <ErrorState
              error={entries.error}
              text="Nu am putut încărca lista celor prezenți."
              onRetry={() => void entries.refetch()}
              retrying={entries.isFetching}
            />
          ) : entries.data === undefined ? (
            <Loading label="Se încarcă lista…" />
          ) : rows.length === 0 ? (
            <Panel aria-label="Prezență">
              <EmptyState>Nimeni nu a dat încă codul.</EmptyState>
            </Panel>
          ) : (
            <>
              <StateSection
                title="Formular trimis, cu puncte"
                entries={states.withPoints}
                event={event}
                identity={identity}
                canRemove={viewer.manages}
                points={points}
                onDone={setReceipt}
                detail={() =>
                  points === null ? null : `+${formatPointCount(points)}`
                }
              />
              <StateSection
                title="Formular trimis, fără puncte"
                entries={states.withoutPoints}
                event={event}
                identity={identity}
                canRemove={viewer.manages}
                points={null}
                onDone={setReceipt}
                detail={(entry) =>
                  entry.noPointsReason === null
                    ? null
                    : NO_POINTS_REASON_LIST_TEXT[entry.noPointsReason]
                }
              />
              <StateSection
                title="Doar codul"
                entries={states.codeOnly}
                event={event}
                identity={identity}
                canRemove={viewer.manages}
                points={null}
                onDone={setReceipt}
                detail={() => 'Nu a trimis formularul.'}
              />
              {states.removed.length > 0 && (
                <StateSection
                  title="Scoși din prezență"
                  entries={states.removed}
                  event={event}
                  identity={identity}
                  canRemove={false}
                  points={null}
                  onDone={setReceipt}
                  detail={(entry) =>
                    entry.removedAt === null
                      ? null
                      : `Scos ${when(entry.removedAt, event)}.`
                  }
                />
              )}
            </>
          )}
        </div>

        <aside className="grid min-w-0 gap-6" aria-label="Despre prezență">
          <CodeCard
            event={event}
            presence={presence}
            runs={runs}
            onDone={setReceipt}
          />
          <PointsCard
            presence={presence}
            points={points}
            setter={
              presence.pointsSetBy ? identity(presence.pointsSetBy) : null
            }
            changes={runs && viewer.awards}
            eventId={event.id}
            onDone={setReceipt}
          />
          <FormCard
            presence={presence}
            closed={closed}
            manages={viewer.manages}
          />
        </aside>
      </div>
    </Page>
  );
}

/** A time on the Event's day; another day is named. */
function when(instant: string, event: Pick<EventPresentation, 'dayKey'>) {
  const time = formatBucharestTime(instant);
  return bucharestDayKey(instant) === event.dayKey
    ? `la ${time}`
    : `${formatBucharestShortDay(instant)}, la ${time}`;
}

function StateSection({
  title,
  entries,
  event,
  identity,
  canRemove,
  points,
  detail,
  onDone,
}: {
  title: string;
  entries: PresenceEntry[];
  event: EventPresentation;
  identity: (memberId: string) => MemberIdentity;
  canRemove: boolean;
  /** The points a row's Task carries, for the removal's confirmation. */
  points: number | null;
  detail: (entry: PresenceEntry) => string | null;
  onDone: (receipt: string) => void;
}) {
  // A state nobody is in is not drawn.
  if (entries.length === 0) return null;
  return (
    <Panel
      flush
      title={
        <>
          {title} <Badge>{entries.length}</Badge>
        </>
      }
    >
      <ul className={rowListClass}>
        {entries.map((entry) => (
          <PresenceRow
            key={entry.memberId}
            entry={entry}
            event={event}
            member={identity(entry.memberId)}
            said={detail(entry)}
            canRemove={canRemove}
            points={entry.taskId === null ? null : points}
            onDone={onDone}
          />
        ))}
      </ul>
    </Panel>
  );
}

function PresenceRow({
  entry,
  event,
  member,
  said,
  canRemove,
  points,
  onDone,
}: {
  entry: PresenceEntry;
  event: EventPresentation;
  member: MemberIdentity;
  said: string | null;
  canRemove: boolean;
  points: number | null;
  onDone: (receipt: string) => void;
}) {
  const [removing, setRemoving] = useState(false);
  const menu = useRef<HTMLSpanElement>(null);
  // The points sit in the value cell; a sentence goes under the times.
  const awarded = said?.startsWith('+') === true;
  const name = memberDisplayName(member.nickname, member.fullName);
  return (
    <ListRow
      value={
        said && awarded ? (
          <span className="text-sm font-semibold">{said}</span>
        ) : undefined
      }
      action={
        canRemove ? (
          <span ref={menu}>
            <ActionMenu
              label={`Mai multe pentru ${name}`}
              items={[
                {
                  label: 'Scoate din prezență',
                  destructive: true,
                  onSelect: () => setRemoving(true),
                },
              ]}
            />
            <RemovePresenceDialog
              eventId={event.id}
              member={member}
              points={points}
              open={removing}
              onOpenChange={setRemoving}
              returnFocus={() =>
                menu.current?.querySelector<HTMLElement>(
                  '[data-slot="action-menu"]',
                ) ?? null
              }
              onDone={onDone}
            />
          </span>
        ) : undefined
      }
    >
      <div className="grid gap-0.5">
        <MemberName {...member} size="sm" />
        <span className="text-xs text-muted-foreground">
          cod {when(entry.codeGivenAt, event)}
          {entry.formSentAt && ` · formular ${when(entry.formSentAt, event)}`}
        </span>
        {said && !awarded && (
          <span className="text-sm text-muted-foreground">{said}</span>
        )}
      </div>
    </ListRow>
  );
}

function CodeCard({
  event,
  presence,
  runs,
  onDone,
}: {
  event: EventPresentation;
  presence: EventPresenceSummary;
  runs: boolean;
  onDone: (receipt: string) => void;
}) {
  const window = presenceCodeWindow(event);
  let state: string;
  if (event.cancelledAt !== null) state = 'Evenimentul a fost anulat.';
  else if (presence.stoppedAt !== null)
    state = `Prezența a fost oprită ${formatBucharestShort(presence.stoppedAt)}.`;
  else if (event.approvalStatus !== 'approved')
    state = 'Codul apare după aprobarea BC.';
  else
    state = `Se poate arăta de la ${formatBucharestShort(window.opensAt)} până la ${formatBucharestShort(window.closesAt)}.`;
  return (
    <Panel title="Codul" stack={3}>
      <p className="m-0 text-sm">{state}</p>
      {runs && presence.stoppedAt === null && (
        <div>
          <StopPresenceDialog
            eventId={event.id}
            formOpenUntil={presence.formOpenUntil}
            onDone={onDone}
          />
        </div>
      )}
    </Panel>
  );
}

function PointsCard({
  presence,
  points,
  setter,
  changes,
  eventId,
  onDone,
}: {
  presence: EventPresenceSummary;
  points: number | null;
  setter: MemberIdentity | null;
  changes: boolean;
  eventId: number;
  onDone: (receipt: string) => void;
}) {
  const has = presence.difficulty !== null && presence.rating !== null;
  return (
    <Panel title="Puncte pentru prezență" stack={3}>
      <p className="m-0 text-sm" data-slot="presence-points">
        {has
          ? `Dificultate ${presence.difficulty}, Nota ${presence.rating}${points === null ? '' : ` · ${formatPointCount(points)}`}`
          : 'Fără puncte.'}
      </p>
      {has && setter && (
        <div className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          Stabilite de <MemberName {...setter} size="sm" />
        </div>
      )}
      {changes && (
        <div>
          <ChangePointsDialog
            eventId={eventId}
            current={{
              difficulty: presence.difficulty,
              rating: presence.rating,
            }}
            onDone={onDone}
          />
        </div>
      )}
    </Panel>
  );
}

function FormCard({
  presence,
  closed,
  manages,
}: {
  presence: EventPresenceSummary;
  closed: boolean;
  manages: boolean;
}) {
  // The title is the loc's: its managers read it; anyone else sees no link.
  const view = useFormInstanceView(manages ? presence.formInstanceId : null);
  const until = formLastMinute(presence.formOpenUntil);
  return (
    <Panel
      title="Formularul"
      stack={3}
      action={
        manages
          ? {
              label: 'Răspunsuri',
              to: responsesPath(presence.formInstanceId),
            }
          : undefined
      }
    >
      {view.data && (
        <p className="m-0 text-sm font-medium">{view.data.form.title}</p>
      )}
      <p className="m-0 text-sm" data-slot="presence-form-window">
        {closed
          ? `S-a închis la ${until}.`
          : `Deschis până la ${until}${presence.formReopenedAt ? ', redeschis' : ''}.`}
      </p>
    </Panel>
  );
}

/**
 * Whether the Form's window has passed, kept true to the clock: a page left
 * open across `formOpenUntil` turns to "closed" (and offers the reopening)
 * then, not at the next unrelated render.
 */
function useFormClosed(formOpenUntil: string): boolean {
  const [now, setNow] = useState(() => Date.now());
  const closed = formClosed({ formOpenUntil }, now);
  useEffect(() => {
    if (closed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const left = Date.parse(formOpenUntil) - Date.now();
      if (left < 0) {
        setNow(Date.now());
        return;
      }
      // A timer longer than about 24 days fires at once; a day at a time
      // is plenty for a deadline days away.
      timer = setTimeout(check, Math.min(left + 1000, DAY));
    };
    check();
    return () => clearTimeout(timer);
  }, [closed, formOpenUntil]);
  return closed;
}
