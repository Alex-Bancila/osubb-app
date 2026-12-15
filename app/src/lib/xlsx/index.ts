/*
 * A minimal .xlsx writer with native bar and column charts (R70, #1279).
 *
 * No library: the free spreadsheet writers cannot write charts, and a chart
 * drawn by Excel, LibreOffice or Google Sheets from the file's own cells is
 * what makes the counts usable. It writes Office Open XML parts as strings and
 * zips them with fflate.
 */
import { strToU8, zipSync } from 'fflate';
import { resolveCell } from './cells';
import { chartXml, drawingXml, type ChartFrame } from './chart';
import { sheetNames } from './names';
import {
  SharedStrings,
  usedRange,
  worksheetXml,
  type PreparedSheet,
} from './sheet';
import { stylesXml } from './styles';
import type { XlsxChart, XlsxColumnRange, XlsxSheet } from './types';
import {
  absoluteRange,
  escapeXml,
  escapeXstring,
  MAX_COLS,
  MAX_ROWS,
  XML_DECLARATION,
} from './xml';

export type {
  XlsxCell,
  XlsxChart,
  XlsxColumnRange,
  XlsxDateTime,
  XlsxSheet,
} from './types';

/** Excel's limit on a cell's text; the writer cuts longer text there. */
export { MAX_CELL_CHARS } from './xml';

/** Round steps for a chart's axis and for counting in bands. */
export { bandWidth, countStep } from './axis';

/** MIME type for the Blob. */
export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const REL_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL_NS =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

const CONTENT_TYPE = {
  workbook:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
  worksheet:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml',
  styles:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml',
  sharedStrings:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml',
  drawing: 'application/vnd.openxmlformats-officedocument.drawing+xml',
  chart: 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml',
  core: 'application/vnd.openxmlformats-package.core-properties+xml',
  app: 'application/vnd.openxmlformats-officedocument.extended-properties+xml',
} as const;

const REL_TYPE = {
  officeDocument: `${REL_NS}/officeDocument`,
  coreProperties: `${PACKAGE_REL_NS}/metadata/core-properties`,
  extendedProperties: `${REL_NS}/extended-properties`,
  worksheet: `${REL_NS}/worksheet`,
  styles: `${REL_NS}/styles`,
  sharedStrings: `${REL_NS}/sharedStrings`,
  drawing: `${REL_NS}/drawing`,
  chart: `${REL_NS}/chart`,
} as const;

type Relationship = { id: string; type: string; target: string };

function relationshipsXml(relationships: readonly Relationship[]): string {
  const items = relationships.map(
    ({ id, type, target }) =>
      `<Relationship Id="${id}" Type="${type}" Target="${escapeXml(target)}"/>`,
  );
  return (
    XML_DECLARATION +
    `<Relationships xmlns="${PACKAGE_REL_NS}">${items.join('')}</Relationships>`
  );
}

function contentTypesXml(overrides: ReadonlyMap<string, string>): string {
  const items = [...overrides].map(
    ([part, type]) => `<Override PartName="/${part}" ContentType="${type}"/>`,
  );
  return (
    XML_DECLARATION +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    items.join('') +
    '</Types>'
  );
}

function coreXml(): string {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return (
    XML_DECLARATION +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"' +
    ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"' +
    ' xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:creator>OSUBB</dc:creator>' +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>` +
    '</cp:coreProperties>'
  );
}

function appXml(): string {
  return (
    XML_DECLARATION +
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"' +
    ' xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
    '<Application>OSUBB</Application>' +
    '</Properties>'
  );
}

function workbookXml(sheets: readonly PreparedSheet[]): string {
  const entries = sheets.map(
    (sheet, i) =>
      `<sheet name="${escapeXstring(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
  );
  // A filter needs its hidden name, or Excel repairs the file.
  const filters = sheets.flatMap((sheet, i) => {
    if (!sheet.autoFilter) return [];
    const { toCol, toRow } = usedRange(sheet);
    const ref = absoluteRange(sheet.name, 0, 0, toCol, toRow);
    return [
      `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escapeXml(ref)}</definedName>`,
    ];
  });
  return (
    XML_DECLARATION +
    `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">` +
    '<bookViews><workbookView activeTab="0"/></bookViews>' +
    `<sheets>${entries.join('')}</sheets>` +
    (filters.length > 0
      ? `<definedNames>${filters.join('')}</definedNames>`
      : '') +
    '</workbook>'
  );
}

