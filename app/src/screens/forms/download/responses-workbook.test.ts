import { describe, expect, it, vi } from 'vitest';

// The reads behind these types load the client; nothing here calls it.
vi.mock('../../../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../../../test/supabase-mock')
  >('../../../test/supabase-mock');
  return { supabase: supabaseClientMock };
});

import { writeXlsx } from '../../../lib/xlsx';
import {
  readFormInstanceResults,
  readFormResponsesExport,
  type ExportResponse,
  type FormResponsesExport,
  type InstanceQuestion,
} from '../../../queries/form-answers';
import { all, cell, cellValue, readXlsx } from '../../../test/xlsx-package';
import {
  answerCell,
  buildResponsesWorkbook,
  chartsSheet,
  countStep,
  earlierWordings,
  historyCells,
  questionCounts,
  questionsSheet,
  responsesFileName,
  responsesSheet,
  type WorkbookInput,
} from './responses-workbook';

/* R70 (#1279): the file of a Form's Responses, built from what
   form_responses_export returns. */

const question = (
  id: number,
  type: InstanceQuestion['type'],
  text: string,
  extra: Partial<InstanceQuestion> = {},
): InstanceQuestion => ({
  id,
  position: id,
  type,
  text,
  required: false,
  scaleMinLabel: null,
  scaleMaxLabel: null,
  reworded: [],
  options: [],
  ...extra,
});

const option = (id: number, position: number, label: string) => ({
  id,
  position,
  label,
  reworded: [],
});

const QUESTIONS: InstanceQuestion[] = [
  question(1, 'short_text', 'Numele echipei', { required: true }),
  question(2, 'long_text', 'Ce ai învățat?'),
  question(3, 'single_choice', 'Vii la training?', {
    options: [option(31, 1, 'Da'), option(32, 2, 'Nu')],
  }),
  question(4, 'multiple_choice', 'Ce zile poți?', {
    options: [
      option(41, 1, 'Luni'),
      option(42, 2, 'Marți'),
      option(43, 3, 'Miercuri'),
    ],
  }),
  question(5, 'scale', 'Cât de util a fost?', {
    scaleMinLabel: 'Deloc',
    scaleMaxLabel: 'Foarte',
  }),
];

const response = (
  id: number,
  memberId: string,
  answers: ExportResponse['answers'],
  extra: Partial<ExportResponse> = {},
): ExportResponse => ({
  id,
  instanceId: 10,
  memberId,
  roleAt: 'voluntar',
  groupsAt: null,
  via: null,
  viaLabel: null,
  sentAt: '2026-12-14T08:05:00Z',
  presenceRemoved: null,
  answers,
  ...extra,
});

const DATA: FormResponsesExport = {
  form: {
    id: 7,
    title: 'Feedback training',
    instanceMode: 'separate',
    archivedAt: null,
  },
  questions: QUESTIONS,
  locs: [
    {
      id: 10,
      label: 'Training IT',
      groupId: 3,
      closedAt: null,
      eventId: null,
      presenceReadable: false,
    },
  ],
  responses: [
    response(100, 'm-ana', [
      { questionId: 1, text: 'Roșii', scale: null, optionIds: [] },
      { questionId: 2, text: 'Mult\ndespre Git', scale: null, optionIds: [] },
      { questionId: 3, text: null, scale: null, optionIds: [31] },
      // Ticked Miercuri before Luni: the file keeps the options' order.
      { questionId: 4, text: null, scale: null, optionIds: [43, 41] },
      { questionId: 5, text: null, scale: 4, optionIds: [] },
    ]),
    response(101, 'm-dan', [
      { questionId: 1, text: 'Albaștri', scale: null, optionIds: [] },
      { questionId: 3, text: null, scale: null, optionIds: [32] },
      { questionId: 5, text: null, scale: 5, optionIds: [] },
    ]),
  ],
};

const INPUT: WorkbookInput = {
  data: DATA,
  wholeForm: false,
  names: new Map([
    ['m-ana', { fullName: 'Ana Pop', nickname: 'Ani' }],
    ['m-dan', { fullName: 'Dan Ionescu', nickname: null }],
  ]),
  roles: new Map([['voluntar', 'Voluntar']]),
  contacts: null,
};

