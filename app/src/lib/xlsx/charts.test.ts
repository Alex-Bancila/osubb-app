import { describe, expect, it } from 'vitest';
import {
  all,
  one,
  readXlsx,
  rels,
  val,
  type XlsxPackage,
} from '../../test/xlsx-package';
import { writeXlsx, type XlsxChart, type XlsxSheet } from '.';
import { chartTitle } from './chart';

/* A Grafice block: the question, a header, then one row per option. */
const rows: XlsxSheet['rows'] = [
  [{ text: 'Cum ți s-a părut evenimentul?', bold: true }],
  [
    { text: 'Variantă', bold: true },
    { text: 'Răspunsuri', bold: true },
    { text: 'Procent', bold: true },
  ],
  ['Foarte bine', 12, { number: 0.6, format: 'percent' }],
  ['Bine', 5, { number: 0.25, format: 'percent' }],
  [null, 0, { number: 0, format: 'percent' }],
  ['Slab & „rău”', 3, { number: 0.15, format: 'percent' }],
];

const chart = (over: Partial<XlsxChart> = {}): XlsxChart => ({
  kind: 'bar',
  title: 'Cum ți s-a părut evenimentul?',
  categories: { col: 0, fromRow: 2, toRow: 5 },
  values: { col: 1, fromRow: 2, toRow: 5 },
  anchor: { fromCol: 4, fromRow: 0, toCol: 11, toRow: 14 },
  ...over,
});

function write(charts: XlsxChart[]): XlsxPackage {
  return readXlsx(writeXlsx([{ name: 'Grafice', rows, charts }]));
}

/** The element's children, by local name, follow the schema type's sequence. */
function expectSchemaOrder(element: Element, sequence: string[]): void {
  const names = [...element.children].map((child) => child.localName);
  const positions = names.map((name) => sequence.indexOf(name));
  expect(
    positions.every((p) => p >= 0),
    `${element.localName}: ${names.join(', ')}`,
  ).toBe(true);
  expect(positions, `${element.localName}: ${names.join(', ')}`).toEqual(
    [...positions].sort((a, b) => a - b),
  );
}

