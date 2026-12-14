import { useId, useState, type ReactNode } from 'react';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { BarChart3, FileText, Trash2, User } from 'lucide-react';
import {
  BackLink,
  Page,
  PageHeader,
  SegmentedToggle,
  type SegmentedOption,
} from '../../components/layout';
import {
  DeleteForGoodDialog,
  type DeleteDialogControls,
} from '../../components/delete-for-good/DeleteForGoodDialog';
import { NO_UNDO } from '../../components/delete-for-good/delete-text';
import { Empty, ErrorState, Loading } from '../../components/states';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { Select } from '../../components/ui/select';
import { useGroups } from '../../queries/reference';
import {
  formatBucharestShortDay,
  formatBucharestTime,
} from '../../lib/calendar-time';
import { useCapability } from '../../lib/capabilities';
import { describeFailure } from '../../lib/command-reasons';
import {
  useDeleteFormInstanceResponses,
  useFormInstanceResults,
  useFormInstances,
  useFormInstanceView,
  type FormInstanceResults,
  type FormInstanceSummary,
  type FormInstanceView,
} from '../../queries/form-answers';
import { useFormGroup } from '../../queries/forms';
import { SheetCard } from '../administrare/formulare/QuestionCard';
import {
  FORMULARE_ARCHIVE_PATH,
  FORMULARE_PATH,
  formReaders,
} from '../administrare/formulare/form-text';
import {
  formResponsesPath,
  ITEM_PAGE,
  locsOnSide,
  locToRead,
  responsesFormScope,
  responsesPath,
  routeId,
  wantsArchive,
} from './form-paths';
import { answersLabel } from './forms-text';
import { OptionBar, QuestionResultCard } from './QuestionResults';
import { DownloadResponsesDialog } from './DownloadResponsesDialog';
import { ResponsesByPerson } from './ResponsesByPerson';
import { Stepper } from './Stepper';

type View = 'rezumat' | 'intrebare' | 'persoana';

const VIEWS: readonly SegmentedOption<View>[] = [
  { value: 'rezumat', label: 'Rezumat', icon: BarChart3 },
  { value: 'intrebare', label: 'Întrebare', icon: FileText },
  { value: 'persoana', label: 'Persoană', icon: User },
];

function readView(value: string | null): View {
  return value === 'intrebare' || value === 'persoana' ? value : 'rezumat';
}

/** A loc's name in the picker: its item's, or the Form's for a single set. */
function locName(loc: Pick<FormInstanceSummary, 'label' | 'formTitle'>) {
  return loc.label ?? loc.formTitle;
}

/**
 * A loc's date as Acasă writes one, `vin., 4 dec., 13:43`: the comma keeps
 * it whole inside a line of "·".
 */
function locDate(loc: Pick<FormInstanceSummary, 'datedAt'>): string {
  return `${formatBucharestShortDay(loc.datedAt)}, ${formatBucharestTime(loc.datedAt)}`;
}

/**
 * What the picker says after a loc's name: its date, which the list runs
 * newest first by (an Event's start, else when the Form was placed there;
 * 2026-12-04), where it is (its item's kind and Group, "închis" once the item
 * is gone, "un singur set" for the one set that has no item), then whether it
 * takes answers and how many it has. The Form's title joins only where the
 * list holds locuri of several Forms.
 */
function locMeta(
  loc: FormInstanceSummary,
  groupName: string | null,
  withForm: boolean,
): string {
  const where =
    loc.instanceMode === 'single'
      ? ['Un singur set', 'toate locurile']
      : loc.item
        ? [ITEM_PAGE[loc.item.kind].noun, groupName]
        : [];
  return [
    locDate(loc),
    withForm && loc.instanceMode !== 'single' ? loc.formTitle : null,
    ...where,
    loc.closedAt ? 'Închis' : loc.answersStoppedAt ? 'Oprit' : null,
    answersLabel(loc.responseCount),
  ]
    .filter(Boolean)
    .join(' · ');
}

