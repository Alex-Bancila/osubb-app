import { displayText, type ResolvedCell } from './cells';
import type { PreparedSheet } from './sheet';
import { formatCodeOfStyle } from './styles';
import type { XlsxChart, XlsxColumnRange } from './types';
import {
  absoluteRange,
  cleanText,
  escapeXml,
  escapeXstring,
  formatNumber,
  XML_DECLARATION,
} from './xml';

const CHART_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const DRAWING_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const SHEET_DRAWING_NS =
  'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const REL_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** The app's primary red (`--brand-red`), the one colour every bar takes. */
const BAR_COLOUR = 'ED2025';
const GRID_COLOUR = 'D9D9D9';

/* The two axes of a chart. Ids need only be unique within one chart part. */
const CAT_AX_ID = 500000001;
const VAL_AX_ID = 500000002;

function rangeCells(
  sheet: PreparedSheet,
  range: XlsxColumnRange,
): (ResolvedCell | null)[] {
  const cells: (ResolvedCell | null)[] = [];
  for (let row = range.fromRow; row <= range.toRow; row += 1) {
    cells.push(sheet.cells[row]?.[range.col] ?? null);
  }
  return cells;
}

function rangeRef(sheet: PreparedSheet, range: XlsxColumnRange): string {
  // c:f is xsd:string: readers never decode _xHHHH_ there, so only XML
  // escaping, and the sheet's own name as written.
  return escapeXml(
    absoluteRange(sheet.name, range.col, range.fromRow, range.col, range.toRow),
  );
}

/** The labels, as a reference and the cache viewers show before they recalculate. */
function categoriesXml(sheet: PreparedSheet, range: XlsxColumnRange): string {
  const cells = rangeCells(sheet, range);
  const points = cells.map((cell, idx) =>
    cell
      ? `<c:pt idx="${idx}"><c:v>${escapeXstring(displayText(cell))}</c:v></c:pt>`
      : '',
  );
  return (
    `<c:cat><c:strRef><c:f>${rangeRef(sheet, range)}</c:f>` +
    `<c:strCache><c:ptCount val="${cells.length}"/>${points.join('')}</c:strCache>` +
    '</c:strRef></c:cat>'
  );
}

/** The numbers, as a reference and their cache. Text cells have no point. */
function valuesXml(sheet: PreparedSheet, range: XlsxColumnRange): string {
  const cells = rangeCells(sheet, range);
  const first = cells.find((cell) => cell?.kind === 'number');
  const formatCode = first ? formatCodeOfStyle(first.style) : 'General';
  const points = cells.map((cell, idx) =>
    cell?.kind === 'number'
      ? `<c:pt idx="${idx}"><c:v>${formatNumber(cell.value)}</c:v></c:pt>`
      : '',
  );
  return (
    `<c:val><c:numRef><c:f>${rangeRef(sheet, range)}</c:f>` +
    `<c:numCache><c:formatCode>${escapeXstring(formatCode)}</c:formatCode>` +
    `<c:ptCount val="${cells.length}"/>${points.join('')}</c:numCache>` +
    '</c:numRef></c:val>'
  );
}

/** Excel's own limit on a chart title typed in its title box. */
const MAX_TITLE_CHARS = 255;

/**
 * A title on one line (DrawingML breaks lines with paragraphs, not `\n`),
 * within Excel's limit, ending in an ellipsis when it had to be cut.
 */
export function chartTitle(title: string): string {
  const line = cleanText(title, Number.MAX_SAFE_INTEGER)
    .replace(/\s+/g, ' ')
    .trim();
  if (line.length <= MAX_TITLE_CHARS) return line;
  return `${cleanText(line, MAX_TITLE_CHARS - 1).trimEnd()}…`;
}

function titleXml(title: string): string {
  return (
    '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p>' +
    '<a:pPr><a:defRPr sz="1200" b="1"/></a:pPr>' +
    `<a:r><a:rPr lang="ro-RO" sz="1200" b="1"/><a:t>${escapeXml(chartTitle(title))}</a:t></a:r>` +
    '</a:p></c:rich></c:tx><c:overlay val="0"/></c:title>'
  );
}

/**
 * xl/charts/chartK.xml: one clustered bar chart with one series, its values
 * labelled on the bars, no legend. Every element follows the order of its
 * schema type (CT_ChartSpace, CT_Chart, CT_BarChart, CT_BarSer, CT_DLbls,
 * CT_CatAx, CT_ValAx, CT_Scaling).
 *
 * A 'bar' chart reverses its category axis (`maxMin`), so the first category
 * is at the top. An axis' `c:crosses` places that axis on the other one, so
 * the value axis' `max` keeps it at the bottom, beside the last category,
 * where it would otherwise move to the top.
 */
function majorUnitXml(step: number | undefined): string {
  if (step === undefined) return '';
  if (!Number.isFinite(step) || step <= 0)
    throw new Error(`xlsx: a chart's majorUnit must be above 0, not ${step}`);
  return `<c:majorUnit val="${step}"/>`;
}

