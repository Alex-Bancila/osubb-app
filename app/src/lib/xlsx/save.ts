import { writeXlsx, XLSX_MIME, type XlsxSheet } from './index';

/**
 * Saving a workbook from the browser, shared by the downloads of a Form's
 * Responses (R70) and of a Role Evaluation (R72). It sits with the writer, in
 * the `XlsxWriter` chunk (`vite.config.ts`), so neither download's own chunk
 * carries it twice.
 */

/** Writes the sheets and hands the bytes to the browser as a file; a phone saves or shares it. */
export function saveXlsx(sheets: readonly XlsxSheet[], fileName: string) {
  const url = URL.createObjectURL(
    new Blob([writeXlsx(sheets)], { type: XLSX_MIME }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Long enough for the browser to start reading it.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Characters a file name on Windows, macOS or a phone cannot hold. */
const UNSAFE_IN_FILE_NAME = /[<>:"/\\|?*]/g;

/** Control characters, which no file name holds either. */
function isControl(character: string): boolean {
  const code = character.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
}

/**
 * A piece of a file name: what a file name cannot hold becomes a dash, runs of
 * white space one space, and it is cut to `max` characters.
 */
export function fileNamePart(text: string, max = 80): string {
  return [...text]
    .map((character) => (isControl(character) ? '-' : character))
    .join('')
    .replace(UNSAFE_IN_FILE_NAME, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}
