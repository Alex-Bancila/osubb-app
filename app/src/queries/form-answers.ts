import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { CommandError } from '../lib/command-reasons';
import type { Json } from '../lib/database.types';
import {
  INSTANCE_MODES,
  QUESTION_TYPES,
  type InstanceMode,
  type QuestionType,
} from '../lib/schemas/form';
import { supabase } from '../lib/supabase';
import type { WordingChange } from './forms';
import { keys } from './keys';
import { readAllRows } from './read-all';

/**
 * Answering a Form and reading its answers (R67, #1235), over the #1233
 * server. A Form Instance is a **loc**: one use of a Form on one item, with
 * its own Responses (decision 4). Every read here is decided by the server
 * once per loc — `form_instance_list`, `form_instance_view`,
 * `form_instance_results` — or by the read policies of `form_responses` and
 * `form_answers`; the page shows what came back and never adds anything up
 * across locuri.
 */

/**
 * The kinds of item a Form sits on that this page knows, each with its own
 * address parameter in `screens/forms/form-paths.ts`: an Announcement
 * (#1235), a Resource (#1238), and an Event, which carries its Form through
 * Presence (#1239, #1242).
 */
export type FormItemKind = 'announcement' | 'resource' | 'event';

export const FORM_ITEM_KINDS: readonly FormItemKind[] = [
  'announcement',
  'resource',
  'event',
];

/** The item a Member opened the Form from (`p_via_kind`, `p_via_id`). */
export type FormVia = { kind: FormItemKind; id: number };

function itemKind(value: unknown): FormItemKind | null {
  return (FORM_ITEM_KINDS as readonly unknown[]).includes(value)
    ? (value as FormItemKind)
    : null;
}

function instanceMode(value: unknown): InstanceMode {
  return (INSTANCE_MODES as readonly unknown[]).includes(value)
    ? (value as InstanceMode)
    : 'separate';
}

function questionType(value: unknown): QuestionType {
  return (QUESTION_TYPES as readonly unknown[]).includes(value)
    ? (value as QuestionType)
    : 'short_text';
}

/* ------------------------------------------------------------------------ */
/* The locuri the viewer reads                                               */
/* ------------------------------------------------------------------------ */

/** One loc in the picker (`form_instance_list`). */
export type FormInstanceSummary = {
  instanceId: number;
  formId: number;
  formTitle: string;
  instanceMode: InstanceMode;
  /** The item's name; null for a single set, shown under the Form's title. */
  label: string | null;
  groupId: number | null;
  closedAt: string | null;
  answersStoppedAt: string | null;
  createdAt: string;
  /**
   * The loc's own date, which the list runs newest first by: an Event's start
   * for a loc on an Event, otherwise when its Form was placed (2026-12-04).
   */
  datedAt: string;
  /**
   * When its Form was archived, its Responses with it; null while active.
   * Only BC and the Moderator are ever given an archived Form's loc.
   */
  formArchivedAt: string | null;
  /** This loc's own Responses, never a figure across locuri. */
  responseCount: number;
  /** The item carrying a separate loc now; null once it is closed. */
  item: FormVia | null;
};

export type FormInstanceFilters = { groupId?: number; formId?: number };

export async function fetchFormInstances(
  filters: FormInstanceFilters = {},
): Promise<FormInstanceSummary[]> {
  const args: { p_group_id?: number; p_form_id?: number } = {};
  if (filters.groupId !== undefined) args.p_group_id = filters.groupId;
  if (filters.formId !== undefined) args.p_form_id = filters.formId;
  const rows = await readAllRows((from, to) =>
    supabase
      .rpc('form_instance_list', args)
      .order('dated_at', { ascending: false })
      .order('instance_id', { ascending: false })
      .range(from, to),
  );
  // The generated type of a table-returning function marks every column as
  // never null; a single set has no label, Group or item.
  return rows.map((row) => {
    const kind = itemKind(row.item_kind as unknown);
    const itemId = row.item_id as number | null;
    return {
      instanceId: row.instance_id,
      formId: row.form_id,
      formTitle: row.form_title,
      instanceMode: instanceMode(row.instance_mode),
      label: (row.label as string | null) ?? null,
      groupId: (row.group_id as number | null) ?? null,
      closedAt: (row.closed_at as string | null) ?? null,
      answersStoppedAt: (row.answers_stopped_at as string | null) ?? null,
      createdAt: row.created_at,
      datedAt: row.dated_at,
      formArchivedAt: (row.form_archived_at as string | null) ?? null,
      responseCount: row.response_count ?? 0,
      item: kind && itemId !== null ? { kind, id: itemId } : null,
    };
  });
}

