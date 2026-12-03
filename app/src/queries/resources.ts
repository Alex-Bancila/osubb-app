import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { CommandError } from '../lib/command-reasons';
import type { Database } from '../lib/database.types';
import { INSTANCE_MODES, type InstanceMode } from '../lib/schemas/form';
import { supabase } from '../lib/supabase';
import { keys } from './keys';

/**
 * Resurse (R67 §B, #1238), over the #1237 server. A Resource is a title, an
 * optional plain description and exactly one thing to open: an external
 * address or a Form (decision 14). Who reads and who writes each one is
 * decided by `resource_list`, once per Group (R54); the page shows the rows
 * it returns and never asks a rule of its own.
 */

/** The Form a Resource opens, as its row carries it. */
export type ResourceForm = {
  instanceId: number;
  formId: number;
  /** The Form's title, even above the viewer's Minimum Level (decision 6). */
  title: string;
  mode: InstanceMode;
  /** Set while its managers have stopped the answers (decision 22). */
  answersStoppedAt: string | null;
  /** The viewer has sent their Response. */
  answered: boolean;
};

export type Resource = {
  id: number;
  groupId: number;
  title: string;
  description: string | null;
  /** The address it opens; null when it opens a Form. */
  url: string | null;
  /** The Form it opens; null when it opens an address. */
  form: ResourceForm | null;
  minLevel: number;
  /** The viewer edits and deletes it (a manager on the Group's path, BC). */
  canManage: boolean;
  /** The viewer reads its Form's Responses, and stops and resumes them. */
  canReadResponses: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

type ResourceRow =
  Database['public']['Functions']['resource_list']['Returns'][number];

function instanceMode(value: unknown): InstanceMode {
  return (INSTANCE_MODES as readonly unknown[]).includes(value)
    ? (value as InstanceMode)
    : 'separate';
}

/** One row of `resource_list` in the page's shape; exported for its tests. */
export function toResource(row: ResourceRow): Resource {
  // The generated type of a table-returning function marks every column as
  // never null; a Resource has an address or a Form, never both.
  const instanceId = row.form_instance_id as number | null;
  const formId = row.form_id as number | null;
  return {
    id: row.id,
    groupId: row.group_id,
    title: row.title,
    description: (row.description as string | null) ?? null,
    url: (row.url as string | null) ?? null,
    form:
      instanceId !== null && formId !== null
        ? {
            instanceId,
            formId,
            title: (row.form_title as string | null) ?? '',
            mode: instanceMode(row.instance_mode),
            answersStoppedAt: (row.answers_stopped_at as string | null) ?? null,
            answered: row.answered === true,
          }
        : null,
    minLevel: row.min_level,
    canManage: row.can_manage === true,
    canReadResponses: row.can_read_responses === true,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Every Resource the viewer reads, by Group and newest first in each. With
 * `preferred` (Grupuri preferate, R43), without those of a Group they
 * unticked, their own excepted. No paging: a Group keeps a handful.
 */
export async function fetchResources(preferred: boolean): Promise<Resource[]> {
  const { data, error } = await supabase.rpc('resource_list', {
    p_preferred: preferred,
  });
  if (error) throw error;
  return (data ?? []).map(toResource);
}

export function useResources(preferred: boolean) {
  const viewerId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.resources.list(viewerId, preferred),
    queryFn: viewerId ? () => fetchResources(preferred) : skipToken,
    // The star switches the list in place, never back to its loading rows.
    placeholderData: keepPreviousData,
  });
}

/** What the Resource form sends: the whole state, its Group included. */
export type ResourceInput = {
  groupId: number;
  title: string;
  description: string | null;
  /** Exactly one of `url` and `formId`. */
  url: string | null;
  formId: number | null;
  minLevel: number;
};

const SAVE_FAILED = {
  create: 'Nu am putut adăuga resursa. Reîncearcă.',
  update: 'Nu am putut salva resursa. Reîncearcă.',
} as const;

/**
 * `create_resource`, or with an id `update_resource` (the full state: the
 * same Form sent again keeps its loc; a new one, or an address, closes a
 * separate loc — #1237).
 */
export async function saveResource({
  id,
  input,
}: {
  id: number | null;
  input: ResourceInput;
}): Promise<void> {
  const common = {
    p_group_id: input.groupId,
    p_title: input.title,
    p_description: input.description,
    p_url: input.url,
    p_form_id: input.formId,
    p_min_level: input.minLevel,
  };
  // PostgreSQL takes NULL for the optional values, which the generated Args
  // do not allow; the cast stays here.
  const { error } =
    id === null
      ? await supabase.rpc(
          'create_resource',
          common as unknown as Database['public']['Functions']['create_resource']['Args'],
        )
      : await supabase.rpc('update_resource', {
          ...common,
          p_resource_id: id,
        } as unknown as Database['public']['Functions']['update_resource']['Args']);
  if (error)
    throw new CommandError(
      error,
      SAVE_FAILED[id === null ? 'create' : 'update'],
    );
}

/** Placing a Form makes or closes a loc: Formulare's counts move too. */
export function useSaveResource() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveResource,
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.resources.all }),
        client.invalidateQueries({ queryKey: keys.forms.all }),
      ]),
  });
}

export async function deleteResource(id: number): Promise<void> {
  const { error } = await supabase.rpc('delete_resource', {
    p_resource_id: id,
  });
  if (error)
    throw new CommandError(error, 'Nu am putut șterge resursa. Reîncearcă.');
}

/** Deleting a Resource closes a separate loc (its answers stay for BC). */
export function useDeleteResource() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteResource,
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.resources.all }),
        client.invalidateQueries({ queryKey: keys.forms.all }),
      ]),
  });
}
