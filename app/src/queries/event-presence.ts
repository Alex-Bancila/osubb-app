import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
} from '@tanstack/react-query';

import { useAuth } from '../lib/auth';
import { bucharestDayKey, bucharestWallTimeToIso } from '../lib/calendar-time';
import type { Capabilities } from '../lib/capabilities';
import type { Database, Json } from '../lib/database.types';
import { noPointsReason, type NoPointsReason } from '../lib/presence-reasons';
import { supabase } from '../lib/supabase';
import {
  shiftDay,
  type EventFormOptions,
} from '../screens/calendar/event-form-model';
import type { EventPresenceSummary, EventPresentation } from './events';
import { keys } from './keys';
import { readAllRows } from './read-all';

/**
 * Presence for an Event's managers (R67 §C, §D page 7; #1241), over the
 * commands of #1239 and #1240. Every read here sits under
 * `keys.events.presenceAll`, which the live channel refreshes as Members
 * give the code; the number on show is read on its own (`presenceCode`).
 */

/* ------------------------------------------------------------------------ */
/* Who may do what — presentation only; every command decides again        */
/* ------------------------------------------------------------------------ */

type PresenceViewer = {
  capabilities: Pick<Capabilities, 'createTopLevelGroups'>;
  options: Pick<EventFormOptions, 'groups'>;
};

/**
 * Whether the viewer may set an Event's Presence points:
 * `private.can_award_in_group` on its Group, which is the Group's work
 * managers (`can_manage_group_work`) on an active Group. BC and the
 * Moderator everywhere; below them a Group Manager or Responsible on the
 * Group's path, which is the Event form's own Group list — never on the
 * Organization Group, where nobody below BC holds such a position.
 */
export function awardsPresencePoints(
  group: { id: number; isOrganization: boolean } | null,
  viewer: PresenceViewer,
): boolean {
  if (!group) return false;
  if (viewer.capabilities.createTopLevelGroups) return true;
  return (
    !group.isOrganization &&
    viewer.options.groups.some((each) => each.id === group.id)
  );
}

/** The same rule for an Event as the Calendar reads it. */
export function awardsInEventGroup(
  event: Pick<EventPresentation, 'groupId' | 'group'>,
  viewer: PresenceViewer,
): boolean {
  if (event.groupId === null || !event.group) return false;
  return awardsPresencePoints(
    { id: event.groupId, isOrganization: event.group.is_organization },
    viewer,
  );
}

/* ------------------------------------------------------------------------ */
/* When the code may show (decision 17), mirrored for the screen's words    */
/* ------------------------------------------------------------------------ */

const HOUR = 60 * 60 * 1000;

/** Midnight in Romania after the day `instant` falls on there. */
function bucharestMidnightAfter(instant: Date): Date {
  const day = bucharestDayKey(instant) ?? '';
  return new Date(bucharestWallTimeToIso(`${shiftDay(day, 1)}T00:00`) ?? NaN);
}

/**
 * When the Presence Code may be shown: from an hour before the start until
 * two hours after the end (`private.presence_code_window`). An Event with no
 * end ends at midnight after its start day; an all-day Event's stored end is
 * already the midnight after its last day. The server decides; this only
 * names the times on the screen.
 */
export function presenceCodeWindow(
  event: Pick<EventPresentation, 'startsAt' | 'endsAt'>,
): { opensAt: Date; closesAt: Date } {
  const starts = new Date(event.startsAt);
  const ends = event.endsAt
    ? new Date(event.endsAt)
    : bucharestMidnightAfter(starts);
  return {
    opensAt: new Date(starts.getTime() - HOUR),
    closesAt: new Date(ends.getTime() + 2 * HOUR),
  };
}

/* ------------------------------------------------------------------------ */
/* Those present                                                             */
/* ------------------------------------------------------------------------ */

export type PresenceEntry = {
  memberId: string;
  codeGivenAt: string;
  formSentAt: string | null;
  /** The completed Task the Form gave; null without points. */
  taskId: number | null;
  /** Why a Form sent gave no Task; null otherwise. */
  noPointsReason: NoPointsReason | null;
  removedAt: string | null;
  removedBy: string | null;
};

type EntryRow = Pick<
  Database['public']['Tables']['event_presence_entries']['Row'],
  | 'member_id'
  | 'code_given_at'
  | 'form_sent_at'
  | 'task_id'
  | 'no_points_reason'
  | 'removed_at'
  | 'removed_by'
>;

export function toPresenceEntry(row: EntryRow): PresenceEntry {
  return {
    memberId: row.member_id,
    codeGivenAt: row.code_given_at,
    formSentAt: row.form_sent_at,
    taskId: row.task_id,
    noPointsReason: noPointsReason(row.no_points_reason),
    removedAt: row.removed_at,
    removedBy: row.removed_by,
  };
}