describe('writeXlsx: charts', () => {
  it('draws a bar chart with the first category at the top and the values at the bottom', () => {
    const doc = write([chart({ kind: 'bar' })]).xml('xl/charts/chart1.xml');
    expect(val(doc, 'c:barDir')).toBe('bar');
    const catAx = one(doc, 'c:catAx');
    const valAx = one(doc, 'c:valAx');
    expect(val(catAx, 'c:orientation')).toBe('maxMin');
    expect(val(catAx, 'c:axPos')).toBe('l');
    expect(val(valAx, 'c:orientation')).toBe('minMax');
    // The value axis meets the reversed category axis at its last category.
    expect(val(valAx, 'c:crosses')).toBe('max');
    expect(val(valAx, 'c:axPos')).toBe('b');
  });

  it('draws a column chart left to right', () => {
    const doc = write([chart({ kind: 'column' })]).xml('xl/charts/chart1.xml');
    expect(val(doc, 'c:barDir')).toBe('col');
    expect(val(one(doc, 'c:catAx'), 'c:orientation')).toBe('minMax');
    expect(val(one(doc, 'c:catAx'), 'c:axPos')).toBe('b');
    expect(val(one(doc, 'c:valAx'), 'c:crosses')).toBe('autoZero');
  });

  it('draws one clustered series with its values labelled, no legend', () => {
    const doc = write([chart()]).xml('xl/charts/chart1.xml');
    expect(val(doc, 'c:grouping')).toBe('clustered');
    expect(val(doc, 'c:varyColors')).toBe('0');
    expect(all(doc, 'c:ser')).toHaveLength(1);
    const labels = one(doc, 'c:dLbls');
    expect(val(labels, 'c:showVal')).toBe('1');
    for (const other of [
      'c:showLegendKey',
      'c:showCatName',
      'c:showSerName',
      'c:showPercent',
      'c:showBubbleSize',
    ]) {
      expect(val(labels, other), other).toBe('0');
    }
    expect(all(doc, 'c:legend')).toHaveLength(0);
    expect(val(doc, 'c:plotVisOnly')).toBe('1');
    expect(val(doc, 'c:autoTitleDeleted')).toBe('0');
    expect(one(one(doc, 'c:title'), 'a:t').textContent).toBe(
      'Cum ți s-a părut evenimentul?',
    );
  });

  it('links the axes to each other and to the chart', () => {
    const doc = write([chart()]).xml('xl/charts/chart1.xml');
    const ids = all(one(doc, 'c:barChart'), 'c:axId').map((a) =>
      a.getAttribute('val'),
    );
    const catAx = one(doc, 'c:catAx');
    const valAx = one(doc, 'c:valAx');
    const catId = all(catAx, 'c:axId')[0]?.getAttribute('val');
    const valId = all(valAx, 'c:axId')[0]?.getAttribute('val');
    expect(ids).toEqual([catId, valId]);
    expect(catId).not.toBe(valId);
    expect(val(catAx, 'c:crossAx')).toBe(valId);
    expect(val(valAx, 'c:crossAx')).toBe(catId);
  });

  it('refers to the cells and caches their values in order', () => {
    const doc = write([chart()]).xml('xl/charts/chart1.xml');
    const cat = one(doc, 'c:cat');
    const values = one(doc, 'c:val');
    expect(one(cat, 'c:f').textContent).toBe("'Grafice'!$A$3:$A$6");
    expect(one(values, 'c:f').textContent).toBe("'Grafice'!$B$3:$B$6");
    expect(val(one(cat, 'c:strCache'), 'c:ptCount')).toBe('4');
    expect(val(one(values, 'c:numCache'), 'c:ptCount')).toBe('4');
    const points = (node: Element) =>
      all(node, 'c:pt').map((pt) => [
        pt.getAttribute('idx'),
        one(pt, 'c:v').textContent,
      ]);
    // The empty label (row 5) has no point; its index stays reserved.
    expect(points(cat)).toEqual([
      ['0', 'Foarte bine'],
      ['1', 'Bine'],
      ['3', 'Slab & „rău”'],
    ]);
    expect(points(values)).toEqual([
      ['0', '12'],
      ['1', '5'],
      ['2', '0'],
      ['3', '3'],
    ]);
    expect(one(values, 'c:formatCode').textContent).toBe('General');
  });

  it('caches a percent column with its format', () => {
    const doc = write([
      chart({ values: { col: 2, fromRow: 2, toRow: 5 } }),
    ]).xml('xl/charts/chart1.xml');
    const values = one(doc, 'c:val');
    expect(one(values, 'c:formatCode').textContent).toBe('0%');
    expect(all(values, 'c:v').map((v) => v.textContent)).toEqual([
      '0.6',
      '0.25',
      '0',
      '0.15',
    ]);
  });

  it('writes every chart element in its schema type’s order', () => {
    for (const kind of ['bar', 'column'] as const) {
      const doc = write([chart({ kind, majorUnit: 2 })]).xml(
        'xl/charts/chart1.xml',
      );
      expectSchemaOrder(doc.documentElement, [
        'date1904',
        'lang',
        'roundedCorners',
        'AlternateContent',
        'style',
        'clrMapOvr',
        'pivotSource',
        'protection',
        'chart',
        'spPr',
        'txPr',
        'externalData',
        'printSettings',
        'userShapes',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:chart'), [
        'title',
        'autoTitleDeleted',
        'pivotFmts',
        'view3D',
        'floor',
        'sideWall',
        'backWall',
        'plotArea',
        'legend',
        'plotVisOnly',
        'dispBlanksAs',
        'showDLblsOverMax',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:title'), [
        'tx',
        'layout',
        'overlay',
        'spPr',
        'txPr',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:plotArea'), [
        'layout',
        'barChart',
        'catAx',
        'valAx',
        'dTable',
        'spPr',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:barChart'), [
        'barDir',
        'grouping',
        'varyColors',
        'ser',
        'dLbls',
        'gapWidth',
        'overlap',
        'serLines',
        'axId',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:ser'), [
        'idx',
        'order',
        'tx',
        'spPr',
        'invertIfNegative',
        'pictureOptions',
        'dPt',
        'dLbls',
        'trendline',
        'errBars',
        'cat',
        'val',
        'shape',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:dLbls'), [
        'dLbl',
        'delete',
        'numFmt',
        'spPr',
        'txPr',
        'dLblPos',
        'showLegendKey',
        'showVal',
        'showCatName',
        'showSerName',
        'showPercent',
        'showBubbleSize',
        'separator',
        'showLeaderLines',
        'leaderLines',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:strRef'), ['f', 'strCache', 'extLst']);
      expectSchemaOrder(one(doc, 'c:strCache'), ['ptCount', 'pt', 'extLst']);
      expectSchemaOrder(one(doc, 'c:numRef'), ['f', 'numCache', 'extLst']);
      expectSchemaOrder(one(doc, 'c:numCache'), [
        'formatCode',
        'ptCount',
        'pt',
        'extLst',
      ]);
      const axis = [
        'axId',
        'scaling',
        'delete',
        'axPos',
        'majorGridlines',
        'minorGridlines',
        'title',
        'numFmt',
        'majorTickMark',
        'minorTickMark',
        'tickLblPos',
        'spPr',
        'txPr',
        'crossAx',
        'crosses',
        'crossesAt',
      ];
      expectSchemaOrder(one(doc, 'c:catAx'), [
        ...axis,
        'auto',
        'lblAlgn',
        'lblOffset',
        'tickLblSkip',
        'tickMarkSkip',
        'noMultiLvlLbl',
        'extLst',
      ]);
      expectSchemaOrder(one(doc, 'c:valAx'), [
        ...axis,
        'crossBetween',
        'majorUnit',
        'minorUnit',
        'dispUnits',
        'extLst',
      ]);
      for (const scaling of all(doc, 'c:scaling')) {
        expectSchemaOrder(scaling, [
          'logBase',
          'orientation',
          'max',
          'min',
          'extLst',
        ]);
      }
    }
  });

  it('places two charts on one sheet with two anchors, two parts and unique ids', () => {
    const pkg = write([
      chart({ kind: 'bar' }),
      chart({
        kind: 'column',
        title: 'Al doilea',
        anchor: { fromCol: 4, fromRow: 15, toCol: 11, toRow: 29 },
      }),
    ]);
    const sheetRels = rels(pkg, 'xl/worksheets/_rels/sheet1.xml.rels');
    expect(sheetRels).toHaveLength(1);
    const drawingId = one(
      pkg.xml('xl/worksheets/sheet1.xml'),
      'drawing',
    ).getAttribute('r:id');
    expect(sheetRels[0]?.id).toBe(drawingId);
    expect(sheetRels[0]?.path).toBe('xl/drawings/drawing1.xml');

    const drawing = pkg.xml('xl/drawings/drawing1.xml');
    const anchors = all(drawing, 'xdr:twoCellAnchor');
    expect(anchors).toHaveLength(2);
    for (const anchor of anchors) {
      expect([...anchor.children].map((c) => c.localName)).toEqual([
        'from',
        'to',
        'graphicFrame',
        'clientData',
      ]);
      expect(
        [...one(anchor, 'xdr:graphicFrame').children].map((c) => c.localName),
      ).toEqual(['nvGraphicFramePr', 'xfrm', 'graphic']);
      expect(one(anchor, 'a:graphicData').getAttribute('uri')).toBe(
        'http://schemas.openxmlformats.org/drawingml/2006/chart',
      );
    }
    const marker = (anchor: Element, tag: string) =>
      ['xdr:col', 'xdr:colOff', 'xdr:row', 'xdr:rowOff'].map(
        (name) => one(one(anchor, tag), name).textContent,
      );
    expect(marker(anchors[1] as Element, 'xdr:from')).toEqual([
      '4',
      '0',
      '15',
      '0',
    ]);
    expect(marker(anchors[1] as Element, 'xdr:to')).toEqual([
      '11',
      '0',
      '29',
      '0',
    ]);

    const frameIds = all(drawing, 'xdr:cNvPr').map((c) => c.getAttribute('id'));
    expect(new Set(frameIds).size).toBe(2);
    const chartRelIds = all(drawing, 'c:chart').map((c) =>
      c.getAttribute('r:id'),
    );
    expect(new Set(chartRelIds).size).toBe(2);
    const byId = new Map(
      rels(pkg, 'xl/drawings/_rels/drawing1.xml.rels').map((r) => [
        r.id,
        r.path,
      ]),
    );
    expect(chartRelIds.map((id) => byId.get(id ?? ''))).toEqual([
      'xl/charts/chart1.xml',
      'xl/charts/chart2.xml',
    ]);
    expect(val(pkg.xml('xl/charts/chart1.xml'), 'c:barDir')).toBe('bar');
    expect(val(pkg.xml('xl/charts/chart2.xml'), 'c:barDir')).toBe('col');
  });

  it('numbers drawings and charts across sheets', () => {
    const pkg = readXlsx(
      writeXlsx([
        { name: 'Unu', rows, charts: [chart()] },
        { name: 'Fără', rows },
        { name: 'Trei', rows, charts: [chart(), chart({ kind: 'column' })] },
      ]),
    );
    expect(rels(pkg, 'xl/worksheets/_rels/sheet3.xml.rels')[0]?.path).toBe(
      'xl/drawings/drawing2.xml',
    );
    expect(
      rels(pkg, 'xl/drawings/_rels/drawing2.xml.rels').map((r) => r.path),
    ).toEqual(['xl/charts/chart2.xml', 'xl/charts/chart3.xml']);
    expect(
      all(pkg.xml('xl/charts/chart2.xml'), 'c:f').map((f) => f.textContent),
    ).toEqual(["'Trei'!$A$3:$A$6", "'Trei'!$B$3:$B$6"]);
  });

  it('gives a sheet without charts no drawing', () => {
    const pkg = readXlsx(writeXlsx([{ name: 'Răspunsuri', rows }]));
    expect(all(pkg.xml('xl/worksheets/sheet1.xml'), 'drawing')).toHaveLength(0);
    const paths = [...pkg.parts.keys()];
    expect(
      paths.filter((p) => /drawing|chart|worksheets\/_rels/.test(p)),
    ).toEqual([]);
    expect(pkg.parts.get('[Content_Types].xml')).not.toMatch(/drawing|chart/);
  });

  it('names its sheet in the formula as written, since c:f is not an escaped string', () => {
    const pkg = readXlsx(
      writeXlsx([{ name: 'cod_x0041_aici', rows, charts: [chart()] }]),
    );
    const formulas = all(pkg.xml('xl/charts/chart1.xml'), 'c:f').map(
      (f) => f.textContent ?? '',
    );
    expect(formulas).toHaveLength(2);
    for (const formula of formulas) {
      expect(formula).toContain('cod_x0041_aici');
      expect(formula).not.toContain('_x005F_');
    }
    // The tab name itself is ST_Xstring, so the workbook escapes it; Excel
    // reads it back as cod_x0041_aici, the name the formulas use.
    expect(one(pkg.xml('xl/workbook.xml'), 'sheet').getAttribute('name')).toBe(
      'cod_x005F_x0041_aici',
    );
  });

  it('steps the value axis by a given whole unit, or leaves the step to the reader', () => {
    const stepped = write([chart({ majorUnit: 5 })]).xml(
      'xl/charts/chart1.xml',
    );
    expect(val(one(stepped, 'c:valAx'), 'c:majorUnit')).toBe('5');
    const free = write([chart()]).xml('xl/charts/chart1.xml');
    expect(all(free, 'c:majorUnit')).toHaveLength(0);
    expect(() => write([chart({ majorUnit: 0 })])).toThrow(/majorUnit/);
  });

  it('keeps a title on one line, within Excel’s 255 characters', () => {
    expect(chartTitle('  Două\nrânduri  ')).toBe('Două rânduri');
    const long = chartTitle('a'.repeat(300));
    expect(long).toHaveLength(255);
    expect(long.endsWith('…')).toBe(true);
  });
});