export function chartXml(chart: XlsxChart, sheet: PreparedSheet): string {
  const bar = chart.kind === 'bar';
  const series =
    '<c:ser><c:idx val="0"/><c:order val="0"/>' +
    `<c:spPr><a:solidFill><a:srgbClr val="${BAR_COLOUR}"/></a:solidFill></c:spPr>` +
    '<c:invertIfNegative val="0"/>' +
    '<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' +
    '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/>' +
    '<c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/>' +
    '<c:showBubbleSize val="0"/></c:dLbls>' +
    categoriesXml(sheet, chart.categories) +
    valuesXml(sheet, chart.values) +
    '</c:ser>';
  const barChart =
    `<c:barChart><c:barDir val="${bar ? 'bar' : 'col'}"/>` +
    '<c:grouping val="clustered"/><c:varyColors val="0"/>' +
    series +
    '<c:gapWidth val="60"/>' +
    `<c:axId val="${CAT_AX_ID}"/><c:axId val="${VAL_AX_ID}"/>` +
    '</c:barChart>';
  const catAx =
    `<c:catAx><c:axId val="${CAT_AX_ID}"/>` +
    `<c:scaling><c:orientation val="${bar ? 'maxMin' : 'minMax'}"/></c:scaling>` +
    `<c:delete val="0"/><c:axPos val="${bar ? 'l' : 'b'}"/>` +
    '<c:majorTickMark val="none"/><c:minorTickMark val="none"/>' +
    '<c:tickLblPos val="nextTo"/>' +
    `<c:crossAx val="${VAL_AX_ID}"/><c:crosses val="autoZero"/>` +
    '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>' +
    '<c:noMultiLvlLbl val="0"/></c:catAx>';
  const valAx =
    `<c:valAx><c:axId val="${VAL_AX_ID}"/>` +
    '<c:scaling><c:orientation val="minMax"/></c:scaling>' +
    `<c:delete val="0"/><c:axPos val="${bar ? 'b' : 'l'}"/>` +
    '<c:majorGridlines><c:spPr><a:ln w="9525">' +
    `<a:solidFill><a:srgbClr val="${GRID_COLOUR}"/></a:solidFill>` +
    '</a:ln></c:spPr></c:majorGridlines>' +
    '<c:numFmt formatCode="General" sourceLinked="1"/>' +
    '<c:majorTickMark val="none"/><c:minorTickMark val="none"/>' +
    '<c:tickLblPos val="nextTo"/>' +
    `<c:crossAx val="${CAT_AX_ID}"/><c:crosses val="${bar ? 'max' : 'autoZero'}"/>` +
    '<c:crossBetween val="between"/>' +
    majorUnitXml(chart.majorUnit) +
    '</c:valAx>';
  return (
    XML_DECLARATION +
    `<c:chartSpace xmlns:c="${CHART_NS}" xmlns:a="${DRAWING_NS}" xmlns:r="${REL_NS}">` +
    '<c:roundedCorners val="0"/>' +
    '<c:chart>' +
    titleXml(chart.title) +
    '<c:autoTitleDeleted val="0"/>' +
    `<c:plotArea><c:layout/>${barChart}${catAx}${valAx}</c:plotArea>` +
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>' +
    '</c:chart>' +
    '</c:chartSpace>'
  );
}

/** One chart's frame on a drawing. */
export type ChartFrame = {
  anchor: XlsxChart['anchor'];
  /** The drawing's relationship to the chart part. */
  relId: string;
  /** Unique within the drawing. */
  id: number;
  title: string;
};

function markerXml(tag: 'from' | 'to', col: number, row: number): string {
  return (
    `<xdr:${tag}><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff>` +
    `<xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`
  );
}

function anchorXml({ anchor, relId, id, title }: ChartFrame): string {
  const alt = escapeXml(chartTitle(title));
  return (
    '<xdr:twoCellAnchor>' +
    markerXml('from', anchor.fromCol, anchor.fromRow) +
    markerXml('to', anchor.toCol, anchor.toRow) +
    '<xdr:graphicFrame macro="">' +
    `<xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Grafic ${id - 1}" descr="${alt}"/>` +
    '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
    '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
    `<a:graphic><a:graphicData uri="${CHART_NS}"><c:chart r:id="${relId}"/></a:graphicData></a:graphic>` +
    '</xdr:graphicFrame>' +
    '<xdr:clientData/>' +
    '</xdr:twoCellAnchor>'
  );
}

/** xl/drawings/drawingN.xml: one two-cell anchor per chart on the sheet. */
export function drawingXml(frames: readonly ChartFrame[]): string {
  return (
    XML_DECLARATION +
    `<xdr:wsDr xmlns:xdr="${SHEET_DRAWING_NS}" xmlns:a="${DRAWING_NS}" xmlns:c="${CHART_NS}" xmlns:r="${REL_NS}">` +
    frames.map(anchorXml).join('') +
    '</xdr:wsDr>'
  );
}
