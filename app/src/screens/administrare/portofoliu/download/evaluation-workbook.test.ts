import { describe, expect, it, vi } from 'vitest';

// The reads behind these types load the client; nothing here calls it.
vi.mock('../../../../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../../../../test/supabase-mock')
  >('../../../../test/supabase-mock');
  return { supabase: supabaseClientMock };
});

import { bandWidth, writeXlsx, type XlsxCell } from '../../../../lib/xlsx';
import type { MemberContact } from '../../../../queries/member-contacts';
import type {
  RankingRow,
  RoleEvaluation,
  RunCandidate,
  RunSignal,
} from '../../../../queries/role-evaluations';
import { all, cell, cellValue, readXlsx } from '../../../../test/xlsx-package';
import {
  buildEvaluationWorkbook,
  candidatesSheet,
  chartSheet,
  evaluationFileName,
  NO_THRESHOLD,
  NO_RANKING_NOTE,
  pointBands,
  rankingSheet,
  RECOMPUTED_NOTE,
  signalsSheet,
  summarySheet,
  type EvaluationWorkbookInput,
} from './evaluation-workbook';

/* R72 (#1286): the file of a finished Role Evaluation. */

const RUN_VA: RoleEvaluation = {
  id: 1,
  kind: 'voluntar_activ',
  name: 'Semestrul I',
  period_from: '2026-02-01',
  period_to: '2026-06-30',
  run_by: 'bc',
  run_at: '2026-07-01T09:00:00Z', // 12:00 in Romania (summer)
  threshold_used: 30,
  threshold_computed: 40,
  ranked_count: 4,
  eligibility_floor: 10,
  percent_used: 35,
  membership_cutoff: '2026-03-31',
  evaluated_count: 6,
  members_recorded: true,
};

const RUN_AG: RoleEvaluation = {
  ...RUN_VA,
  id: 2,
  kind: 'adunarea_generala',
  name: 'AG toamnă',
  membership_cutoff: null,
  percent_used: 25,
  threshold_used: null,
  threshold_computed: 50,
  ranked_count: 5,
  evaluated_count: 7,
};

const TOTALS = { evaluatedCount: 6, rankedCount: 4, shareSize: 2, line: 40 };

function ranked(
  memberId: string,
  role: RankingRow['role'],
  taskPoints: number,
  rank: number | null,
  inside = false,
  totals = TOTALS,
): RankingRow {
  return {
    memberId,
    role,
    taskPoints,
    ranked: rank !== null,
    rank,
    inside,
    listable: false,
    ...totals,
  };
}

/** Six Members evaluated: Floor 10, four ranked, the line 40. Shuffled: the file sorts. */
const RANKING: RankingRow[] = [
  ranked('rec', 'recrut', 0, null),
  ranked('dan', 'activ', 12, 3),
  ranked('ion', 'voluntar', 55, 1, true),
  ranked('mia', 'activ', 3, null),
  ranked('ana', 'voluntar', 40, 2, true),
  ranked('eva', 'vot', 11, 4),
];

const AG_TOTALS = { evaluatedCount: 7, rankedCount: 5, shareSize: 2, line: 50 };

/** Everyone below BCE, three of them voters: places 1 and 4, and one under the Prag minim. */
const AG_RANKING: RankingRow[] = [
  ranked('vic', 'vot', 60, 1, true, AG_TOTALS),
  ranked('ion', 'voluntar', 55, 2, true, AG_TOTALS),
  ranked('ana', 'activ', 40, 3, false, AG_TOTALS),
  ranked('eva', 'vot', 11, 4, false, AG_TOTALS),
  ranked('dan', 'activ', 10, 5, false, AG_TOTALS),
  ranked('zoe', 'vot', 5, null, false, AG_TOTALS),
  ranked('rec', 'recrut', 0, null, false, AG_TOTALS),
];