/**
 * Every loc whose Responses the viewer reads: all of them for BC and the
 * Moderator; for a manager only the open separate locuri on their own
 * items, a Form above their Level included (decisions 4 and 6).
 */
export function useFormInstances(
  filters: FormInstanceFilters = {},
  enabled = true,
) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.instances(viewerId, filters),
    queryFn:
      viewerId && enabled ? () => fetchFormInstances(filters) : skipToken,
  });
}

/* ------------------------------------------------------------------------ */
/* One loc                                                                    */
/* ------------------------------------------------------------------------ */

export type InstanceOption = {
  id: number;
  position: number;
  label: string;
  /** Earlier wordings, for the readers of its Responses; empty otherwise. */
  reworded: WordingChange[];
};

export type InstanceQuestion = {
  id: number;
  position: number;
  type: QuestionType;
  text: string;
  required: boolean;
  scaleMinLabel: string | null;
  scaleMaxLabel: string | null;
  reworded: WordingChange[];
  options: InstanceOption[];
};

/** One answer as sent: a text, the chosen options, or a scale. */
export type GivenAnswer = {
  questionId: number;
  text: string | null;
  scale: number | null;
  optionIds: number[];
};

export type OwnResponse = {
  id: number;
  sentAt: string;
  roleAt: string;
  answers: GivenAnswer[];
};

/** An item carrying the loc now that the viewer reads. */
export type InstanceItem = FormVia & {
  title: string;
  groupId: number;
  /**
   * `approved` once it takes answers (a Cerere de aprobare waits); `null`
   * for a Resource, which is never one.
   */
  approvalStatus: string | null;
  /**
   * An Event only (#1239): until when a Member present sends its Form, and
   * whether the viewer is present (taken off the list counts as not).
   */
  formOpenUntil?: string | null;
  present?: boolean;
};

/** One loc as the answer page and Răspunsuri need it (`form_instance_view`). */
export type FormInstanceView = {
  instance: {
    id: number;
    formId: number;
    label: string | null;
    groupId: number | null;
    closedAt: string | null;
    answersStoppedAt: string | null;
    createdAt: string;
  };
  form: {
    id: number;
    title: string;
    description: string | null;
    instanceMode: InstanceMode;
    /** Archived with its Responses: no loc of it takes an answer. */
    archivedAt: string | null;
  };
  questions: InstanceQuestion[];
  items: InstanceItem[];
  /** The viewer may send a Response now. */
  canAnswer: boolean;
  /** The viewer reads this loc's Responses: the Răspunsuri link. */
  canReadResponses: boolean;
  /** The viewer may stop and resume its answers. */
  canManageAnswers: boolean;
  /** This loc's Responses, for its readers; null for anyone else. */
  responseCount: number | null;
  ownResponse: OwnResponse | null;
};

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function wordingField(value: unknown): WordingChange['field'] {
  return value === 'scale_min_label' ||
    value === 'scale_max_label' ||
    value === 'label'
    ? value
    : 'text';
}

/** Newest first, as the editor lists them: the mark opens on the last change. */
function readReworded(value: unknown): WordingChange[] {
  return asArray(value)
    .map((raw, index) => {
      const change = asRecord(raw);
      return {
        // The view sends no id: the order it sends is stable.
        id: index,
        field: wordingField(change.field),
        previousText: asString(change.previous_text),
        changedAt: asString(change.changed_at) ?? '',
      };
    })
    .sort(
      (a, b) =>
        Date.parse(b.changedAt) - Date.parse(a.changedAt) || b.id - a.id,
    );
}

function readGivenAnswers(value: unknown): GivenAnswer[] {
  return asArray(value).map((raw) => {
    const answer = asRecord(raw);
    return {
      questionId: asNumber(answer.question_id) ?? 0,
      text: asString(answer.text),
      scale: asNumber(answer.scale),
      optionIds: asArray(answer.option_ids)
        .map(asNumber)
        .filter((id): id is number => id !== null),
    };
  });
}

