import {
  useEffect,
  useEffectEvent,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Select } from '../../components/ui/select';
import { useAuth } from '../../lib/auth';
import { useCapability } from '../../lib/capabilities';
import type { InstanceMode } from '../../lib/schemas/form';
import type { FormItemKind } from '../../queries/form-answers';
import { useForms, useFormStates } from '../../queries/forms';
import type { Group } from '../../queries/reference';
import {
  formReaches,
  mayPlaceForm,
} from '../administrare/formulare/form-groups';
import { instanceModeLabel } from '../administrare/formulare/form-text';
import { formChangeNote, formKindNote } from './forms-text';

const NONE = 'none';

/** A Form on offer; `organization` unknown for one the viewer cannot read. */
type Known = {
  title: string;
  mode: InstanceMode | null;
  organization: boolean | undefined;
};

/** Where a single set goes, by the Form's Group (R69 decision 5). */
function singleTitle(organization: boolean | undefined): string {
  if (organization === true) return 'Răspunsurile merg la BC.';
  if (organization === false)
    return 'Răspunsurile merg la conducerea grupului.';
  return 'Un singur set de răspunsuri.';
}

/** The Form an item carries now, as the edit form names it. */
export type PlacedForm = {
  formId: number;
  title: string;
  /** `null` when its loc could not be read. */
  mode: InstanceMode | null;
};