function LocOption({
  loc,
  withForm,
}: {
  loc: FormInstanceSummary;
  withForm: boolean;
}) {
  const groups = useGroups();
  const groupName =
    loc.groupId === null ? null : (groups.data?.get(loc.groupId)?.name ?? null);
  return (
    // Stacked in the list; one line in the closed picker, where the name
    // wins the room and a phone leaves the rest to the heading above.
    <span className="grid min-w-0 gap-0.5 in-data-[slot=select]:flex in-data-[slot=select]:items-baseline in-data-[slot=select]:gap-2">
      <span className="[overflow-wrap:anywhere] in-data-[slot=select]:max-w-full in-data-[slot=select]:shrink-0 in-data-[slot=select]:truncate">
        {locName(loc)}
      </span>
      <span className="text-xs text-muted-foreground in-data-[slot=select]:min-w-0 in-data-[slot=select]:truncate in-data-[slot=select]:max-sm:hidden">
        {locMeta(loc, groupName, withForm)}
      </span>
    </span>
  );
}

/**
 * The loc being read and the picker among every loc the viewer reads
 * (decision 4): this loc's count only, never a figure across locuri.
 */
function LocPicker({
  view,
  locs,
  onPick,
  oneForm,
}: {
  view: FormInstanceView;
  locs: readonly FormInstanceSummary[];
  onPick: (instanceId: number) => void;
  /** The page keeps to this loc's Form: its one set needs no picker. */
  oneForm: boolean;
}) {
  const pickerId = useId();
  // Who reads a single set or an archived Form's answers (R69 decision 5):
  // the notes wait for the Form's Group rather than name the wrong readers.
  const formGroup = useFormGroup(
    view.form.archivedAt !== null || view.form.instanceMode === 'single'
      ? view.form.id
      : null,
  );
  const readers = formReaders(formGroup.data?.organization);
  const listed = locs.some((loc) => loc.instanceId === view.instance.id);
  const severalForms = new Set(locs.map((loc) => loc.formId)).size > 1;
  const options = locs.map((loc) => ({
    value: String(loc.instanceId),
    label: <LocOption loc={loc} withForm={severalForms} />,
  }));
  if (!listed)
    options.unshift({
      value: String(view.instance.id),
      label: (
        <span className="truncate">
          {view.instance.label ?? view.form.title}
        </span>
      ),
    });
  const single = view.form.instanceMode === 'single';
  return (
    <div className="grid gap-3 sm:max-w-md">
      {view.form.archivedAt && (
        <p
          data-slot="archived-form"
          className="m-0 text-sm text-muted-foreground"
        >
          {`Formular arhivat pe ${formatBucharestShortDay(view.form.archivedAt)}: nu mai primește răspunsuri, iar răspunsurile lui le citesc doar ${readers}.`}
        </p>
      )}
      {single && (
        <p className="m-0 text-sm text-muted-foreground">
          {`Un singur set de răspunsuri: vin din toate locurile unde e pus formularul. Le citesc doar ${readers}.`}
        </p>
      )}
      {!(oneForm && single && options.length === 1) && (
        <div className="grid gap-1.5">
          <label htmlFor={pickerId} className="text-sm font-semibold">
            Răspunsurile de la
          </label>
          <Select
            id={pickerId}
            value={String(view.instance.id)}
            onValueChange={(value) => onPick(Number(value))}
            options={options}
          />
        </div>
      )}
    </div>
  );
}

/** One of a single set's counts, drawn as a question's result is. */
function CountCard({
  slot,
  title,
  what,
  total,
  rows,
  note,
}: {
  slot: string;
  title: string;
  what: string;
  total: number;
  rows: readonly { key: string; label: string; count: number }[];
  note?: string;
}) {
  return (
    <SheetCard data-slot={slot} className="grid gap-4">
      <header className="grid gap-1">
        <h3 className="m-0 text-base font-bold">{title}</h3>
        <p className="m-0 text-sm text-muted-foreground">
          {answersLabel(total)} · {what}
        </p>
      </header>
      <ul className="m-0 grid list-none gap-3 p-0">
        {rows.map((row) => (
          <OptionBar
            key={row.key}
            label={row.label}
            count={row.count}
            answered={total}
          />
        ))}
      </ul>
      {note && <p className="m-0 text-xs text-muted-foreground">{note}</p>}
    </SheetCard>
  );
}

