import { useId } from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Select } from '../../components/ui/select';
import { useCapability } from '../../lib/capabilities';
import type { InstanceMode } from '../../lib/schemas/form';
import { useForms } from '../../queries/forms';
import { INSTANCE_MODE_LABEL } from '../administrare/formulare/form-text';
import { formChangeNote, formKindNote } from './forms-text';

const NONE = 'none';

/** The Form an item carries now, as the edit form names it. */
export type PlacedForm = {
  formId: number;
  title: string;
  /** `null` when its loc could not be read. */
  mode: InstanceMode | null;
};

function Note({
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
          ? 'border-(--warning) bg-(--warning-050)'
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
 * the Forms the viewer may place (not archived), each with its kind, and
 * under it what happens to the answers — a single set goes to BC. Editing,
 * it says what a swap or a take-off does to the Form there now. Nothing is
 * placed until the item is saved. #1238 (Resources) uses it as it is, with
 * its own noun.
 *
 * `presence` (R67 §C, #1241) is an Event's Presence: a Form is required, and
 * only one made for separate answers is offered (`set_event_presence`
 * refuses the other kind). A swap there says nothing: before the first code
 * the Event's loc has no Responses, and afterwards the picker is locked.
 */
export function FormPicker({
  value,
  onChange,
  itemNoun = 'anunț',
  initial = null,
  presence = false,
  disabled = false,
  invalid = false,
  errorId,
}: {
  value: number | null;
  onChange: (formId: number | null) => void;
  /** The item in the notes: "doar ale acestui anunț". */
  itemNoun?: string;
  /** Editing: the Form the item carries now, as its loc names it. */
  initial?: PlacedForm | null;
  /** An Event's Presence: required, separate answers only. */
  presence?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** The id of the error under the picker, when there is one. */
  errorId?: string;
}) {
  const id = useId();
  const forms = useForms();
  const readsEverything = useCapability('manageRoles').data === true;
  const placeable = (forms.data ?? []).filter(
    (form) =>
      !form.archivedAt && (!presence || form.instanceMode === 'separate'),
  );
  const known = new Map<number, { title: string; mode: InstanceMode | null }>(
    placeable.map((form) => [
      form.id,
      { title: form.title, mode: form.instanceMode },
    ]),
  );
  // The Form there now stays on offer though archived or above the Level.
  if (initial && !known.has(initial.formId))
    known.set(initial.formId, { title: initial.title, mode: initial.mode });
  const initialMode = initial
    ? (known.get(initial.formId)?.mode ?? initial.mode)
    : null;
  const options = [
    { value: NONE, label: presence ? 'Alege formularul' : 'Fără formular' },
    ...[...known].map(([formId, form]) => ({
      value: String(formId),
      label: (
        <span className="grid min-w-0">
          <span className="truncate">{form.title}</span>
          {form.mode && (
            <span className="truncate text-xs text-muted-foreground">
              {INSTANCE_MODE_LABEL[form.mode]}
            </span>
          )}
        </span>
      ),
    })),
  ];
  const chosen = value === null ? undefined : known.get(value);
  const changing = !presence && initial !== null && value !== initial.formId;
  return (
    <div data-slot="form-picker" className="grid gap-1.5">
      <label htmlFor={`${id}-form`} className="text-sm font-medium">
        {presence ? 'Formular' : 'Formular (opțional)'}
      </label>
      <Select
        id={`${id}-form`}
        name="form_id"
        className="h-auto min-h-11 py-1.5"
        value={value === null ? NONE : String(value)}
        options={options}
        disabled={disabled || (forms.isPending && !initial)}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        aria-required={presence || undefined}
        onValueChange={(next) => onChange(next === NONE ? null : Number(next))}
      />
      {forms.isError && (
        <p role="alert" className="m-0 text-sm text-destructive">
          Nu am putut încărca formularele.
        </p>
      )}
      {chosen?.mode &&
        (chosen.mode === 'single' ? (
          <Note tone="warning" title="Răspunsurile merg la BC.">
            {formKindNote('single', itemNoun, readsEverything)}
          </Note>
        ) : (
          <Note tone="info" title="Răspunsuri separate.">
            {formKindNote('separate', itemNoun, readsEverything)}
          </Note>
        ))}
      {changing && <Note tone="warning">{formChangeNote(initialMode)}</Note>}
    </div>
  );
}
