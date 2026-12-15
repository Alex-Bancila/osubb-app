import { memberDisplayName } from '../../../../components/member/member-identity';
import {
  bucharestDayKey,
  bucharestWallParts,
} from '../../../../lib/calendar-time';
import { formatDay } from '../../../../lib/format';
import type { RoleEvaluationKind } from '../../../../lib/schemas/role-evaluation';
import {
  bandWidth,
  countStep,
  type XlsxCell,
  type XlsxSheet,
} from '../../../../lib/xlsx';
import { fileNamePart } from '../../../../lib/xlsx/save';
import type { MemberContact } from '../../../../queries/member-contacts';
import type {
  RankingRow,
  RoleEvaluation,
  RunCandidate,
  RunSignal,
} from '../../../../queries/role-evaluations';
import {
  KIND_LABEL,
  listedRankingRows,
  roleLabel,
  THRESHOLD_LABEL,
} from '../portofoliu-text';

/**
 * The file of one finished Role Evaluation (R72, #1286): Rezumat, Clasament,
 * Candidați (Voluntar Activ only), Semnale and Grafice, built from what BC and
 * the Moderator read today. Pure, so its tests read the rows;
 * `EvaluationDownload.ts` reads, writes and saves them.
 */

/** How the file names a Member: as the page does, Nickname first. */
export type ExportName = { fullName: string; nickname: string | null };

export type EvaluationWorkbookInput = {
  run: RoleEvaluation;
  /** `role_evaluation_ranking(run)`, every row; the file lists a kind's own. */
  ranking: readonly RankingRow[];
  candidates: readonly RunCandidate[];
  signals: readonly RunSignal[];
  names: ReadonlyMap<string, ExportName>;
  /** Email and phone, when the box was ticked; null leaves the columns out. */
  contacts: ReadonlyMap<string, MemberContact> | null;
  downloadedAt: Date;
};

export const SHEET_SUMMARY = 'Rezumat';
export const SHEET_RANKING = 'Clasament';
export const SHEET_CANDIDATES = 'Candidați';
export const SHEET_SIGNALS = 'Semnale';
export const SHEET_CHART = 'Grafice';

const DASH = '—';

/** The threshold a run computed, when it ranked nobody (R58). */
export const NO_THRESHOLD = 'Niciunul: nimeni nu a atins pragul minim.';

/** Under Rezumat, for a run finished before #1146 kept its list (decision 9). */
export const RECOMPUTED_NOTE =
  'Clasamentul este recalculat cu rolurile și punctele de azi: evaluarea a fost rulată înainte ca lista ei să fie păstrată.';

/** Under Rezumat and on Clasament, for a run recorded before R58. */
export const NO_RANKING_NOTE = 'Evaluarea nu și-a păstrat clasamentul.';

/**
 * The Promotion Threshold inside a sentence, one per kind, as Semnale words
 * it. The file never says "prag" alone: Prag minim is a threshold too.
 */
const THRESHOLD_IN_TEXT: Record<RoleEvaluationKind, string> = {
  voluntar_activ: 'pragul de promovare',
  adunarea_generala: 'pragul Adunării Generale',
};