const headings = (input: WorkbookInput) =>
  responsesSheet(input).rows[0]?.map((each) =>
    each && typeof each === 'object' && 'text' in each ? each.text : each,
  );

describe('the Răspunsuri tab', () => {
  it('has a row per Response under a frozen, filtered header, a column per question', () => {
    const sheet = responsesSheet(INPUT);
    expect(sheet.freezeHeader).toBe(true);
    expect(sheet.autoFilter).toBe(true);
    expect(headings(INPUT)).toEqual([
      'Trimis la',
      'Membru',
      'Rol atunci',
      '1. Numele echipei',
      '2. Ce ai învățat?',
      '3. Vii la training?',
      '4. Ce zile poți?',
      '5. Cât de util a fost?',
    ]);
    expect(sheet.rows).toHaveLength(3);
    expect(sheet.columnWidths).toHaveLength(8);
  });

  it('writes the time sent as a date in Romania, the name as Răspunsuri shows it and the Role then', () => {
    const [, first] = responsesSheet(INPUT).rows;
    // 08:05 UTC is 10:05 in Bucharest in December.
    expect(first?.[0]).toEqual({
      datetime: { year: 2026, month: 12, day: 14, hour: 10, minute: 5 },
    });
    expect(first?.[1]).toBe('Ani');
    expect(first?.[2]).toBe('Voluntar');
    expect(responsesSheet(INPUT).rows[2]?.[1]).toBe('Dan Ionescu');
  });

  it('writes each question type, choices in the options’ order, and leaves an unanswered one empty', () => {
    const [, ana, dan] = responsesSheet(INPUT).rows;
    expect(ana?.slice(3)).toEqual([
      'Roșii',
      { text: 'Mult\ndespre Git', wrap: true },
      'Da',
      'Luni; Miercuri',
      { number: 4, format: 'integer' },
    ]);
    expect(dan?.slice(3)).toEqual([
      'Albaștri',
      null,
      'Nu',
      null,
      { number: 5, format: 'integer' },
    ]);
  });

  it('names a Member it cannot read as Răspunsuri does, and an unknown Role by its code', () => {
    const [, first] = responsesSheet({
      ...INPUT,
      names: new Map(),
      roles: new Map(),
    }).rows;
    expect(first?.[1]).toBe('Membru');
    expect(first?.[2]).toBe('voluntar');
  });

  it('adds Loc for the whole Form, naming a single set by its Form', () => {
    const data: FormResponsesExport = {
      ...DATA,
      locs: [
        ...DATA.locs,
        {
          id: 11,
          label: null,
          groupId: null,
          closedAt: null,
          eventId: null,
          presenceReadable: false,
        },
      ],
      responses: [
        DATA.responses[0] as ExportResponse,
        { ...(DATA.responses[1] as ExportResponse), instanceId: 11 },
      ],
    };
    const sheet = responsesSheet({ ...INPUT, data, wholeForm: true });
    expect(sheet.rows[0]?.[1]).toEqual({ text: 'Loc', bold: true });
    expect(sheet.rows[1]?.[1]).toBe('Training IT');
    expect(sheet.rows[2]?.[1]).toBe('Feedback training');
    expect(headings(INPUT)).not.toContain('Loc');
  });

  it('adds a single set’s Groups then and the item it came through', () => {
    const data: FormResponsesExport = {
      ...DATA,
      form: { ...DATA.form, instanceMode: 'single' },
      locs: [
        {
          id: 10,
          label: null,
          groupId: null,
          closedAt: null,
          eventId: null,
          presenceReadable: false,
        },
      ],
      responses: [
        response(100, 'm-ana', [], {
          groupsAt: [
            { id: 3, name: 'Echipa IT' },
            { id: 4, name: null },
          ],
          via: { kind: 'resource', id: 9 },
          viaLabel: 'Formular de înscriere',
        }),
      ],
    };
    const sheet = responsesSheet({ ...INPUT, data });
    expect(headings({ ...INPUT, data })?.slice(3, 5)).toEqual([
      'Grupuri atunci',
      'Prin',
    ]);
    expect(sheet.rows[1]?.slice(3, 5)).toEqual([
      'Echipa IT; Grup',
      'Formular de înscriere',
    ]);
  });

  it('adds Email and Telefon only when the box was ticked', () => {
    expect(headings(INPUT)).not.toContain('Email');
    const contacts = new Map([
      ['m-ana', { email: 'ana@example.com', phone: '0712345678' }],
    ]);
    const sheet = responsesSheet({ ...INPUT, contacts });
    expect(headings({ ...INPUT, contacts })?.slice(3, 5)).toEqual([
      'Email',
      'Telefon',
    ]);
    expect(sheet.rows[1]?.slice(3, 5)).toEqual([
      'ana@example.com',
      '0712345678',
    ]);
    expect(sheet.rows[2]?.slice(3, 5)).toEqual([null, null]);
  });

  it('marks who an Event took off its list of those present, as the page’s badge does', () => {
    const presenceLoc = (readable: boolean): FormResponsesExport => ({
      ...DATA,
      locs: [
        {
          ...(DATA.locs[0] as FormResponsesExport['locs'][number]),
          eventId: 55,
          presenceReadable: readable,
        },
      ],
      responses: [
        { ...(DATA.responses[0] as ExportResponse), presenceRemoved: false },
        { ...(DATA.responses[1] as ExportResponse), presenceRemoved: true },
      ],
    });
    const input = { ...INPUT, data: presenceLoc(true) };
    expect(headings(input)?.[3]).toBe('Scos din prezență');
    const sheet = responsesSheet(input);
    expect(sheet.rows[1]?.[3]).toBeNull();
    expect(sheet.rows[2]?.[3]).toBe('Da');
    expect(headings(INPUT)).not.toContain('Scos din prezență');
  });

  it('leaves the column out where the viewer does not read the Event’s list', () => {
    const data: FormResponsesExport = {
      ...DATA,
      locs: [
        {
          ...(DATA.locs[0] as FormResponsesExport['locs'][number]),
          eventId: 55,
          presenceReadable: false,
        },
      ],
    };
    expect(headings({ ...INPUT, data })).not.toContain('Scos din prezență');
  });
});

