import {
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type DragEvent,
  type FormEvent,
} from 'react';
import { cn } from 'cn';
import { Link, useLocation, useParams } from 'react-router';
import { Copy, Lock, MessageSquareText, Plus } from 'lucide-react';
import {
  BackLink,
  backLinkState,
  Page,
  PageHeader,
} from '../../../components/layout';
import { ErrorState, Loading } from '../../../components/states';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '../../../components/ui/alert';
import { Badge } from '../../../components/ui/badge';
import { Button, buttonVariants } from '../../../components/ui/button';
import { FieldError } from '../../../components/ui/field';
import { Input, Textarea } from '../../../components/ui/input';
import { InfoHint } from '../../../components/ui/info-hint';
import {
  RadioCard,
  RadioGroup,
  RadioGroupItem,
} from '../../../components/ui/radio-group';
import { Toast } from '../../../components/ui/toast';
import { Select } from '../../../components/ui/select';
import { useAuth } from '../../../lib/auth';
import { describeFailure } from '../../../lib/command-reasons';
import { MINIMUM_LEVEL_LADDER } from '../../../lib/minimum-level';
import {
  fieldForReason,
  FORM_LIMITS,
  formSchema,
  INSTANCE_MODES,
  type InstanceMode,
} from '../../../lib/schemas/form';
import { useCoarsePointer } from '../../../lib/use-coarse-pointer';
import { useFormValidation } from '../../../lib/use-form-validation';
import {
  useForm,
  useFormAction,
  useFormStates,
  useSaveForm,
  type FormDetail,
  type WordingChange,
} from '../../../queries/forms';
import { useFormInstances } from '../../../queries/form-answers';
import type { Group } from '../../../queries/reference';
import { formResponsesPath, locToRead } from '../../forms/form-paths';
import {
  copyQuestion,
  draftFromForm,
  emptyDraft,
  fingerprint,
  formInput,
  moveItem,
  newQuestion,
  type FormDraft,
  type QuestionDraft,
} from './form-draft';
import { FormDuplicateDialog } from './FormDuplicateDialog';
import {
  formGroupLabel,
  formGroupName,
  useFormWriteGroups,
} from './form-groups';
import {
  COPY_RECEIPT,
  formEditorPath,
  formReaders,
  FORMULARE_PATH,
  instanceModeHint,
  instanceModeLabel,
  useReceipt,
  type FormulareState,
} from './form-text';
import { QuestionCard, SheetCard, type DragHandlers } from './QuestionCard';
import { useLeaveGuard } from './use-leave-guard';

/**
 * The Minimum Levels a writer may set: none above their own (R69 decision
 * 2; the Moderator is exempt), and the stored one, which stays while they
 * leave it alone (#1269).
 */
function levelOptions(actorLevel: number, stored: number | null) {
  return MINIMUM_LEVEL_LADDER.filter(
    (rung) =>
      actorLevel >= 9 || rung.level <= actorLevel || rung.level === stored,
  ).map((rung) => ({ value: String(rung.level), label: rung.label }));
}

const CREATE_FAILED = 'Nu am putut crea formularul. Reîncearcă.';
const SAVE_FAILED = 'Nu am putut salva formularul. Reîncearcă.';

function BackToFormulare() {
  return <BackLink to={FORMULARE_PATH} label="Formulare" />;
}

/** Each saved question's earlier wordings and its options', newest first. */
function historyByQuestion(
  form: FormDetail | null,
): Map<number, WordingChange[]> {
  const byQuestion = new Map<number, WordingChange[]>();
  for (const question of form?.questions ?? []) {
    const changes = [
      ...question.wordingChanges,
      ...question.options.flatMap((option) => option.wordingChanges),
    ].sort(
      (a, b) =>
        Date.parse(b.changedAt) - Date.parse(a.changedAt) || b.id - a.id,
    );
    if (changes.length > 0) byQuestion.set(question.id, changes);
  }
  return byQuestion;
}