/** The Promotion Threshold in a band's label: "prag de promovare 40". */
function thresholdInLabel(kind: RoleEvaluationKind): string {
  const label = THRESHOLD_LABEL[kind];
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export const DECISION_LABEL: Record<
  NonNullable<RunCandidate['decision']> | 'open',
  string
> = {
  open: 'În așteptare',
  promoted: 'Promovat',
  rejected: 'Respins',
  superseded: 'Înlocuit',
};

export const CLOSED_AS_LABEL: Record<
  NonNullable<RunSignal['closedAs']>,
  string
> = {
  role_changed: 'Rolul s-a schimbat',
  superseded: 'Înlocuit de o evaluare ulterioară',
  resolved: 'Nu mai este cazul',
};

function kindOf(run: RoleEvaluation): RoleEvaluationKind {
  return run.kind === 'adunarea_generala'
    ? 'adunarea_generala'
    : 'voluntar_activ';
}

/** A run recorded before R58 kept none of its values and no ranking. */
function beforeR58(run: RoleEvaluation): boolean {
  return run.evaluated_count === null;
}

function bold(text: string): XlsxCell {
  return { text, bold: true };
}

function whole(value: number): XlsxCell {
  return { number: value, format: 'integer' };
}

function wholeOrDash(value: number | null): XlsxCell {
  return value === null ? DASH : whole(value);
}

function instant(value: string | Date): XlsxCell {
  const parts = bucharestWallParts(value);
  return parts ? { datetime: parts } : null;
}

function nameOf(
  names: ReadonlyMap<string, ExportName>,
  memberId: string | null,
): string | null {
  if (memberId === null) return null;
  const name = names.get(memberId);
  return name ? memberDisplayName(name.nickname, name.fullName) : 'Membru';
}

const collator = new Intl.Collator('ro');

type Column<T> = { title: string; width: number; cell: (row: T) => XlsxCell };

function contactColumns<T extends { memberId: string }>(
  contacts: ReadonlyMap<string, MemberContact> | null,
): Column<T>[] {
  if (!contacts) return [];
  return [
    {
      title: 'Email',
      width: 30,
      cell: (row) => contacts.get(row.memberId)?.email ?? null,
    },
    {
      title: 'Telefon',
      width: 16,
      cell: (row) => contacts.get(row.memberId)?.phone ?? null,
    },
  ];
}

/** A table with a frozen, filtered header; a lone message when it has no rows. */
function table<T>(
  name: string,
  columns: readonly Column<T>[],
  rows: readonly T[],
  empty: string,
): XlsxSheet {
  if (rows.length === 0) return { name, rows: [[empty]], columnWidths: [60] };
  return {
    name,
    rows: [
      columns.map((column) => bold(column.title)),
      ...rows.map((row) => columns.map((column) => column.cell(row))),
    ],
    columnWidths: columns.map((column) => column.width),
    freezeHeader: true,
    autoFilter: true,
  };
}

/** Rezumat: the run's values, its counts, who ran it and when. */
export function summarySheet(input: EvaluationWorkbookInput): XlsxSheet {
  const { run, names, ranking, candidates, signals } = input;
  const kind = kindOf(run);
  const old = beforeR58(run);
  // A run before #1146 kept no list: its ranking is recalculated today.
  const recomputed = !old && !run.members_recorded;
  const rows: [string, XlsxCell][] = [
    ['Evaluare', run.name],
    ['Tip', KIND_LABEL[kind] ?? kind],
    ['De la', formatDay(run.period_from)],
    ['Până la', formatDay(run.period_to)],
    ['Prag minim', wholeOrDash(run.eligibility_floor)],
    [
      'Procent',
      run.percent_used === null
        ? DASH
        : { number: run.percent_used / 100, format: 'percent' },
    ],
  ];
  if (kind === 'voluntar_activ')
    rows.push([
      'Data limită de intrare',
      run.membership_cutoff === null ? DASH : formatDay(run.membership_cutoff),
    ]);
  rows.push(
    [`${THRESHOLD_LABEL[kind]} înainte`, wholeOrDash(run.threshold_used)],
    [
      `${THRESHOLD_LABEL[kind]} calculat`,
      run.threshold_computed !== null
        ? whole(run.threshold_computed)
        : old
          ? DASH
          : NO_THRESHOLD,
    ],
  );
  // The line Clasament's results and the chart are measured against, when
  // it is not the one the run recorded.
  if (recomputed) {
    const line = ranking[0]?.line ?? null;
    rows.push([
      `${THRESHOLD_LABEL[kind]} recalculat azi`,
      line === null ? NO_THRESHOLD : whole(line),
    ]);
  }
  rows.push(
    ['Evaluați', old ? DASH : wholeOrDash(run.evaluated_count)],
    ['Clasați', old ? DASH : whole(run.ranked_count)],
  );
  if (kind === 'adunarea_generala')
    rows.push([
      recomputed
        ? 'Voluntari cu Drept de Vot în clasamentul recalculat'
        : 'Voluntari cu Drept de Vot evaluați',
      old ? DASH : whole(listedRankingRows(kind, ranking).length),
    ]);
  if (kind === 'voluntar_activ')
    rows.push(['Candidați la promovare', whole(candidates.length)]);
  rows.push(
    ['Semnale de retenție', whole(signals.length)],
    ['Rulată de', nameOf(names, run.run_by)],
    ['Rulată la', instant(run.run_at)],
    ['Descărcat la', instant(input.downloadedAt)],
  );
  const note = old
    ? NO_RANKING_NOTE
    : run.members_recorded
      ? null
      : RECOMPUTED_NOTE;
  return {
    name: SHEET_SUMMARY,
    rows: [
      ...rows.map(([label, value]): XlsxCell[] => [bold(label), value]),
      ...(note ? [[], [{ text: note, wrap: true }]] : []),
    ],
    columnWidths: [34, 48],
  };
}

/** The rows Clasament lists, by place, then those under the Prag minim by points, then by name. */
export function rankingRows(input: EvaluationWorkbookInput): RankingRow[] {
  const listed = listedRankingRows(kindOf(input.run), input.ranking);
  const name = (row: RankingRow) => nameOf(input.names, row.memberId) ?? '';
  return [...listed].sort(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      b.taskPoints - a.taskPoints ||
      collator.compare(name(a), name(b)),
  );
}

/** Clasament's result column, in Semnale's words. */
export function resultOf(kind: RoleEvaluationKind, row: RankingRow): string {
  if (!row.ranked) return 'Sub pragul minim';
  return `${row.inside ? 'Atinge' : 'Sub'} ${THRESHOLD_IN_TEXT[kind]}`;
}

/** Clasament: one row per Member the kind lists (decision 5). */
export function rankingSheet(input: EvaluationWorkbookInput): XlsxSheet {
  const { run, names, contacts } = input;
  if (beforeR58(run))
    return {
      name: SHEET_RANKING,
      rows: [[NO_RANKING_NOTE]],
      columnWidths: [60],
    };
  const kind = kindOf(run);
  const columns: Column<RankingRow>[] = [
    {
      title: 'Loc',
      width: 7,
      cell: (row) => (row.rank === null ? null : whole(row.rank)),
    },
    { title: 'Membru', width: 28, cell: (row) => nameOf(names, row.memberId) },
  ];
  // Every row of a voters-only file would say the same Role.
  if (kind === 'voluntar_activ')
    columns.push({
      // A run before #1146 kept no Roles: its Clasament has today's.
      title: run.members_recorded ? 'Rol atunci' : 'Rol azi',
      width: 24,
      cell: (row) => roleLabel(row.role),
    });
  columns.push(
    ...contactColumns<RankingRow>(contacts),
    { title: 'Puncte', width: 10, cell: (row) => whole(row.taskPoints) },
    {
      title: 'Rezultat',
      width: 30,
      cell: (row) => resultOf(kind, row),
    },
  );
  return table(
    SHEET_RANKING,
    columns,
    rankingRows(input),
    kind === 'adunarea_generala'
      ? 'Niciun Voluntar cu Drept de Vot nu a fost evaluat.'
      : 'Nimeni nu a fost evaluat.',
  );
}

function byPointsThenName<
  T extends { memberId: string; taskPoints: number | null },
>(
  names: ReadonlyMap<string, ExportName>,
  rows: readonly T[],
  direction: 1 | -1,
): T[] {
  return [...rows].sort(
    (a, b) =>
      direction * ((a.taskPoints ?? Infinity) - (b.taskPoints ?? Infinity)) ||
      collator.compare(
        nameOf(names, a.memberId) ?? '',
        nameOf(names, b.memberId) ?? '',
      ),
  );
}

/** Candidați (Voluntar Activ only): each Candidate and what became of them. */
export function candidatesSheet(input: EvaluationWorkbookInput): XlsxSheet {
  const { names, contacts } = input;
  const columns: Column<RunCandidate>[] = [
    { title: 'Membru', width: 28, cell: (row) => nameOf(names, row.memberId) },
    ...contactColumns<RunCandidate>(contacts),
    { title: 'Puncte', width: 10, cell: (row) => whole(row.taskPoints) },
    {
      title: 'Decizie',
      width: 14,
      cell: (row) => DECISION_LABEL[row.decision ?? 'open'],
    },
    {
      title: 'Decisă de',
      width: 26,
      cell: (row) => nameOf(names, row.decidedBy),
    },
    {
      title: 'Decisă la',
      width: 17,
      cell: (row) => (row.decidedAt === null ? null : instant(row.decidedAt)),
    },
    {
      title: 'Motiv',
      width: 50,
      cell: (row) => (row.reason ? { text: row.reason, wrap: true } : null),
    },
  ];
  return table(
    SHEET_CANDIDATES,
    columns,
    byPointsThenName(names, input.candidates, -1),
    'Evaluarea nu a listat niciun candidat la promovare.',
  );
}

/** Why a Signal was raised, as the page words it, without its figures. */
export function signalReasonLabel(signal: Pick<RunSignal, 'kind' | 'reason'>) {
  switch (signal.reason) {
    case 'not_ubb_student':
      return 'Nu mai este student UBB';
    case 'below_floor':
      return 'Sub pragul minim';
    case 'below_line':
      return signal.kind === 'adunarea_generala'
        ? 'Sub pragul Adunării Generale'
        : 'Sub pragul de promovare';
  }
}

/** Semnale: each Signal the run raised, open or closed. */
export function signalsSheet(input: EvaluationWorkbookInput): XlsxSheet {
  const { names, contacts } = input;
  const columns: Column<RunSignal>[] = [
    { title: 'Membru', width: 28, cell: (row) => nameOf(names, row.memberId) },
    {
      title: 'Rol la semnalare',
      width: 24,
      cell: (row) => roleLabel(row.roleAtListing),
    },
    ...contactColumns<RunSignal>(contacts),
    { title: 'Motiv', width: 28, cell: signalReasonLabel },
    {
      title: 'Puncte',
      width: 10,
      cell: (row) => wholeOrDash(row.taskPoints),
    },
    {
      // The figure the holder fell under: the line, or the Prag minim.
      title: 'Prag',
      width: 10,
      cell: (row) => wholeOrDash(row.thresholdUsed),
    },
    {
      title: 'Stare',
      width: 10,
      cell: (row) => (row.closedAt === null ? 'Deschis' : 'Închis'),
    },
    {
      title: 'Închis la',
      width: 17,
      cell: (row) => (row.closedAt === null ? null : instant(row.closedAt)),
    },
    {
      title: 'De ce s-a închis',
      width: 32,
      cell: (row) => (row.closedAs ? CLOSED_AS_LABEL[row.closedAs] : null),
    },
  ];
  return table(
    SHEET_SIGNALS,
    columns,
    byPointsThenName(names, input.signals, 1),
    'Evaluarea nu a ridicat niciun semnal de retenție.',
  );
}

export type PointBand = {
  from: number;
  to: number;
  label: string;
  count: number;
};

/**
 * How many of `points` fall in each band of one round width from 0 (at most
 * ten bands, decision 7). The band holding the line says so, and so does the
 * one holding the Prag minim; the bands reach both even when every Member
 * listed is below them (an Adunarea Generală file lists the voters alone).
 * Task Points in a period fall below 0 when a reversal lands in a later
 * period than the points it takes back: one band before 0 holds them, so the
 * bands always add up to everyone listed.
 */
export function pointBands(
  kind: RoleEvaluationKind,
  points: readonly number[],
  line: number | null,
  floor: number | null,
): PointBand[] {
  if (points.length === 0) return [];
  const largest = Math.max(0, ...points, line ?? 0, floor ?? 0);
  const width = bandWidth(largest);
  const bands: PointBand[] = [];
  const negative = points.filter((value) => value < 0);
  if (negative.length > 0)
    bands.push({
      from: Math.min(...negative),
      to: -1,
      label: 'sub 0',
      count: negative.length,
    });
  for (let from = 0; from <= largest; from += width) {
    const to = from + width - 1;
    const holds = (value: number | null) =>
      value !== null && value >= from && value <= to;
    const label = [
      width === 1 ? `${from}` : `${from}–${to}`,
      ...(holds(line) ? [`${thresholdInLabel(kind)} ${line}`] : []),
      ...(holds(floor) ? ['prag minim'] : []),
    ].join(' · ');
    bands.push({
      from,
      to,
      label,
      count: points.filter((value) => value >= from && value <= to).length,
    });
  }
  return bands;
}

/** Rows a chart takes beside its table. */
const CHART_ROWS = 18;

/** Grafice: the spread of points over everyone Clasament lists; none when it lists nobody. */
export function chartSheet(input: EvaluationWorkbookInput): XlsxSheet | null {
  if (beforeR58(input.run)) return null;
  const kind = kindOf(input.run);
  const listed = listedRankingRows(kind, input.ranking);
  // Every row of a ranking carries its line.
  const line = listed[0]?.line ?? null;
  const bands = pointBands(
    kind,
    listed.map((row) => row.taskPoints),
    line,
    input.run.eligibility_floor,
  );
  if (bands.length === 0) return null;
  const who =
    kind === 'adunarea_generala' ? 'Voluntari cu Drept de Vot' : 'Membri';
  const first = 1;
  const last = bands.length;
  return {
    name: SHEET_CHART,
    rows: [
      [bold('Puncte'), bold(who)],
      ...bands.map((band): XlsxCell[] => [band.label, whole(band.count)]),
      [bold('Total'), { number: listed.length, format: 'integer', bold: true }],
    ],
    columnWidths: [30, 26],
    charts: [
      {
        kind: 'column',
        title: `${who} după puncte`,
        categories: { col: 0, fromRow: first, toRow: last },
        values: { col: 1, fromRow: first, toRow: last },
        anchor: { fromCol: 3, fromRow: 0, toCol: 13, toRow: CHART_ROWS },
        majorUnit: countStep(Math.max(...bands.map((band) => band.count))),
      },
    ],
  };
}

/** The tabs in order: Candidați only for Voluntar Activ, Grafice only with a ranking. */
export function buildEvaluationWorkbook(
  input: EvaluationWorkbookInput,
): XlsxSheet[] {
  const chart = chartSheet(input);
  return [
    summarySheet(input),
    rankingSheet(input),
    ...(kindOf(input.run) === 'voluntar_activ' ? [candidatesSheet(input)] : []),
    signalsSheet(input),
    ...(chart ? [chart] : []),
  ];
}

/** `Evaluare <kind> – <run name> – <YYYY-MM-DD>.xlsx`, the day in Romania. */
export function evaluationFileName(
  run: Pick<RoleEvaluation, 'kind' | 'name'>,
  now: Date = new Date(),
): string {
  const kind = KIND_LABEL[run.kind] ?? run.kind;
  const name = fileNamePart(run.name) || 'Evaluare';
  const day = bucharestDayKey(now) ?? '';
  return `${[`Evaluare ${kind}`, name, day].filter(Boolean).join(' – ')}.xlsx`;
}