describe('the Întrebări tab', () => {
  it('says what each column asked: number, type, required, options or the scale’s ends', () => {
    const sheet = questionsSheet(DATA);
    expect(sheet.rows).toHaveLength(6);
    expect(sheet.rows[1]).toEqual([
      { number: 1, format: 'integer' },
      { text: 'Numele echipei', wrap: true },
      'Răspuns scurt',
      'Da',
      null,
      null,
    ]);
    expect(sheet.rows[4]?.[4]).toEqual({
      text: 'Luni; Marți; Miercuri',
      wrap: true,
    });
    expect(sheet.rows[5]?.slice(2, 5)).toEqual([
      'Scală 1–5',
      'Nu',
      '1 = Deloc, 5 = Foarte',
    ]);
  });

  it('lists every earlier wording, oldest first, with the day it changed', () => {
    const reworded: InstanceQuestion = {
      ...(QUESTIONS[2] as InstanceQuestion),
      reworded: [
        {
          id: 0,
          field: 'text',
          previousText: 'Vii mâine?',
          changedAt: '2026-12-10T10:00:00Z',
        },
      ],
      options: [
        {
          ...option(31, 1, 'Da'),
          reworded: [
            {
              id: 0,
              field: 'label',
              previousText: 'Sigur',
              changedAt: '2026-12-09T10:00:00Z',
            },
          ],
        },
        option(32, 2, 'Nu'),
      ],
    };
    expect(earlierWordings(reworded)).toEqual([
      '09.12.2026: Varianta „Sigur” (acum „Da”)',
      '10.12.2026: „Vii mâine?” (acum „Vii la training?”)',
    ]);
    const sheet = questionsSheet({ ...DATA, questions: [reworded] });
    expect(sheet.rows[1]?.[5]).toEqual({
      text: '09.12.2026: Varianta „Sigur” (acum „Da”)\n10.12.2026: „Vii mâine?” (acum „Vii la training?”)',
      wrap: true,
    });
  });
});