/**
 * Every entry of one Event, in the order the code was given, those taken off
 * the list included (`event_presence_entries_read`: the Event's managers and
 * live level ≥ 5 read them all; anyone else only their own).
 */
export async function fetchPresenceEntries(
  eventId: number,
): Promise<PresenceEntry[]> {
  const rows = await readAllRows((from, to) =>
    supabase
      .from('event_presence_entries')
      .select(
        'member_id,code_given_at,form_sent_at,task_id,no_points_reason,removed_at,removed_by',
      )
      .eq('event_id', eventId)
      .order('code_given_at')
      .order('member_id')
      .range(from, to),
  );
  return rows.map(toPresenceEntry);
}

export function usePresenceEntries(
  eventId: number | null,
  {
    enabled = true,
    refetchInterval,
  }: { enabled?: boolean; refetchInterval?: number } = {},
) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.events.presenceEntries(eventId ?? 0, memberId),
    queryFn:
      memberId && eventId !== null && enabled
        ? () => fetchPresenceEntries(eventId)
        : skipToken,
    refetchInterval,
  });
}

/** The list's three states (decision 21), and those taken off apart. */
export type PresenceStates = {
  withPoints: PresenceEntry[];
  withoutPoints: PresenceEntry[];
  codeOnly: PresenceEntry[];
  removed: PresenceEntry[];
};

export function presenceStates(
  entries: readonly PresenceEntry[],
): PresenceStates {
  const states: PresenceStates = {
    withPoints: [],
    withoutPoints: [],
    codeOnly: [],
    removed: [],
  };
  for (const entry of entries) {
    if (entry.removedAt !== null) states.removed.push(entry);
    else if (entry.formSentAt === null) states.codeOnly.push(entry);
    else if (entry.taskId !== null) states.withPoints.push(entry);
    else states.withoutPoints.push(entry);
  }
  return states;
}

/** Those still on the list: the count a code screen shows. */
export function presentCount(entries: readonly PresenceEntry[]): number {
  return entries.filter((entry) => entry.removedAt === null).length;
}

/** Those on the list who have not sent the Form: whom a reopening serves. */
export function owingForm(entries: readonly PresenceEntry[]): number {
  return entries.filter(
    (entry) => entry.removedAt === null && entry.formSentAt === null,
  ).length;
}

/** Whether the Form's window has passed. */
export function formClosed(
  presence: Pick<EventPresenceSummary, 'formOpenUntil'>,
  now: number = Date.now(),
): boolean {
  return now > Date.parse(presence.formOpenUntil);
}

/* ------------------------------------------------------------------------ */
/* The Presence Code                                                         */
/* ------------------------------------------------------------------------ */

