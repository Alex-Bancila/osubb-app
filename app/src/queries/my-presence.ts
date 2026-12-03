import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { CommandError } from '../lib/command-reasons';
import type { Json } from '../lib/database.types';
import { noPointsReason, type NoPointsReason } from '../lib/presence-reasons';
import { supabase } from '../lib/supabase';
import { keys } from './keys';
import { readAllRows } from './read-all';

/**
 * Presence for the Member (R67 §C, #1242), over the #1239 and #1240 server:
 * the code they give, their own entries and the points a Presence Task gave
 * them. Every read is the Member's own rows (`event_presence_entries_read`,
 * `points_ledger_read`) or one Event's Presence (`event_presence_read`); no
 * per-row helper is asked of a list (R54).
 */

/* ------------------------------------------------------------------------ */
/* My entries                                                                 */
/* ------------------------------------------------------------------------ */

/** One Event at which the Member gave the code. */
export type MyPresenceEntry = {
  eventId: number;
  codeGivenAt: string;
  /** When the Event's Form was sent; null while it is owed or closed. */
  formSentAt: string | null;
  /** The completed Task the Form gave; null without points. */
  taskId: number | null;
  /** Why no Task was given, once the Form is sent (#1240). */
  noPointsReason: NoPointsReason | null;
  /** Taken off the list by the Event's managers (decision 21). */
  removedAt: string | null;
  /** The Event's loc, where the Form is answered and reread. */
  formInstanceId: number | null;
  /** The end of the Form's window (it may be opened again). */
  formOpenUntil: string | null;
};

const ENTRY_FIELDS =
  'event_id, code_given_at, form_sent_at, task_id, no_points_reason, removed_at, presence:event_presence(form_instance_id, form_open_until)';

/** Every entry of the Member's own, newest first, removed ones included. */
export async function fetchMyPresenceEntries(
  memberId: string,
): Promise<MyPresenceEntry[]> {
  const rows = await readAllRows((from, to) =>
    supabase
      .from('event_presence_entries')
      .select(ENTRY_FIELDS)
      // BCE and above read every entry: ask for one's own.
      .eq('member_id', memberId)
      .order('code_given_at', { ascending: false })
      .order('event_id', { ascending: false })
      .range(from, to),
  );
  return rows.map((row) => ({
    eventId: row.event_id,
    codeGivenAt: row.code_given_at,
    formSentAt: row.form_sent_at,
    taskId: row.task_id,
    noPointsReason: noPointsReason(row.no_points_reason),
    removedAt: row.removed_at,
    formInstanceId: row.presence?.form_instance_id ?? null,
    formOpenUntil: row.presence?.form_open_until ?? null,
  }));
}

function useMyPresenceQuery<T>(select: (entries: MyPresenceEntry[]) => T) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.events.presenceMine(memberId),
    queryFn: memberId ? () => fetchMyPresenceEntries(memberId) : skipToken,
    select,
  });
}

function everyEntry(entries: MyPresenceEntry[]) {
  return entries;
}

/** All of the Member's entries: one read, shared by every card. */
export function useMyPresenceEntries() {
  return useMyPresenceQuery(everyEntry);
}

/** The Member's entry at one Event; `null` when they gave no code there. */
export function useMyPresenceEntry(eventId: number | null) {
  return useMyPresenceQuery(
    (entries) => entries.find((entry) => entry.eventId === eventId) ?? null,
  );
}

/* ------------------------------------------------------------------------ */
/* One Event's Presence                                                       */
/* ------------------------------------------------------------------------ */

/** What the Member needs of an Event's Presence to give its code. */
export type EventPresenceRow = {
  eventId: number;
  formInstanceId: number;
  stoppedAt: string | null;
  formOpenUntil: string;
};

export async function fetchEventPresence(
  eventId: number,
): Promise<EventPresenceRow | null> {
  const { data, error } = await supabase
    .from('event_presence')
    .select('event_id, form_instance_id, stopped_at, form_open_until')
    .eq('event_id', eventId)
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        eventId: data.event_id,
        formInstanceId: data.form_instance_id,
        stoppedAt: data.stopped_at,
        formOpenUntil: data.form_open_until,
      }
    : null;
}

/**
 * One Event's Presence; `null` when it records none. Asked only while its
 * code may be given (`enabled`), so a list of Events asks for a handful.
 */
export function useEventPresence(eventId: number, enabled: boolean) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.events.presenceOfEvent(eventId, memberId),
    queryFn:
      memberId && enabled ? () => fetchEventPresence(eventId) : skipToken,
  });
}

/* ------------------------------------------------------------------------ */
/* The points a Presence Task gave                                            */
/* ------------------------------------------------------------------------ */

/**
 * The points one of the Member's Tasks gave them: the sum of their own
 * ledger rows for it, so a change of the points (a reversal and a new award,
 * #1240) reads as the points held now.
 */
export async function fetchPresenceTaskPoints(
  memberId: string,
  taskId: number,
): Promise<number> {
  const { data, error } = await supabase
    .from('points_ledger')
    .select('delta')
    .eq('member_id', memberId)
    .eq('task_id', taskId);
  if (error) throw error;
  return (data ?? []).reduce((sum, row) => sum + row.delta, 0);
}

export function usePresencePoints(taskId: number | null) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.points.presence(memberId, taskId === null ? [] : [taskId]),
    queryFn:
      memberId && taskId !== null
        ? () => fetchPresenceTaskPoints(memberId, taskId)
        : skipToken,
  });
}

/* ------------------------------------------------------------------------ */
/* Giving the code                                                            */
/* ------------------------------------------------------------------------ */

/** What `give_presence_code` answers once the Member is present. */
export type GivenPresence = {
  eventId: number;
  formInstanceId: number;
  formOpenUntil: string | null;
  formSentAt: string | null;
  /** They were already present: nothing changed (#1239). */
  alreadyPresent: boolean;
};

export function readGivenPresence(data: Json): GivenPresence {
  const root =
    data !== null && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  const number = (value: unknown) => (typeof value === 'number' ? value : 0);
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    eventId: number(root.event_id),
    formInstanceId: number(root.form_instance_id),
    formOpenUntil: text(root.form_open_until),
    formSentAt: text(root.form_sent_at),
    alreadyPresent: root.already_present === true,
  };
}

export const GIVE_PRESENCE_CODE_FAILED =
  'Nu am putut trimite codul. Reîncearcă.';

/**
 * Gives the code on show. A wrong number comes back as an ordinary refusal
 * (`PT409 presence_code_invalid`, HTTP 409 without a raise, so the server
 * keeps the miss: conventions §3), read here as any other.
 */
export async function givePresenceCode({
  eventId,
  code,
}: {
  eventId: number;
  code: string;
}): Promise<GivenPresence> {
  const { data, error } = await supabase.rpc('give_presence_code', {
    p_event_id: eventId,
    p_code: code,
  });
  if (error) throw new CommandError(error, GIVE_PRESENCE_CODE_FAILED);
  return readGivenPresence(data);
}

export function useGivePresenceCode() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: givePresenceCode,
    // The entry, and the Event's loc, which now takes the Member's answers.
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.events.presenceAll }),
        client.invalidateQueries({ queryKey: keys.forms.all }),
      ]),
  });
}