/**
 * Writing a Form (R67 §D page 2, Direction 1): one page of cards — the
 * title and description, the settings (the kind, which changes until the
 * Form is placed or answered, #1231, and the Minimum Level), then a card per
 * question — saved whole by `create_form` or `update_form`. A Form belongs
 * to a Group (R69): its writers are that Group's Managers and Responsibles,
 * those above them, BC and the Moderator. The route asks `managesAnyGroup`
 * (BC+ included); a Form the viewer does not write (no `form_states` row,
 * the server's sign) opens as a notice, not an editor. The Grup field lists
 * the Groups the writer writes in and locks with the kind. Once the Form
 * has a loc, Răspunsuri opens its newest one.
 *
 * Once the Form has a Response it is locked (decision 10): the page says why
 * and offers Duplică, and only the words can change. A question reworded
 * after the lock carries a mark with its earlier wording.
 */
export default function FormEditorScreen() {
  const { formId: param } = useParams();
  const formId = param && /^\d+$/.test(param) ? Number(param) : null;
  const editing = param !== undefined;
  const form = useForm(formId);
  const states = useFormStates(formId !== null);
  const writeGroups = useFormWriteGroups();

  // The Group is preselected when there is only one: the page waits for the
  // Groups the writer writes in before it starts the draft.
  if (!writeGroups.known)
    return (
      <Page aria-label="Formular">
        <Loading variant="page" label="Se încarcă formularul…" />
      </Page>
    );

  if (!editing)
    return (
      <FormEditor
        key="new"
        form={null}
        locked={false}
        inUse={false}
        reload={null}
        writeGroups={writeGroups.groups}
        groupsById={writeGroups.byId}
      />
    );

  if (formId === null || form.data === null)
    return (
      <Page>
        <BackToFormulare />
        <PageHeader title="Formular" />
        <p role="alert" className="m-0">
          Formularul nu există sau a fost șters.
        </p>
      </Page>
    );

  // Whether the Form has Responses decides what may change: without it the
  // page does not open, rather than open a locked Form as if it were free.
  // A refresh that fails once the page is open keeps the draft on screen.
  const formFailed = form.isError && form.data === undefined;
  const statesFailed = states.isError && states.data === undefined;
  if (formFailed || statesFailed)
    return (
      <Page>
        <BackToFormulare />
        <PageHeader title="Formular" />
        <ErrorState
          error={formFailed ? form.error : states.error}
          text="Nu am putut încărca formularul."
          onRetry={() => {
            if (formFailed) void form.refetch();
            if (statesFailed) void states.refetch();
          }}
          retrying={form.isFetching || states.isFetching}
        />
      </Page>
    );

  if (form.isPending || states.isPending)
    return (
      <Page aria-label="Formular">
        <Loading variant="page" label="Se încarcă formularul…" />
      </Page>
    );

  const state = states.data?.get(formId);
  // A Form just created is missing from the states read until its refetch
  // lands: wait for it rather than call the writer's own Form someone else's.
  if (state === undefined && states.isFetching)
    return (
      <Page aria-label="Formular">
        <Loading variant="page" label="Se încarcă formularul…" />
      </Page>
    );
  // Read but not written (R69): the server answers no state for it.
  if (state === undefined)
    return (
      <Page>
        <BackToFormulare />
        <PageHeader title={form.data.title} />
        <p role="status" className="m-0" data-slot="form-not-yours">
          {`${formOwner(form.data)} Îl pot schimba doar ${formReaders(form.data.organization)}.`}
        </p>
      </Page>
    );

  return (
    <FormEditor
      key={formId}
      form={form.data}
      locked={state.locked}
      inUse={state.inUse}
      writeGroups={writeGroups.groups}
      groupsById={writeGroups.byId}
      reload={async () => {
        // A failed read keeps the last data it had: that is not what was
        // stored, so it does not count as reading the save back.
        const read = await form.refetch();
        return read.isError ? null : (read.data ?? null);
      }}
    />
  );
}