/**
 * A single set's answers by where they came from and by the Groups of
 * those who sent them, at the top of Rezumat only (2026-12-04): drawn as a
 * question's options are, so a count reads the same everywhere.
 */
function SingleSetCounts({ results }: { results: FormInstanceResults }) {
  const items = results.items ?? [];
  const groups = results.groups ?? [];
  const total = results.responseCount;
  return (
    <>
      {items.length > 0 && (
        <CountCard
          slot="single-set-places"
          title="Unde au răspuns"
          what="anunțul sau resursa din care au deschis formularul"
          total={total}
          rows={items.map((item, index) => ({
            key: `${item.via?.kind ?? 'gone'}-${item.via?.id ?? index}`,
            label: item.via
              ? `${ITEM_PAGE[item.via.kind].noun} „${item.label}”`
              : item.label,
            count: item.count,
          }))}
        />
      )}
      {groups.length > 0 && (
        <CountCard
          slot="single-set-groups"
          title="Cine a răspuns, pe grupuri"
          what="grupurile în care era fiecare când a răspuns"
          total={total}
          rows={groups.map((group) => ({
            key: String(group.groupId),
            label: group.name,
            count: group.count,
          }))}
          note="Cine e în mai multe grupuri e numărat la fiecare: procentele nu adună 100%."
        />
      )}
    </>
  );
}

