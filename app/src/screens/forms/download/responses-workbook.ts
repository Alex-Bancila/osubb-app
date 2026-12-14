import { memberDisplayName } from '../../../components/member/member-identity';
import {
  bucharestDayKey,
  bucharestWallParts,
} from '../../../lib/calendar-time';
import {
  MAX_CELL_CHARS,
  type XlsxCell,
  type XlsxChart,
  type XlsxColumnRange,
  type XlsxSheet,
} from '../../../lib/xlsx';
import type {
  ExportResponse,
  FormResponsesExport,
  GivenAnswer,
  InstanceQuestion,
} from '../../../queries/form-answers';
import type { WordingChange } from '../../../queries/forms';
import { QUESTION_TYPE_LABEL } from '../../administrare/formulare/form-text';

/**
 * The file of a Form's Responses (R70, #1279): three tabs built from
 * `form_responses_export` and what the page already knows. Pure, so its
 * tests read the rows; `ResponsesDownload.ts` writes and saves them.
 */

/** How the file names a Member: as Răspunsuri does, Nickname first. */
export type ExportName = { fullName: string; nickname: string | null };

export type ExportContact = { email: string | null; phone: string | null };

export type WorkbookInput = {
  data: FormResponsesExport;
  /** Every loc of the Form, so each row says which loc it came from. */
  wholeForm: boolean;
  names: ReadonlyMap<string, ExportName>;
  /** A Role's code to the name the app gives it. */
  roles: ReadonlyMap<string, string>;
  /** Email and phone, when the box was ticked; null leaves the columns out. */
  contacts: ReadonlyMap<string, ExportContact> | null;
};

export const SHEET_RESPONSES = 'Răspunsuri';
export const SHEET_QUESTIONS = 'Întrebări';
export const SHEET_CHARTS = 'Grafice';

const SEPARATOR = '; ';

const CLOSED_TYPES = new Set<InstanceQuestion['type']>([
  'single_choice',
  'multiple_choice',
  'scale',
]);

/** A question's column title: its number, as on the Întrebări tab. */
export function questionHeading(question: InstanceQuestion, index: number) {
  return `${index + 1}. ${question.text}`;
}

function bold(text: string): XlsxCell {
  return { text, bold: true };
}

function sentAtCell(sentAt: string): XlsxCell {
  const parts = bucharestWallParts(sentAt);
  return parts ? { datetime: parts } : sentAt;
}

/** `14.12.2026`, the day in Romania. */
function dayLabel(value: string): string {
  const key = bucharestDayKey(value);
  return key ? key.split('-').reverse().join('.') : value;
}

/** One answer as its cell: a text, the chosen labels, or the number. */
export function answerCell(
  question: InstanceQuestion,
  answer: GivenAnswer | undefined,
): XlsxCell {
  if (!answer) return null;
  switch (question.type) {
    case 'short_text':
      return answer.text?.trim() ? answer.text : null;
    case 'long_text':
      return answer.text?.trim() ? { text: answer.text, wrap: true } : null;
    case 'scale':
      return answer.scale === null
        ? null
        : { number: answer.scale, format: 'integer' };
    case 'single_choice':
    case 'multiple_choice': {
      // In the options' order, whatever order they were ticked in.
      const chosen = new Set(answer.optionIds);
      const labels = question.options
        .filter((option) => chosen.has(option.id))
        .map((option) => option.label);
      return labels.length ? labels.join(SEPARATOR) : null;
    }
  }
}

function locLabel(data: FormResponsesExport, instanceId: number): string {
  const loc = data.locs.find((each) => each.id === instanceId);
  return loc?.label ?? data.form.title;
}