const CANDIDATES: RunCandidate[] = [
  {
    id: 1,
    memberId: 'ana',
    taskPoints: 40,
    thresholdUsed: 40,
    decision: null,
    decidedAt: null,
    decidedBy: null,
    reason: null,
  },
  {
    id: 2,
    memberId: 'ion',
    taskPoints: 55,
    thresholdUsed: 40,
    decision: 'rejected',
    decidedAt: '2026-07-10T08:00:00Z',
    decidedBy: 'bc',
    reason: 'Intrat prea recent',
  },
  {
    id: 3,
    memberId: 'eva',
    taskPoints: 40,
    thresholdUsed: 40,
    decision: 'promoted',
    decidedAt: '2026-07-11T08:00:00Z',
    decidedBy: 'dan',
    reason: null,
  },
  {
    id: 4,
    memberId: 'zoe',
    taskPoints: 41,
    thresholdUsed: 40,
    decision: 'superseded',
    decidedAt: '2026-10-01T08:00:00Z',
    decidedBy: null,
    reason: null,
  },
];

function signal(
  extra: Partial<RunSignal> & Pick<RunSignal, 'id' | 'memberId'>,
): RunSignal {
  return {
    kind: 'voluntar_activ',
    roleAtListing: 'activ',
    reason: 'below_line',
    taskPoints: 12,
    thresholdUsed: 40,
    listedAt: '2026-07-01T09:00:00Z',
    closedAt: null,
    closedAs: null,
    ...extra,
  };
}

const SIGNALS: RunSignal[] = [
  signal({ id: 1, memberId: 'dan' }),
  signal({
    id: 2,
    memberId: 'mia',
    reason: 'below_floor',
    taskPoints: 3,
    thresholdUsed: 10,
    closedAt: '2026-08-01T07:00:00Z',
    closedAs: 'role_changed',
  }),
  signal({
    id: 3,
    memberId: 'eva',
    roleAtListing: 'vot',
    taskPoints: 11,
    closedAt: '2026-10-01T08:00:00Z',
    closedAs: 'superseded',
  }),
];

const NAMES = new Map([
  ['bc', { fullName: 'Bianca Coman', nickname: null }],
  ['ana', { fullName: 'Ana Pop', nickname: null }],
  ['dan', { fullName: 'Dan Ionescu', nickname: 'Dănuț' }],
  ['ion', { fullName: 'Ion Vlad', nickname: null }],
  ['eva', { fullName: 'Eva Rus', nickname: null }],
  ['mia', { fullName: 'Mia Toma', nickname: null }],
  ['rec', { fullName: 'Radu Cozma', nickname: null }],
  ['vic', { fullName: 'Victor Lazăr', nickname: null }],
  ['zoe', { fullName: 'Zoe Matei', nickname: null }],
]);

const CONTACTS = new Map<string, MemberContact>([
  ['ion', { email: 'ion@example.test', phone: '0700000001' }],
  ['ana', { email: 'ana@example.test', phone: null }],
]);

const INPUT: EvaluationWorkbookInput = {
  run: RUN_VA,
  ranking: RANKING,
  candidates: CANDIDATES,
  signals: SIGNALS,
  names: NAMES,
  contacts: null,
  downloadedAt: new Date('2026-12-15T10:30:00Z'), // 12:30 in Romania (winter)
};

const AG_INPUT: EvaluationWorkbookInput = {
  ...INPUT,
  run: RUN_AG,
  ranking: AG_RANKING,
  candidates: [],
  signals: [
    signal({
      id: 9,
      memberId: 'eva',
      kind: 'adunarea_generala',
      roleAtListing: 'vot',
      taskPoints: 11,
      thresholdUsed: 50,
    }),
  ],
};

/** A cell as one reads it: its text, its number, or its date as Excel shows it. */
function shown(value: XlsxCell | undefined): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if ('text' in value) return value.text;
  if ('datetime' in value) {
    const { year, month, day, hour, minute } = value.datetime;
    const two = (n: number) => String(n).padStart(2, '0');
    return `${two(day)}.${two(month)}.${year} ${two(hour)}:${two(minute)}`;
  }
  return value.format === 'percent'
    ? `${Math.round(value.number * 100)} %`
    : value.number;
}

const table = (rows: XlsxCell[][]) => rows.map((row) => row.map(shown));

