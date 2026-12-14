import { numberStyle, STYLE, textStyle } from './styles';
import type { XlsxCell, XlsxDateTime } from './types';
import { cleanText } from './xml';

/** A cell as the writer stores it: shared text, or a number with its style. */
export type ResolvedCell =
  | { kind: 'text'; text: string; style: number }
  | { kind: 'number'; value: number; style: number };

const DAY_MS = 86_400_000;
/* Day 0 of Excel's 1900 date system. Counting from it, rather than from
   1900-01-01, absorbs Excel's phantom 29 February 1900, so every serial from
   1 March 1900 on is the one Excel shows. */
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

/**
 * The Excel serial of a wall-clock date and time: days since 1899-12-30 plus
 * the fraction of the day. Pure UTC arithmetic, so the machine's time zone
 * never moves it. `null` when the fields make no date: not whole numbers, or
 * outside the calendar (30 February, 24:00), which Date.UTC would roll over.
 */
export function excelSerial(dt: XlsxDateTime): number | null {
  const { year, month, day, hour, minute } = dt;
  if (![year, month, day, hour, minute].every(Number.isInteger)) return null;
  // Before 1900 Excel has no dates (and Date.UTC would read 0–99 as 19xx).
  if (year < 100) return null;
  const ms = Date.UTC(year, month - 1, day, hour, minute);
  const back = new Date(ms);
  if (
    back.getUTCFullYear() !== year ||
    back.getUTCMonth() !== month - 1 ||
    back.getUTCDate() !== day ||
    back.getUTCHours() !== hour ||
    back.getUTCMinutes() !== minute
  )
    return null;
  // One division of a whole number of milliseconds: the nearest double.
  const serial = (ms - EXCEL_EPOCH_MS) / DAY_MS;
  return Number.isFinite(serial) && serial >= 0 ? serial : null;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** A serial shown as DATETIME_FORMAT (dd.mm.yyyy hh:mm) shows it. */
function formatSerial(serial: number): string {
  const d = new Date(EXCEL_EPOCH_MS + Math.round(serial * 1440) * 60_000);
  const date = `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
  return `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** What a cell becomes in the file, or `null` for an empty cell. */
export function resolveCell(cell: XlsxCell | undefined): ResolvedCell | null {
  if (cell === null || cell === undefined) return null;
  if (typeof cell === 'string') return text(cell, STYLE.default);
  if (typeof cell === 'number') return number(cell, STYLE.default);
  if (typeof cell !== 'object') return null;
  if ('text' in cell) {
    return text(cell.text, textStyle(!!cell.bold, !!cell.wrap));
  }
  if ('number' in cell) {
    return number(cell.number, numberStyle(cell.format, !!cell.bold));
  }
  if ('datetime' in cell) {
    const serial = excelSerial(cell.datetime);
    return serial === null ? null : number(serial, STYLE.datetime);
  }
  return null;
}

function text(value: unknown, style: number): ResolvedCell | null {
  if (typeof value !== 'string') return null;
  const clean = cleanText(value);
  return clean === '' ? null : { kind: 'text', text: clean, style };
}

function number(value: unknown, style: number): ResolvedCell | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? { kind: 'number', value, style }
    : null;
}

/** A cell's value as text, as a chart's category cache holds it. */
export function displayText(cell: ResolvedCell): string {
  if (cell.kind === 'text') return cell.text;
  if (cell.style === STYLE.datetime) return formatSerial(cell.value);
  return String(cell.value);
}
