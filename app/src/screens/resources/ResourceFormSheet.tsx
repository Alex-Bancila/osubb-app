import { useId, useState, type FormEvent } from 'react';
import { Info } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { FieldError } from '../../components/ui/field';
import { FormSheet, FormSheetFooter } from '../../components/ui/form-sheet';
import { Input, Textarea } from '../../components/ui/input';
import { SegmentedRadio } from '../../components/ui/segmented-radio';
import { Select } from '../../components/ui/select';
import { useAuth } from '../../lib/auth';
import {
  GROUP_MINIMUM_LEVELS,
  minimumLevelOptions,
  minimumLevelText,
} from '../../lib/minimum-level';
import {
  fieldForReason,
  resourceFailure,
  resourceSchema,
  type ResourceTarget,
} from '../../lib/schemas/resource';
import { useFormValidation } from '../../lib/use-form-validation';
import type { Group } from '../../queries/reference';
import { useForms } from '../../queries/forms';
import { useSaveResource, type Resource } from '../../queries/resources';
import { FormPicker, FormPickerNote } from '../forms/FormPicker';
import { formChangeNote } from '../forms/forms-text';
import { resourceGroupName } from './resource-groups';

const TARGETS: ReadonlyArray<{ value: ResourceTarget; label: string }> = [
  // "Un link", never "o adresă", which reads as a street's (2026-12-04).
  { value: 'url', label: 'Un link' },
  { value: 'form', label: 'Un formular' },
];

type Draft = {
  groupId: number | null;
  title: string;
  description: string;
  target: ResourceTarget;
  url: string;
  formId: number | null;
  minLevel: number;
};

function draftFrom(
  resource: Resource | null,
  groups: readonly Group[],
  presetFormId: number | null,
): Draft {
  if (resource)
    return {
      groupId: resource.groupId,
      title: resource.title,
      description: resource.description ?? '',
      target: resource.form ? 'form' : 'url',
      url: resource.url ?? '',
      formId: resource.form?.formId ?? null,
      minLevel: resource.minLevel,
    };
  // One Group to write in is chosen for them; its Minimum Level is the floor.
  const only = groups.length === 1 ? groups[0] : undefined;
  return {
    groupId: only?.id ?? null,
    title: '',
    description: '',
    target: presetFormId === null ? 'url' : 'form',
    url: '',
    formId: presetFormId,
    minLevel: only?.min_level ?? 0,
  };
}

/**
 * **Resursă nouă** and **Editează resursa** (R67 §B, §D page 6): the Group,
 * a title, an optional plain description, what it opens — an address or a
 * Form, with the note that a single set of answers goes to BC — and who sees
 * it (the Minimum Level, never below the Group's or above the viewer's).
 * `groups` are only those the viewer writes in: never the Organization
 * Group below BC. `presetFormId` is **Postează în Resurse** from Formulare
 * (decision 14): the form opens with that Form chosen, and nothing is
 * placed until it is saved. The page keys the sheet per opening, so each
 * opening starts from the Resource (or from empty), and the form stays drawn
 * while the sheet slides away.
 */
export function ResourceFormSheet({
  open,
  onOpenChange,
  resource,
  groups,
  groupsById,
  presetFormId = null,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The Resource being edited; `null` for a new one. */
  resource: Resource | null;
  /** The Groups the viewer writes Resources in. */
  groups: readonly Group[];
  /** Every Group the viewer reads, to name the edited Resource's own. */
  groupsById: ReadonlyMap<number, Group> | undefined;
  presetFormId?: number | null;
  onSaved: (receipt: string) => void;
}) {
  const save = useSaveResource();
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={resource ? 'Editează resursa' : 'Resursă nouă'}
      busy={save.isPending}
    >
      <ResourceForm
        resource={resource}
        groups={groups}
        groupsById={groupsById}
        presetFormId={presetFormId}
        save={save}
        onCancel={() => onOpenChange(false)}
        onSaved={onSaved}
      />
    </FormSheet>
  );
}