/** The Răspunsuri tab: one row per Response, oldest first. */
export function responsesSheet(input: WorkbookInput): XlsxSheet {
  const { data, wholeForm, names, roles, contacts } = input;
  const single = data.form.instanceMode === 'single';
  // Only where the viewer reads an Event's list of those present: the
  // server never says who was taken off to anyone else.
  const presence = data.locs.some((loc) => loc.presenceReadable);

  type Column = {
    title: string;
    width: number;
    cell: (response: ExportResponse) => XlsxCell;
  };
  const columns: Column[] = [
    {
      title: 'Trimis la',
      width: 17,
      cell: (response) => sentAtCell(response.sentAt),
    },
  ];
  if (wholeForm)
    columns.push({
      title: 'Loc',
      width: 28,
      cell: (response) => locLabel(data, response.instanceId),
    });
  columns.push(
    {
      title: 'Membru',
      width: 26,
      cell: (response) => {
        const name = names.get(response.memberId);
        return name
          ? memberDisplayName(name.nickname, name.fullName)
          : 'Membru';
      },
    },
    {
      title: 'Rol atunci',
      width: 16,
      cell: (response) => roles.get(response.roleAt) ?? response.roleAt,
    },
  );
  if (single)
    columns.push(
      {
        title: 'Grupuri atunci',
        width: 30,
        cell: (response) =>
          response.groupsAt?.length
            ? response.groupsAt
                .map((group) => group.name ?? 'Grup')
                .join(SEPARATOR)
            : null,
      },
      {
        title: 'Prin',
        width: 28,
        cell: (response) => response.viaLabel,
      },
    );
  if (contacts)
    columns.push(
      {
        title: 'Email',
        width: 30,
        cell: (response) => contacts.get(response.memberId)?.email ?? null,
      },
      {
        title: 'Telefon',
        width: 16,
        cell: (response) => contacts.get(response.memberId)?.phone ?? null,
      },
    );
  if (presence)
    columns.push({
      title: 'Scos din prezență',
      width: 18,
      cell: (response) => (response.presenceRemoved === true ? 'Da' : null),
    });
  data.questions.forEach((question, index) => {
    columns.push({
      title: questionHeading(question, index),
      width: question.type === 'long_text' ? 50 : 30,
      cell: (response) =>
        answerCell(
          question,
          response.answers.find((answer) => answer.questionId === question.id),
        ),
    });
  });

  return {
    name: SHEET_RESPONSES,
    rows: [
      columns.map((column) => bold(column.title)),
      ...data.responses.map((response) =>
        columns.map((column) => column.cell(response)),
      ),
    ],
    columnWidths: columns.map((column) => column.width),
    freezeHeader: true,
    autoFilter: true,
  };
}

/** What a scale's ends say: `1 = Deloc, 5 = Foarte mult`. */
function scaleEnds(question: InstanceQuestion): string {
  const ends = [
    question.scaleMinLabel?.trim() ? `1 = ${question.scaleMinLabel}` : null,
    question.scaleMaxLabel?.trim() ? `5 = ${question.scaleMaxLabel}` : null,
  ].filter(Boolean);
  return ends.length ? ends.join(', ') : 'De la 1 la 5';
}

function wordingLine(
  change: WordingChange,
  what: string | null,
  latest: string,
): string {
  const field =
    change.field === 'scale_min_label'
      ? 'Eticheta pentru 1'
      : change.field === 'scale_max_label'
        ? 'Eticheta pentru 5'
        : what;
  const before = change.previousText?.trim()
    ? `„${change.previousText}”`
    : 'fără text';
  return `${dayLabel(change.changedAt)}: ${field ? `${field} ` : ''}${before} (acum „${latest}”)`;
}

/** Every earlier wording of a question and its options, oldest first. */
export function earlierWordings(question: InstanceQuestion): string[] {
  const lines: { at: string; line: string }[] = [];
  for (const change of question.reworded) {
    const latest =
      change.field === 'scale_min_label'
        ? (question.scaleMinLabel ?? '')
        : change.field === 'scale_max_label'
          ? (question.scaleMaxLabel ?? '')
          : question.text;
    lines.push({
      at: change.changedAt,
      line: wordingLine(change, null, latest),
    });
  }
  for (const option of question.options)
    for (const change of option.reworded)
      lines.push({
        at: change.changedAt,
        line: wordingLine(change, 'Varianta', option.label),
      });
  return lines
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((each) => each.line);
}