function prepareSheet(sheet: XlsxSheet, name: string): PreparedSheet {
  const rows = sheet.rows ?? [];
  if (rows.length > MAX_ROWS) {
    throw new RangeError(
      `writeXlsx: sheet "${name}" has ${rows.length} rows; Excel holds ${MAX_ROWS}`,
    );
  }
  const cells = Array.from(rows, (row) => Array.from(row ?? [], resolveCell));
  const colCount = cells.reduce(
    (widest, row) => Math.max(widest, row.length),
    0,
  );
  if (colCount > MAX_COLS) {
    throw new RangeError(
      `writeXlsx: sheet "${name}" has ${colCount} columns; Excel holds ${MAX_COLS}`,
    );
  }
  return {
    name,
    cells,
    rowCount: cells.length,
    colCount,
    columnWidths: sheet.columnWidths ?? [],
    freezeHeader: !!sheet.freezeHeader,
    autoFilter: !!sheet.autoFilter,
  };
}

function isIndex(n: unknown): n is number {
  return Number.isInteger(n) && (n as number) >= 0;
}

function checkRange(
  range: XlsxColumnRange,
  what: string,
  chart: XlsxChart,
  sheet: PreparedSheet,
): void {
  const inside =
    isIndex(range.col) &&
    isIndex(range.fromRow) &&
    isIndex(range.toRow) &&
    range.fromRow <= range.toRow &&
    range.toRow < sheet.rowCount &&
    range.col < sheet.colCount;
  if (!inside) {
    throw new RangeError(
      `writeXlsx: the ${what} of chart "${chart.title}" fall outside sheet "${sheet.name}"`,
    );
  }
}

function checkChart(chart: XlsxChart, sheet: PreparedSheet): void {
  checkRange(chart.categories, 'categories', chart, sheet);
  checkRange(chart.values, 'values', chart, sheet);
  const categories = chart.categories.toRow - chart.categories.fromRow;
  const values = chart.values.toRow - chart.values.fromRow;
  if (categories !== values) {
    throw new RangeError(
      `writeXlsx: chart "${chart.title}" has ${categories + 1} categories but ${values + 1} values`,
    );
  }
  const { fromCol, fromRow, toCol, toRow } = chart.anchor;
  const placed =
    [fromCol, fromRow, toCol, toRow].every(isIndex) &&
    fromCol < toCol &&
    fromRow < toRow &&
    toCol < MAX_COLS &&
    toRow < MAX_ROWS;
  if (!placed) {
    throw new RangeError(
      `writeXlsx: chart "${chart.title}" has an anchor that is not a range of cells`,
    );
  }
}

/**
 * The bytes of a .xlsx file. Throws on an empty workbook, on a chart range
 * outside its sheet, on a chart whose categories and values differ in length,
 * and on a chart anchor or a sheet that does not fit Excel's grid.
 */