describe('the scale average', () => {
  it('rounds as the server’s round(avg, 2) does: 1.005 is 1.01', () => {
    const scale = QUESTIONS[4] as InstanceQuestion;
    const rated = (id: number, value: number) =>
      response(id, `m-${id}`, [
        { questionId: 5, text: null, scale: value, optionIds: [] },
      ]);
    const responses = [
      ...Array.from({ length: 199 }, (_, index) => rated(index, 1)),
      rated(199, 2),
    ];
    expect(questionCounts(scale, responses).average).toBe(1.01);
  });
});

describe('historyCells', () => {
  it('goes on in the next cells rather than cutting a history past Excel’s cell limit', () => {
    // 60 changes of a 600-character question: about 37 000 characters.
    const lines = Array.from(
      { length: 60 },
      (_, index) => `${String(index).padStart(2, '0')}: ${'a'.repeat(600)}`,
    );
    const cells = historyCells(lines);
    expect(cells.length).toBeGreaterThan(1);
    const texts = cells.map((each) =>
      each && typeof each === 'object' && 'text' in each ? each.text : '',
    );
    for (const text of texts) expect(text.length).toBeLessThanOrEqual(32767);
    expect(texts.join('\n')).toBe(lines.join('\n'));
    expect(historyCells(['o singură schimbare'])).toEqual([
      { text: 'o singură schimbare', wrap: true },
    ]);
  });
});

describe('the Grafice tab', () => {
  it('counts one loc as form_instance_results does', () => {
    // What the server returns for this loc (form_instance_results).
    const server = readFormInstanceResults({
      response_count: 2,
      questions: [
        {
          question_id: 3,
          type: 'single_choice',
          answered: 2,
          options: [
            { option_id: 31, count: 1 },
            { option_id: 32, count: 1 },
          ],
          scale: null,
        },
        {
          question_id: 4,
          type: 'multiple_choice',
          answered: 1,
          options: [
            { option_id: 41, count: 1 },
            { option_id: 42, count: 0 },
            { option_id: 43, count: 1 },
          ],
          scale: null,
        },
        {
          question_id: 5,
          type: 'scale',
          answered: 2,
          options: null,
          scale: { counts: [0, 0, 0, 1, 1], average: 4.5 },
        },
      ],
      items: null,
      groups: null,
    });
    for (const result of server.questions) {
      const asked = QUESTIONS.find((each) => each.id === result.questionId);
      if (!asked) throw new Error('no question');
      const counts = questionCounts(asked, DATA.responses);
      expect(counts.answered).toBe(result.answered);
      if (result.options)
        expect(counts.rows.map((row) => row.count)).toEqual(
          result.options.map((each) => each.count),
        );
      if (result.scale) {
        expect(counts.rows.map((row) => row.count)).toEqual(
          result.scale.counts,
        );
        expect(counts.average).toBe(result.scale.average);
      }
    }
  });

  it('draws bars for choices and columns for the scale, from the table beside each', () => {
    const sheet = chartsSheet(DATA);
    if (!sheet) throw new Error('no charts');
    expect(sheet.charts?.map((chart) => chart.kind)).toEqual([
      'bar',
      'bar',
      'column',
    ]);
    const [first] = sheet.charts ?? [];
    expect(sheet.rows[0]).toEqual([
      { text: '3. Vii la training?', bold: true },
    ]);
    expect(first?.categories).toEqual({ col: 0, fromRow: 2, toRow: 3 });
    expect(first?.values).toEqual({ col: 1, fromRow: 2, toRow: 3 });
    expect(sheet.rows[2]).toEqual(['Da', { number: 1, format: 'integer' }]);
    // The scale's block ends with its average.
    const scale = sheet.charts?.[2];
    const averageRow = sheet.rows[(scale?.values.toRow ?? 0) + 2];
    expect(averageRow).toEqual(['Media', { number: 4.5, format: 'decimal2' }]);
    // Counts step by whole Members.
    expect(sheet.charts?.every((chart) => chart.majorUnit === 1)).toBe(true);
  });

  it('steps an axis of counts by a whole number, ten steps at most', () => {
    expect(
      [0, 1, 7, 10, 11, 20, 21, 50, 51, 100, 101, 450].map(countStep),
    ).toEqual([1, 1, 1, 1, 2, 2, 5, 5, 10, 10, 20, 50]);
  });

  it('is left out when the Form asks only open questions', () => {
    const open = { ...DATA, questions: QUESTIONS.slice(0, 2) };
    expect(chartsSheet(open)).toBeNull();
    expect(
      buildResponsesWorkbook({ ...INPUT, data: open }).map((each) => each.name),
    ).toEqual(['Răspunsuri', 'Întrebări']);
  });
});

