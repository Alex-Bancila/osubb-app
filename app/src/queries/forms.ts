import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { CommandError } from '../lib/command-reasons';
import type { Json } from '../lib/database.types';
import { parseOrRefuse } from '../lib/form-errors';
import {
  formSchema,
  INSTANCE_MODES,
  QUESTION_TYPES,
  type FormInput,
  type InstanceMode,
  type QuestionType,
} from '../lib/schemas/form';
import { supabase } from '../lib/supabase';
import { FORM_ITEM_KINDS, type FormItemKind } from './form-answers';
import { keys } from './keys';
import { readAllRows } from './read-all';

/**
 * Forms (R67, #1232/#1234; R69, #1269/#1270): what Administrare › Formulare
 * reads and the six commands a Form's writers use. A Form belongs to a
 * Group; its writers are that Group's Managers and Responsibles, those
 * above them, BC and the Moderator. The server decides who reads a Form
 * (`forms_read`) and who writes one (`form_states` answers a row per Form
 * the caller writes); the page only shows what came back.
 */

/** A Form as the list shows it. */
export type FormSummary = {
  id: number;
  title: string;
  description: string | null;
  instanceMode: InstanceMode;
  minLevel: number;
  archivedAt: string | null;
  updatedAt: string;
  questionCount: number;
  /** The Group the Form belongs to (R69). */
  groupId: number;
  /** Its name, when the viewer reads that Group. */
  groupName: string | null;
  /** The Organization Group's Form: BC's, placed anywhere (R69). */
  organization: boolean;
};

/** An earlier wording of a question's text, scale end label or option. */
export type WordingChange = {
  id: number;
  field: 'text' | 'scale_min_label' | 'scale_max_label' | 'label';
  previousText: string | null;
  changedAt: string;
};

export type FormOption = {
  id: number;
  position: number;
  label: string;
  wordingChanges: WordingChange[];
};

export type FormQuestion = {
  id: number;
  position: number;
  type: QuestionType;
  text: string;
  required: boolean;
  scaleMinLabel: string | null;
  scaleMaxLabel: string | null;
  options: FormOption[];
  wordingChanges: WordingChange[];
};

/** One Form with its questions, in order, for the editor. */
export type FormDetail = Omit<FormSummary, 'questionCount'> & {
  questions: FormQuestion[];
};

/** An item carrying one of a Form's instances now (#1231). */
export type FormPlace = {
  kind: FormItemKind;
  id: number;
  title: string;
  groupId: number | null;
};

/**
 * A Form the viewer writes, as `form_states()` reads it: answered, carried
 * by an item, and by which items, newest first (#1231). The read answers a
 * row for exactly the Forms the viewer writes (R69), so a row is also the
 * sign that Editează, Duplică, Arhivează and Șterge are theirs.
 */
export type FormState = {
  locked: boolean;
  inUse: boolean;
  places: FormPlace[];
};

function instanceMode(value: string): InstanceMode {
  return (INSTANCE_MODES as readonly string[]).includes(value)
    ? (value as InstanceMode)
    : 'separate';
}

function questionType(value: string): QuestionType {
  return (QUESTION_TYPES as readonly string[]).includes(value)
    ? (value as QuestionType)
    : 'short_text';
}

function wordingField(value: string): WordingChange['field'] {
  return value === 'scale_min_label' ||
    value === 'scale_max_label' ||
    value === 'label'
    ? value
    : 'text';
}

type RawWordingChange = {
  id: number;
  field: string;
  previous_text: string | null;
  changed_at: string;
};

/** Newest first: the mark opens on the wording just replaced. */
function readWordingChanges(
  rows: readonly RawWordingChange[] | null | undefined,
): WordingChange[] {
  return [...(rows ?? [])]
    .map((row) => ({
      id: row.id,
      field: wordingField(row.field),
      previousText: row.previous_text,
      changedAt: row.changed_at,
    }))
    .sort(
      (a, b) =>
        Date.parse(b.changedAt) - Date.parse(a.changedAt) || b.id - a.id,
    );
}

const SUMMARY_COLUMNS =
  'id,title,description,instance_mode,min_level,archived_at,updated_at,group_id,group:groups(name,is_organization)';