/** The questions in order, each with its options in order and earlier wordings. */
function readQuestions(value: unknown): InstanceQuestion[] {
  return asArray(value)
    .map((raw) => {
      const question = asRecord(raw);
      return {
        id: asNumber(question.id) ?? 0,
        position: asNumber(question.position) ?? 0,
        type: questionType(question.type),
        text: asString(question.text) ?? '',
        required: question.required === true,
        scaleMinLabel: asString(question.scale_min_label),
        scaleMaxLabel: asString(question.scale_max_label),
        reworded: readReworded(question.reworded),
        options: asArray(question.options)
          .map((rawOption) => {
            const option = asRecord(rawOption);
            return {
              id: asNumber(option.id) ?? 0,
              position: asNumber(option.position) ?? 0,
              label: asString(option.label) ?? '',
              reworded: readReworded(option.reworded),
            };
          })
          .sort((a, b) => a.position - b.position),
      };
    })
    .sort((a, b) => a.position - b.position);
}

/** The view's JSON in the page's shape; exported for its tests. */
export function readFormInstanceView(data: Json): FormInstanceView {
  const root = asRecord(data);
  const instance = asRecord(root.instance);
  const form = asRecord(root.form);
  const own = root.own_response === null ? null : asRecord(root.own_response);
  return {
    instance: {
      id: asNumber(instance.id) ?? 0,
      formId: asNumber(instance.form_id) ?? 0,
      label: asString(instance.label),
      groupId: asNumber(instance.group_id),
      closedAt: asString(instance.closed_at),
      answersStoppedAt: asString(instance.answers_stopped_at),
      createdAt: asString(instance.created_at) ?? '',
    },
    form: {
      id: asNumber(form.id) ?? 0,
      title: asString(form.title) ?? '',
      description: asString(form.description),
      instanceMode: instanceMode(form.instance_mode),
      archivedAt: asString(form.archived_at),
    },
    questions: readQuestions(root.questions),
    items: asArray(root.items).flatMap((raw) => {
      const item = asRecord(raw);
      const kind = itemKind(item.kind);
      const id = asNumber(item.id);
      if (!kind || id === null) return [];
      const base = {
        kind,
        id,
        title: asString(item.title) ?? '',
        groupId: asNumber(item.group_id) ?? 0,
        approvalStatus: asString(item.approval_status),
      };
      return [
        kind === 'event'
          ? {
              ...base,
              formOpenUntil: asString(item.form_open_until),
              present: item.present === true,
            }
          : base,
      ];
    }),
    canAnswer: root.can_answer === true,
    canReadResponses: root.can_read_responses === true,
    canManageAnswers: root.can_manage_answers === true,
    responseCount: asNumber(root.response_count),
    ownResponse: own
      ? {
          id: asNumber(own.id) ?? 0,
          sentAt: asString(own.sent_at) ?? '',
          roleAt: asString(own.role_at) ?? '',
          answers: readGivenAnswers(own.answers),
        }
      : null,
  };
}

/** Unknown, or out of the viewer's reach: one answer for both. */
function isNotFound(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'PT404';
}

/** One loc; `null` when it is gone or the viewer may not open it. */
export async function fetchFormInstanceView(
  instanceId: number,
): Promise<FormInstanceView | null> {
  const { data, error } = await supabase.rpc('form_instance_view', {
    p_instance_id: instanceId,
  });
  if (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  return readFormInstanceView(data);
}

export function useFormInstanceView(instanceId: number | null) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.instance(instanceId ?? 0, viewerId),
    queryFn:
      viewerId && instanceId !== null
        ? () => fetchFormInstanceView(instanceId)
        : skipToken,
  });
}

/* ------------------------------------------------------------------------ */
/* The download (R70, #1279)                                                  */
/* ------------------------------------------------------------------------ */

/** One loc in a download. */
export type ExportLoc = {
  id: number;
  /** Its item's title; null for a single set's one loc. */
  label: string | null;
  groupId: number | null;
  closedAt: string | null;
  /** The Event whose Presence carries this loc; null for any other loc. */
  eventId: number | null;
  /**
   * The viewer reads that Event's list of those present
   * (`event_presence_entries_read`): the file may say who was taken off it.
   */
  presenceReadable: boolean;
};

/** One Response in a download, with its answers. */
export type ExportResponse = {
  id: number;
  instanceId: number;
  memberId: string;
  roleAt: string;
  /** A single set only: the Groups then, named while they exist. */
  groupsAt: { id: number; name: string | null }[] | null;
  via: FormVia | null;
  viaLabel: string | null;
  sentAt: string;
  /**
   * On a Presence loc whose list the viewer reads, whether the Member was
   * taken off it (R67 decision 21); null anywhere else: not known.
   */
  presenceRemoved: boolean | null;
  answers: GivenAnswer[];
};

