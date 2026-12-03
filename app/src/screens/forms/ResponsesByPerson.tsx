import { useState } from 'react';
import { Link } from 'react-router';
import { memberDisplayName } from '../../components/member/member-identity';
import { MemberName } from '../../components/member/MemberName';
import { Empty, ErrorState, Loading } from '../../components/states';
import { Badge } from '../../components/ui/badge';
import { formatBucharestShort } from '../../lib/calendar-time';
import {
  useFormResponseAnswers,
  useFormResponses,
  type FormInstanceView,
  type FormResponseSummary,
} from '../../queries/form-answers';
import { usePresenceEntries } from '../../queries/event-presence';
import { useMemberIdentities } from '../../queries/member-identities';
import { useGroups, useRoles } from '../../queries/reference';
import { SheetCard } from '../administrare/formulare/QuestionCard';
import { ITEM_PAGE } from './form-paths';
import { FilledForm } from './QuestionField';
import { Stepper } from './Stepper';

/** Who sent one Response, as the app names them, and what it recorded. */
function ResponseHeader({
  response,
  name,
  single,
  removed,
}: {
  response: FormResponseSummary;
  name: {
    fullName: string;
    nickname?: string | null;
    avatarColor?: string | null;
  };
  single: boolean;
  /** Taken off the Event's list of those present (R67 decision 21). */
  removed: boolean;
}) {
  const roles = useRoles();
  const groups = useGroups();
  const role = roles.data?.get(response.roleAt)?.name ?? response.roleAt;
  const item = response.via ? ITEM_PAGE[response.via.kind] : null;
  return (
    <SheetCard accent data-slot="response-header" className="grid gap-2">
      <MemberName memberId={response.memberId} {...name} wrap />
      {removed && (
        <Badge
          variant="outline"
          data-slot="response-presence-removed"
          className="justify-self-start"
        >
          scos din prezență
        </Badge>
      )}
      <p className="m-0 text-sm text-muted-foreground">
        {role} la trimitere · {formatBucharestShort(response.sentAt)}
      </p>
      {single && response.groupsAt && response.groupsAt.length > 0 && (
        <ul
          aria-label="Grupurile în care era atunci"
          className="m-0 flex list-none flex-wrap gap-1.5 p-0"
        >
          {response.groupsAt.map((groupId) => (
            <li key={groupId}>
              <Badge variant="outline">
                {groups.data?.get(groupId)?.name ?? 'Grup'}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {single && response.viaLabel && (
        <p className="m-0 text-sm">
          Prin {item ? item.noun.toLowerCase() : 'locul'}{' '}
          {response.via && item ? (
            <Link
              to={item.to(response.via.id)}
              className="font-medium text-foreground underline underline-offset-4"
            >
              „{response.viaLabel}”
            </Link>
          ) : (
            <span className="font-medium">„{response.viaLabel}”</span>
          )}
        </p>
      )}
    </SheetCard>
  );
}

function ResponseAnswers({
  view,
  responseId,
}: {
  view: FormInstanceView;
  responseId: number;
}) {
  const answers = useFormResponseAnswers(responseId);
  if (answers.isPending) return <Loading label="Se încarcă răspunsul…" />;
  if (answers.isError)
    return (
      <ErrorState
        error={answers.error}
        text="Nu am putut încărca răspunsul."
        onRetry={() => void answers.refetch()}
        retrying={answers.isFetching}
      />
    );
  return <FilledForm questions={view.questions} answers={answers.data} />;
}

/**
 * Răspunsuri by person (R67 §D page 3): one Response at a time, with the
 * picker and the arrows to move through them. The name opens the Member
 * Card (decision 8); the Role is the one held when it was sent; a single
 * set adds the Groups then and the item it came through.
 */
export function ResponsesByPerson({ view }: { view: FormInstanceView }) {
  const responses = useFormResponses(view.instance.id, true);
  const list = responses.data ?? [];
  const names = useMemberIdentities(list.map((response) => response.memberId));
  const [chosen, setChosen] = useState<number | null>(null);
  // R67 (#1241): an Event's loc marks the Response of a Member taken off its
  // list of those present; the Response itself stays (decision 21).
  const eventId = view.items.find((item) => item.kind === 'event')?.id ?? null;
  const presence = usePresenceEntries(eventId, { enabled: eventId !== null });
  const removed = new Set(
    (presence.data ?? [])
      .filter((entry) => entry.removedAt !== null)
      .map((entry) => entry.memberId),
  );

  if (responses.isPending) return <Loading label="Se încarcă răspunsurile…" />;
  if (responses.isError)
    return (
      <ErrorState
        error={responses.error}
        text="Nu am putut încărca răspunsurile."
        onRetry={() => void responses.refetch()}
        retrying={responses.isFetching}
      />
    );
  if (list.length === 0) return <Empty text="Nimeni nu a răspuns încă." />;

  const index = Math.max(
    0,
    list.findIndex((response) => response.id === chosen),
  );
  const response = list[index];
  if (!response) return null;
  const nameOf = (memberId: string) => {
    const identity = names.data?.get(memberId);
    return identity
      ? {
          fullName: identity.fullName,
          nickname: identity.nickname,
          avatarColor: identity.avatarColor,
        }
      : { fullName: 'Membru' };
  };

  return (
    <div className="grid gap-3">
      {/* The Responses stay readable; only who was taken off is unknown. */}
      {presence.isError && presence.data === undefined && (
        <ErrorState
          error={presence.error}
          text="Nu am putut verifica cine a fost scos din prezență."
          onRetry={() => void presence.refetch()}
          retrying={presence.isFetching}
        />
      )}
      <Stepper
        items={list}
        index={index}
        onPick={setChosen}
        label="Persoana"
        previousLabel="Răspunsul dinainte"
        nextLabel="Răspunsul următor"
        optionLabel={(each, position) => {
          const name = nameOf(each.memberId);
          const label = `${position + 1}. ${memberDisplayName(name.nickname, name.fullName)}`;
          return removed.has(each.memberId)
            ? `${label} (scos din prezență)`
            : label;
        }}
      />
      <ResponseHeader
        key={response.id}
        response={response}
        name={nameOf(response.memberId)}
        single={view.form.instanceMode === 'single'}
        removed={removed.has(response.memberId)}
      />
      <ResponseAnswers view={view} responseId={response.id} />
    </div>
  );
}