type RawGroup = { name: string; is_organization: boolean } | null;

/** The Form's Group as the page names it; a Group the viewer cannot read is unnamed. */
function readGroup(groupId: number, group: RawGroup) {
  return {
    groupId,
    groupName: group?.name ?? null,
    organization: group?.is_organization === true,
  };
}

export async function fetchForms(): Promise<FormSummary[]> {
  const rows = await readAllRows((from, to) =>
    supabase
      .from('forms')
      .select(`${SUMMARY_COLUMNS},form_questions(id)`)
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    instanceMode: instanceMode(row.instance_mode),
    minLevel: row.min_level,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
    questionCount: row.form_questions.length,
    ...readGroup(row.group_id, row.group),
  }));
}

/** The Forms the viewer reads: those they write, then those they may place. */
export function useForms() {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.list(viewerId),
    queryFn: viewerId ? fetchForms : skipToken,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `form_states().places`, read defensively: an entry the page cannot name is left out. */
function readPlaces(value: Json): FormPlace[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const { kind, id, title, group_id: groupId } = entry;
    if (
      !(FORM_ITEM_KINDS as readonly unknown[]).includes(kind) ||
      typeof id !== 'number' ||
      typeof title !== 'string'
    ) {
      return [];
    }
    return [
      {
        kind: kind as FormItemKind,
        id,
        title,
        groupId: typeof groupId === 'number' ? groupId : null,
      },
    ];
  });
}

export async function fetchFormStates(): Promise<Map<number, FormState>> {
  const rows = await readAllRows((from, to) =>
    supabase.rpc('form_states').order('form_id').range(from, to),
  );
  return new Map(
    rows.map((row) => [
      row.form_id,
      {
        locked: row.locked,
        inUse: row.in_use,
        places: readPlaces(row.places),
      },
    ]),
  );
}

/**
 * The Forms the viewer writes, each locked or in use and where it is placed
 * (R69: a Form's writers, not only BC). Asked only of someone who writes
 * in some Group; for anyone else the read is empty.
 */
export function useFormStates(enabled: boolean) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.states(viewerId),
    queryFn: viewerId && enabled ? fetchFormStates : skipToken,
  });
}

/** A Form's Group as copy names it; `null` for a Form the viewer cannot read. */
export type FormGroup = Pick<
  FormSummary,
  'groupId' | 'groupName' | 'organization'
>;

export async function fetchFormGroup(
  formId: number,
): Promise<FormGroup | null> {
  const { data, error } = await supabase
    .from('forms')
    .select('group_id,group:groups(name,is_organization)')
    .eq('id', formId)
    .maybeSingle();
  if (error) throw error;
  return data ? readGroup(data.group_id, data.group) : null;
}

/**
 * One Form's Group (R69, #1270): Răspunsuri names who reads a single set or
 * an archived Form's answers by it. Only the Form's writers and BC read
 * those notes, and they read the Form; anyone else gets `null`.
 */
export function useFormGroup(formId: number | null) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.group(formId ?? 0, viewerId),
    queryFn:
      viewerId && formId !== null ? () => fetchFormGroup(formId) : skipToken,
  });
}

export async function fetchForm(formId: number): Promise<FormDetail | null> {
  const { data, error } = await supabase
    .from('forms')
    .select(
      `${SUMMARY_COLUMNS},form_questions(id,position,type,text,required,scale_min_label,scale_max_label,form_wording_changes(id,field,previous_text,changed_at),form_question_options(id,position,label,form_wording_changes(id,field,previous_text,changed_at)))`,
    )
    .eq('id', formId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    title: data.title,
    description: data.description,
    instanceMode: instanceMode(data.instance_mode),
    minLevel: data.min_level,
    archivedAt: data.archived_at,
    updatedAt: data.updated_at,
    ...readGroup(data.group_id, data.group),
    questions: [...data.form_questions]
      .sort((a, b) => a.position - b.position)
      .map((question) => ({
        id: question.id,
        position: question.position,
        type: questionType(question.type),
        text: question.text,
        required: question.required,
        scaleMinLabel: question.scale_min_label,
        scaleMaxLabel: question.scale_max_label,
        wordingChanges: readWordingChanges(question.form_wording_changes),
        options: [...question.form_question_options]
          .sort((a, b) => a.position - b.position)
          .map((option) => ({
            id: option.id,
            position: option.position,
            label: option.label,
            wordingChanges: readWordingChanges(option.form_wording_changes),
          })),
      })),
  };
}

