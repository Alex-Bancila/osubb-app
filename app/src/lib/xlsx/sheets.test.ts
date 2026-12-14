import { describe, expect, it } from 'vitest';
import {
  all,
  childNames,
  one,
  readXlsx,
  type XlsxPackage,
} from '../../test/xlsx-package';
import { writeXlsx, type XlsxChart, type XlsxSheet } from '.';
import { sheetNames } from './names';

const rows = [
  ['Trimis la', 'Membru', 'Rol atunci'],
  ['12.12', 'Ana', 'Membru'],
  ['13.12', 'Bogdan', 'Recrut'],
  ['14.12', 'Cristina'],
];

const chart: XlsxChart = {
  kind: 'bar',
  title: 'Roluri',
  categories: { col: 1, fromRow: 1, toRow: 3 },
  values: { col: 0, fromRow: 1, toRow: 3 },
  anchor: { fromCol: 4, fromRow: 0, toCol: 10, toRow: 12 },
};

function write(sheets: XlsxSheet[]): XlsxPackage {
  return readXlsx(writeXlsx(sheets));
}

/* CT_Worksheet's sequence, as far as the writer uses it. */
const WORKSHEET_ORDER = [
  'sheetPr',
  'dimension',
  'sheetViews',
  'sheetFormatPr',
  'cols',
  'sheetData',
  'sheetCalcPr',
  'sheetProtection',
  'protectedRanges',
  'scenarios',
  'autoFilter',
  'sortState',
  'dataConsolidate',
  'customSheetViews',
  'mergeCells',
  'phoneticPr',
  'conditionalFormatting',
  'dataValidations',
  'hyperlinks',
  'printOptions',
  'pageMargins',
  'pageSetup',
  'headerFooter',
  'rowBreaks',
  'colBreaks',
  'customProperties',
  'cellWatches',
  'ignoredErrors',
  'smartTags',
  'drawing',
];

