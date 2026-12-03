import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { CheckCircle2, ClipboardList, MessageSquareText } from 'lucide-react';
import { cn } from 'cn';
import { backLinkState, focusRingClass } from '../../components/layout';
import { ErrorState } from '../../components/states';
import { buttonVariants } from '../../components/ui/button';
import { SwitchRow } from '../../components/ui/switch';
import { formatBucharestShort } from '../../lib/calendar-time';
import { describeFailure } from '../../lib/command-reasons';
import {
  useFormInstanceView,
  useSwitchFormAnswers,
  type FormInstanceView,
  type FormItemKind,
  type FormVia,
} from '../../queries/form-answers';
import {
  formAnswerPath,
  ITEM_PAGE,
  itemTakesAnswers,
  responsesPath,
} from './form-paths';
import { ITEM_WORDS } from './forms-text';

/** What the Member can do with the Form on this item now. */
function MemberLine({ view, via }: { view: FormInstanceView; via: FormVia }) {
  const own = view.ownResponse;
  if (own)
    return (
      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <CheckCircle2
          aria-hidden="true"
          className="size-4 shrink-0 text-(--success)"
        />
        <span>Ai răspuns pe {formatBucharestShort(own.sentAt)}.</span>
        <Link
          to={formAnswerPath(view.instance.id, via)}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Vezi ce ai trimis
        </Link>
      </p>
    );
  if (view.canAnswer)
    return (
      <Link
        to={formAnswerPath(view.instance.id, via)}
        className={cn(buttonVariants(), 'self-start no-underline')}
      >
        Completează formularul
      </Link>
    );
  const item = view.items.find(
    (each) => each.kind === via.kind && each.id === via.id,
  );
  const text = view.instance.closedAt
    ? 'Formularul nu mai primește răspunsuri.'
    : view.instance.answersStoppedAt
      ? 'Răspunsurile sunt oprite deocamdată.'
      : item && !itemTakesAnswers(item)
        ? 'Formularul se completează după ce BC aprobă anunțul.'
        : 'Formularul nu se poate completa acum.';
  return <p className="m-0 text-sm text-muted-foreground">{text}</p>;
}

/** Primește răspunsuri: stopping and resuming a loc's answers (decision 22). */
function AnswersSwitch({
  view,
  kind,
}: {
  view: FormInstanceView;
  kind: FormItemKind;
}) {
  const switching = useSwitchFormAnswers();
  const [error, setError] = useState<string | null>(null);
  const receiving = !view.instance.answersStoppedAt;
  return (
    <div className="grid gap-1 border-t border-border pt-2">
      <SwitchRow
        label="Primește răspunsuri"
        description={
          view.form.instanceMode === 'single'
            ? 'Oprite, formularul nu mai primește răspunsuri de nicăieri, până le reiei.'
            : `Oprite, formularul rămâne ${ITEM_WORDS[kind].onIt}, dar nimeni nu mai trimite.`
        }
        checked={receiving}
        disabled={switching.isPending}
        onCheckedChange={(next) => {
          setError(null);
          switching.mutate(
            { instanceId: view.instance.id, stop: !next },
            {
              onError: (failure) =>
                setError(
                  describeFailure(
                    failure,
                    next
                      ? 'Nu am putut relua răspunsurile. Reîncearcă.'
                      : 'Nu am putut opri răspunsurile. Reîncearcă.',
                  ).message,
                ),
            },
          );
        }}
      />
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The Form an item carries (R67 §D, #1235), on the item itself: its title,
 * **Completează formularul** or the Member's own sent Response, and for the
 * readers of its answers the **Răspunsuri** link (Direction 4) and the
 * switch that stops and resumes them. #1238 and #1241 put it on a Resource
 * and an Event with their own `via`.
 */
export function ItemFormBlock({
  instanceId,
  via,
}: {
  instanceId: number;
  via: FormVia;
}) {
  const location = useLocation();
  const view = useFormInstanceView(instanceId);
  // A failed first read is not a loc out of reach: the Member may answer it.
  if (view.isError && view.data === undefined)
    return (
      <ErrorState
        error={view.error}
        text="Nu am putut încărca formularul."
        onRetry={() => void view.refetch()}
        retrying={view.isFetching}
      />
    );
  if (!view.data) return null;
  const data = view.data;
  return (
    <section
      data-slot="item-form"
      aria-labelledby={`item-form-${instanceId}`}
      className="grid gap-3 rounded-md border border-border bg-card p-4"
    >
      <header className="grid gap-0.5">
        <p className="m-0 flex items-center gap-1.5 text-xs font-bold tracking-wide text-(--red-600) uppercase">
          <ClipboardList aria-hidden="true" className="size-3.5" />
          Formular
        </p>
        <h3
          id={`item-form-${instanceId}`}
          className="m-0 text-base font-semibold [overflow-wrap:anywhere]"
        >
          {data.form.title}
        </h3>
      </header>
      <MemberLine view={data} via={via} />
      {data.canReadResponses && (
        <Link
          to={responsesPath(instanceId)}
          state={backLinkState(location, ITEM_PAGE[via.kind].label)}
          data-slot="responses-link"
          className={cn(
            'flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold text-(--red-600) no-underline hover:bg-muted',
            focusRingClass,
          )}
        >
          <MessageSquareText aria-hidden="true" className="size-4 shrink-0" />
          Răspunsuri ({data.responseCount ?? 0})
        </Link>
      )}
      {data.canManageAnswers && <AnswersSwitch view={data} kind={via.kind} />}
    </section>
  );
}