/** One Form for the editor; `null` once it is gone or out of reach. */
export function useForm(formId: number | null) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.detail(formId ?? 0, viewerId),
    queryFn: viewerId && formId !== null ? () => fetchForm(formId) : skipToken,
  });
}

/** A refused Form command, in the shared copy of `command-reasons.ts`. */
export class FormCommandError extends CommandError {}

const SAVE_FAILED = 'Nu am putut salva formularul. Reîncearcă.';

export type FormSave =
  | { kind: 'create'; values: FormInput }
  | { kind: 'update'; formId: number; values: FormInput };

/** `create_form` or `update_form`; the saved Form's id. */
export async function saveForm(save: FormSave): Promise<number> {
  const values = parseOrRefuse(formSchema, save.values, SAVE_FAILED);
  // The command's shape: a question or option without an id is new.
  const questions = values.questions.map((question) => ({
    ...(question.id === null ? {} : { id: question.id }),
    type: question.type,
    text: question.text,
    required: question.required,
    scale_min_label: question.scale_min_label,
    scale_max_label: question.scale_max_label,
    options: question.options.map((option) =>
      option.id === null
        ? { label: option.label }
        : { id: option.id, label: option.label },
    ),
  }));
  // The commands return the Form row itself, not a set.
  const result =
    save.kind === 'create'
      ? await supabase.rpc('create_form', {
          p_title: values.title,
          p_description: values.description ?? '',
          p_instance_mode: values.instanceMode,
          p_min_level: values.minLevel,
          p_questions: questions,
          p_group_id: values.groupId,
        })
      : await supabase.rpc('update_form', {
          p_form_id: save.formId,
          p_title: values.title,
          p_description: values.description ?? '',
          p_min_level: values.minLevel,
          p_questions: questions,
          // The same kind is no change; another one only before the Form is
          // placed or answered (#1231), else form_kind_locked.
          p_instance_mode: values.instanceMode,
          // The same Group is no change; another one only before the Form is
          // first placed (R69), else form_group_locked.
          p_group_id: values.groupId,
        });
  if (result.error) throw new FormCommandError(result.error, SAVE_FAILED);
  return result.data.id;
}

export function useSaveForm() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveForm,
    onSettled: () => client.invalidateQueries({ queryKey: keys.forms.all }),
  });
}

export type FormAction = 'duplicate' | 'archive' | 'unarchive' | 'delete';

const ACTION_COMMAND = {
  duplicate: 'duplicate_form',
  archive: 'archive_form',
  unarchive: 'unarchive_form',
  delete: 'delete_form',
} as const;

const ACTION_FAILED: Record<FormAction, string> = {
  duplicate: 'Nu am putut duplica formularul. Reîncearcă.',
  archive: 'Nu am putut arhiva formularul. Reîncearcă.',
  unarchive: 'Nu am putut dezarhiva formularul. Reîncearcă.',
  delete: 'Nu am putut șterge formularul. Reîncearcă.',
};

/**
 * Duplică, Arhivează, Dezarhivează or Șterge; the Form it returned. Duplică
 * puts the copy in `groupId` (R69), the original's Group when none is given.
 */
export async function runFormAction({
  action,
  formId,
  groupId,
}: {
  action: FormAction;
  formId: number;
  groupId?: number;
}): Promise<number> {
  const { data, error } =
    action === 'duplicate'
      ? await supabase.rpc('duplicate_form', {
          p_form_id: formId,
          ...(groupId === undefined ? {} : { p_group_id: groupId }),
        })
      : await supabase.rpc(ACTION_COMMAND[action], { p_form_id: formId });
  if (error) throw new FormCommandError(error, ACTION_FAILED[action]);
  return data.id;
}

export function useFormAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: runFormAction,
    onSettled: () => client.invalidateQueries({ queryKey: keys.forms.all }),
  });
}