function ResourceForm({
  resource,
  groups,
  groupsById,
  presetFormId,
  save,
  onCancel,
  onSaved,
}: {
  resource: Resource | null;
  groups: readonly Group[];
  groupsById: ReadonlyMap<number, Group> | undefined;
  presetFormId: number | null;
  save: ReturnType<typeof useSaveResource>;
  onCancel: () => void;
  onSaved: (receipt: string) => void;
}) {
  const id = useId();
  const { claims } = useAuth();
  const actorLevel = claims?.member_level ?? 0;
  const [draft, setDraft] = useState<Draft>(() =>
    draftFrom(resource, groups, presetFormId),
  );
  const update = (patch: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const form = useFormValidation(resourceSchema, draft, fieldForReason);

  // Editing, the Resource's own Group stays on offer even where the browser
  // does not count it among theirs: the picker never silently empties, and
  // the server decides.
  const current = resource ? groupsById?.get(resource.groupId) : undefined;
  const offered =
    current && !groups.some((each) => each.id === current.id)
      ? [current, ...groups]
      : groups;
  const group = offered.find((each) => each.id === draft.groupId);
  const floor = group?.min_level ?? 0;
  const levels = minimumLevelOptions(
    GROUP_MINIMUM_LEVELS,
    (level) => level >= floor && (actorLevel >= 9 || level <= actorLevel),
  );
  const levelOptions = levels.some((choice) => choice.level === draft.minLevel)
    ? levels
    : [
        ...levels,
        { level: draft.minLevel, label: minimumLevelText(draft.minLevel) },
      ];
  const placedForm = resource?.form
    ? {
        formId: resource.form.formId,
        title: resource.form.title,
        mode: resource.form.mode,
      }
    : null;
  // The Form chosen from Formulare, said once above the fields.
  const forms = useForms();
  const presetTitle =
    presetFormId !== null &&
    draft.target === 'form' &&
    draft.formId === presetFormId
      ? forms.data?.find((each) => each.id === presetFormId)?.title
      : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = form.validate();
    if (!values) return;
    try {
      await save.mutateAsync({ id: resource?.id ?? null, input: values });
      onSaved(
        resource ? 'Resursa a fost salvată.' : 'Resursa a fost adăugată.',
      );
    } catch (cause) {
      form.fail(
        resourceFailure(cause),
        resource
          ? 'Nu am putut salva resursa. Reîncearcă.'
          : 'Nu am putut adăuga resursa. Reîncearcă.',
      );
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-1 flex-col gap-5"
    >
      {presetTitle && (
        <p
          data-slot="form-preset"
          className="m-0 flex gap-2 rounded-md border border-border bg-muted/60 px-3 py-2.5 text-sm"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            Din Formulare: „{presetTitle}” e deja ales. Nimic nu se publică până
            nu salvezi resursa.
          </span>
        </p>
      )}
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-group`} className="text-sm font-medium">
          Grup
        </label>
        <Select
          id={`${id}-group`}
          name="group_id"
          value={draft.groupId === null ? '' : String(draft.groupId)}
          placeholder="Alege grupul"
          options={offered.map((each) => ({
            value: String(each.id),
            label: resourceGroupName(each),
          }))}
          onValueChange={(value) => {
            const next = offered.find((each) => String(each.id) === value);
            if (!next) return;
            update({
              groupId: next.id,
              // The Minimum Level never stays below the new Group's.
              minLevel: Math.max(draft.minLevel, next.min_level),
            });
          }}
          {...form.field('groupId')}
        />
        <FieldError {...form.errorProps('groupId')} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-title`} className="text-sm font-medium">
          Titlu
        </label>
        <Input
          id={`${id}-title`}
          name="title"
          required
          value={draft.title}
          onChange={(event) => update({ title: event.target.value })}
          {...form.field('title')}
        />
        <FieldError {...form.errorProps('title')} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-description`} className="text-sm font-medium">
          Descriere (opțional)
        </label>
        <Textarea
          id={`${id}-description`}
          name="description"
          value={draft.description}
          onChange={(event) => update({ description: event.target.value })}
          className="min-h-20 [field-sizing:content]"
          {...form.field('description')}
        />
        <FieldError {...form.errorProps('description')} />
      </div>
      <div className="grid gap-1.5">
        <span id={`${id}-target`} className="text-sm font-medium">
          Ce se deschide
        </span>
        <SegmentedRadio
          aria-labelledby={`${id}-target`}
          name="target"
          options={TARGETS}
          value={draft.target}
          onValueChange={(target) => update({ target })}
        />
      </div>
      {draft.target === 'url' ? (
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-url`} className="text-sm font-medium">
            Linkul
          </label>
          <Input
            id={`${id}-url`}
            name="url"
            type="url"
            inputMode="url"
            autoComplete="url"
            placeholder="https://"
            value={draft.url}
            onChange={(event) => update({ url: event.target.value })}
            {...form.field('url')}
          />
          <FieldError {...form.errorProps('url')} />
          {placedForm && (
            <FormPickerNote tone="warning">
              {formChangeNote(
                placedForm.mode,
                forms.data?.find((each) => each.id === placedForm.formId)
                  ?.organization,
              )}
            </FormPickerNote>
          )}
        </div>
      ) : (
        <FormPicker
          value={draft.formId}
          onChange={(formId) => update({ formId })}
          itemKind="resource"
          optional={false}
          initial={placedForm}
          // R69: only Forms within the Resource's Group's reach.
          group={group}
          selectProps={form.field('formId')}
          error={<FieldError {...form.errorProps('formId')} />}
        />
      )}
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-min-level`} className="text-sm font-medium">
          Cine o vede
        </label>
        <Select
          id={`${id}-min-level`}
          name="min_level"
          value={String(draft.minLevel)}
          options={levelOptions.map((choice) => ({
            value: String(choice.level),
            label: choice.label,
          }))}
          onValueChange={(level) => update({ minLevel: Number(level) })}
          {...form.field('minLevel')}
        />
        <FieldError {...form.errorProps('minLevel')} />
      </div>
      <FieldError>{form.formError}</FieldError>
      <FormSheetFooter>
        <Button
          type="button"
          variant="outline"
          disabled={save.isPending}
          onClick={onCancel}
        >
          Renunță
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending
            ? 'Se salvează…'
            : resource
              ? 'Salvează'
              : 'Adaugă resursa'}
        </Button>
      </FormSheetFooter>
    </form>
  );
}
