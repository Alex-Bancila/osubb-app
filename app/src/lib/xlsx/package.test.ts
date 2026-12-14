import { describe, expect, it } from 'vitest';
import {
  all,
  isMalformed,
  readXlsx,
  rels,
  type XlsxPackage,
} from '../../test/xlsx-package';
import { writeXlsx, XLSX_MIME, type XlsxChart, type XlsxSheet } from '.';

const chartOn = (kind: XlsxChart['kind'], fromRow: number): XlsxChart => ({
  kind,
  title: 'Cum a fost?',
  categories: { col: 0, fromRow, toRow: fromRow + 2 },
  values: { col: 1, fromRow, toRow: fromRow + 2 },
  anchor: { fromCol: 3, fromRow, toCol: 10, toRow: fromRow + 12 },
});

/** Three sheets as a Form's file has them: answers, questions, charts. */
function workbook(): XlsxSheet[] {
  return [
    {
      name: 'Răspunsuri',
      rows: [
        ['Trimis la', 'Membru', 'Cum a fost?'],
        [
          { datetime: { year: 2026, month: 12, day: 12, hour: 18, minute: 4 } },
          'Ana',
          5,
        ],
      ],
      freezeHeader: true,
      autoFilter: true,
      columnWidths: [18, 24, 30],
    },
    {
      name: 'Întrebări',
      rows: [
        ['Nr.', 'Întrebare'],
        [1, 'Cum a fost?'],
      ],
    },
    {
      name: 'Grafice',
      rows: [
        [{ text: 'Cum a fost?', bold: true }],
        ['Variantă', 'Răspunsuri'],
        ['Bine', 3],
        ['Așa și așa', 1],
        ['Rău', 0],
      ],
      charts: [chartOn('bar', 2), chartOn('column', 2)],
    },
  ];
}

/** Every part and every relationship, as a spreadsheet program reads them. */
function expectSoundPackage(pkg: XlsxPackage): void {
  for (const path of pkg.parts.keys()) {
    expect(isMalformed(pkg.xml(path)), path).toBe(false);
  }

  const types = pkg.xml('[Content_Types].xml');
  const defaults = new Set(
    all(types, 'Default').map((d) => d.getAttribute('Extension')),
  );
  const overrides = new Set(
    all(types, 'Override').map((o) => o.getAttribute('PartName')),
  );
  for (const path of pkg.parts.keys()) {
    if (path === '[Content_Types].xml') continue;
    const extension = path.slice(path.lastIndexOf('.') + 1);
    expect(
      overrides.has(`/${path}`) || defaults.has(extension),
      `${path} has a content type`,
    ).toBe(true);
  }
  for (const name of overrides) {
    expect(pkg.parts.has((name ?? '').slice(1)), `${name} exists`).toBe(true);
  }

  for (const path of pkg.parts.keys()) {
    if (!path.endsWith('.rels')) continue;
    const entries = rels(pkg, path);
    expect(new Set(entries.map((r) => r.id)).size).toBe(entries.length);
    for (const rel of entries) {
      expect(pkg.parts.has(rel.path), `${path} → ${rel.target}`).toBe(true);
    }
  }
}