describe('Rezumat', () => {
  it('a Voluntar Activ run: its values, its counts, who ran it and when', () => {
    expect(table(summarySheet(INPUT).rows)).toEqual([
      ['Evaluare', 'Semestrul I'],
      ['Tip', 'Voluntar Activ'],
      ['De la', '01.02.2026'],
      ['Până la', '30.06.2026'],
      ['Prag minim', 10],
      ['Procent', '35 %'],
      ['Data limită de intrare', '31.03.2026'],
      ['Prag de promovare înainte', 30],
      ['Prag de promovare calculat', 40],
      ['Evaluați', 6],
      ['Clasați', 4],
      ['Candidați la promovare', 4],
      ['Semnale de retenție', 3],
      ['Rulată de', 'Bianca Coman'],
      ['Rulată la', '01.07.2026 12:00'],
      ['Descărcat la', '15.12.2026 12:30'],
    ]);
  });

  it('an Adunarea Generală run: no cutoff, no Candidates, and how many voters it judged', () => {
    const rows = table(summarySheet(AG_INPUT).rows);
    expect(rows.map((row) => row[0])).not.toContain('Data limită de intrare');
    expect(rows.map((row) => row[0])).not.toContain('Candidați la promovare');
    expect(rows).toContainEqual(['Tip', 'Adunarea Generală']);
    expect(rows).toContainEqual(['Prag Adunarea Generală înainte', '—']);
    expect(rows).toContainEqual(['Evaluați', 7]);
    expect(rows).toContainEqual(['Voluntari cu Drept de Vot evaluați', 3]);
  });

  it('a run that drew no line says why', () => {
    const rows = table(
      summarySheet({
        ...AG_INPUT,
        run: { ...RUN_AG, threshold_computed: null, ranked_count: 0 },
      }).rows,
    );
    expect(rows).toContainEqual([
      'Prag Adunarea Generală calculat',
      NO_THRESHOLD,
    ]);
  });

  it('a run from before #1146 names the line recalculated today beside the one it recorded, and says why', () => {
    // A Task reversed since: today's ranking draws its line at 35.
    const today = RANKING.map((row) => ({ ...row, line: 35 }));
    const rows = table(
      summarySheet({
        ...INPUT,
        run: { ...RUN_VA, members_recorded: false },
        ranking: today,
      }).rows,
    );
    expect(rows).toContainEqual(['Prag de promovare calculat', 40]);
    expect(rows).toContainEqual(['Prag de promovare recalculat azi', 35]);
    expect(rows.at(-2)).toEqual([]);
    expect(rows.at(-1)).toEqual([RECOMPUTED_NOTE]);

    const voters = table(
      summarySheet({
        ...AG_INPUT,
        run: { ...RUN_AG, members_recorded: false },
      }).rows,
    );
    expect(voters).toContainEqual([
      'Voluntari cu Drept de Vot în clasamentul recalculat',
      3,
    ]);
    expect(voters).toContainEqual([
      'Prag Adunarea Generală recalculat azi',
      50,
    ]);
  });

  it('a run from before R58 has dashes for what it never recorded, and says it kept no ranking', () => {
    const old: RoleEvaluation = {
      ...RUN_VA,
      eligibility_floor: null,
      percent_used: null,
      membership_cutoff: null,
      evaluated_count: null,
      threshold_computed: null,
      members_recorded: false,
    };
    const rows = table(summarySheet({ ...INPUT, run: old, ranking: [] }).rows);
    for (const label of [
      'Prag minim',
      'Procent',
      'Data limită de intrare',
      'Prag de promovare calculat',
      'Evaluați',
      'Clasați',
    ])
      expect(rows).toContainEqual([label, '—']);
    expect(rows.at(-1)).toEqual([NO_RANKING_NOTE]);
  });
});