describe('the file', () => {
  it('opens as three tabs with one chart per closed question', () => {
    const pkg = readXlsx(writeXlsx(buildResponsesWorkbook(INPUT)));
    const names = all(pkg.xml('xl/workbook.xml'), 'sheet').map((sheet) =>
      sheet.getAttribute('name'),
    );
    expect(names).toEqual(['Răspunsuri', 'Întrebări', 'Grafice']);
    expect(
      [...pkg.parts.keys()].filter((path) => path.startsWith('xl/charts/')),
    ).toHaveLength(3);
    const first = pkg.xml('xl/worksheets/sheet1.xml');
    const b2 = cell(first, 'B2');
    if (!b2) throw new Error('no B2');
    expect(cellValue(pkg, b2)).toBe('Ani');
  });

  it('is named after the Form, the loc and the day in Romania, without characters a file name cannot hold', () => {
    const now = new Date('2026-12-14T23:30:00Z'); // already the 15th in Romania
    expect(
      responsesFileName('Feedback training', { name: 'Training IT' }, now),
    ).toBe('Feedback training – Training IT – 2026-12-15.xlsx');
    expect(responsesFileName('Feedback: ziua 1/2?', null, now)).toBe(
      'Feedback- ziua 1-2- – toate locurile – 2026-12-15.xlsx',
    );
    expect(responsesFileName('  ', { name: 'Loc\tnou' }, now)).toBe(
      'Formular – Loc-nou – 2026-12-15.xlsx',
    );
    // A single set's only loc has no name: it is not 'toate locurile'.
    expect(responsesFileName('Chestionar', { name: null }, now)).toBe(
      'Chestionar – 2026-12-15.xlsx',
    );
  });
});

describe('answerCell', () => {
  it('leaves a blank text answer empty', () => {
    expect(
      answerCell(QUESTIONS[0] as InstanceQuestion, {
        questionId: 1,
        text: '   ',
        scale: null,
        optionIds: [],
      }),
    ).toBeNull();
  });
});

describe('readFormResponsesExport', () => {
  it('reads the server’s JSON into the file’s shape', () => {
    const data = readFormResponsesExport({
      form: {
        id: 7,
        title: 'F',
        instance_mode: 'single',
        group_id: 1,
        archived_at: null,
      },
      questions: [
        {
          id: 1,
          position: 2,
          type: 'multiple_choice',
          text: 'Q',
          required: true,
          scale_min_label: null,
          scale_max_label: null,
          reworded: [],
          options: [
            { id: 12, position: 2, label: 'B', reworded: [] },
            { id: 11, position: 1, label: 'A', reworded: [] },
          ],
        },
      ],
      locs: [
        {
          id: 10,
          label: null,
          group_id: null,
          closed_at: null,
          event_id: 4,
          presence_readable: true,
        },
      ],
      responses: [
        {
          id: 100,
          instance_id: 10,
          member_id: 'm-1',
          role_at: 'recrut',
          groups_at: [{ id: 3, name: 'IT' }],
          via_kind: 'announcement',
          via_id: 8,
          via_label: 'Anunț',
          sent_at: '2026-12-14T08:00:00Z',
          presence_removed: true,
          answers: [
            { question_id: 1, text: null, scale: null, option_ids: [11, 12] },
          ],
        },
      ],
    });
    expect(data.form.instanceMode).toBe('single');
    expect(data.questions[0]?.options.map((each) => each.label)).toEqual([
      'A',
      'B',
    ]);
    expect(data.locs[0]).toMatchObject({ eventId: 4, presenceReadable: true });
    expect(data.responses[0]).toMatchObject({
      memberId: 'm-1',
      groupsAt: [{ id: 3, name: 'IT' }],
      via: { kind: 'announcement', id: 8 },
      presenceRemoved: true,
      answers: [{ questionId: 1, optionIds: [11, 12] }],
    });
  });
});