export type PresenceCode = {
  eventId: number;
  code: string;
  expiresAt: string;
  /**
   * When the device asked for it (its own clock, before the request left):
   * the server takes the number for at least one code's life from then.
   */
  requestedAt: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function readPresenceCode(
  data: Json,
  requestedAt: number,
): PresenceCode {
  const root = asRecord(data);
  return {
    eventId: typeof root.event_id === 'number' ? root.event_id : 0,
    code: typeof root.code === 'string' ? root.code : '',
    expiresAt: typeof root.expires_at === 'string' ? root.expires_at : '',
    requestedAt,
  };
}

export async function fetchPresenceCode(
  eventId: number,
): Promise<PresenceCode> {
  const requestedAt = Date.now();
  const { data, error } = await supabase.rpc('presence_code', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return readPresenceCode(data, requestedAt);
}

/** The server's reason for a refusal (`PT409 presence_not_open`, …). */
export function refusalOf(error: unknown): string | null {
  const failure = error as { code?: unknown; message?: unknown } | null;
  if (typeof failure?.code !== 'string') return null;
  if (!/^(PT4\d\d|42501)$/.test(failure.code)) return null;
  return typeof failure.message === 'string' ? failure.message : null;
}

/**
 * One code's life (`private.presence_code_at`). The server also takes the
 * one before the number on show, so a code read at most one step ago is
 * still given successfully, whatever the device clock says.
 */
export const CODE_PERIOD_MS = 30_000;
/** Asked again this long after the code it shows has expired. */
export const CODE_GRACE_MS = 300;
/** Never sooner than this: a device clock ahead of the server's settles. */
const CODE_MIN_MS = 1000;
/** A timer longer than this is set again later, not trusted to fire. */
const CODE_MAX_MS = HOUR;
/**
 * After a failed read that is not a refusal (the room's Wi-Fi dropped): a
 * screen nobody is touching keeps trying on its own.
 */
export const CODE_RETRY_MS = 15_000;

/**
 * When to ask for the number again: just after it expires; or, while the
 * code's window has not opened, when it opens; or, after a lost connection,
 * every `CODE_RETRY_MS`. Never for any other refusal (stopped, cancelled,
 * closed): the screen says so and waits. A number on show is asked again
 * within one code's life however far behind the device clock runs.
 */
export function nextCodeRead(
  query: Pick<Query<PresenceCode>, 'state'>,
  opensAt: Date | null,
  now: number = Date.now(),
): number | false {
  const { data, error, status } = query.state;
  const until = (instant: number, longest = CODE_MAX_MS) =>
    Math.min(longest, Math.max(CODE_MIN_MS, instant - now + CODE_GRACE_MS));
  if (status === 'error') {
    if (
      refusalOf(error) === 'presence_not_open' &&
      opensAt !== null &&
      opensAt.getTime() > now
    )
      return until(opensAt.getTime());
    return refusalOf(error) === null ? CODE_RETRY_MS : false;
  }
  if (!data) return false;
  // Asked again before the number may stop being taken, so its replacement
  // is on screen before it hides (`codeStillGiven`).
  const renew = Math.max(CODE_MIN_MS, data.requestedAt + CODE_RENEW_MS - now);
  return Math.min(
    until(Date.parse(data.expiresAt), CODE_PERIOD_MS + CODE_GRACE_MS),
    renew,
  );
}

/**
 * A number is asked again at most this long after it was asked for: within
 * one code's life, leaving a replacement five seconds to arrive.
 */
export const CODE_RENEW_MS = 25_000;

/**
 * How long a number shows from the moment it was asked for: one code's life
 * less a second, the margin for a timer that fires late.
 */
export const CODE_SHOW_MS = CODE_PERIOD_MS - 1000;

/**
 * Whether a number asked for at `requestedAt` may still be shown. Read just
 * before a change, it is the previous code within 30 seconds and refused
 * after that, so it shows for less than one code's life from the moment it
 * was asked for (`CODE_SHOW_MS`), whatever the network did. Only the
 * device's own clock is compared, so a clock ahead of or behind the
 * server's changes nothing.
 */
export function codeStillGiven(
  requestedAt: number,
  now: number = Date.now(),
): boolean {
  return now - requestedAt < CODE_SHOW_MS;
}

/**
 * The number on show for the Event's managers, asked again at each change.
 * A refusal is final until something changes (it is not retried); a lost
 * connection is.
 */
export function usePresenceCode(
  eventId: number | null,
  { enabled = true, opensAt }: { enabled?: boolean; opensAt: Date | null },
) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.events.presenceCode(eventId ?? 0, memberId),
    queryFn:
      memberId && eventId !== null && enabled
        ? () => fetchPresenceCode(eventId)
        : skipToken,
    retry: (failures, error) => refusalOf(error) === null && failures < 3,
    refetchInterval: (query) => nextCodeRead(query, opensAt),
    refetchIntervalInBackground: true,
    // A screen left open must not show a number from before it slept.
    refetchOnWindowFocus: 'always',
  });
}

/* ------------------------------------------------------------------------ */
/* Setting Presence up (the Event form)                                      */
/* ------------------------------------------------------------------------ */

/** What the Event form sends: a Form and, optionally, the points. */
export type PresenceDraft = {
  formId: number;
  difficulty: number | null;
  rating: number | null;
};

/** Whether the form's Presence differs from what the Event carries now. */
export function presenceSetupChanged(
  draft: PresenceDraft | null,
  stored: {
    formId: number | null;
    difficulty: number | null;
    rating: number | null;
  },
): boolean {
  if (draft === null) return stored.formId !== null;
  return (
    draft.formId !== stored.formId ||
    draft.difficulty !== stored.difficulty ||
    draft.rating !== stored.rating
  );
}

export async function setEventPresence({
  eventId,
  presence,
}: {
  eventId: number;
  presence: PresenceDraft | null;
}) {
  // A null Form removes Presence; PostgreSQL takes the NULLs the generated
  // type omits.
  const args = {
    p_event_id: eventId,
    p_form_id: presence?.formId ?? null,
    p_difficulty: presence?.difficulty ?? null,
    p_rating: presence?.rating ?? null,
  };
  const { data, error } = await supabase.rpc(
    'set_event_presence',
    args as unknown as Database['public']['Functions']['set_event_presence']['Args'],
  );
  if (error) throw error;
  return data;
}

export function useSetEventPresence() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: setEventPresence,
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.events.all }),
        client.invalidateQueries({ queryKey: keys.forms.all }),
      ]),
  });
}

/* ------------------------------------------------------------------------ */
/* The managers' actions                                                     */
/* ------------------------------------------------------------------------ */

function useEventsMutation<Variables, Result>(
  mutationFn: (variables: Variables) => Promise<Result>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    // Every Presence read hangs under ['events']; a Response's mark under
    // ['forms'].
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.events.all }),
        client.invalidateQueries({ queryKey: keys.forms.all }),
      ]),
  });
}