/**
 * Earlier wordings, one per line, in as many cells as Excel's cell limit
 * needs: a long history goes on in the next columns rather than being cut.
 */
export function historyCells(lines: readonly string[]): XlsxCell[] {
  const cells: XlsxCell[] = [];
  let current: string[] = [];
  let length = 0;
  for (const line of lines) {
    const added = (current.length ? 1 : 0) + line.length;
    if (current.length && length + added > MAX_CELL_CHARS) {
      cells.push({ text: current.join('\n'), wrap: true });
      current = [];
      length = 0;
    }
    length += (current.length ? 1 : 0) + line.length;
    current.push(line);
  }
  if (current.length) cells.push({ text: current.join('\n'), wrap: true });
  return cells;
}

/** The Întrebări tab: what each column of answers asked. */
export function questionsSheet(data: FormResponsesExport): XlsxSheet {
  return {
    name: SHEET_QUESTIONS,
    rows: [
      [
        'Nr.',
        'Întrebare',
        'Tip',
        'Obligatoriu',
        'Variante',
        'Formulări anterioare',
      ].map(bold),
      ...data.questions.map((question, index): XlsxCell[] => {
        const earlier = earlierWordings(question);
        return [
          { number: index + 1, format: 'integer' },
          { text: question.text, wrap: true },
          QUESTION_TYPE_LABEL[question.type],
          question.required ? 'Da' : 'Nu',
          question.type === 'scale'
            ? scaleEnds(question)
            : question.options.length
              ? {
                  text: question.options
                    .map((option) => option.label)
                    .join(SEPARATOR),
                  wrap: true,
                }
              : null,
          ...(earlier.length ? historyCells(earlier) : [null]),
        ];
      }),
    ],
    columnWidths: [6, 50, 20, 12, 40, 60],
    freezeHeader: true,
  };
}

/** A closed question's counts, as `form_instance_results` gives one loc's. */
export type QuestionCounts = {
  questionId: number;
  answered: number;
  rows: { label: string; count: number }[];
  /** A scale only. */
  average: number | null;
};

export function questionCounts(
  question: InstanceQuestion,
  responses: readonly ExportResponse[],
): QuestionCounts {
  const answers = responses
    .map((response) =>
      response.answers.find((answer) => answer.questionId === question.id),
    )
    .filter((answer): answer is GivenAnswer => answer !== undefined);
  if (question.type === 'scale') {
    const values = answers
      .map((answer) => answer.scale)
      .filter((value): value is number => value !== null);
    const sum = values.reduce((total, value) => total + value, 0);
    return {
      questionId: question.id,
      answered: values.length,
      rows: [1, 2, 3, 4, 5].map((value) => ({
        label: String(value),
        count: values.filter((each) => each === value).length,
      })),
      // sum * 100 / count first: one rounding of an exact ratio, as the
      // server's round(avg(scale), 2) (sum / count * 100 is 100.49999… for 1.005).
      average: values.length
        ? Math.round((sum * 100) / values.length) / 100
        : null,
    };
  }
  const chosen = answers.filter((answer) => answer.optionIds.length > 0);
  return {
    questionId: question.id,
    answered: chosen.length,
    rows: question.options.map((option) => ({
      label: option.label,
      count: chosen.filter((answer) => answer.optionIds.includes(option.id))
        .length,
    })),
    average: null,
  };
}

/** Rows a chart takes beside its table, whatever the table's length. */
const CHART_ROWS = 15;
/** The chart starts one column right of the table. */
const CHART_FROM_COL = 3;
const CHART_TO_COL = 11;

/**
 * The Grafice tab: per closed question, in the Form's order, its title, its
 * count table and a chart drawn from that table, beside it. Choices are
 * horizontal bars in the options' order; a scale is columns from 1 to 5 with
 * its average under the table.
 */
