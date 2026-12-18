/**
 * Dates, points and initials — in Romanian, the way a member reads them.
 *
 * Formatting lives here rather than in screens so a number looks the same
 * everywhere it appears, which is what makes a total on the dashboard and the
 * same total in the directory recognisable as one number.
 */

/**
 * Points, with a real minus sign.
 *
 * A sanction is deliberately visible in this app (the mandate asks for it), so
 * a negative total has to look intentional rather than like a stray hyphen:
 * `−6`, U+2212, not `-6`.
 */
export function formatPoints(points: number): string {
  const formatted = new Intl.NumberFormat('ro-RO').format(Math.abs(points));
  return points < 0 ? `−${formatted}` : formatted;
}

/**
 * The noun after a points figure: '1 punct', '5 puncte', '30 de puncte',
 * '−2 puncte'. Romanian puts 'de' before the noun when the last two digits
 * are 00 or 20–99, as `formatTaskCount` does; the sign does not change it.
 */
export function pointWord(points: number): string {
  const count = Math.abs(points);
  if (count === 1) return 'punct';
  const lastTwo = count % 100;
  return count >= 20 && (lastTwo === 0 || lastTwo >= 20)
    ? 'de puncte'
    : 'puncte';
}

/** A points figure with its noun: '12 puncte', '30 de puncte', '−1 punct'. */
export function formatPointCount(points: number): string {
  return `${formatPoints(points)} ${pointWord(points)}`;
}

/**
 * A count of Tasks with the Romanian plural: "1 task", "3 taskuri",
 * "20 de taskuri" — the "de" appears when the last two digits are 0 or 20+,
 * for any count above 19.
 */
export function formatTaskCount(count: number): string {
  if (count === 1) return '1 task';
  const lastTwo = count % 100;
  const de = count >= 20 && (lastTwo === 0 || lastTwo >= 20);
  return `${new Intl.NumberFormat('ro-RO').format(count)} ${de ? 'de ' : ''}taskuri`;
}

/** A count of Members, same plural rule: "1 membru", "3 membri", "20 de membri". */
export function formatMemberCount(count: number): string {
  if (count === 1) return '1 membru';
  const lastTwo = count % 100;
  const de = count >= 20 && (lastTwo === 0 || lastTwo >= 20);
  return `${new Intl.NumberFormat('ro-RO').format(count)} ${de ? 'de ' : ''}membri`;
}

/** A count of months, same plural rule: "1 lună", "6 luni", "24 de luni". */
export function formatMonthCount(count: number): string {
  if (count === 1) return '1 lună';
  const lastTwo = count % 100;
  const de = count >= 20 && (lastTwo === 0 || lastTwo >= 20);
  return `${new Intl.NumberFormat('ro-RO').format(count)} ${de ? 'de ' : ''}luni`;
}

/** Parse a PostgreSQL `date` as a local calendar date, never as a UTC instant. */
export function parseLocalDate(value: string | null): Date | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);
  date.setFullYear(year);

  return year > 0 &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
}

/** `12 mar.` — short, because task lists are scanned, not read. */
export function formatDate(iso: string | null): string {
  const date = parseLocalDate(iso);
  if (!date) return '—';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** `16 dec. 2026` — `formatDate` with the year, for dates a list keeps across years. */
export function formatDateWithYear(iso: string | null): string {
  const date = parseLocalDate(iso);
  if (!date) return '—';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** `miercuri, 26 august 2026` — long form, for the one date a screen leads with. */
export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat('ro-RO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * `Ioana` from `Ioana Popescu`.
 *
 * The app greets a person, not a row — and a Romanian first name is the first
 * word here, unlike the surname-first order some registries use.
 */
export function firstName(fullName: string | null | undefined): string {
  return fullName?.trim().split(/\s+/)[0] ?? '';
}

/** Two letters for an avatar, from a name if we have one, else an address. */
export function initials(nameOrEmail: string | undefined | null): string {
  if (!nameOrEmail) return '?';
  const parts = nameOrEmail.trim().split(/\s+/);
  const first = parts[0]?.[0];
  const second = parts[1]?.[0];
  if (first && second && !nameOrEmail.includes('@')) {
    return (first + second).toUpperCase();
  }
  return nameOrEmail.slice(0, 2).toUpperCase();
}

/** `12 martie 2024` — day, month and year, for a date that is a milestone. */
export function formatDayMonthYear(iso: string | null): string | null {
  const date = parseLocalDate(iso);
  if (!date) return null;
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * `2026-02-01` as `01.02.2026`, the calendar day as the Notifications write
 * it; null for a missing or malformed one.
 */
export function formatDayOrNull(iso: string | null | undefined): string | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : null;
}

/** `formatDayOrNull`, with `—` in place of a missing or malformed day. */
export function formatDay(iso: string | null | undefined): string {
  return formatDayOrNull(iso) ?? '—';
}
