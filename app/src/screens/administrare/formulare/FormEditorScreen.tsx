import {
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { useParams } from 'react-router';
import { Copy, Lock, Plus } from 'lucide-react';
import { BackLink, Page, PageHeader } from '../../../components/layout';
import { ErrorState, Loading } from '../../../components/states';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '../../../components/ui/alert';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { FieldError } from '../../../components/ui/field';
import { Input, Textarea } from '../../../components/ui/input';
import { InfoHint } from '../../../components/ui/info-hint';
import { SegmentedRadio } from '../../../components/ui/segmented-radio';
import { Toast } from '../../../components/ui/toast';
import { Select } from '../../../components/ui/select';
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
import {
  COPY_RECEIPT,
  formEditorPath,
  FORMULARE_PATH,
  INSTANCE_MODE_HINT,
  INSTANCE_MODE_LABEL,
  useReceipt,
  type FormulareState,
} from './form-text';
import { QuestionCard, SheetCard, type DragHandlers } from './QuestionCard';
import { useLeaveGuard } from './use-leave-guard';

const LEVEL_OPTIONS = MINIMUM_LEVEL_LADDER.map((rung) => ({
  value: String(rung.level),
  label: rung.label,
}));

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
 * title and description, the settings (the kind, chosen once, and the Minimum
 * Level), then a card per question — saved whole by `create_form` or
 * `update_form`. BC and the Moderator only (the route asks `manageRoles`; the
 * server asks live level ≥ 6 again).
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

  if (!editing)
    return <FormEditor key="new" form={null} locked={false} reload={null} />;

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

  return (
    <FormEditor
      key={formId}
      form={form.data}
      locked={states.data?.get(formId)?.locked === true}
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
  reload,
}: {
  /** The saved Form; `null` while a new one is written. */
  form: FormDetail | null;
  locked: boolean;
  /** Reads the saved Form again, after a save. */
  reload: (() => Promise<FormDetail | null>) | null;
}) {
  const formElementId = useId();
  const opened = useReceipt();
  const coarse = useCoarsePointer();
  const save = useSaveForm();
  const action = useFormAction();
  const [draft, setDraft] = useState<FormDraft>(() =>
    form ? draftFromForm(form) : emptyDraft(),
  );
  const [saved, setSaved] = useState(() => fingerprint(draft));
  const [history, setHistory] = useState(() => historyByQuestion(form));
  const [receipt, setReceipt] = useState<string | null>(opened);
  const [failure, setFailure] = useState<string | null>(null);
  const [carried, setCarried] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const dirty = fingerprint(draft) !== saved;
  const guard = useLeaveGuard(dirty, FORMULARE_PATH);
  // One value per draft: a message stays while the value it judged is the
  // same one, and a list (the questions, a question's options) is judged by
  // identity.
  const input = useMemo(() => formInput(draft), [draft]);
  const validation = useFormValidation(formSchema, input, fieldForReason);
  const busy = save.isPending || action.isPending;
  const isNew = form === null;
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
    if (saving.current) return;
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

  function duplicate() {
    if (!form) return;
    guard.confirm(() => {
      setFailure(null);
      action.mutate(
        { action: 'duplicate', formId: form.id },
        {
          onSuccess: (copyId) => {
            const state: FormulareState = {
              receipt: COPY_RECEIPT,
            };
            guard.leave(formEditorPath(copyId), { state });
          },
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
          <Button type="submit" form={formElementId} disabled={busy}>
            {saveLabel}
          </Button>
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
              onClick={duplicate}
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
          <KindField
            draft={draft}
            isNew={isNew}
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
                Cine are un rol într-un grup și e cel puțin la acest nivel vede
                formularul și îl poate pune pe un anunț, un eveniment sau o
                resursă. Cine răspunde ține de locul unde e pus.
              </InfoHint>
            </div>
            <Select
              {...validation.field('minLevel', `${formElementId}-level-hint`)}
              id={`${formElementId}-level`}
              value={String(draft.minLevel)}
              options={LEVEL_OPTIONS}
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

        <div className="flex justify-end pt-2">
          <Button type="submit" variant="outline" disabled={busy}>
            {saveLabel}
          </Button>
        </div>
      </form>

      {receipt && receipt !== COPY_RECEIPT && (
        <Toast onClose={() => setReceipt(null)}>{receipt}</Toast>
      )}

      {guard.dialog}
    </Page>
  );
}

/**
 * Where the answers go (decision 5): chosen once, when the Form is created,
 * and shown read-only afterwards — `update_form` takes no kind.
 */
function KindField({
  draft,
  isNew,
  slot,
  error,
  onChange,
}: {
  draft: FormDraft;
  isNew: boolean;
  slot: { ref: (element: HTMLElement | null) => void };
  error: { id: string; children: string | undefined };
  onChange: (mode: InstanceMode) => void;
}) {
  const legendId = useId();
  if (!isNew && draft.instanceMode !== '')
    return (
      <div className="grid gap-2">
        <p className="m-0 text-sm font-semibold">
          Unde ajung răspunsurile{' '}
          <span className="font-normal text-muted-foreground">
            · ales la creare, nu se mai schimbă
          </span>
        </p>
        <p
          data-slot="form-kind"
          className="m-0 rounded-md bg-muted px-3 py-2.5 text-sm"
        >
          <strong>{INSTANCE_MODE_LABEL[draft.instanceMode]}.</strong>{' '}
          {INSTANCE_MODE_HINT[draft.instanceMode]}
        </p>
      </div>
    );
  return (
    <div {...slot} className="grid gap-2">
      <div className="flex items-center gap-1">
        <p id={legendId} className="m-0 text-sm font-semibold">
          Unde ajung răspunsurile{' '}
          <span className="font-normal text-muted-foreground">
            · se alege acum, o singură dată
          </span>
        </p>
        <InfoHint label="Despre unde ajung răspunsurile">
          <span className="grid gap-2">
            {INSTANCE_MODES.map((mode) => (
              <span key={mode}>
                <span className="font-semibold">
                  {INSTANCE_MODE_LABEL[mode]}.
                </span>{' '}
                {INSTANCE_MODE_HINT[mode]}
              </span>
            ))}
          </span>
        </InfoHint>
      </div>
      <SegmentedRadio<InstanceMode | ''>
        aria-labelledby={legendId}
        aria-describedby={error.children ? error.id : undefined}
        value={draft.instanceMode}
        onValueChange={(value) => onChange(value as InstanceMode)}
        options={INSTANCE_MODES.map((mode) => ({
          value: mode,
          label: INSTANCE_MODE_LABEL[mode],
        }))}
      />
      <FieldError {...error} />
    </div>
  );
}