describe('Clasament', () => {
  it('lists by place, then those under the Prag minim by points, with the page’s words', () => {
    const sheet = rankingSheet(INPUT);
    expect(table(sheet.rows)).toEqual([
      ['Loc', 'Membru', 'Rol atunci', 'Puncte', 'Rezultat'],
      [1, 'Ion Vlad', 'Voluntar', 55, 'Atinge pragul de promovare'],
      [2, 'Ana Pop', 'Voluntar', 40, 'Atinge pragul de promovare'],
      [3, 'Dănuț', 'Voluntar Activ', 12, 'Sub pragul de promovare'],
      [4, 'Eva Rus', 'Voluntar cu Drept de Vot', 11, 'Sub pragul de promovare'],
      [null, 'Mia Toma', 'Voluntar Activ', 3, 'Sub pragul minim'],
      [null, 'Radu Cozma', 'Recrut', 0, 'Sub pragul minim'],
    ]);
    expect(sheet.freezeHeader).toBe(true);
    expect(sheet.autoFilter).toBe(true);
  });

  it('an Adunarea Generală file lists the voters alone, each with their place in the whole ranking', () => {
    expect(table(rankingSheet(AG_INPUT).rows)).toEqual([
      ['Loc', 'Membru', 'Puncte', 'Rezultat'],
      [1, 'Victor Lazăr', 60, 'Atinge pragul Adunării Generale'],
      [4, 'Eva Rus', 11, 'Sub pragul Adunării Generale'],
      [null, 'Zoe Matei', 5, 'Sub pragul minim'],
    ]);
  });

  it('adds email and phone only when ticked', () => {
    const rows = table(rankingSheet({ ...INPUT, contacts: CONTACTS }).rows);
    expect(rows[0]).toEqual([
      'Loc',
      'Membru',
      'Rol atunci',
      'Email',
      'Telefon',
      'Puncte',
      'Rezultat',
    ]);
    expect(rows[1]).toEqual([
      1,
      'Ion Vlad',
      'Voluntar',
      'ion@example.test',
      '0700000001',
      55,
      'Atinge pragul de promovare',
    ]);
    expect(rows[2]?.slice(3, 5)).toEqual(['ana@example.test', null]);
    for (const sheet of [
      rankingSheet(INPUT),
      candidatesSheet(INPUT),
      signalsSheet(INPUT),
    ])
      expect(table(sheet.rows)[0]).not.toContain('Email');
  });

  it('a run from before #1146 names today’s Role, not the one at the run', () => {
    const rows = table(
      rankingSheet({ ...INPUT, run: { ...RUN_VA, members_recorded: false } })
        .rows,
    );
    expect(rows[0]?.[2]).toBe('Rol azi');
  });

  it('says so when nobody, or no voter, was evaluated', () => {
    expect(table(rankingSheet({ ...INPUT, ranking: [] }).rows)).toEqual([
      ['Nimeni nu a fost evaluat.'],
    ]);
    expect(
      table(
        rankingSheet({
          ...AG_INPUT,
          ranking: AG_RANKING.filter((row) => row.role !== 'vot'),
        }).rows,
      ),
    ).toEqual([['Niciun Voluntar cu Drept de Vot nu a fost evaluat.']]);
  });

  it('a run from before R58 says it kept no ranking', () => {
    const old = { ...RUN_VA, evaluated_count: null, members_recorded: false };
    expect(
      table(rankingSheet({ ...INPUT, run: old, ranking: [] }).rows),
    ).toEqual([[NO_RANKING_NOTE]]);
  });
});

describe('Candidați and Semnale', () => {
  it('each Candidate with what became of them, highest points first', () => {
    expect(table(candidatesSheet(INPUT).rows)).toEqual([
      ['Membru', 'Puncte', 'Decizie', 'Decisă de', 'Decisă la', 'Motiv'],
      [
        'Ion Vlad',
        55,
        'Respins',
        'Bianca Coman',
        '10.07.2026 11:00',
        'Intrat prea recent',
      ],
      ['Zoe Matei', 41, 'Înlocuit', null, '01.10.2026 11:00', null],
      ['Ana Pop', 40, 'În așteptare', null, null, null],
      ['Eva Rus', 40, 'Promovat', 'Dănuț', '11.07.2026 11:00', null],
    ]);
  });

  it('each Signal, open or closed, lowest points first, with why it was raised and why it closed', () => {
    expect(table(signalsSheet(INPUT).rows)).toEqual([
      [
        'Membru',
        'Rol la semnalare',
        'Motiv',
        'Puncte',
        'Prag',
        'Stare',
        'Închis la',
        'De ce s-a închis',
      ],
      [
        'Mia Toma',
        'Voluntar Activ',
        'Sub pragul minim',
        3,
        10,
        'Închis',
        '01.08.2026 10:00',
        'Rolul s-a schimbat',
      ],
      [
        'Eva Rus',
        'Voluntar cu Drept de Vot',
        'Sub pragul de promovare',
        11,
        40,
        'Închis',
        '01.10.2026 11:00',
        'Înlocuit de o evaluare ulterioară',
      ],
      [
        'Dănuț',
        'Voluntar Activ',
        'Sub pragul de promovare',
        12,
        40,
        'Deschis',
        null,
        null,
      ],
    ]);
    expect(table(signalsSheet(AG_INPUT).rows)[1]?.[2]).toBe(
      'Sub pragul Adunării Generale',
    );
  });

  it('say so when the run listed nobody', () => {
    expect(table(candidatesSheet({ ...INPUT, candidates: [] }).rows)).toEqual([
      ['Evaluarea nu a listat niciun candidat la promovare.'],
    ]);
    expect(table(signalsSheet({ ...INPUT, signals: [] }).rows)).toEqual([
      ['Evaluarea nu a ridicat niciun semnal de retenție.'],
    ]);
  });
});

