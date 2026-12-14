import { afterEach, describe, expect, it } from 'vitest';
import {
  all,
  cell,
  cellValue,
  one,
  readXlsx,
  sharedStrings,
  type XlsxPackage,
} from '../../test/xlsx-package';
import { writeXlsx, type XlsxCell, type XlsxDateTime } from '.';
import { excelSerial } from './cells';
import { STYLE } from './styles';
import { columnLetters } from './xml';

/** One sheet holding one row of cells. */
function row(cells: XlsxCell[]): { pkg: XlsxPackage; sheet: Document } {
  const pkg = readXlsx(writeXlsx([{ name: 'Foaie', rows: [cells] }]));
  return { pkg, sheet: pkg.xml('xl/worksheets/sheet1.xml') };
}

function only(cells: XlsxCell[], ref = 'A1') {
  const { pkg, sheet } = row(cells);
  const c = cell(sheet, ref);
  if (!c) throw new Error(`no cell ${ref}`);
  return {
    pkg,
    c,
    type: c.getAttribute('t'),
    style: Number(c.getAttribute('s') ?? 0),
    value: cellValue(pkg, c),
  };
}

const at = (
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): XlsxDateTime => ({ year, month, day, hour, minute });

describe('writeXlsx: cell types and styles', () => {
  it.each<[string, XlsxCell, string | null, number, string]>([
    ['plain text', 'Ana', 's', STYLE.default, 'Ana'],
    ['bold text', { text: 'Total', bold: true }, 's', STYLE.bold, 'Total'],
    ['wrapped text', { text: 'Lung', wrap: true }, 's', STYLE.wrap, 'Lung'],
    [
      'bold wrapped text',
      { text: 'Titlu', bold: true, wrap: true },
      's',
      STYLE.boldWrap,
      'Titlu',
    ],
    ['a general number', 4.5, null, STYLE.default, '4.5'],
    ['an integer', { number: 7, format: 'integer' }, null, STYLE.integer, '7'],
    [
      'a decimal',
      { number: 4.125, format: 'decimal2' },
      null,
      STYLE.decimal2,
      '4.125',
    ],
    [
      'a share',
      { number: 0.25, format: 'percent' },
      null,
      STYLE.percent,
      '0.25',
    ],
    ['a bold number', { number: 3, bold: true }, null, STYLE.bold, '3'],
    [
      'a bold share',
      { number: 1, format: 'percent', bold: true },
      null,
      STYLE.boldPercent,
      '1',
    ],
    [
      'a bold decimal',
      { number: 4.5, format: 'decimal2', bold: true },
      null,
      STYLE.boldDecimal2,
      '4.5',
    ],
    [
      'a bold integer',
      { number: 12, format: 'integer', bold: true },
      null,
      STYLE.boldInteger,
      '12',
    ],
    ['a datetime', { datetime: at(2024, 1, 1) }, null, STYLE.datetime, '45292'],
  ])('writes %s', (_, input, type, style, value) => {
    const written = only([input]);
    expect(written.type).toBe(type);
    expect(written.style).toBe(style);
    expect(written.value).toBe(value);
  });

  it('gives each style the number format and font it names', () => {
    const styles = readXlsx(writeXlsx([{ name: 'S', rows: [] }])).xml(
      'xl/styles.xml',
    );
    const xfs = all(one(styles, 'cellXfs'), 'xf');
    expect(one(styles, 'cellXfs').getAttribute('count')).toBe(
      String(xfs.length),
    );
    const fmt = (style: number) => xfs[style]?.getAttribute('numFmtId');
    const font = (style: number) => xfs[style]?.getAttribute('fontId');
    expect(fmt(STYLE.datetime)).toBe('164');
    expect(fmt(STYLE.percent)).toBe('9');
    expect(fmt(STYLE.boldPercent)).toBe('9');
    expect(fmt(STYLE.decimal2)).toBe('2');
    expect(fmt(STYLE.boldDecimal2)).toBe('2');
    expect(fmt(STYLE.integer)).toBe('1');
    expect(fmt(STYLE.boldInteger)).toBe('1');
    expect(font(STYLE.bold)).toBe('1');
    expect(font(STYLE.boldWrap)).toBe('1');
    expect(font(STYLE.default)).toBe('0');
    expect(xfs[STYLE.wrap]?.getAttribute('applyAlignment')).toBe('1');
    expect(
      one(xfs[STYLE.wrap] as Element, 'alignment').getAttribute('wrapText'),
    ).toBe('1');
    expect(
      all(styles, 'numFmt').map((f) => [
        f.getAttribute('numFmtId'),
        f.getAttribute('formatCode'),
      ]),
    ).toEqual([['164', 'dd.mm.yyyy hh:mm']]);
    const fonts = all(one(styles, 'fonts'), 'font');
    expect(all(fonts[1] as Element, 'b')).toHaveLength(1);
    expect(
      all(styles, 'patternFill').map((f) => f.getAttribute('patternType')),
    ).toEqual(['none', 'gray125']);
  });

  it('writes no cell for null, an empty string or a number that is not finite', () => {
    const { sheet } = row([
      null,
      '',
      Number.NaN,
      Infinity,
      { number: -Infinity, bold: true },
      { text: '' },
      { datetime: at(2026, Number.NaN, 1) },
      'B',
    ]);
    expect(all(sheet, 'c').map((c) => c.getAttribute('r'))).toEqual(['H1']);
  });

  it('writes no row whose cells are all empty', () => {
    const sheet = readXlsx(
      writeXlsx([{ name: 'F', rows: [['A'], [null, null], [], ['B']] }]),
    ).xml('xl/worksheets/sheet1.xml');
    expect(all(sheet, 'row').map((r) => r.getAttribute('r'))).toEqual([
      '1',
      '4',
    ]);
    expect(one(sheet, 'dimension').getAttribute('ref')).toBe('A1:B4');
  });

  it('shares each distinct text once and counts every use', () => {
    const { pkg } = row(['da', 'nu', 'da', { text: 'da', bold: true }]);
    expect(sharedStrings(pkg)).toEqual(['da', 'nu']);
    const sst = one(pkg.xml('xl/sharedStrings.xml'), 'sst');
    expect(sst.getAttribute('count')).toBe('4');
    expect(sst.getAttribute('uniqueCount')).toBe('2');
  });
});