describe('writeXlsx: sheet settings', () => {
  it('freezes the header row only when asked', () => {
    const pkg = write([
      { name: 'Cu', rows, freezeHeader: true },
      { name: 'Fără', rows },
    ]);
    const frozen = pkg.xml('xl/worksheets/sheet1.xml');
    const pane = one(frozen, 'pane');
    expect(pane.getAttribute('ySplit')).toBe('1');
    expect(pane.getAttribute('topLeftCell')).toBe('A2');
    expect(pane.getAttribute('activePane')).toBe('bottomLeft');
    expect(pane.getAttribute('state')).toBe('frozen');
    expect(one(frozen, 'selection').getAttribute('pane')).toBe('bottomLeft');
    expect(all(pkg.xml('xl/worksheets/sheet2.xml'), 'pane')).toHaveLength(0);
  });

  it('selects only the first tab', () => {
    const pkg = write([
      { name: 'A', rows },
      { name: 'B', rows },
    ]);
    const selected = (n: number) =>
      one(pkg.xml(`xl/worksheets/sheet${n}.xml`), 'sheetView').getAttribute(
        'tabSelected',
      );
    expect([selected(1), selected(2)]).toEqual(['1', null]);
  });

  it('filters the used range, with its hidden name, only when asked', () => {
    const pkg = write([
      { name: 'Întrebări', rows: [['Nr.']] },
      { name: 'Răspunsuri', rows, autoFilter: true },
    ]);
    // From row 0 to the last row, from column 0 to the widest row.
    expect(
      one(pkg.xml('xl/worksheets/sheet2.xml'), 'autoFilter').getAttribute(
        'ref',
      ),
    ).toBe('A1:C4');
    expect(all(pkg.xml('xl/worksheets/sheet1.xml'), 'autoFilter')).toHaveLength(
      0,
    );
    const name = one(pkg.xml('xl/workbook.xml'), 'definedName');
    expect(name.getAttribute('name')).toBe('_xlnm._FilterDatabase');
    expect(name.getAttribute('localSheetId')).toBe('1');
    expect(name.getAttribute('hidden')).toBe('1');
    expect(name.textContent).toBe("'Răspunsuri'!$A$1:$C$4");
  });

  it('names the filtered sheet in its defined name as written', () => {
    const pkg = write([{ name: 'cod_x0041_aici', rows, autoFilter: true }]);
    const name = one(pkg.xml('xl/workbook.xml'), 'definedName');
    expect(name.textContent).toContain('cod_x0041_aici');
    expect(name.textContent).not.toContain('_x005F_');
  });

  it('writes no defined names without a filter', () => {
    const pkg = write([{ name: 'A', rows, freezeHeader: true }]);
    expect(all(pkg.xml('xl/workbook.xml'), 'definedNames')).toHaveLength(0);
    expect(all(pkg.xml('xl/worksheets/sheet1.xml'), 'autoFilter')).toHaveLength(
      0,
    );
  });

  it('sets the column widths given and leaves the others to Excel', () => {
    const widths: number[] = [];
    widths[0] = 18;
    widths[2] = 40.5;
    widths[3] = Number.NaN;
    const sheet = write([{ name: 'A', rows, columnWidths: widths }]).xml(
      'xl/worksheets/sheet1.xml',
    );
    expect(
      all(sheet, 'col').map((c) => [
        c.getAttribute('min'),
        c.getAttribute('max'),
        c.getAttribute('width'),
        c.getAttribute('customWidth'),
      ]),
    ).toEqual([
      ['1', '1', '18', '1'],
      ['3', '3', '40.5', '1'],
    ]);
  });

  it('writes no cols element without widths', () => {
    const sheet = write([{ name: 'A', rows }]).xml('xl/worksheets/sheet1.xml');
    expect(all(sheet, 'cols')).toHaveLength(0);
  });

  it('puts the worksheet’s children in the schema’s order', () => {
    const sheet = write([
      {
        name: 'Toate',
        rows,
        columnWidths: [10, 20],
        freezeHeader: true,
        autoFilter: true,
        charts: [chart],
      },
    ]).xml('xl/worksheets/sheet1.xml');
    const names = childNames(sheet.documentElement);
    expect(names).toEqual([
      'dimension',
      'sheetViews',
      'sheetFormatPr',
      'cols',
      'sheetData',
      'autoFilter',
      'pageMargins',
      'drawing',
    ]);
    const positions = names.map((name) => WORKSHEET_ORDER.indexOf(name));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('writes an empty sheet as A1', () => {
    const sheet = write([{ name: 'Gol', rows: [] }]).xml(
      'xl/worksheets/sheet1.xml',
    );
    expect(one(sheet, 'dimension').getAttribute('ref')).toBe('A1');
    expect(all(sheet, 'row')).toHaveLength(0);
  });
});

describe('writeXlsx: sheet names', () => {
  it('strips the characters Excel forbids and keeps Romanian letters', () => {
    expect(sheetNames(['Ră[sp]un:s*u?r/i\\', 'Întrebări'])).toEqual([
      'Răspunsuri',
      'Întrebări',
    ]);
  });

  it('cuts a name to 31 characters', () => {
    const [name] = sheetNames(['Formularul de feedback după Balul Bobocilor']);
    expect(name).toBe('Formularul de feedback după Bal');
    expect(name).toHaveLength(31);
  });

  it('makes repeated names unique, regardless of case, within 31 characters', () => {
    const long = 'Răspunsuri la formularul de înscriere';
    expect(sheetNames(['Grafice', 'grafice', 'GRAFICE', long, long])).toEqual([
      'Grafice',
      'grafice (2)',
      'GRAFICE (3)',
      'Răspunsuri la formularul de îns',
      'Răspunsuri la formularul de (2)',
    ]);
  });

  it('names an empty tab, and avoids Excel’s reserved History', () => {
    expect(sheetNames(['', ' [*] ', 'History', "'citat'", 'a\u0000b'])).toEqual(
      ['Foaie1', 'Foaie2', 'History (2)', 'citat', 'ab'],
    );
    expect(sheetNames(["' 'a", "O'Brien", "a' '"])).toEqual([
      'a',
      "O'Brien",
      // "a' '" is also "a" once its end is trimmed: the repeat is numbered.
      'a (2)',
    ]);
  });

  it('writes the final names into the workbook', () => {
    const pkg = write([
      { name: 'Grafice', rows },
      { name: 'Grafice', rows },
    ]);
    expect(
      all(pkg.xml('xl/workbook.xml'), 'sheet').map((s) =>
        s.getAttribute('name'),
      ),
    ).toEqual(['Grafice', 'Grafice (2)']);
  });

  it('refers a chart to its sheet by the final, quoted name', () => {
    const pkg = write([
      { name: "Grafice d'ale", rows },
      { name: "Grafice d'ale", rows, charts: [chart] },
    ]);
    const refs = all(pkg.xml('xl/charts/chart1.xml'), 'c:f').map(
      (f) => f.textContent,
    );
    expect(refs).toEqual([
      "'Grafice d''ale (2)'!$B$2:$B$4",
      "'Grafice d''ale (2)'!$A$2:$A$4",
    ]);
  });
});