/**
 * A whole step for an axis of counts, so no tick reads 0.5 of a Member: the
 * smallest of 1, 2, 5, 10, 20, 50 … that keeps it to ten steps.
 */
export function countStep(largest: number): number {
  for (let power = 1; ; power *= 10)
    for (const step of [1, 2, 5].map((each) => each * power))
      if (largest <= step * 10) return step;
}

export function chartsSheet(data: FormResponsesExport): XlsxSheet | null {
  const closed = data.questions
    .map((question, index) => ({ question, index }))
    .filter(({ question }) => CLOSED_TYPES.has(question.type));
  if (closed.length === 0) return null;
  const rows: XlsxCell[][] = [];
  const charts: XlsxChart[] = [];
  for (const { question, index } of closed) {
    const counts = questionCounts(question, data.responses);
    const top = rows.length;
    const scale = question.type === 'scale';
    rows.push([bold(questionHeading(question, index))]);
    rows.push([bold(scale ? 'Nota' : 'Variantă'), bold('Răspunsuri')]);
    const first = rows.length;
    for (const row of counts.rows)
      rows.push([
        scale ? { number: Number(row.label), format: 'integer' } : row.label,
        { number: row.count, format: 'integer' },
      ]);
    const last = rows.length - 1;
    rows.push(['Au răspuns', { number: counts.answered, format: 'integer' }]);
    if (scale)
      rows.push([
        'Media',
        counts.average === null
          ? null
          : { number: counts.average, format: 'decimal2' },
      ]);
    if (counts.rows.length > 0) {
      const categories: XlsxColumnRange = {
        col: 0,
        fromRow: first,
        toRow: last,
      };
      charts.push({
        kind: scale ? 'column' : 'bar',
        title: questionHeading(question, index),
        categories,
        values: { col: 1, fromRow: first, toRow: last },
        anchor: {
          fromCol: CHART_FROM_COL,
          fromRow: top,
          toCol: CHART_TO_COL,
          toRow: top + CHART_ROWS,
        },
        majorUnit: countStep(Math.max(...counts.rows.map((row) => row.count))),
      });
    }
    // The next block starts under this one's chart, with a row between.
    while (rows.length < top + CHART_ROWS + 1) rows.push([]);
  }
  return {
    name: SHEET_CHARTS,
    rows,
    columnWidths: [40, 12],
    charts,
  };
}

/** The three tabs, Grafice only when the Form has a closed question. */
export function buildResponsesWorkbook(input: WorkbookInput): XlsxSheet[] {
  const charts = chartsSheet(input.data);
  return [
    responsesSheet(input),
    questionsSheet(input.data),
    ...(charts ? [charts] : []),
  ];
}

/** Characters a file name on Windows, macOS or a phone cannot hold. */
const UNSAFE_IN_FILE_NAME = /[<>:"/\\|?*]/g;

/** Control characters, which no file name holds either. */
function isControl(character: string): boolean {
  const code = character.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
}

/**
 * `<Form title> – <loc or „toate locurile”> – <YYYY-MM-DD>.xlsx`, the day in
 * Romania; characters a file name cannot hold become a dash.
 */
/**
 * `<Form> – <loc> – <day>.xlsx`. `loc` null is the whole Form ('toate
 * locurile'); a loc without a name (a single set's only loc) leaves its part out.
 */
export function responsesFileName(
  formTitle: string,
  loc: { name: string | null } | null,
  now: Date = new Date(),
): string {
  const clean = (text: string) =>
    [...text]
      .map((character) => (isControl(character) ? '-' : character))
      .join('')
      .replace(UNSAFE_IN_FILE_NAME, '-')
      .replace(/\s+/g, ' ')
      .trim();
  const title = clean(formTitle).slice(0, 80) || 'Formular';
  const where = clean(loc === null ? 'toate locurile' : (loc.name ?? '')).slice(
    0,
    80,
  );
  const day = bucharestDayKey(now) ?? '';
  return `${[title, where, day].filter(Boolean).join(' – ')}.xlsx`;
}
