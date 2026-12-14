import { cleanText } from './xml';

/** Excel's limit on a sheet name. */
export const MAX_SHEET_NAME = 31;

/* Excel refuses "History" as a sheet name: it keeps it for change tracking. */
const RESERVED = ['HISTORY'];

/** Cuts a name to `max` characters and drops what may not end it. */
function fit(name: string, max: number): string {
  return cleanText(name, max).replace(/[\s']+$/, '');
}

function key(name: string): string {
  return name.toUpperCase();
}

/**
 * The tab names Excel accepts, in order: no `[ ] : * ? / \`, no control
 * characters, no quote at either end, at most 31 characters, never empty, and
 * each one unique regardless of case (" (2)", " (3)"… added to repeats).
 */
export function sheetNames(requested: readonly string[]): string[] {
  const taken = new Set(RESERVED);
  return requested.map((raw, index) => {
    const base =
      fit(
        cleanText(typeof raw === 'string' ? raw : '', Number.MAX_SAFE_INTEGER)
          .replace(/[[\]:*?/\\]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          // The whole leading run at once: "' 'a" must not leave "'a".
          .replace(/^[\s']+/, ''),
        MAX_SHEET_NAME,
      ) || `Foaie${index + 1}`;
    let name = base;
    for (let n = 2; taken.has(key(name)); n += 1) {
      const suffix = ` (${n})`;
      name = fit(base, MAX_SHEET_NAME - suffix.length) + suffix;
    }
    taken.add(key(name));
    return name;
  });
}