describe('Grafice', () => {
  it('counts in the smallest round band that needs at most ten bands', () => {
    expect([0, 9, 10, 19, 20, 49, 50, 99, 100, 450].map(bandWidth)).toEqual([
      1, 1, 2, 2, 5, 5, 10, 10, 20, 50,
    ]);
  });

  it('names the band of the line and the band of the Prag minim', () => {
    expect(
      pointBands('voluntar_activ', [55, 40, 12, 11, 3, 0], 40, 10).map(
        (band) => [band.label, band.count],
      ),
    ).toEqual([
      ['0–9', 2],
      ['10–19 · prag minim', 2],
      ['20–29', 0],
      ['30–39', 0],
      ['40–49 · prag de promovare 40', 1],
      ['50–59', 1],
    ]);
  });

  it('one band may hold both; bands of one point are single numbers; no line names none', () => {
    expect(
      pointBands('voluntar_activ', [15, 12], 12, 10).map((band) => band.label),
    ).toEqual([
      '0–1',
      '2–3',
      '4–5',
      '6–7',
      '8–9',
      '10–11 · prag minim',
      '12–13 · prag de promovare 12',
      '14–15',
    ]);
    expect(pointBands('voluntar_activ', [19, 11], 11, 10).at(5)?.label).toBe(
      '10–11 · prag de promovare 11 · prag minim',
    );
    expect(
      pointBands('voluntar_activ', [0, 1, 2], 2, 1).map((band) => band.label),
    ).toEqual(['0', '1 · prag minim', '2 · prag de promovare 2']);
    expect(
      pointBands('voluntar_activ', [5, 3], null, 10).some((band) =>
        band.label.includes('prag de promovare'),
      ),
    ).toBe(false);
  });

  it('puts points below 0 in one band before 0, so the bands add up to everyone listed', () => {
    // A reversal in a later period than the points it takes back.
    const bands = pointBands('voluntar_activ', [-5, 12, -1, 0], 12, 10);
    expect(bands[0]).toEqual({ from: -5, to: -1, label: 'sub 0', count: 2 });
    expect(bands[1]?.label).toBe('0–1');
    expect(bands.reduce((sum, band) => sum + band.count, 0)).toBe(4);
    expect(
      pointBands('voluntar_activ', [3, 0], null, 0).some(
        (band) => band.label === 'sub 0',
      ),
    ).toBe(false);
  });

  it('reaches the line and the Prag minim even when everyone listed is below them', () => {
    const bands = pointBands('voluntar_activ', [5, 3], 100, 10);
    expect(bands.map((band) => [band.label, band.count])).toEqual([
      ['0–19 · prag minim', 2],
      ['20–39', 0],
      ['40–59', 0],
      ['60–79', 0],
      ['80–99', 0],
      ['100–119 · prag de promovare 100', 0],
    ]);
  });

  it('counts everyone Clasament lists, the voters alone for the Adunarea Generală, with a chart over the bands', () => {
    const sheet = chartSheet(INPUT);
    if (!sheet) throw new Error('no Grafice');
    const rows = table(sheet.rows);
    expect(rows[0]).toEqual(['Puncte', 'Membri']);
    expect(rows.at(-1)).toEqual(['Total', 6]);
    const chart = sheet.charts?.[0];
    expect(chart).toMatchObject({
      kind: 'column',
      title: 'Membri după puncte',
      categories: { col: 0, fromRow: 1, toRow: 6 },
      values: { col: 1, fromRow: 1, toRow: 6 },
    });

    const voters = chartSheet(AG_INPUT);
    const votersRows = table(voters?.rows ?? []);
    expect(votersRows[0]).toEqual(['Puncte', 'Voluntari cu Drept de Vot']);
    expect(votersRows.at(-1)).toEqual(['Total', 3]);
    expect(votersRows.slice(1, -1)).toContainEqual([
      '50–59 · prag Adunarea Generală 50',
      0,
    ]);
  });

  it('is left out when Clasament lists nobody, and for a run from before R58', () => {
    expect(chartSheet({ ...INPUT, ranking: [] })).toBeNull();
    expect(
      chartSheet({
        ...INPUT,
        run: { ...RUN_VA, evaluated_count: null },
        ranking: [],
      }),
    ).toBeNull();
  });
});