function DeleteResponsesBody({
  view,
  controls,
  onDeleted,
}: {
  view: FormInstanceView;
  controls: DeleteDialogControls;
  onDeleted: () => void;
}) {
  const remove = useDeleteFormInstanceResponses();
  const [error, setError] = useState<string | null>(null);
  const count = view.responseCount ?? 0;
  async function deleteResponses() {
    setError(null);
    controls.setBusy(true);
    try {
      await remove.mutateAsync(view.instance.id);
      controls.close(true);
      onDeleted();
    } catch (failure) {
      controls.setBusy(false);
      setError(
        describeFailure(failure, 'Nu am putut șterge răspunsurile. Reîncearcă.')
          .message,
      );
    }
  }
  return (
    <>
      <DialogDescription>
        Se șterg {count === 1 ? 'răspunsul' : `cele ${answersLabel(count)}`} de
        la „{view.instance.label ?? view.form.title}”, cu locul. Formularul
        rămâne. {NO_UNDO}
      </DialogDescription>
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={remove.isPending}
          onClick={() => controls.close()}
        >
          Păstrează
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={remove.isPending}
          onClick={() => void deleteResponses()}
        >
          {remove.isPending ? 'Se șterge…' : 'Șterge definitiv'}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * A closed loc: nobody answers there any more, its Responses stay for its
 * Form's readers (R69 decision 5: BC and the Moderator, and on a Group's
 * Form that Group's leadership). Only BC and the Moderator may delete them
 * for good, after a confirmation (decision 11).
 */
function ClosedLoc({
  view,
  onDeleted,
}: {
  view: FormInstanceView;
  onDeleted: () => void;
}) {
  const mayDelete = useCapability('manageRoles').data === true;
  const count = view.responseCount ?? 0;
  const formGroup = useFormGroup(count > 0 ? view.form.id : null);
  return (
    <Alert variant="destructive" data-slot="loc-closed" className="gap-2 p-4">
      <Trash2 aria-hidden="true" />
      <AlertTitle>
        Închis: formularul a fost scos de pe loc sau locul a fost șters
      </AlertTitle>
      <AlertDescription>
        Nimeni nu mai răspunde aici.{' '}
        {count > 0
          ? `${count === 1 ? 'Răspunsul a rămas' : `Cele ${answersLabel(count)} au rămas`}: le citesc doar ${formReaders(formGroup.data?.organization)}.`
          : ''}
      </AlertDescription>
      {mayDelete && count > 0 && (
        <div className="col-start-2 pt-1">
          <DeleteForGoodDialog title="Ștergi definitiv răspunsurile acestui loc?">
            {(controls) => (
              <DeleteResponsesBody
                view={view}
                controls={controls}
                onDeleted={onDeleted}
              />
            )}
          </DeleteForGoodDialog>
        </div>
      )}
    </Alert>
  );
}

/** One question at a time, with the arrows and a picker to move. */
function ByQuestion({
  view,
  results,
}: {
  view: FormInstanceView;
  results: FormInstanceResults | undefined;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const questions = view.questions;
  if (questions.length === 0)
    return <Empty text="Formularul nu are întrebări." />;
  const index = Math.max(
    0,
    questions.findIndex((question) => question.id === chosen),
  );
  const question = questions[index];
  if (!question) return null;
  return (
    <div className="grid gap-3">
      <Stepper
        items={questions}
        index={index}
        onPick={setChosen}
        label="Întrebarea"
        previousLabel="Întrebarea dinainte"
        nextLabel="Întrebarea următoare"
        optionLabel={(each, position) => `${position + 1}. ${each.text}`}
      />
      <QuestionResultCard
        key={question.id}
        instanceId={view.instance.id}
        question={question}
        result={results?.questions.find(
          (result) => result.questionId === question.id,
        )}
      />
    </div>
  );
}

function Summary({
  view,
  results,
}: {
  view: FormInstanceView;
  results: FormInstanceResults | undefined;
}) {
  if (view.questions.length === 0)
    return <Empty text="Formularul nu are întrebări." />;
  return (
    <div className="grid gap-3">
      {view.form.instanceMode === 'single' && results && (
        <SingleSetCounts results={results} />
      )}
      {view.questions.map((question) => (
        <QuestionResultCard
          key={question.id}
          instanceId={view.instance.id}
          question={question}
          result={results?.questions.find(
            (result) => result.questionId === question.id,
          )}
        />
      ))}
    </div>
  );
}

/** The answers of one loc the viewer reads. */
function LocAnswers({
  view,
  view: { instance },
  mode,
}: {
  view: FormInstanceView;
  mode: View;
}) {
  const results = useFormInstanceResults(instance.id, true);
  if (results.isError && results.data === undefined)
    return (
      <ErrorState
        error={results.error}
        text="Nu am putut încărca răspunsurile."
        onRetry={() => void results.refetch()}
        retrying={results.isFetching}
      />
    );
  if (results.isPending) return <Loading label="Se încarcă răspunsurile…" />;
  const data = results.data ?? undefined;
  return (
    <>
      {mode === 'rezumat' && <Summary view={view} results={data} />}
      {mode === 'intrebare' && <ByQuestion view={view} results={data} />}
      {mode === 'persoana' && <ResponsesByPerson view={view} />}
    </>
  );
}

/**
 * Răspunsuri (R67 §D page 3, #1235): reached from Formulare and from the
 * **Răspunsuri** link on an item. One loc at a time, chosen among every loc
 * the viewer reads — a Form above their Level included, closed ones marked,
 * a single set under its Form's title — read by question or by person. A
 * manager never sees another Group's loc or any figure across locuri
 * (decision 4): the page shows one loc's counts, as the server gives them.
 */
export default function FormResponsesScreen() {
  const { instanceId: rawId } = useParams();
  const routed = routeId(rawId);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const mode = readView(params.get('vedere'));
  const locs = useFormInstances();
  // An archived Form's locuri are in the archive with it (2026-12-04): with
  // no loc named, the address says which side to open; a named loc's own
  // Form decides once it is read.
  const askedArchive = wantsArchive(params);
  // Opened from a Form, the page keeps to its locuri (2026-12-04), all on
  // the Form's side of the archive; from Formulare, it lists every loc.
  const formScope = responsesFormScope(params);
  const listed =
    formScope === null
      ? (locs.data ?? [])
      : (locs.data ?? []).filter((loc) => loc.formId === formScope);
  // The newest loc with answers, as Formulare and the editor open it: by
  // date, the newest may be an Event still to come, with nothing to read.
  const newest =
    locToRead(formScope === null ? locsOnSide(listed, askedArchive) : listed)
      ?.instanceId ?? null;
  const instanceId = rawId === undefined ? newest : routed;
  const view = useFormInstanceView(instanceId);
  const archived =
    (view.data?.form.archivedAt ?? null) !== null ||
    (view.data === undefined && askedArchive);
  const back = archived ? (
    <BackLink to={FORMULARE_ARCHIVE_PATH} label="Arhivate" />
  ) : (
    <BackLink to={FORMULARE_PATH} label="Formulare" />
  );

  const pick = (next: number) =>
    void navigate(
      { pathname: responsesPath(next), search: location.search },
      { replace: true, state: location.state },
    );

  const header = (title: string, count?: number, actions?: ReactNode) => (
    <PageHeader
      title={title}
      actions={actions}
      badge={
        count === undefined && !archived ? undefined : (
          <>
            {count !== undefined && <Badge>{answersLabel(count)}</Badge>}
            {archived && <Badge variant="secondary">Arhivat</Badge>}
          </>
        )
      }
    />
  );

  if (rawId === undefined && locs.isError && locs.data === undefined)
    return (
      <Page width="reading">
        {back}
        {header('Răspunsuri')}
        <ErrorState
          error={locs.error}
          text="Nu am putut încărca locurile."
          onRetry={() => void locs.refetch()}
          retrying={locs.isFetching}
        />
      </Page>
    );

  if (rawId === undefined && locs.data && newest === null)
    return (
      <Page width="reading">
        {back}
        {header('Răspunsuri')}
        <Empty
          text={
            formScope !== null
              ? 'Formularul nu e pus încă pe niciun loc ale cărui răspunsuri le citești.'
              : askedArchive
                ? 'Niciun formular arhivat nu are locuri.'
                : 'Nu citești răspunsurile niciunui loc. Le citesc cei care gestionează anunțul, evenimentul sau resursa pe care e pus un formular, conducerea grupului formularului, BC și Moderatorul.'
          }
        />
      </Page>
    );

  if (instanceId === null && rawId !== undefined)
    return (
      <Page width="reading">
        {back}
        {header('Răspunsuri')}
        <p role="alert" className="m-0">
          Locul nu există sau nu îi poți citi răspunsurile.
        </p>
      </Page>
    );

  if (view.isError && view.data === undefined)
    return (
      <Page width="reading">
        {back}
        {header('Răspunsuri')}
        <ErrorState
          error={view.error}
          text="Nu am putut încărca răspunsurile."
          onRetry={() => void view.refetch()}
          retrying={view.isFetching}
        />
      </Page>
    );

  if (view.data === undefined || instanceId === null)
    return (
      <Page aria-label="Răspunsuri" width="reading">
        <Loading variant="page" label="Se încarcă răspunsurile…" />
      </Page>
    );

  const data = view.data;
  const readable = locs.data?.[0];
  if (data === null || !data.canReadResponses)
    return (
      <Page width="reading">
        {back}
        {header(data?.form.title ?? 'Răspunsuri')}
        <p role="alert" data-slot="responses-forbidden" className="m-0">
          Nu poți citi răspunsurile acestui loc.
        </p>
        {readable && (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => pick(readable.instanceId)}
          >
            Vezi locurile ale căror răspunsuri le citești
          </Button>
        )}
      </Page>
    );

  return (
    <Page width="reading">
      {back}
      {header(
        data.form.title,
        data.responseCount ?? 0,
        // R70 (#1279): a loc with answers downloads as an Excel file.
        (data.responseCount ?? 0) > 0 ? (
          <DownloadResponsesDialog
            view={data}
            formLocCount={
              (locs.data ?? []).filter((loc) => loc.formId === data.form.id)
                .length
            }
          />
        ) : undefined,
      )}
      <LocPicker
        view={data}
        locs={locsOnSide(listed, data.form.archivedAt !== null)}
        onPick={pick}
        oneForm={formScope !== null}
      />
      {data.instance.closedAt && (
        <ClosedLoc
          view={data}
          onDeleted={() =>
            void navigate(
              formScope === null
                ? responsesPath()
                : formResponsesPath(formScope),
              { replace: true, state: location.state },
            )
          }
        />
      )}
      <SegmentedToggle
        label="Vizualizare"
        options={VIEWS}
        value={mode}
        onChange={(next) =>
          setParams(
            (current) => {
              const updated = new URLSearchParams(current);
              if (next === 'rezumat') updated.delete('vedere');
              else updated.set('vedere', next);
              return updated;
            },
            { replace: true, state: location.state },
          )
        }
      />
      <LocAnswers key={data.instance.id} view={data} mode={mode} />
    </Page>
  );
}