/** Everything a file of a Form's Responses holds (`form_responses_export`). */
export type FormResponsesExport = {
  form: {
    id: number;
    title: string;
    instanceMode: InstanceMode;
    archivedAt: string | null;
  };
  questions: InstanceQuestion[];
  locs: ExportLoc[];
  /** Oldest first. */
  responses: ExportResponse[];
};

/** The download's JSON in the app's shape; exported for its tests. */
export function readFormResponsesExport(data: Json): FormResponsesExport {
  const root = asRecord(data);
  const form = asRecord(root.form);
  return {
    form: {
      id: asNumber(form.id) ?? 0,
      title: asString(form.title) ?? '',
      instanceMode: instanceMode(form.instance_mode),
      archivedAt: asString(form.archived_at),
    },
    questions: readQuestions(root.questions),
    locs: asArray(root.locs).map((raw) => {
      const loc = asRecord(raw);
      return {
        id: asNumber(loc.id) ?? 0,
        label: asString(loc.label),
        groupId: asNumber(loc.group_id),
        closedAt: asString(loc.closed_at),
        eventId: asNumber(loc.event_id),
        presenceReadable: loc.presence_readable === true,
      };
    }),
    responses: asArray(root.responses).map((raw) => {
      const response = asRecord(raw);
      const kind = itemKind(response.via_kind);
      const viaId = asNumber(response.via_id);
      return {
        id: asNumber(response.id) ?? 0,
        instanceId: asNumber(response.instance_id) ?? 0,
        memberId: asString(response.member_id) ?? '',
        roleAt: asString(response.role_at) ?? '',
        groupsAt: Array.isArray(response.groups_at)
          ? response.groups_at.map((rawGroup) => {
              const group = asRecord(rawGroup);
              return {
                id: asNumber(group.id) ?? 0,
                name: asString(group.name),
              };
            })
          : null,
        via: kind && viaId !== null ? { kind, id: viaId } : null,
        viaLabel: asString(response.via_label),
        sentAt: asString(response.sent_at) ?? '',
        presenceRemoved:
          typeof response.presence_removed === 'boolean'
            ? response.presence_removed
            : null,
        answers: readGivenAnswers(response.answers),
      };
    }),
  };
}

/**
 * One loc's Responses, or with `instanceId` null every loc of the Form the
 * viewer reads (its writers, BC and the Moderator only). The server refuses
 * anyone else with PT404, as it refuses a loc they cannot open.
 */
export async function fetchFormResponsesExport(
  formId: number,
  instanceId: number | null,
): Promise<FormResponsesExport> {
  const { data, error } = await supabase.rpc(
    'form_responses_export',
    instanceId === null
      ? { p_form_id: formId }
      : { p_form_id: formId, p_instance_id: instanceId },
  );
  if (error) throw error;
  return readFormResponsesExport(data);
}

/* ------------------------------------------------------------------------ */
/* One loc's counts                                                           */
/* ------------------------------------------------------------------------ */

export type QuestionResult = {
  questionId: number;
  type: QuestionType;
  /** How many Responses answered it. */
  answered: number;
  /** Per option, in the options' order; null unless a choice question. */
  options: { optionId: number; count: number }[] | null;
  /** Per number 1 to 5 and the average; null unless a scale. */
  scale: { counts: number[]; average: number | null } | null;
};

export type FormInstanceResults = {
  responseCount: number;
  questions: QuestionResult[];
  /** A single set only: its answers per item they came through. */
  items: { via: FormVia | null; label: string; count: number }[] | null;
  /** A single set only: per Group the Member belonged to directly. */
  groups: { groupId: number; name: string; count: number }[] | null;
};