function FormEditor({
  form,
  locked,
  inUse,
  reload,
  writeGroups,
  groupsById,
}: {
  /** The saved Form; `null` while a new one is written. */
  form: FormDetail | null;
  /** It has a Response (decision 10). */
  locked: boolean;
  /** An item carries one of its locuri. */
  inUse: boolean;
  /** Reads the saved Form again, after a save. */
  reload: (() => Promise<FormDetail | null>) | null;
  /** The Groups the writer writes Forms in (R69), in tree order. */
  writeGroups: readonly Group[];
  /** Every Group the viewer reads, to name the Form's own. */
  groupsById: ReadonlyMap<number, Group> | undefined;
}) {
  const formElementId = useId();
  const location = useLocation();
  const opened = useReceipt();
  const coarse = useCoarsePointer();
  const save = useSaveForm();
  const action = useFormAction();
  const actorLevel = useAuth().claims?.member_level ?? 0;
  const [draft, setDraft] = useState<FormDraft>(() =>
    form
      ? draftFromForm(form)
      : emptyDraft(
          writeGroups.length === 1 ? (writeGroups[0]?.id ?? null) : null,
        ),
  );
  const [duplicating, setDuplicating] = useState(false);
  const duplicateTrigger = useRef<HTMLElement | null>(null);
  const [saved, setSaved] = useState(() => fingerprint(draft));
  const [history, setHistory] = useState(() => historyByQuestion(form));
  const [receipt, setReceipt] = useState<string | null>(opened);
  const [failure, setFailure] = useState<string | null>(null);
  const [carried, setCarried] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const dirty = fingerprint(draft) !== saved;
  const guard = useLeaveGuard(dirty, FORMULARE_PATH);
  // The kind changes until the Form is placed or answered (#1231). Once it
  // is fixed the page shows, and the save sends, the stored kind.
  const kindFixed: KindFixed | null =
    form === null ? null : locked ? 'answered' : inUse ? 'placed' : null;
  const storedKind = form?.instanceMode;
  // The Group changes in the kind's window (R69 decision 4). Editing, the
  // Form's own Group stays on offer even where the browser does not count
  // it among the writer's: the field never silently empties.
  const ownGroup = form ? groupsById?.get(form.groupId) : undefined;
  const groupChoices =
    ownGroup && !writeGroups.some((group) => group.id === ownGroup.id)
      ? [ownGroup, ...writeGroups]
      : writeGroups;
  const chosenGroup =
    draft.groupId === null ? undefined : groupsById?.get(draft.groupId);
  // Who reads a single set, by the chosen Group; a saved Form's own read.
  const organization =
    chosenGroup?.is_organization ??
    (form !== null && draft.groupId === form.groupId && form.organization);
  // One value per draft: a message stays while the value it judged is the
  // same one, and a list (the questions, a question's options) is judged by
  // identity.
  const input = useMemo(
    () =>
      formInput(
        kindFixed && form
          ? { ...draft, instanceMode: form.instanceMode, groupId: form.groupId }
          : draft,
      ),
    [draft, kindFixed, form],
  );
  const validation = useFormValidation(formSchema, input, fieldForReason);
  const busy = save.isPending || action.isPending;
  const isNew = form === null;
  // A saved Form's Salvează shows only once something changed, and stays
  // while the save runs (2026-12-04); a new Form's Creează always shows.
  const showSave = isNew || dirty || save.isPending;
  // Răspunsuri from the Form itself (#1231): its newest loc with answers, or
  // its newest, once there is something to read there -- a single Form has
  // its one loc from the start.
  const locs = useFormInstances({ formId: form?.id ?? 0 }, form !== null);
  const newestLoc =
    form && (locked || inUse) ? locToRead(locs.data ?? []) : undefined;
  // While a save runs the draft holds still: what is read back (or the page
  // a new Form opens on) replaces it, and a change made meanwhile would be
  // lost without the page asking.
  const saving = useRef(false);

  function update(change: Partial<FormDraft>) {
    if (saving.current) return;
    setReceipt(null);
    setDraft((current) => ({ ...current, ...change }));
  }

  function setQuestions(next: (questions: QuestionDraft[]) => QuestionDraft[]) {
    if (saving.current) return;
    setReceipt(null);
    setDraft((current) => ({ ...current, questions: next(current.questions) }));
  }

  function move(from: number, to: number) {
    setQuestions((questions) => moveItem(questions, from, to));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // Enter in a field submits too: nothing changed, nothing to save.
    if (saving.current || !showSave) return;
    setFailure(null);
    if (!validation.validate()) return;
    saving.current = true;
    try {
      const id = await save.mutateAsync(
        form
          ? { kind: 'update', formId: form.id, values: input }
          : { kind: 'create', values: input },
      );
      if (!form) {
        const state: FormulareState = { receipt: 'Formularul a fost creat.' };
        guard.leave(formEditorPath(id), { replace: true, state });
        return;
      }
      // Read back what was stored: new questions and options get their ids.
      const fresh = (await reload?.()) ?? null;
      if (fresh) {
        const next = draftFromForm(fresh);
        setDraft(next);
        setSaved(fingerprint(next));
        setHistory(historyByQuestion(fresh));
      } else setSaved(fingerprint(draft));
      setReceipt('Modificările au fost salvate.');
    } catch (error) {
      // Under its field when the reason names one; over the save otherwise
      // (form_locked, a Form deleted meanwhile).
      validation.fail(error, isNew ? CREATE_FAILED : SAVE_FAILED);
    } finally {
      saving.current = false;
    }
  }

  function openCopy(copyId: number) {
    const state: FormulareState = { receipt: COPY_RECEIPT };
    guard.leave(formEditorPath(copyId), { state });
  }

  function duplicate(trigger: HTMLElement | null) {
    if (!form) return;
    guard.confirm(() => {
      setFailure(null);
      // R69: the copy's Group is asked of whoever writes in several.
      if (writeGroups.length !== 1) {
        duplicateTrigger.current = trigger;
        setDuplicating(true);
        return;
      }
      action.mutate(
        {
          action: 'duplicate',
          formId: form.id,
          groupId: writeGroups[0]?.id,
        },
        {
          onSuccess: openCopy,
          onError: (error) =>
            setFailure(
              describeFailure(
                error,
                'Nu am putut duplica formularul. Reîncearcă.',
              ).message,
            ),
        },
      );
    });
  }

  function dragHandlers(index: number): DragHandlers {
    return {
      enabled: !coarse && draft.questions.length > 1,
      carried: carried === index,
      target: carried !== null && target === index && carried !== index,
      onStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(index));
        const card = event.currentTarget.closest('[data-slot="question-card"]');
        if (card instanceof HTMLElement)
          event.dataTransfer.setDragImage?.(card, 24, 24);
        setCarried(index);
      },
      onEnd: () => {
        setCarried(null);
        setTarget(null);
      },
      onOver: (event: DragEvent<HTMLElement>) => {
        if (carried === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (target !== index) setTarget(index);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (carried === null) return;
        event.preventDefault();
        // The carried question takes the place of the one it lands on.
        move(carried, index);
        setCarried(null);
        setTarget(null);
      },
    };
  }

  const saveLabel = isNew
    ? save.isPending
      ? 'Se creează…'
      : 'Creează'
    : save.isPending
      ? 'Se salvează…'
      : 'Salvează';

  return (
    <Page width="reading">
      <BackToFormulare />
      <PageHeader
        title={form ? form.title : 'Formular nou'}
        badge={
          form?.archivedAt ? <Badge variant="secondary">Arhivat</Badge> : null
        }
        actions={
          <>
            {/* The answers, from the Form itself: its newest loc, with the
                back link returning here. Outline: Save is the one filled
                button on the page. */}
            {form && newestLoc && (
              <Link
                to={formResponsesPath(form.id, newestLoc.instanceId)}
                state={backLinkState(location, form.title)}
                className={cn(buttonVariants({ variant: 'outline' }))}
              >
                <MessageSquareText aria-hidden="true" />
                Răspunsuri
              </Link>
            )}
            {showSave && (
              <Button type="submit" form={formElementId} disabled={busy}>
                {saveLabel}
              </Button>
            )}
          </>
        }
      />

      {/* The copy's receipt names what to do next, so it stays on the page;
          the others only confirm. */}
      {receipt === COPY_RECEIPT && (
        <p
          role="status"
          className="m-0 text-sm text-emerald-700 dark:text-emerald-400"
        >
          {receipt}
        </p>
      )}

      {locked && (
        <Alert data-slot="form-locked">
          <Lock aria-hidden="true" />
          <AlertTitle>
            Întrebările sunt blocate: formularul are răspunsuri
          </AlertTitle>
          <AlertDescription className="grid gap-3">
            <p className="m-0">
              Poți corecta doar textele: titlul, descrierea, întrebările,
              etichetele scalei și variantele. Tipul, ordinea, variantele,
              Obligatoriu și nivelul minim rămân cum sunt. Ca să întrebi
              altceva, duplică formularul și schimbă copia.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={busy}
              onClick={(event) => duplicate(event.currentTarget)}
            >
              <Copy aria-hidden="true" />
              Duplică
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <form
        id={formElementId}
        noValidate
        onSubmit={(event) => void submit(event)}
        aria-label={form ? `Formularul ${form.title}` : 'Formular nou'}
        className="flex flex-col gap-3"
      >
        <SheetCard className="grid gap-4">
          <div className="grid gap-1.5">
            <label
              htmlFor={`${formElementId}-title`}
              className="text-sm font-semibold"
            >
              Titlu
            </label>
            <Input
              {...validation.field('title')}
              id={`${formElementId}-title`}
              value={draft.title}
              onChange={(event) => update({ title: event.target.value })}
            />
            <FieldError {...validation.errorProps('title')} />
          </div>
          <div className="grid gap-1.5">
            <label
              htmlFor={`${formElementId}-description`}
              className="text-sm font-semibold"
            >
              Descriere (opțional)
            </label>
            <Textarea
              {...validation.field('description')}
              id={`${formElementId}-description`}
              value={draft.description}
              onChange={(event) => update({ description: event.target.value })}
            />
            <FieldError {...validation.errorProps('description')} />
          </div>
          <p className="m-0 flex items-start gap-2 text-sm text-muted-foreground">
            <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            Numele, rolul și ora răspunsului le ia aplicația singură. Nu le mai
            cere în întrebări.
          </p>
        </SheetCard>

        <SheetCard className="grid gap-5">
          <GroupField
            id={`${formElementId}-group`}
            value={draft.groupId}
            choices={groupChoices}
            fixed={kindFixed}
            fixedName={
              form
                ? ownGroup
                  ? formGroupName(ownGroup)
                  : formGroupLabel(form)
                : null
            }
            field={validation.field('groupId', `${formElementId}-group-hint`)}
            error={validation.errorProps('groupId')}
            onChange={(groupId) => update({ groupId })}
          />
          <KindField
            draft={draft}
            fixed={kindFixed}
            organization={organization}
            storedKind={storedKind ?? null}
            slot={validation.slot('instanceMode')}
            error={validation.errorProps('instanceMode')}
            onChange={(instanceMode) => update({ instanceMode })}
          />
          <div className="grid gap-1.5 sm:max-w-xs">
            <div className="flex items-center gap-1">
              <label
                htmlFor={`${formElementId}-level`}
                className="text-sm font-semibold"
              >
                Nivel minim
              </label>
              <InfoHint
                label="Despre nivelul minim"
                id={`${formElementId}-level-hint`}
              >
                Cine are un rol în grupul formularului sau sub el și e cel puțin
                la acest nivel vede formularul și îl poate pune pe un anunț, un
                eveniment sau o resursă de acolo. Un formular OSUBB se poate
                pune oriunde. Cine răspunde ține de locul unde e pus.
              </InfoHint>
            </div>
            <Select
              {...validation.field('minLevel', `${formElementId}-level-hint`)}
              id={`${formElementId}-level`}
              value={String(draft.minLevel)}
              options={levelOptions(actorLevel, form?.minLevel ?? null)}
              disabled={locked}
              onValueChange={(level) => update({ minLevel: Number(level) })}
            />
            <FieldError {...validation.errorProps('minLevel')} />
          </div>
        </SheetCard>

        <section
          {...validation.slot('questions')}
          aria-label="Întrebări"
          className="flex flex-col gap-3"
        >
          <FieldError {...validation.errorProps('questions')} />
          {draft.questions.map((question, index) => (
            <QuestionCard
              key={question.key}
              question={question}
              index={index}
              count={draft.questions.length}
              locked={locked}
              coarse={coarse}
              history={
                question.id === null ? [] : (history.get(question.id) ?? [])
              }
              validation={validation}
              drag={dragHandlers(index)}
              onChange={(next) =>
                setQuestions((questions) =>
                  questions.map((current) =>
                    current.key === question.key ? next : current,
                  ),
                )
              }
              onMove={(to) => move(index, to)}
              onCopy={() =>
                setQuestions((questions) => [
                  ...questions.slice(0, index + 1),
                  copyQuestion(question),
                  ...questions.slice(index + 1),
                ])
              }
              onRemove={() =>
                setQuestions((questions) =>
                  questions.filter((current) => current.key !== question.key),
                )
              }
            />
          ))}
        </section>

        {!locked && draft.questions.length < FORM_LIMITS.questions && (
          <Button
            type="button"
            variant="outline"
            className="self-center"
            onClick={() =>
              setQuestions((questions) => [...questions, newQuestion()])
            }
          >
            <Plus aria-hidden="true" />
            Adaugă o întrebare
          </Button>
        )}

        {(validation.formError ?? failure) && (
          <p role="alert" className="m-0 text-sm text-destructive">
            {validation.formError ?? failure}
          </p>
        )}

        {showSave && (
          <div className="flex justify-end pt-2">
            <Button type="submit" variant="outline" disabled={busy}>
              {saveLabel}
            </Button>
          </div>
        )}
      </form>

      {receipt && receipt !== COPY_RECEIPT && (
        <Toast onClose={() => setReceipt(null)}>{receipt}</Toast>
      )}

      {form && (
        <FormDuplicateDialog
          form={duplicating ? form : null}
          groups={writeGroups}
          onOpenChange={(open) => {
            if (!open) setDuplicating(false);
          }}
          returnFocus={() => duplicateTrigger.current}
          onDuplicated={openCopy}
        />
      )}

      {guard.dialog}
    </Page>
  );
}

/** Why a Form's kind no longer changes (#1231). */
type KindFixed = 'answered' | 'placed';

const KIND_FIXED_REASON: Record<KindFixed, string> = {
  answered: 'nu se mai schimbă: formularul are răspunsuri',
  placed: 'nu se mai schimbă cât timp formularul e pus undeva',
};

/**
 * Where the answers go (decision 5, #1231): a choice the writer must make —
 * no default, each option a card that says what it means — and changes until
 * the Form is placed or answered. Then it is shown fixed, with why. The
 * cards are the product owner's call over DESIGN.md's segmented control: an
 * unpicked segment read as a bar, not as a choice still owed.
 */
function KindField({
  draft,
  fixed,
  organization,
  storedKind,
  slot,
  error,
  onChange,
}: {
  draft: FormDraft;
  fixed: KindFixed | null;
  /** The chosen Group is the Organization Group: a single set is BC's. */
  organization: boolean;
  /** The saved Form's kind; `null` for a new Form. */
  storedKind: InstanceMode | null;
  slot: { ref: (element: HTMLElement | null) => void };
  error: { id: string; children: string | undefined };
  onChange: (mode: InstanceMode) => void;
}) {
  const legendId = useId();
  const optionId = useId();
  if (fixed && storedKind)
    return (
      <div className="grid gap-2">
        <p className="m-0 text-sm font-semibold">
          Unde ajung răspunsurile{' '}
          <span className="font-normal text-muted-foreground">
            · {KIND_FIXED_REASON[fixed]}
          </span>
        </p>
        <p
          data-slot="form-kind"
          className="m-0 rounded-md bg-muted px-3 py-2.5 text-sm"
        >
          <strong>{instanceModeLabel(storedKind, organization)}.</strong>{' '}
          {instanceModeHint(storedKind, organization)}
        </p>
      </div>
    );
  return (
    <div {...slot} className="grid gap-2">
      <p id={legendId} className="m-0 text-sm font-semibold">
        Unde ajung răspunsurile{' '}
        <span className="font-normal text-muted-foreground">
          · se poate schimba până când formularul e pus undeva
        </span>
      </p>
      <RadioGroup
        aria-labelledby={legendId}
        aria-describedby={error.children ? error.id : undefined}
        aria-invalid={error.children ? true : undefined}
        value={draft.instanceMode}
        onValueChange={(value) => onChange(value as InstanceMode)}
        className="sm:grid-cols-2"
      >
        {INSTANCE_MODES.map((mode) => (
          <RadioCard key={mode} className="items-start">
            <RadioGroupItem
              value={mode}
              aria-labelledby={`${optionId}-${mode}-label`}
              aria-describedby={`${optionId}-${mode}-hint`}
              className="mt-0.5"
            />
            <span className="grid gap-0.5 text-sm">
              <span id={`${optionId}-${mode}-label`} className="font-medium">
                {instanceModeLabel(mode, organization)}
              </span>
              <span
                id={`${optionId}-${mode}-hint`}
                className="text-muted-foreground"
              >
                {instanceModeHint(mode, organization)}
              </span>
            </span>
          </RadioCard>
        ))}
      </RadioGroup>
      <FieldError {...error} />
    </div>
  );
}

/** Whose Form a reader opened (R69): its Group, by name where it is read. */
function formOwner(form: { groupName: string | null; organization: boolean }) {
  if (form.organization) return 'Formularul e al OSUBB.';
  return form.groupName
    ? `Formularul e al grupului ${form.groupName}.`
    : 'Formularul aparține altui grup.';
}

/**
 * **Grup** (R69, #1270): the Groups the writer writes Forms in, the
 * Organization Group (OSUBB) for BC and the Moderator only. It changes in
 * the kind's window and then shows fixed, with the kind's reason
 * (decision 4); the server checks both Groups again.
 */
function GroupField({
  id,
  value,
  choices,
  fixed,
  fixedName,
  field,
  error,
  onChange,
}: {
  id: string;
  value: number | null;
  choices: readonly Group[];
  fixed: KindFixed | null;
  /** The saved Form's Group as it is named; `null` for a new Form. */
  fixedName: string | null;
  /** The validation's props for the Select, the hint among its descriptions. */
  field: Omit<
    ComponentProps<typeof Select>,
    'value' | 'options' | 'onValueChange'
  >;
  error: { id: string; children: string | undefined };
  onChange: (groupId: number) => void;
}) {
  if (fixed && fixedName !== null)
    return (
      <div className="grid gap-2" data-slot="form-group-fixed">
        <p className="m-0 text-sm font-semibold">
          Grup{' '}
          <span className="font-normal text-muted-foreground">
            · {KIND_FIXED_REASON[fixed]}
          </span>
        </p>
        <p className="m-0 rounded-md bg-muted px-3 py-2.5 text-sm">
          {fixedName}
        </p>
      </div>
    );
  return (
    <div className="grid gap-1.5 sm:max-w-xs">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="text-sm font-semibold">
          Grup
        </label>
        <InfoHint label="Despre grupul formularului" id={`${id}-hint`}>
          Formularul îl scriu conducerea grupului și a grupurilor de deasupra
          lui, BC și Moderatorul. Se pune doar în grupul lui și în grupurile de
          sub el; un formular OSUBB, oriunde. Odată pus undeva, își păstrează
          grupul.
        </InfoHint>
      </div>
      <Select
        {...field}
        id={id}
        name="group_id"
        placeholder="Alege grupul"
        value={value === null ? '' : String(value)}
        options={choices.map((group) => ({
          value: String(group.id),
          label: formGroupName(group),
        }))}
        onValueChange={(next) => {
          if (next !== '') onChange(Number(next));
        }}
      />
      <FieldError {...error} />
    </div>
  );
}