describe('the file', () => {
  it('a Voluntar Activ run opens as five tabs, the first Rezumat, with one chart', () => {
    const pkg = readXlsx(writeXlsx(buildEvaluationWorkbook(INPUT)));
    expect(
      all(pkg.xml('xl/workbook.xml'), 'sheet').map((sheet) =>
        sheet.getAttribute('name'),
      ),
    ).toEqual(['Rezumat', 'Clasament', 'Candidați', 'Semnale', 'Grafice']);
    expect(
      [...pkg.parts.keys()].filter((path) => path.startsWith('xl/charts/')),
    ).toHaveLength(1);
    const first = pkg.xml('xl/worksheets/sheet1.xml');
    const b1 = cell(first, 'B1');
    if (!b1) throw new Error('no B1');
    expect(cellValue(pkg, b1)).toBe('Semestrul I');
  });

  it('an Adunarea Generală run has no Candidați tab; a run from before R58 has no Grafice', () => {
    expect(
      buildEvaluationWorkbook(AG_INPUT).map((sheet) => sheet.name),
    ).toEqual(['Rezumat', 'Clasament', 'Semnale', 'Grafice']);
    expect(
      buildEvaluationWorkbook({
        ...INPUT,
        run: { ...RUN_VA, evaluated_count: null, members_recorded: false },
        ranking: [],
      }).map((sheet) => sheet.name),
    ).toEqual(['Rezumat', 'Clasament', 'Candidați', 'Semnale']);
  });

  it('names the threshold by its kind, never "linia", on any tab of either kind (#1291)', () => {
    const files = [
      INPUT,
      AG_INPUT,
      // Recomputed today: one more threshold row.
      { ...INPUT, run: { ...RUN_VA, members_recorded: false } },
      { ...AG_INPUT, run: { ...RUN_AG, members_recorded: false } },
      // Nobody reached the Prag minim: no threshold computed.
      { ...INPUT, run: { ...RUN_VA, threshold_computed: null }, ranking: [] },
    ];
    for (const input of files) {
      // Every cell, header, note, band label and chart title.
      const text = JSON.stringify(buildEvaluationWorkbook(input));
      expect(text).not.toMatch(/\blini[ae]\b|\blinie\b/i);
      expect(text).toMatch(/[Pp]rag(ul)? (de promovare|Adunar)/);
    }
  });

  it('is named after the kind, the run and the day in Romania, without characters a file name cannot hold', () => {
    const now = new Date('2026-12-14T23:30:00Z'); // already the 15th in Romania
    expect(evaluationFileName(RUN_VA, now)).toBe(
      'Evaluare Voluntar Activ – Semestrul I – 2026-12-15.xlsx',
    );
    expect(
      evaluationFileName({ ...RUN_AG, name: 'AG: toamnă/2026?' }, now),
    ).toBe('Evaluare Adunarea Generală – AG- toamnă-2026- – 2026-12-15.xlsx');
  });
});