export function writeXlsx(
  sheets: readonly XlsxSheet[],
): Uint8Array<ArrayBuffer> {
  if (sheets.length === 0) {
    throw new Error('writeXlsx: a workbook needs at least one sheet');
  }
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  const prepared = sheets.map((sheet, i) =>
    prepareSheet(sheet, names[i] ?? ''),
  );
  const charts = sheets.map((sheet) => sheet.charts ?? []);
  charts.forEach((list, i) => {
    const sheet = prepared[i];
    if (sheet) for (const chart of list) checkChart(chart, sheet);
  });

  const parts = new Map<string, string>();
  const overrides = new Map<string, string>([
    ['xl/workbook.xml', CONTENT_TYPE.workbook],
  ]);
  const strings = new SharedStrings();
  let drawingCount = 0;
  let chartCount = 0;

  prepared.forEach((sheet, i) => {
    const sheetPath = `xl/worksheets/sheet${i + 1}.xml`;
    const sheetCharts = charts[i] ?? [];
    let drawingRelId: string | null = null;
    if (sheetCharts.length > 0) {
      drawingCount += 1;
      const drawingPath = `xl/drawings/drawing${drawingCount}.xml`;
      drawingRelId = 'rId1';
      parts.set(
        `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
        relationshipsXml([
          {
            id: drawingRelId,
            type: REL_TYPE.drawing,
            target: `../drawings/drawing${drawingCount}.xml`,
          },
        ]),
      );
      const frames: ChartFrame[] = [];
      const chartRels: Relationship[] = [];
      sheetCharts.forEach((chart, j) => {
        chartCount += 1;
        const chartPath = `xl/charts/chart${chartCount}.xml`;
        const relId = `rId${j + 1}`;
        parts.set(chartPath, chartXml(chart, sheet));
        overrides.set(chartPath, CONTENT_TYPE.chart);
        chartRels.push({
          id: relId,
          type: REL_TYPE.chart,
          target: `../charts/chart${chartCount}.xml`,
        });
        frames.push({
          anchor: chart.anchor,
          relId,
          id: j + 2,
          title: chart.title,
        });
      });
      parts.set(drawingPath, drawingXml(frames));
      parts.set(
        `xl/drawings/_rels/drawing${drawingCount}.xml.rels`,
        relationshipsXml(chartRels),
      );
      overrides.set(drawingPath, CONTENT_TYPE.drawing);
    }
    parts.set(
      sheetPath,
      worksheetXml(sheet, { selected: i === 0, drawingRelId }, strings),
    );
    overrides.set(sheetPath, CONTENT_TYPE.worksheet);
  });

  const sheetRels: Relationship[] = prepared.map((_, i) => ({
    id: `rId${i + 1}`,
    type: REL_TYPE.worksheet,
    target: `worksheets/sheet${i + 1}.xml`,
  }));
  parts.set('xl/workbook.xml', workbookXml(prepared));
  parts.set(
    'xl/_rels/workbook.xml.rels',
    relationshipsXml([
      ...sheetRels,
      {
        id: `rId${prepared.length + 1}`,
        type: REL_TYPE.styles,
        target: 'styles.xml',
      },
      {
        id: `rId${prepared.length + 2}`,
        type: REL_TYPE.sharedStrings,
        target: 'sharedStrings.xml',
      },
    ]),
  );
  parts.set('xl/styles.xml', stylesXml());
  overrides.set('xl/styles.xml', CONTENT_TYPE.styles);
  parts.set('xl/sharedStrings.xml', strings.xml());
  overrides.set('xl/sharedStrings.xml', CONTENT_TYPE.sharedStrings);
  parts.set('docProps/core.xml', coreXml());
  overrides.set('docProps/core.xml', CONTENT_TYPE.core);
  parts.set('docProps/app.xml', appXml());
  overrides.set('docProps/app.xml', CONTENT_TYPE.app);
  parts.set(
    '_rels/.rels',
    relationshipsXml([
      {
        id: 'rId1',
        type: REL_TYPE.officeDocument,
        target: 'xl/workbook.xml',
      },
      {
        id: 'rId2',
        type: REL_TYPE.coreProperties,
        target: 'docProps/core.xml',
      },
      {
        id: 'rId3',
        type: REL_TYPE.extendedProperties,
        target: 'docProps/app.xml',
      },
    ]),
  );

  // [Content_Types].xml first, as Office writes it.
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypesXml(overrides)),
  };
  for (const [path, xml] of parts) files[path] = strToU8(xml);
  return zipSync(files, { level: 6 });
}