/** The picker's notes: what happens to the answers, or to the Form there now. */
export function FormPickerNote({
  tone,
  title,
  children,
}: {
  tone: 'info' | 'warning';
  title?: string;
  children: string;
}) {
  const Icon = tone === 'warning' ? TriangleAlert : Info;
  return (
    <p
      data-slot="form-picker-note"
      data-tone={tone}
      className={cn(
        'm-0 flex gap-2 rounded-md border px-3 py-2.5 text-sm',
        tone === 'warning'
          ? 'border-border bg-(--warning-050)'
          : 'border-border bg-muted/60',
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        {title && <strong>{title} </strong>}
        {children}
      </span>
    </p>
  );
}

/**
 * **Formular (opțional)** on an item's form (R67, #1235): none, or one of
 * the Forms the viewer may place (not archived) within the item's Group's
 * reach (R69 decision 2), each with its kind, and under it what happens to
 * the answers — a single set goes to its Form's readers. A Form left
 * outside the reach when the item's Group changes is taken off the choice,
 * with a note (R69, #1270); the server decides again. Editing,
 * it says what a swap or a take-off does to the Form there now. Nothing is
 * placed until the item is saved. A Resource that opens a Form (#1238)
 * needs one: `optional={false}` drops **Fără formular** and asks for a choice.
 *
 * `presence` (R67 §C, #1241) is an Event's Presence, which also needs one:
 * only Forms made for separate answers are offered (`set_event_presence`
 * refuses the other kind), and a swap says nothing — before the first code
 * the Event's loc has no Responses, and afterwards the picker is locked.
 */
export function FormPicker({
  value,
  onChange,
  itemKind = 'announcement',
  initial = null,
  optional = true,
  selectProps,
  error,
  presence = false,
  disabled = false,
  group,
}: {
  value: number | null;
  onChange: (formId: number | null) => void;
  /** The item in the notes: "doar ale acestui anunț", "acestei resurse". */
  itemKind?: FormItemKind;
  /** Editing: the Form the item carries now, as its loc names it. */
  initial?: PlacedForm | null;
  /** Whether the item may carry no Form (**Fără formular**). */
  optional?: boolean;
  /** The validation's props for the Select (its ref, blur, invalid state). */
  selectProps?: Omit<
    ComponentProps<typeof Select>,
    'id' | 'value' | 'options' | 'onValueChange'
  >;
  /** The field's error, under the Select. */
  error?: ReactNode;
  /** An Event's Presence: separate answers only, no change note. */
  presence?: boolean;
  disabled?: boolean;
  /**
   * The item's Group as its form has it now: only Forms within its reach
   * are offered. None chosen yet: every Form, and the choice decides.
   */
  group?: Pick<Group, 'path'> | null;
}) {
  const id = useId();
  const forms = useForms();
  // A single set is read by its Form's writers: the server's sign is a row
  // in `form_states`, asked only of someone who writes in some Group.
  const states = useFormStates(useCapability('managesAnyGroup').data === true);
  const reach = group ?? undefined;
  const actorLevel = useAuth().claims?.member_level ?? 0;
  const byId = new Map((forms.data ?? []).map((form) => [form.id, form]));
  const placeable = (forms.data ?? []).filter(
    (form) =>
      !form.archivedAt &&
      (!presence || form.instanceMode === 'separate') &&
      mayPlaceForm(form, actorLevel) &&
      formReaches(form, reach),
  );
  const known = new Map<number, Known>(
    placeable.map((form) => [
      form.id,
      {
        title: form.title,
        mode: form.instanceMode,
        organization: form.organization,
      },
    ]),
  );
  // The Form there now stays on offer though archived or above the Level,
  // unless it is outside the chosen Group's reach.
  const initialRow = initial ? byId.get(initial.formId) : undefined;
  if (
    initial &&
    !known.has(initial.formId) &&
    (initialRow === undefined || formReaches(initialRow, reach))
  )
    known.set(initial.formId, {
      title: initial.title,
      mode: initial.mode,
      organization: initialRow?.organization,
    });
  const initialMode = initial
    ? (known.get(initial.formId)?.mode ?? initial.mode)
    : null;
  // The chosen Form outside the reach (the item's Group just changed) is
  // taken off the choice. The last Form chosen is remembered, so the note
  // can say which and why while nothing replaced it.
  const chosenRow = value === null ? undefined : byId.get(value);
  const outsideId =
    chosenRow && !formReaches(chosenRow, reach) ? chosenRow.id : undefined;
  const [lastChosen, setLastChosen] = useState(value);
  if (value !== null && value !== lastChosen) setLastChosen(value);
  const lastRow = lastChosen === null ? undefined : byId.get(lastChosen);
  const cleared =
    value === null && lastRow && !formReaches(lastRow, reach)
      ? lastRow.title
      : null;
  const clear = useEffectEvent(() => onChange(null));
  useEffect(() => {
    if (outsideId !== undefined && !disabled) clear();
  }, [outsideId, disabled]);
  const options = [
    ...(optional ? [{ value: NONE, label: 'Fără formular' }] : []),
    ...[...known].map(([formId, form]) => ({
      value: String(formId),
      label: (
        <span className="grid min-w-0">
          <span className="truncate">{form.title}</span>
          {form.mode && (
            <span className="truncate text-xs text-muted-foreground">
              {form.mode === 'single' && form.organization === undefined
                ? 'Un singur set de răspunsuri'
                : instanceModeLabel(form.mode, form.organization === true)}
            </span>
          )}
        </span>
      ),
    })),
  ];
  const chosen = value === null ? undefined : known.get(value);
  const readsSet = value !== null && states.data?.has(value) === true;
  const changing = !presence && initial !== null && value !== initial.formId;
  return (
    <div data-slot="form-picker" className="grid gap-1.5">
      <label htmlFor={`${id}-form`} className="text-sm font-medium">
        {optional ? 'Formular (opțional)' : 'Formular'}
      </label>
      <Select
        id={`${id}-form`}
        name="form_id"
        className="h-auto min-h-11 py-1.5"
        placeholder="Alege un formular"
        {...selectProps}
        value={value === null ? (optional ? NONE : '') : String(value)}
        options={options}
        disabled={disabled || (forms.isPending && !initial)}
        onValueChange={(next) => {
          // A chosen Form that leaves the reach drops out of the list, and
          // the Select then reports its first option ("none", or another
          // Form where one is required): no choice of the member's. The
          // effect above takes the Form off instead.
          if (outsideId !== undefined) return;
          const formId = next === NONE || next === '' ? null : Number(next);
          if (formId === value) return;
          setLastChosen(formId);
          onChange(formId);
        }}
      />
      {error}
      {forms.isError && (
        <p role="alert" className="m-0 text-sm text-destructive">
          Nu am putut încărca formularele.
        </p>
      )}
      {cleared !== null && (
        <FormPickerNote tone="warning" title="Formularul a fost scos.">
          {`„${cleared}” aparține altui grup și nu poate fi pus în grupul ales. Alege alt formular sau alt grup.`}
        </FormPickerNote>
      )}
      {chosen?.mode &&
        (chosen.mode === 'single' ? (
          <FormPickerNote
            tone="warning"
            title={singleTitle(chosen.organization)}
          >
            {formKindNote('single', itemKind, readsSet, chosen.organization)}
          </FormPickerNote>
        ) : (
          <FormPickerNote tone="info" title="Răspunsuri separate.">
            {formKindNote('separate', itemKind, readsSet, chosen.organization)}
          </FormPickerNote>
        ))}
      {changing && (
        <FormPickerNote tone="warning">
          {formChangeNote(initialMode, initialRow?.organization)}
        </FormPickerNote>
      )}
    </div>
  );
}