/** The results' JSON in the page's shape; exported for its tests. */
export function readFormInstanceResults(data: Json): FormInstanceResults {
  const root = asRecord(data);
  return {
    responseCount: asNumber(root.response_count) ?? 0,
    questions: asArray(root.questions).map((raw) => {
      const question = asRecord(raw);
      const scale = question.scale == null ? null : asRecord(question.scale);
      return {
        questionId: asNumber(question.question_id) ?? 0,
        type: questionType(question.type),
        answered: asNumber(question.answered) ?? 0,
        options:
          question.options == null
            ? null
            : asArray(question.options).map((rawOption) => {
                const option = asRecord(rawOption);
                return {
                  optionId: asNumber(option.option_id) ?? 0,
                  count: asNumber(option.count) ?? 0,
                };
              }),
        scale: scale
          ? {
              counts: [0, 1, 2, 3, 4].map(
                (index) => asNumber(asArray(scale.counts)[index]) ?? 0,
              ),
              // A numeric of Postgres may come back as a string.
              average:
                scale.average == null ? null : Number(scale.average) || null,
            }
          : null,
      };
    }),
    items:
      root.items == null
        ? null
        : asArray(root.items).map((raw) => {
            const item = asRecord(raw);
            const kind = itemKind(item.kind);
            const id = asNumber(item.id);
            return {
              via: kind && id !== null ? { kind, id } : null,
              label: asString(item.label) ?? '',
              count: asNumber(item.count) ?? 0,
            };
          }),
    groups:
      root.groups == null
        ? null
        : asArray(root.groups).map((raw) => {
            const group = asRecord(raw);
            return {
              groupId: asNumber(group.group_id) ?? 0,
              name: asString(group.name) ?? 'Grup',
              count: asNumber(group.count) ?? 0,
            };
          }),
  };
}

export async function fetchFormInstanceResults(
  instanceId: number,
): Promise<FormInstanceResults | null> {
  const { data, error } = await supabase.rpc('form_instance_results', {
    p_instance_id: instanceId,
  });
  if (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  return readFormInstanceResults(data);
}

/** Asked only for a reader of the loc's Responses. */
export function useFormInstanceResults(
  instanceId: number | null,
  enabled: boolean,
) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.results(instanceId ?? 0, viewerId),
    queryFn:
      viewerId && instanceId !== null && enabled
        ? () => fetchFormInstanceResults(instanceId)
        : skipToken,
  });
}

/* ------------------------------------------------------------------------ */
/* Responses by person, and the open answers                                  */
/* ------------------------------------------------------------------------ */

/** One Response in the by-person picker; its answers are read on their own. */
export type FormResponseSummary = {
  id: number;
  memberId: string;
  roleAt: string;
  /** A single set only: the Groups the Member belonged to directly then. */
  groupsAt: number[] | null;
  /** A single set only: the item it came through (null once deleted). */
  via: FormVia | null;
  viaLabel: string | null;
  sentAt: string;
};

export async function fetchFormResponses(
  instanceId: number,
): Promise<FormResponseSummary[]> {
  const rows = await readAllRows((from, to) =>
    supabase
      .from('form_responses')
      .select(
        'id,member_id,role_at,groups_at,via_announcement_id,via_resource_id,via_label,sent_at',
      )
      .eq('instance_id', instanceId)
      .order('sent_at')
      .order('id')
      .range(from, to),
  );
  return rows.map((row) => ({
    id: row.id,
    memberId: row.member_id,
    roleAt: row.role_at,
    groupsAt: row.groups_at,
    via: responseVia(row),
    viaLabel: row.via_label,
    sentAt: row.sent_at,
  }));
}

/** The item a single set's Response came through; null once it is deleted. */
function responseVia(row: {
  via_announcement_id: number | null;
  via_resource_id: number | null;
}): FormVia | null {
  if (row.via_announcement_id !== null)
    return { kind: 'announcement', id: row.via_announcement_id };
  if (row.via_resource_id !== null)
    return { kind: 'resource', id: row.via_resource_id };
  return null;
}

/** The loc's Responses, oldest first, through `form_responses_read`. */
export function useFormResponses(instanceId: number | null, enabled: boolean) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.responses(instanceId ?? 0, viewerId),
    queryFn:
      viewerId && instanceId !== null && enabled
        ? () => fetchFormResponses(instanceId)
        : skipToken,
  });
}

/** Rows of `form_answers`, one per answer and one per chosen option. */
export function groupAnswers(
  rows: readonly {
    question_id: number;
    text: string | null;
    option_id: number | null;
    scale: number | null;
  }[],
): GivenAnswer[] {
  const byQuestion = new Map<number, GivenAnswer>();
  for (const row of rows) {
    const answer = byQuestion.get(row.question_id) ?? {
      questionId: row.question_id,
      text: null,
      scale: null,
      optionIds: [],
    };
    if (row.text !== null) answer.text = row.text;
    if (row.scale !== null) answer.scale = row.scale;
    if (row.option_id !== null) answer.optionIds.push(row.option_id);
    byQuestion.set(row.question_id, answer);
  }
  return [...byQuestion.values()].map((answer) => ({
    ...answer,
    optionIds: [...answer.optionIds].sort((a, b) => a - b),
  }));
}

