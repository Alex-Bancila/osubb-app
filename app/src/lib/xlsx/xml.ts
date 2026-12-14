/* The text and reference helpers every part of the .xlsx writer shares. */

export const XML_DECLARATION =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Excel's limit on the characters in one cell. */
export const MAX_CELL_CHARS = 32767;

/** Excel's grid: 1 048 576 rows and 16 384 columns (A…XFD). */
export const MAX_ROWS = 1048576;
export const MAX_COLS = 16384;

/** Escapes text for an XML element or a double- or single-quoted attribute. */
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Whether a code point may appear in an XML 1.0 document. */
function isXmlChar(code: number): boolean {
  return (
    code === 0x9 ||
    code === 0xa ||
    code === 0xd ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  );
}

/**
 * Text as a cell may hold it: characters XML 1.0 forbids (control characters,
 * unpaired surrogates, U+FFFE/U+FFFF) removed, line breaks made `\n` (Excel's
 * own line break in a cell), and at most `max` UTF-16 units, never cutting a
 * surrogate pair in two.
 */
export function cleanText(text: string, max = MAX_CELL_CHARS): string {
  let clean = '';
  // for…of walks code points, so a lone surrogate arrives on its own.
  for (const char of text.replace(/\r\n?/g, '\n')) {
    if (isXmlChar(char.codePointAt(0) ?? 0)) clean += char;
  }
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * Escapes text for a SpreadsheetML string (`ST_Xstring`): spreadsheet programs
 * read `_xHHHH_` there as the character U+HHHH, so a literal one gets its
 * underscore escaped as `_x005F_` and reads back as written.
 */
export function escapeXstring(text: string): string {
  return escapeXml(text.replace(/_(x[0-9A-Fa-f]{4}_)/g, '_x005F_$1'));
}

/** Whether a text needs `xml:space="preserve"` to keep its whitespace. */
export function needsPreserve(text: string): boolean {
  return /^[ \t\n]|[ \t\n]$|[\t\n]| {2}/.test(text);
}

/** The column's letters, 0-based: 0 → A, 25 → Z, 26 → AA, 16383 → XFD. */
export function columnLetters(col: number): string {
  let letters = '';
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

/** An A1-style reference, 0-based: (0, 0) → A1. */
export function cellRef(col: number, row: number): string {
  return `${columnLetters(col)}${row + 1}`;
}

/** A sheet name quoted for a formula: `'Grafice'`, inner quotes doubled. */
export function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

/** An absolute reference to a range on a sheet: `'Grafice'!$A$3:$B$6`. */
export function absoluteRange(
  sheetName: string,
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number,
): string {
  const from = `$${columnLetters(fromCol)}$${fromRow + 1}`;
  const to = `$${columnLetters(toCol)}$${toRow + 1}`;
  return `${quoteSheetName(sheetName)}!${from}:${to}`;
}

/** A finite number as an XML `xsd:double` (`-0` is written as `0`). */
export function formatNumber(value: number): string {
  return Object.is(value, -0) ? '0' : String(value);
}
