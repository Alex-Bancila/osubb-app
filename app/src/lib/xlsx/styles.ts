import { XML_DECLARATION } from './xml';

/** The custom number format for a datetime cell. */
export const DATETIME_FORMAT = 'dd.mm.yyyy hh:mm';

type NumberFormat = 'general' | 'integer' | 'decimal2' | 'percent';

/* The built-in number formats (ECMA-376 §18.8.30) and the one custom one. */
const NUM_FMT_ID: Record<NumberFormat | 'datetime', number> = {
  general: 0,
  integer: 1, // 0
  decimal2: 2, // 0.00
  percent: 9, // 0%
  datetime: 164, // DATETIME_FORMAT
};

/**
 * The `cellXfs` index of each cell style. The order is the order of the
 * `<xf>` elements in styles.xml, so these numbers are what a cell's `s` reads.
 */
export const STYLE = {
  default: 0,
  bold: 1,
  datetime: 2,
  percent: 3,
  decimal2: 4,
  integer: 5,
  wrap: 6,
  boldWrap: 7,
  boldPercent: 8,
  boldDecimal2: 9,
  boldInteger: 10,
} as const;

type Xf = {
  format: NumberFormat | 'datetime';
  bold: boolean;
  wrap: boolean;
};

const XFS: readonly Xf[] = [
  { format: 'general', bold: false, wrap: false },
  { format: 'general', bold: true, wrap: false },
  { format: 'datetime', bold: false, wrap: false },
  { format: 'percent', bold: false, wrap: false },
  { format: 'decimal2', bold: false, wrap: false },
  { format: 'integer', bold: false, wrap: false },
  { format: 'general', bold: false, wrap: true },
  { format: 'general', bold: true, wrap: true },
  { format: 'percent', bold: true, wrap: false },
  { format: 'decimal2', bold: true, wrap: false },
  { format: 'integer', bold: true, wrap: false },
];

/** The style of a text cell. */
export function textStyle(bold: boolean, wrap: boolean): number {
  if (bold) return wrap ? STYLE.boldWrap : STYLE.bold;
  return wrap ? STYLE.wrap : STYLE.default;
}

/** The style of a number cell. */
export function numberStyle(
  format: 'integer' | 'decimal2' | 'percent' | undefined,
  bold: boolean,
): number {
  switch (format) {
    case 'integer':
      return bold ? STYLE.boldInteger : STYLE.integer;
    case 'decimal2':
      return bold ? STYLE.boldDecimal2 : STYLE.decimal2;
    case 'percent':
      return bold ? STYLE.boldPercent : STYLE.percent;
    default:
      return bold ? STYLE.bold : STYLE.default;
  }
}

/** The format code a chart's number cache carries for a style. */
export function formatCodeOfStyle(style: number): string {
  switch (XFS[style]?.format) {
    case 'integer':
      return '0';
    case 'decimal2':
      return '0.00';
    case 'percent':
      return '0%';
    case 'datetime':
      return DATETIME_FORMAT;
    default:
      return 'General';
  }
}

function xfXml({ format, bold, wrap }: Xf): string {
  const numFmtId = NUM_FMT_ID[format];
  const attrs = [
    `numFmtId="${numFmtId}"`,
    `fontId="${bold ? 1 : 0}"`,
    'fillId="0"',
    'borderId="0"',
    'xfId="0"',
  ];
  if (numFmtId !== 0) attrs.push('applyNumberFormat="1"');
  if (bold) attrs.push('applyFont="1"');
  if (!wrap) return `<xf ${attrs.join(' ')}/>`;
  attrs.push('applyAlignment="1"');
  return `<xf ${attrs.join(' ')}><alignment wrapText="1"/></xf>`;
}

/** xl/styles.xml: two fonts, the two mandatory fills, one border, the cell styles above. */
export function stylesXml(): string {
  const font = (bold: boolean) =>
    `<font>${bold ? '<b/>' : ''}<sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>`;
  return (
    XML_DECLARATION +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<numFmts count="1"><numFmt numFmtId="${NUM_FMT_ID.datetime}" formatCode="${DATETIME_FORMAT}"/></numFmts>` +
    `<fonts count="2">${font(false)}${font(true)}</fonts>` +
    '<fills count="2">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${XFS.length}">${XFS.map(xfXml).join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '<dxfs count="0"/>' +
    '<tableStyles count="0"/>' +
    '</styleSheet>'
  );
}
