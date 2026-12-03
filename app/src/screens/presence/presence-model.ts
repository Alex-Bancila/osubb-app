import { fromZonedTime } from 'date-fns-tz';
import {
  BUCHAREST_TIME_ZONE,
  bucharestDayKey,
  formatBucharestDay,
} from '../../lib/calendar-time';
import type { MyPresenceEntry } from '../../queries/my-presence';

/**
 * The times Presence keeps (R67 decision 17), as #1239's server computes
 * them, so the page offers the code only while the server takes it. The
 * server still decides: an answer outside this reads as `presence_not_open`.
 */

type Instant = string | Date;

const HOUR = 60 * 60 * 1000;
/** One 30-second step of grace at the end, as `give_presence_code` gives. */
const GRACE = 30 * 1000;

/** The day after a `YYYY-MM-DD`, as a `YYYY-MM-DD`. */
function nextDayKey(dayKey: string): string {
  const [year = 1970, month = 1, day = 1] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10);
}

/**
 * When an Event ends for Presence: its end, or for an Event with no end the
 * midnight after the day it starts, Romania's time. An all-day Event's end
 * is already the midnight after its last day.
 */
export function presenceEnd(startsAt: Instant, endsAt: Instant | null): Date {
  if (endsAt) return new Date(endsAt);
  const day = bucharestDayKey(startsAt) ?? '1970-01-01';
  return fromZonedTime(`${nextDayKey(day)}T00:00`, BUCHAREST_TIME_ZONE);
}

/** From one hour before the start until two hours after the end. */
export function presenceCodeWindow(
  startsAt: Instant,
  endsAt: Instant | null,
): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(new Date(startsAt).getTime() - HOUR),
    closesAt: new Date(presenceEnd(startsAt, endsAt).getTime() + 2 * HOUR),
  };
}

/** Whether the code may be given now. */
export function presenceCodeOpen(
  event: { startsAt: string; endsAt: string | null },
  now: number,
): boolean {
  const { opensAt, closesAt } = presenceCodeWindow(
    event.startsAt,
    event.endsAt,
  );
  return now >= opensAt.getTime() && now <= closesAt.getTime() + GRACE;
}

/**
 * The last day the Form is sent on: `form_open_until` is the midnight that
 * ends it, so the day is the one before that instant.
 */
export function formClosingDay(formOpenUntil: string): string {
  return formatBucharestDay(new Date(new Date(formOpenUntil).getTime() - 1));
}

/** Where the Member stands at one Event. */
export type PresenceState =
  /** Taken off the list by the Event's managers. */
  | 'removed'
  /** Form sent: the points, or the reason there are none. */
  | 'done'
  /** Present, the Form still to send, its window open. */
  | 'owed'
  /** Present, the Form never sent, its window closed. */
  | 'closed';

const DAY = 24 * HOUR;

/**
 * Whether the wall clock can change what a Presence block shows, so a page
 * left open keeps it true: from a day before an Event's code window opens
 * until a day after it closes, however long the Event lasts, and while the
 * Form is owed (its last day ends).
 */
export function presenceClockNeeded(
  event: { startsAt: string; endsAt: string | null } | null,
  entry: MyPresenceEntry | null | undefined,
  now: number,
): boolean {
  if (entry && presenceState(entry, now) === 'owed') return true;
  if (!event) return false;
  const { opensAt, closesAt } = presenceCodeWindow(
    event.startsAt,
    event.endsAt,
  );
  return now >= opensAt.getTime() - DAY && now <= closesAt.getTime() + DAY;
}

export function presenceState(
  entry: MyPresenceEntry,
  now: number,
): PresenceState {
  if (entry.removedAt) return 'removed';
  if (entry.formSentAt) return 'done';
  return entry.formOpenUntil && now <= new Date(entry.formOpenUntil).getTime()
    ? 'owed'
    : 'closed';
}