export async function fetchFormResponseAnswers(
  responseId: number,
): Promise<GivenAnswer[]> {
  const { data, error } = await supabase
    .from('form_answers')
    .select('question_id,text,option_id,scale')
    .eq('response_id', responseId)
    .order('id');
  if (error) throw error;
  return groupAnswers(data ?? []);
}

export function useFormResponseAnswers(responseId: number | null) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.forms.response(responseId ?? 0, viewerId),
    queryFn:
      viewerId && responseId !== null
        ? () => fetchFormResponseAnswers(responseId)
        : skipToken,
  });
}

/** How many open answers one read brings (spec §D page 3). */
export const OPEN_ANSWERS_PAGE = 20;

export type OpenAnswersPage = {
  texts: { id: number; text: string; memberId: string }[];
  /**
   * How many match the search from this page on: on the first page, all of
   * them; on a later one, those older than the page before.
   */
  total: number;
};

/** `%`, `_` and `\` typed into the search are looked for as themselves. */
export function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * One page of a question's open answers on one loc, newest first, with the
 * search applied by the server, each with the Member who wrote it (the
 * readers of a loc already read its Responses by person, so no one sees more
 * than before). A later page starts below the last answer already shown
 * (`before`), so an answer sent meanwhile never pushes one into it twice.
 */
export async function fetchOpenAnswers({
  instanceId,
  questionId,
  search,
  before,
}: {
  instanceId: number;
  questionId: number;
  search: string;
  /** The id of the last answer shown; `null` for the first page. */
  before: number | null;
}): Promise<OpenAnswersPage> {
  let read = supabase
    .from('form_answers')
    .select('id,text,form_responses!inner(instance_id,member_id)', {
      count: 'exact',
    })
    .eq('question_id', questionId)
    .eq('form_responses.instance_id', instanceId)
    .not('text', 'is', null);
  const words = search.trim();
  if (words) read = read.ilike('text', likePattern(words));
  if (before !== null) read = read.lt('id', before);
  const { data, error, count } = await read
    .order('id', { ascending: false })
    .limit(OPEN_ANSWERS_PAGE);
  if (error) throw error;
  return {
    texts: (data ?? []).map((row) => ({
      id: row.id,
      text: row.text ?? '',
      memberId: row.form_responses.member_id,
    })),
    total: count ?? 0,
  };
}

/** Where the next page starts: below this page's last answer, if any remain. */
export function nextOpenAnswersPage(last: OpenAnswersPage): number | undefined {
  const oldest = last.texts.at(-1);
  return oldest && last.texts.length < last.total ? oldest.id : undefined;
}

/** A question's open answers, 20 a page, searched on the server. */
export function useOpenAnswers(
  instanceId: number,
  questionId: number,
  search: string,
) {
  const viewerId = useAuth().session?.user.id;
  return useInfiniteQuery({
    queryKey: keys.forms.openAnswers(
      instanceId,
      questionId,
      search.trim(),
      viewerId,
    ),
    queryFn: ({ pageParam }) =>
      fetchOpenAnswers({
        instanceId,
        questionId,
        search,
        before: pageParam,
      }),
    initialPageParam: null as number | null,
    getNextPageParam: nextOpenAnswersPage,
    enabled: Boolean(viewerId),
  });
}

/* ------------------------------------------------------------------------ */
/* Sending a Response                                                         */
/* ------------------------------------------------------------------------ */

/** The command's answer list: `[{question_id, text | option_ids | scale}]`. */
export type AnswerPayload =
  | { question_id: number; text: string }
  | { question_id: number; option_ids: number[] }
  | { question_id: number; scale: number };

/**
 * A refused Response, in the app's words, with the question the server
 * named (`DETAIL question_id=N`) so the page shows it under that question.
 */