describe('writeXlsx: dates', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('writes 2026-12-12 18:04 as its exact Excel serial', () => {
    // Independently: 2024-01-01 is serial 45 292 in Excel. 2024 has 366 days
    // and 2025 has 365, so 2026-01-01 is 45 292 + 731 = 46 023, and 12 December
    // is day 346 of 2026: 46 023 + 345 = 46 368. 18:04 is 1 084 of 1 440 minutes.
    const expected = 46368 + 1084 / 1440;
    const { value } = only([{ datetime: at(2026, 12, 12, 18, 4) }]);
    expect(Number(value)).toBeCloseTo(expected, 10);
    expect(value).toMatch(/^46368\.7527777777/);
  });

  it('counts from 1899-12-30, as Excel’s 1900 system does after February 1900', () => {
    expect(excelSerial(at(1900, 3, 1))).toBe(61);
    expect(excelSerial(at(1970, 1, 1))).toBe(25569);
    expect(excelSerial(at(2024, 1, 1, 12, 0))).toBe(45292.5);
  });

  it.each(['UTC', 'Europe/Bucharest', 'America/Los_Angeles', 'Asia/Tokyo'])(
    'gives the same serial in the time zone %s',
    (tz) => {
      process.env.TZ = tz;
      expect(excelSerial(at(2026, 3, 29, 3, 30))).toBe(
        46110 + (3 * 60 + 30) / 1440,
      );
    },
  );

  it('writes no date before 1900 or with fields that are not numbers', () => {
    expect(excelSerial(at(1899, 1, 1))).toBeNull();
    expect(excelSerial(at(26, 1, 1))).toBeNull();
    expect(excelSerial(at(2026, 1, Number.NaN))).toBeNull();
  });

  it('writes no date for fields outside the calendar, rather than rolling them over', () => {
    expect(excelSerial(at(2026, 2, 30))).toBeNull();
    expect(excelSerial(at(2026, 13, 1))).toBeNull();
    expect(excelSerial(at(2026, 1, 1, 24, 0))).toBeNull();
    expect(excelSerial(at(2026, 1, 1, 12, 60))).toBeNull();
    expect(excelSerial(at(2026, 1, 1.5))).toBeNull();
    expect(excelSerial(at(2026, 2, 28))).toBe(46081);
    expect(excelSerial(at(2024, 2, 29))).toBe(45351);
  });
});

describe('writeXlsx: text', () => {
  it('round-trips XML-special characters and Romanian diacritics', () => {
    const text = `<Răspuns> & "citat" 'apostrof' ăâîșț ĂÂÎȘȚ`;
    const { value, pkg } = only([text]);
    expect(value).toBe(text);
    expect(pkg.parts.get('xl/sharedStrings.xml')).toContain(
      '&lt;Răspuns&gt; &amp; &quot;citat&quot; &apos;apostrof&apos;',
    );
  });

  it('keeps a literal _xHHHH_ from reading as an escaped character', () => {
    const { pkg } = only(['cod_x0041_aici']);
    expect(pkg.parts.get('xl/sharedStrings.xml')).toContain(
      'cod_x005F_x0041_aici',
    );
  });

  it('strips characters XML 1.0 forbids and keeps tabs and line breaks', () => {
    const { value } = only([
      'a\u0000b\u0007c\u000bd\u001fe￾f\ud800g\tde\r\nlinie\rnouă 😀',
    ]);
    expect(value).toBe('abcdefg\tde\nlinie\nnouă 😀');
  });

  it('preserves leading and trailing whitespace', () => {
    const { pkg } = row([' spațiu', 'rând\n', 'simplu']);
    const ts = all(pkg.xml('xl/sharedStrings.xml'), 't');
    expect(ts.map((t) => t.getAttribute('xml:space'))).toEqual([
      'preserve',
      'preserve',
      null,
    ]);
    expect(sharedStrings(pkg)).toEqual([' spațiu', 'rând\n', 'simplu']);
  });

  it('cuts a text to Excel’s 32 767 characters, never inside a surrogate pair', () => {
    expect(only(['x'.repeat(40000)]).value).toHaveLength(32767);
    const emoji = only(['a'.repeat(32766) + '😀']).value;
    expect(emoji).toHaveLength(32766);
    expect(emoji.endsWith('a')).toBe(true);
  });
});

describe('writeXlsx: references', () => {
  it('names columns past Z as Excel does', () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702, 16383].map(columnLetters)).toEqual(
      ['A', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA', 'XFD'],
    );
    const cells = Array.from({ length: 30 }, (_, i) => i);
    const { sheet } = row(cells);
    expect(cell(sheet, 'Z1')?.textContent).toBe('25');
    expect(cell(sheet, 'AA1')?.textContent).toBe('26');
    expect(cell(sheet, 'AD1')?.textContent).toBe('29');
    expect(one(sheet, 'dimension').getAttribute('ref')).toBe('A1:AD1');
  });
});