export async function stopEventPresence(eventId: number) {
  const { error } = await supabase.rpc('stop_event_presence', {
    p_event_id: eventId,
  });
  if (error) throw error;
}

export function useStopEventPresence() {
  return useEventsMutation(stopEventPresence);
}

export async function reopenPresenceForm(eventId: number) {
  const { error } = await supabase.rpc('reopen_presence_form', {
    p_event_id: eventId,
  });
  if (error) throw error;
}

export function useReopenPresenceForm() {
  return useEventsMutation(reopenPresenceForm);
}

export type PresenceRemoval = {
  memberId: string;
  taskDeleted: boolean;
  /** The reversal's sign: minus what was taken back. */
  pointsReversed: number;
};

export async function removeEventPresence({
  eventId,
  memberId,
}: {
  eventId: number;
  memberId: string;
}): Promise<PresenceRemoval> {
  const { data, error } = await supabase.rpc('remove_event_presence', {
    p_event_id: eventId,
    p_member_id: memberId,
  });
  if (error) throw error;
  const root = asRecord(data);
  return {
    memberId,
    taskDeleted: root.task_deleted === true,
    pointsReversed:
      typeof root.points_reversed === 'number' ? root.points_reversed : 0,
  };
}

export function useRemoveEventPresence() {
  return useEventsMutation(removeEventPresence);
}

/** Both or neither (decision 20): null takes the points off. */
export type PresencePoints = { difficulty: number; rating: number } | null;

function pointsArgs(points: PresencePoints) {
  return {
    p_difficulty: points?.difficulty ?? null,
    p_rating: points?.rating ?? null,
  };
}

export type PresencePointsResult = {
  added: number;
  changed: number;
  taken: number;
  unchanged: number;
  reopened: number;
};

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export async function setEventPresencePoints({
  eventId,
  points,
  reason,
  reopenForm,
}: {
  eventId: number;
  points: PresencePoints;
  reason: string;
  reopenForm: boolean;
}): Promise<PresencePointsResult> {
  const args = {
    p_event_id: eventId,
    ...pointsArgs(points),
    p_reason: reason,
    p_reopen_form: reopenForm,
  };
  const { data, error } = await supabase.rpc(
    'set_event_presence_points',
    args as unknown as Database['public']['Functions']['set_event_presence_points']['Args'],
  );
  if (error) throw error;
  const root = asRecord(data);
  return {
    added: count(root.added),
    changed: count(root.changed),
    taken: count(root.taken),
    unchanged: count(root.unchanged),
    reopened: count(root.reopened),
  };
}

export function useSetEventPresencePoints() {
  return useEventsMutation(setEventPresencePoints);
}

/** The confirmation's numbers (`preview_event_presence_points`). */
export type PresencePointsPreview = {
  /** Forms sent, on the list, active: those a change settles again. */
  members: number;
  added: number;
  changed: number;
  taken: number;
  withoutPoints: number;
  current: { difficulty: number | null; rating: number | null };
  formOpenUntil: string;
  formClosed: boolean;
  /** Present and not sent: whom **Redeschide formularul** would serve. */
  owed: number;
};

export function readPresencePointsPreview(data: Json): PresencePointsPreview {
  const root = asRecord(data);
  const current = asRecord(root.current);
  const number = (value: unknown) => (typeof value === 'number' ? value : null);
  return {
    members: count(root.members),
    added: count(root.added),
    changed: count(root.changed),
    taken: count(root.taken),
    withoutPoints: count(root.without_points),
    current: {
      difficulty: number(current.difficulty),
      rating: number(current.rating),
    },
    formOpenUntil:
      typeof root.form_open_until === 'string' ? root.form_open_until : '',
    formClosed: root.form_closed === true,
    owed: count(root.owed),
  };
}

export async function fetchPresencePointsPreview(
  eventId: number,
  points: PresencePoints,
): Promise<PresencePointsPreview> {
  const args = { p_event_id: eventId, ...pointsArgs(points) };
  const { data, error } = await supabase.rpc(
    'preview_event_presence_points',
    args as unknown as Database['public']['Functions']['preview_event_presence_points']['Args'],
  );
  if (error) throw error;
  return readPresencePointsPreview(data);
}

export function usePresencePointsPreview(
  eventId: number,
  points: PresencePoints,
  enabled: boolean,
) {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.events.presencePreview(eventId, memberId, {
      difficulty: points?.difficulty ?? null,
      rating: points?.rating ?? null,
    }),
    queryFn:
      memberId && enabled
        ? () => fetchPresencePointsPreview(eventId, points)
        : skipToken,
    retry: (failures, error) => refusalOf(error) === null && failures < 3,
  });
}