export class FormAnswerError extends CommandError {
  readonly questionId: number | null;
  constructor(error: unknown, fallback: string) {
    super(error, fallback);
    this.name = 'FormAnswerError';
    const details = (error as { details?: unknown } | null)?.details;
    const match =
      typeof details === 'string' ? /question_id=(\d+)/.exec(details) : null;
    this.questionId = match ? Number(match[1]) : null;
  }
}

export const SEND_FAILED = 'Nu am putut trimite răspunsul. Reîncearcă.';

export async function sendFormResponse({
  instanceId,
  answers,
  via,
}: {
  instanceId: number;
  answers: readonly AnswerPayload[];
  via: FormVia;
}): Promise<void> {
  // An Event's loc is answered through Presence and takes no item (#1239):
  // the command refuses `p_via_*` on it. The generated types mark both as
  // required; the function takes them as nullable.
  const event = via.kind === 'event';
  const { error } = await supabase.rpc('send_form_response', {
    p_instance_id: instanceId,
    p_answers: answers as unknown as Json,
    p_via_kind: (event ? null : via.kind) as string,
    p_via_id: (event ? null : via.id) as number,
  });
  if (error) throw new FormAnswerError(error, SEND_FAILED);
}

export function useSendFormResponse() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendFormResponse,
    // The loc's view (now with the Response), its counts and the Form's lock;
    // on Resurse, the row the Member answered through. An Event's Form also
    // settles the Presence: the Task and its points, or the reason there are
    // none (#1240).
    onSettled: (_data, _error, { via }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.forms.all }),
        client.invalidateQueries({ queryKey: keys.resources.all }),
        ...(via.kind === 'event'
          ? [
              client.invalidateQueries({ queryKey: keys.events.presenceAll }),
              client.invalidateQueries({ queryKey: keys.points.all }),
            ]
          : []),
      ]),
  });
}

/* ------------------------------------------------------------------------ */
/* Stopping, resuming, deleting                                               */
/* ------------------------------------------------------------------------ */

const SWITCH_FAILED = {
  stop: 'Nu am putut opri răspunsurile. Reîncearcă.',
  resume: 'Nu am putut relua răspunsurile. Reîncearcă.',
} as const;

/** Oprește or reia a loc's answers (decision 22). */
export async function switchFormAnswers({
  instanceId,
  stop,
}: {
  instanceId: number;
  stop: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc(
    stop ? 'stop_form_answers' : 'resume_form_answers',
    { p_instance_id: instanceId },
  );
  if (error)
    throw new CommandError(error, SWITCH_FAILED[stop ? 'stop' : 'resume']);
}

export function useSwitchFormAnswers() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: switchFormAnswers,
    // A Resource's row says whether its answers are stopped.
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.forms.all }),
        client.invalidateQueries({ queryKey: keys.resources.all }),
      ]),
  });
}

const DELETE_FAILED = 'Nu am putut șterge răspunsurile. Reîncearcă.';

/** BC deletes a closed loc's Responses for good, with the loc (decision 11). */
export async function deleteFormInstanceResponses(
  instanceId: number,
): Promise<void> {
  const { error } = await supabase.rpc('delete_form_instance_responses', {
    p_instance_id: instanceId,
  });
  if (error) throw new CommandError(error, DELETE_FAILED);
}

export function useDeleteFormInstanceResponses() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteFormInstanceResponses,
    onSettled: () => client.invalidateQueries({ queryKey: keys.forms.all }),
  });
}

/* ------------------------------------------------------------------------ */
/* The Form an Announcement carries                                           */
/* ------------------------------------------------------------------------ */

export type AnnouncementForm = {
  formId: number;
  instanceId: number;
};

/**
 * `form_id` and `form_instance_id` of one Announcement, through RLS: the
 * feed does not return them (#1233 left `announcement_feed` as it was).
 * `null` when it carries none, or the viewer cannot read it.
 */
export async function fetchAnnouncementForm(
  announcementId: number,
): Promise<AnnouncementForm | null> {
  const { data, error } = await supabase
    .from('announcements')
    .select('form_id,form_instance_id')
    .eq('id', announcementId)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.form_id === null || data.form_instance_id === null)
    return null;
  return { formId: data.form_id, instanceId: data.form_instance_id };
}

/** Under `['announcements']`: placing or taking off a Form moves it (live). */
export function useAnnouncementForm(announcementId: number | null) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.announcements.form(announcementId ?? 0, memberId),
    queryFn:
      memberId && announcementId !== null
        ? () => fetchAnnouncementForm(announcementId)
        : skipToken,
  });
}