describe('writeXlsx: the package', () => {
  it('names the .xlsx MIME type', () => {
    expect(XLSX_MIME).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  });

  it('writes every part a spreadsheet program needs, and only those', () => {
    const pkg = readXlsx(writeXlsx(workbook()));
    expect([...pkg.parts.keys()].sort()).toEqual(
      [
        '[Content_Types].xml',
        '_rels/.rels',
        'docProps/app.xml',
        'docProps/core.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/charts/chart1.xml',
        'xl/charts/chart2.xml',
        'xl/drawings/_rels/drawing1.xml.rels',
        'xl/drawings/drawing1.xml',
        'xl/sharedStrings.xml',
        'xl/styles.xml',
        'xl/workbook.xml',
        'xl/worksheets/_rels/sheet3.xml.rels',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
        'xl/worksheets/sheet3.xml',
      ].sort(),
    );
    expect([...pkg.parts.keys()][0]).toBe('[Content_Types].xml');
  });

  it('is well-formed, typed and fully linked', () => {
    expectSoundPackage(readXlsx(writeXlsx(workbook())));
  });

  it('is sound with one bare sheet too', () => {
    const pkg = readXlsx(writeXlsx([{ name: 'Foaie', rows: [] }]));
    expectSoundPackage(pkg);
    expect(pkg.parts.has('xl/sharedStrings.xml')).toBe(true);
  });

  it('gives each part its content type', () => {
    const pkg = readXlsx(writeXlsx(workbook()));
    const typeOf = (part: string) =>
      all(pkg.xml('[Content_Types].xml'), 'Override')
        .find((o) => o.getAttribute('PartName') === part)
        ?.getAttribute('ContentType');
    expect(typeOf('/xl/workbook.xml')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
    );
    expect(typeOf('/xl/worksheets/sheet2.xml')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml',
    );
    expect(typeOf('/xl/drawings/drawing1.xml')).toBe(
      'application/vnd.openxmlformats-officedocument.drawing+xml',
    );
    expect(typeOf('/xl/charts/chart2.xml')).toBe(
      'application/vnd.openxmlformats-officedocument.drawingml.chart+xml',
    );
  });

  it('links the workbook to its sheets in order, then styles and strings', () => {
    const pkg = readXlsx(writeXlsx(workbook()));
    const sheets = all(pkg.xml('xl/workbook.xml'), 'sheet');
    const byId = new Map(
      rels(pkg, 'xl/_rels/workbook.xml.rels').map((r) => [r.id, r]),
    );
    expect(
      sheets.map((s) => [
        s.getAttribute('name'),
        s.getAttribute('sheetId'),
        byId.get(s.getAttribute('r:id') ?? '')?.path,
      ]),
    ).toEqual([
      ['Răspunsuri', '1', 'xl/worksheets/sheet1.xml'],
      ['Întrebări', '2', 'xl/worksheets/sheet2.xml'],
      ['Grafice', '3', 'xl/worksheets/sheet3.xml'],
    ]);
    const targets = [...byId.values()].map((r) => r.path);
    expect(targets).toContain('xl/styles.xml');
    expect(targets).toContain('xl/sharedStrings.xml');
  });
});

describe('writeXlsx: refusals', () => {
  const sheet = (charts: XlsxChart[]): XlsxSheet[] => [
    {
      name: 'Grafice',
      rows: [
        ['A', 1],
        ['B', 2],
        ['C', 3],
      ],
      charts,
    },
  ];
  const chart = (over: Partial<XlsxChart>): XlsxChart => ({
    kind: 'bar',
    title: 'T',
    categories: { col: 0, fromRow: 0, toRow: 2 },
    values: { col: 1, fromRow: 0, toRow: 2 },
    anchor: { fromCol: 3, fromRow: 0, toCol: 9, toRow: 10 },
    ...over,
  });

  it('refuses a workbook without sheets', () => {
    expect(() => writeXlsx([])).toThrow(/at least one sheet/);
  });

  it('accepts a chart over the sheet’s own cells', () => {
    expect(() => writeXlsx(sheet([chart({})]))).not.toThrow();
  });

  it.each([
    ['values below the last row', { values: { col: 1, fromRow: 1, toRow: 3 } }],
    [
      'categories below the last row',
      { categories: { col: 0, fromRow: 3, toRow: 5 } },
    ],
    [
      'values right of the widest row',
      { values: { col: 2, fromRow: 0, toRow: 2 } },
    ],
    ['a negative row', { categories: { col: 0, fromRow: -1, toRow: 1 } }],
    ['an upside-down range', { values: { col: 1, fromRow: 2, toRow: 0 } }],
    ['a fractional column', { values: { col: 0.5, fromRow: 0, toRow: 2 } }],
  ])('refuses a chart with %s', (_, over) => {
    expect(() => writeXlsx(sheet([chart(over)]))).toThrow(
      /fall outside sheet "Grafice"/,
    );
  });

  it('refuses categories and values of different lengths', () => {
    expect(() =>
      writeXlsx(sheet([chart({ values: { col: 1, fromRow: 0, toRow: 1 } })])),
    ).toThrow(/3 categories but 2 values/);
  });

  it.each([
    ['an empty anchor', { fromCol: 3, fromRow: 0, toCol: 3, toRow: 10 }],
    ['an inverted anchor', { fromCol: 9, fromRow: 10, toCol: 3, toRow: 0 }],
    ['a negative anchor', { fromCol: -1, fromRow: 0, toCol: 3, toRow: 10 }],
  ])('refuses %s', (_, anchor) => {
    expect(() => writeXlsx(sheet([chart({ anchor })]))).toThrow(/anchor/);
  });
});
