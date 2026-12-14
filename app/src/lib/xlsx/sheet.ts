import type { ResolvedCell } from './cells';
import { STYLE } from './styles';
import {
  cellRef,
  escapeXstring,
  formatNumber,
  MAX_COLS,
  needsPreserve,
  XML_DECLARATION,
} from './xml';

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Excel's widest column, in characters. */
const MAX_COLUMN_WIDTH = 255;

/** The workbook's shared string table: each distinct text written once. */
export class SharedStrings {
  private readonly indexOf = new Map<string, number>();
  private readonly texts: string[] = [];
  private references = 0;

  /** The text's index in the table, adding it the first time. */
  add(text: string): number {
    this.references += 1;
    let index = this.indexOf.get(text);
    if (index === undefined) {
      index = this.texts.length;
      this.texts.push(text);
      this.indexOf.set(text, index);
    }
    return index;
  }

  /** xl/sharedStrings.xml */
  xml(): string {
    const items = this.texts.map((text) => `<si>${textElement(text)}</si>`);
    return (
      XML_DECLARATION +
      `<sst xmlns="${MAIN_NS}" count="${this.references}" uniqueCount="${this.texts.length}">` +
      items.join('') +
      '</sst>'
    );
  }
}

/** A `<t>` element, preserving the whitespace Excel would otherwise trim. */
function textElement(text: string): string {
  const space = needsPreserve(text) ? ' xml:space="preserve"' : '';
  return `<t${space}>${escapeXstring(text)}</t>`;
}

/** A sheet ready to write: its final name and its cells resolved. */
export type PreparedSheet = {
  name: string;
  cells: (ResolvedCell | null)[][];
  /** Rows, counting trailing empty ones: row 0 to the last row. */
  rowCount: number;
  /** Columns of the widest row. */
  colCount: number;
  columnWidths: readonly (number | undefined)[];
  freezeHeader: boolean;
  autoFilter: boolean;
};

/**
 * The used range, from A1 to the last row and the widest row's last column
 * (at least A1). Both the dimension and the filter cover it.
 */
export function usedRange(sheet: PreparedSheet): {
  toCol: number;
  toRow: number;
} {
  return {
    toCol: Math.max(sheet.colCount - 1, 0),
    toRow: Math.max(sheet.rowCount - 1, 0),
  };
}

function usedRef(sheet: PreparedSheet): string {
  const { toCol, toRow } = usedRange(sheet);
  return toCol === 0 && toRow === 0 ? 'A1' : `A1:${cellRef(toCol, toRow)}`;
}

function cellXml(
  cell: ResolvedCell,
  col: number,
  row: number,
  strings: SharedStrings,
): string {
  const ref = cellRef(col, row);
  const style = cell.style === STYLE.default ? '' : ` s="${cell.style}"`;
  if (cell.kind === 'text') {
    return `<c r="${ref}"${style} t="s"><v>${strings.add(cell.text)}</v></c>`;
  }
  return `<c r="${ref}"${style}><v>${formatNumber(cell.value)}</v></c>`;
}

function sheetDataXml(sheet: PreparedSheet, strings: SharedStrings): string {
  const rows: string[] = [];
  sheet.cells.forEach((cells, row) => {
    const written: string[] = [];
    cells.forEach((cell, col) => {
      if (cell) written.push(cellXml(cell, col, row, strings));
    });
    if (written.length > 0) {
      rows.push(`<row r="${row + 1}">${written.join('')}</row>`);
    }
  });
  return rows.length > 0
    ? `<sheetData>${rows.join('')}</sheetData>`
    : '<sheetData/>';
}

function colsXml(widths: readonly (number | undefined)[]): string {
  const cols: string[] = [];
  for (let i = 0; i < widths.length && i < MAX_COLS; i += 1) {
    const width = widths[i];
    if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) {
      continue;
    }
    const w = formatNumber(Math.min(width, MAX_COLUMN_WIDTH));
    cols.push(
      `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
    );
  }
  return cols.length > 0 ? `<cols>${cols.join('')}</cols>` : '';
}

function sheetViewsXml(selected: boolean, freezeHeader: boolean): string {
  const tab = selected ? ' tabSelected="1"' : '';
  if (!freezeHeader) {
    return `<sheetViews><sheetView${tab} workbookViewId="0"/></sheetViews>`;
  }
  return (
    `<sheetViews><sheetView${tab} workbookViewId="0">` +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '<selection pane="bottomLeft"/>' +
    '</sheetView></sheetViews>'
  );
}

/**
 * xl/worksheets/sheetN.xml. The children follow CT_Worksheet's order:
 * dimension, sheetViews, sheetFormatPr, cols, sheetData, autoFilter,
 * pageMargins, drawing.
 */
export function worksheetXml(
  sheet: PreparedSheet,
  options: { selected: boolean; drawingRelId: string | null },
  strings: SharedStrings,
): string {
  const parts = [
    `<dimension ref="${usedRef(sheet)}"/>`,
    sheetViewsXml(options.selected, sheet.freezeHeader),
    '<sheetFormatPr defaultRowHeight="15"/>',
    colsXml(sheet.columnWidths),
    sheetDataXml(sheet, strings),
    sheet.autoFilter ? `<autoFilter ref="${usedRef(sheet)}"/>` : '',
    '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>',
    options.drawingRelId ? `<drawing r:id="${options.drawingRelId}"/>` : '',
  ];
  return (
    XML_DECLARATION +
    `<worksheet xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">` +
    parts.join('') +
    '</worksheet>'
  );
}
