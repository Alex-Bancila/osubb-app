/** Wall-clock date and time, written as an Excel serial (no time zone in Excel). month 1–12. */
export type XlsxDateTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

/**
 * One cell. An empty string, a number that is not finite and a datetime that
 * is not a real date are written as an empty cell, as `null` is.
 */
export type XlsxCell =
  | null // empty cell (not written)
  | string // text
  | number // general number
  | { text: string; bold?: boolean; wrap?: boolean }
  | {
      number: number;
      format?: 'integer' | 'decimal2' | 'percent';
      bold?: boolean;
    }
  | { datetime: XlsxDateTime }; // shown as dd.mm.yyyy hh:mm

/** A range on the same sheet, 0-based, one column. */
export type XlsxColumnRange = { col: number; fromRow: number; toRow: number };

export type XlsxChart = {
  /** 'bar': horizontal bars, first category at the TOP. 'column': vertical columns, first category on the LEFT. */
  kind: 'bar' | 'column';
  title: string;
  categories: XlsxColumnRange; // the labels
  values: XlsxColumnRange; // the numbers, same length as categories
  /** Where the chart sits: top-left cell and bottom-right cell, 0-based, exclusive end. */
  anchor: { fromCol: number; fromRow: number; toCol: number; toRow: number };
  /**
   * The value axis' step. Left out, the reader picks one, which for small
   * counts may be 0.5: give a whole step when the values count things.
   */
  majorUnit?: number;
};

export type XlsxSheet = {
  /** Visible tab name. The writer makes it valid: strips []:*?/\, trims to 31 characters, de-duplicates within the workbook. */
  name: string;
  rows: XlsxCell[][];
  /** Column widths in characters, by column index; missing ones use Excel's default. */
  columnWidths?: number[];
  /** Freeze the first row (it stays visible while scrolling). */
  freezeHeader?: boolean;
  /** A filter on the first row over the used range (row 0 to the last row, column 0 to the widest row). */
  autoFilter?: boolean;
  charts?: XlsxChart[];
};
