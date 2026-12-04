import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answered } from '../test/postgrest-fake';
import { resetSupabaseMock, supabaseMock } from '../test/supabase-mock';

vi.mock('../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../test/supabase-mock')
  >('../test/supabase-mock');
  return { supabase: supabaseClientMock };
});
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));

import {
  fetchFormInstances,
  fetchFormInstanceView,
  fetchChoicePicks,
  fetchFormResponses,
  fetchOpenAnswers,
  FormAnswerError,
  groupAnswers,
  likePattern,
  nextOpenAnswersPage,
  readFormInstanceResults,
  readFormInstanceView,
  SEND_FAILED,
  sendFormResponse,
} from './form-answers';
import { keys } from './keys';

beforeEach(() => resetSupabaseMock());

/** A query chain that records its calls and answers `result`. */
function recording(result: unknown) {
  const calls: { method: string; args: unknown[] }[] = [];
  const chain: unknown = new Proxy(
    {},
    {
      get(_, property) {
        if (typeof property === 'symbol') return undefined;
        if (property === 'then')
          return (resolve: (value: unknown) => unknown) =>
            Promise.resolve(result).then(resolve);
        return (...args: unknown[]) => {
          calls.push({ method: property, args });
          return chain;
        };
      },
    },
  );
  return { chain, calls };
}

describe('form_instance_view, read (R67, #1235)', () => {
  it('reads the loc, its questions in order with their earlier wordings newest first, and the viewer’s own Response', () => {
    const view = readFormInstanceView({
      instance: {
        id: 31,
        form_id: 7,
        label: 'Training IT',
        group_id: 5,
        closed_at: null,
        answers_stopped_at: '2026-12-02T08:00:00Z',
        created_at: '2026-12-01T10:00:00Z',
      },
      form: {
        id: 7,
        title: 'Feedback',
        description: null,
        instance_mode: 'single',
      },
      questions: [
        {
          id: 2,
          position: 2,
          type: 'single_choice',
          text: 'Ce zi?',
          required: true,
          scale_min_label: null,
          scale_max_label: null,
          reworded: [
            {
              field: 'text',
              previous_text: 'Prima',
              changed_at: '2026-11-01T10:00:00Z',
            },
            {
              field: 'text',
              previous_text: 'A doua',
              changed_at: '2026-11-02T10:00:00Z',
            },
          ],
          options: [
            { id: 22, position: 2, label: 'Marți', reworded: [] },
            { id: 21, position: 1, label: 'Luni', reworded: [] },
          ],
        },
        {
          id: 1,
          position: 1,
          type: 'scale',
          text: 'Cât?',
          required: false,
          scale_min_label: 'deloc',
          scale_max_label: null,
          reworded: [],
          options: [],
        },
      ],
      items: [
        {
          kind: 'announcement',
          id: 4,
          title: 'Training IT',
          group_id: 5,
          approval_status: 'approved',
        },
        {
          kind: 'event',
          id: 9,
          title: 'Ședința de toamnă',
          group_id: 5,
          approval_status: 'approved',
        },
        { kind: 'resource-later', id: 11, title: 'Nu încă', group_id: 5 },
      ],
      can_answer: false,
      can_read_responses: true,
      can_manage_answers: true,
      response_count: 12,
      own_response: {
        id: 90,
        sent_at: '2026-12-02T10:00:00Z',
        role_at: 'voluntar',
        answers: [
          { question_id: 2, option_ids: [21], text: null, scale: null },
        ],
      },
    });
    expect(view.instance).toMatchObject({
      id: 31,
      answersStoppedAt: '2026-12-02T08:00:00Z',
    });
    expect(view.form.instanceMode).toBe('single');
    expect(view.questions.map((question) => question.id)).toEqual([1, 2]);
    expect(view.questions[1]?.options.map((option) => option.label)).toEqual([
      'Luni',
      'Marți',
    ]);
    expect(
      view.questions[1]?.reworded.map((change) => change.previousText),
    ).toEqual(['A doua', 'Prima']);
    // An Event carries its Form through Presence (#1241); an item kind this
    // page does not know is left out.
    expect(view.items).toEqual([
      {
        kind: 'announcement',
        id: 4,
        title: 'Training IT',
        groupId: 5,
        approvalStatus: 'approved',
      },
      {
        kind: 'event',
        id: 9,
        title: 'Ședința de toamnă',
        groupId: 5,
        approvalStatus: 'approved',
        // #1242: the Event's Form window and whether the viewer came.
        formOpenUntil: null,
        present: false,
      },
    ]);
    expect(view).toMatchObject({
      canAnswer: false,
      canReadResponses: true,
      canManageAnswers: true,
      responseCount: 12,
      ownResponse: {
        id: 90,
        roleAt: 'voluntar',
        answers: [{ questionId: 2, optionIds: [21], text: null, scale: null }],
      },
    });
  });

  it('gives nothing for a loc gone or out of reach (PT404), and throws anything else', async () => {
    supabaseMock.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'PT404', message: 'form_instance_not_found' },
    });
    await expect(fetchFormInstanceView(31)).resolves.toBeNull();
    expect(supabaseMock.rpc).toHaveBeenCalledWith('form_instance_view', {
      p_instance_id: 31,
    });
    supabaseMock.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '57014', message: 'canceling statement' },
    });
    await expect(fetchFormInstanceView(31)).rejects.toMatchObject({
      code: '57014',
    });
  });
});

describe('form_instance_results, read', () => {
  it('reads counts per option, a scale’s five numbers and its average, and a single set’s items and Groups', () => {
    const results = readFormInstanceResults({
      response_count: 3,
      questions: [
        {
          question_id: 1,
          type: 'single_choice',
          answered: 3,
          options: [
            { option_id: 11, count: 2 },
            { option_id: 12, count: 1 },
          ],
        },
        {
          question_id: 2,
          type: 'scale',
          answered: 2,
          scale: { counts: [0, 1, 0, 1], average: '3.0000000000000000' },
        },
        { question_id: 3, type: 'long_text', answered: 1 },
      ],
      items: [
        { kind: 'announcement', id: 4, label: 'Training IT', count: 2 },
        { kind: 'resource', id: 9, label: 'Feedback după training', count: 1 },
        { kind: null, id: null, label: 'Anunț șters', count: 1 },
      ],
      groups: [{ group_id: 5, name: 'IT', count: 3 }],
    });
    expect(results.questions[0]?.options).toEqual([
      { optionId: 11, count: 2 },
      { optionId: 12, count: 1 },
    ]);
    expect(results.questions[1]?.scale).toEqual({
      counts: [0, 1, 0, 1, 0],
      average: 3,
    });
    expect(results.questions[2]).toMatchObject({ options: null, scale: null });
    expect(results.items).toEqual([
      {
        via: { kind: 'announcement', id: 4 },
        label: 'Training IT',
        count: 2,
      },
      {
        via: { kind: 'resource', id: 9 },
        label: 'Feedback după training',
        count: 1,
      },
      { via: null, label: 'Anunț șters', count: 1 },
    ]);
    expect(results.groups).toEqual([{ groupId: 5, name: 'IT', count: 3 }]);
  });

  it('has no items or Groups for a separate loc', () => {
    const results = readFormInstanceResults({
      response_count: 0,
      questions: [],
      items: null,
      groups: null,
    });
    expect(results).toEqual({
      responseCount: 0,
      questions: [],
      items: null,
      groups: null,
    });
  });
});

describe('the locuri the viewer reads', () => {
  it('asks the server for one Group’s or every loc, newest first, and reads a single set without label or Group', async () => {
    supabaseMock.rpc.mockReturnValue(
      answered({
        data: [
          {
            instance_id: 41,
            form_id: 7,
            form_title: 'Feedback',
            instance_mode: 'separate',
            label: 'Training IT',
            group_id: 5,
            closed_at: null,
            answers_stopped_at: null,
            created_at: '2026-12-02T10:00:00Z',
            response_count: 12,
            item_kind: 'announcement',
            item_id: 4,
          },
          {
            instance_id: 38,
            form_id: 9,
            form_title: 'Chestionar anual',
            instance_mode: 'single',
            label: null,
            group_id: null,
            closed_at: null,
            answers_stopped_at: null,
            created_at: '2026-11-02T10:00:00Z',
            response_count: 96,
            item_kind: null,
            item_id: null,
          },
        ],
        error: null,
      }),
    );
    const locs = await fetchFormInstances({ groupId: 5 });
    expect(supabaseMock.rpc).toHaveBeenCalledWith('form_instance_list', {
      p_group_id: 5,
    });
    expect(locs).toEqual([
      expect.objectContaining({
        instanceId: 41,
        label: 'Training IT',
        responseCount: 12,
        item: { kind: 'announcement', id: 4 },
      }),
      expect.objectContaining({
        instanceId: 38,
        instanceMode: 'single',
        label: null,
        groupId: null,
        item: null,
      }),
    ]);
    await fetchFormInstances();
    expect(supabaseMock.rpc).toHaveBeenLastCalledWith('form_instance_list', {});
  });
});

describe('Responses and open answers', () => {
  it('folds a Response’s rows into one answer per question, its options in order', () => {
    expect(
      groupAnswers([
        { question_id: 4, text: null, option_id: 43, scale: null },
        { question_id: 1, text: 'ana', option_id: null, scale: null },
        { question_id: 4, text: null, option_id: 41, scale: null },
        { question_id: 5, text: null, option_id: null, scale: 4 },
      ]),
    ).toEqual([
      { questionId: 4, text: null, scale: null, optionIds: [41, 43] },
      { questionId: 1, text: 'ana', scale: null, optionIds: [] },
      { questionId: 5, text: null, scale: 4, optionIds: [] },
    ]);
  });

  it('searches for what was typed, `%` and `_` included', () => {
    expect(likePattern('pauze')).toBe('%pauze%');
    expect(likePattern('100%_a\\b')).toBe('%100\\%\\_a\\\\b%');
  });

  it('reads 20 open answers a page, newest first, searched on the server', async () => {
    const { chain, calls } = recording({
      data: [
        {
          id: 9,
          text: 'Mai multe pauze',
          form_responses: { member_id: 'ana' },
        },
        {
          id: 3,
          text: 'Pauze mai lungi',
          form_responses: { member_id: 'bob' },
        },
      ],
      error: null,
      count: 2,
    });
    supabaseMock.from.mockReturnValue(chain);
    await expect(
      fetchOpenAnswers({
        instanceId: 41,
        questionId: 4,
        search: ' pauze ',
        before: 57,
      }),
    ).resolves.toEqual({
      texts: [
        { id: 9, text: 'Mai multe pauze', memberId: 'ana' },
        { id: 3, text: 'Pauze mai lungi', memberId: 'bob' },
      ],
      total: 2,
    });
    expect(supabaseMock.from).toHaveBeenCalledWith('form_answers');
    // Who wrote each answer comes with it (R67 follow-up): the member id is
    // in the select, read through the same policy as Responses by person.
    expect(calls).toEqual(
      expect.arrayContaining([
        {
          method: 'select',
          args: [
            'id,text,form_responses!inner(instance_id,member_id)',
            { count: 'exact' },
          ],
        },
        { method: 'eq', args: ['question_id', 4] },
        { method: 'eq', args: ['form_responses.instance_id', 41] },
        { method: 'ilike', args: ['text', '%pauze%'] },
        // Below the last answer shown, not at an offset: an answer sent
        // meanwhile cannot push one already shown into this page.
        { method: 'lt', args: ['id', 57] },
        { method: 'order', args: ['id', { ascending: false }] },
        { method: 'limit', args: [20] },
      ]),
    );
    expect(calls.some((call) => call.method === 'range')).toBe(false);
  });

  it('reads the first page from the newest, without a filter when nothing is searched', async () => {
    const { chain, calls } = recording({ data: [], error: null, count: 0 });
    supabaseMock.from.mockReturnValue(chain);
    await fetchOpenAnswers({
      instanceId: 41,
      questionId: 4,
      search: '  ',
      before: null,
    });
    expect(calls.some((call) => call.method === 'ilike')).toBe(false);
    expect(calls.some((call) => call.method === 'lt')).toBe(false);
  });

  it('starts the next page below the last answer shown, while any remain', () => {
    const page = (ids: number[], total: number) => ({
      texts: ids.map((id) => ({ id, text: `r${id}`, memberId: 'm' })),
      total,
    });
    expect(nextOpenAnswersPage(page([90, 84, 71], 45))).toBe(71);
    expect(nextOpenAnswersPage(page([12, 4], 2))).toBeUndefined();
    expect(nextOpenAnswersPage(page([], 0))).toBeUndefined();
  });
});

describe('who picked what', () => {
  it('reads every pick of one question on one loc with its Member, whole', async () => {
    const { chain, calls } = recording({
      data: [
        {
          id: 1,
          option_id: 41,
          scale: null,
          form_responses: { member_id: 'ana' },
        },
        {
          id: 2,
          option_id: null,
          scale: 4,
          form_responses: { member_id: 'bob' },
        },
      ],
      error: null,
    });
    supabaseMock.from.mockReturnValue(chain);
    await expect(
      fetchChoicePicks({ instanceId: 31, questionId: 4 }),
    ).resolves.toEqual([
      { optionId: 41, scale: null, memberId: 'ana' },
      { optionId: null, scale: 4, memberId: 'bob' },
    ]);
    expect(supabaseMock.from).toHaveBeenCalledWith('form_answers');
    expect(calls).toEqual(
      expect.arrayContaining([
        {
          method: 'select',
          args: [
            'id,option_id,scale,form_responses!inner(instance_id,member_id)',
          ],
        },
        { method: 'eq', args: ['question_id', 4] },
        { method: 'eq', args: ['form_responses.instance_id', 31] },
        { method: 'range', args: [0, 499] },
      ]),
    );
  });

  it('is keyed under the forms, so an arriving answer moves it', () => {
    expect(keys.forms.picks(31, 4, 'me').slice(0, 2)).toEqual([
      'forms',
      'picks',
    ]);
  });
});

describe('sending a Response', () => {
  it('names the item a Form was opened from, and none for an Event, whose loc has one (#1239)', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: {}, error: null });
    await sendFormResponse({
      instanceId: 31,
      answers: [],
      via: { kind: 'announcement', id: 4 },
    });
    await sendFormResponse({
      instanceId: 32,
      answers: [],
      via: { kind: 'event', id: 9 },
    });
    expect(supabaseMock.rpc.mock.calls).toEqual([
      [
        'send_form_response',
        {
          p_instance_id: 31,
          p_answers: [],
          p_via_kind: 'announcement',
          p_via_id: 4,
        },
      ],
      [
        'send_form_response',
        {
          p_instance_id: 32,
          p_answers: [],
          p_via_kind: null,
          p_via_id: null,
        },
      ],
    ]);
  });
});

describe('the Responses of a loc', () => {
  it('names the item each came through: an Announcement, a Resource (#1238), or none once deleted', async () => {
    const response = (
      id: number,
      announcement: number | null,
      resource: number | null,
    ) => ({
      id,
      member_id: 'm',
      role_at: 'Voluntar',
      groups_at: [],
      via_announcement_id: announcement,
      via_resource_id: resource,
      via_label: 'Training IT',
      sent_at: '2026-12-01T10:00:00Z',
    });
    const { chain, calls } = recording({
      data: [
        response(1, 4, null),
        response(2, null, 9),
        response(3, null, null),
      ],
      error: null,
    });
    supabaseMock.from.mockReturnValue(chain);
    const responses = await fetchFormResponses(41);
    expect(responses.map((each) => each.via)).toEqual([
      { kind: 'announcement', id: 4 },
      { kind: 'resource', id: 9 },
      null,
    ]);
    expect(calls).toContainEqual({
      method: 'select',
      args: [
        'id,member_id,role_at,groups_at,via_announcement_id,via_resource_id,via_label,sent_at',
      ],
    });
  });
});

describe('a refused Response', () => {
  it('names the question the server named', () => {
    const error = new FormAnswerError(
      {
        code: '22023',
        message: 'answer_too_long',
        details: 'question_id=12',
      },
      SEND_FAILED,
    );
    expect(error.questionId).toBe(12);
    expect(error.reason).toBe('answer_too_long');
    expect(
      new FormAnswerError({ message: 'form_closed' }, SEND_FAILED).questionId,
    ).toBeNull();
  });
});

describe('an Event’s loc (R67 §C, #1242)', () => {
  it('reads the Event as an item, with the Form’s window and the viewer’s Presence', () => {
    const view = readFormInstanceView({
      instance: { id: 31, form_id: 7, group_id: 5 },
      form: { id: 7, title: 'Feedback', instance_mode: 'separate' },
      questions: [],
      items: [
        {
          kind: 'event',
          id: 12,
          title: 'Training IT',
          group_id: 5,
          approval_status: 'approved',
          form_open_until: '2026-12-04T22:00:00Z',
          present: true,
        },
      ],
      can_answer: true,
      own_response: null,
    });
    expect(view.items).toEqual([
      {
        kind: 'event',
        id: 12,
        title: 'Training IT',
        groupId: 5,
        approvalStatus: 'approved',
        formOpenUntil: '2026-12-04T22:00:00Z',
        present: true,
      },
    ]);
  });

  it('sends an Event’s Form with no item: the command takes none for it', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: {}, error: null });
    await sendFormResponse({
      instanceId: 31,
      answers: [{ question_id: 1, text: 'da' }],
      via: { kind: 'event', id: 12 },
    });
    expect(supabaseMock.rpc).toHaveBeenCalledWith('send_form_response', {
      p_instance_id: 31,
      p_answers: [{ question_id: 1, text: 'da' }],
      p_via_kind: null,
      p_via_id: null,
    });
  });

  it('still names an Announcement it is sent through', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: {}, error: null });
    await sendFormResponse({
      instanceId: 31,
      answers: [],
      via: { kind: 'announcement', id: 4 },
    });
    expect(supabaseMock.rpc).toHaveBeenCalledWith(
      'send_form_response',
      expect.objectContaining({ p_via_kind: 'announcement', p_via_id: 4 }),
    );
  });
});

describe('live refresh', () => {
  it('keeps every Form read under ["forms"], so a Response arriving moves them', () => {
    const all = keys.forms.all[0];
    for (const key of [
      keys.forms.instances('me', {}),
      keys.forms.instance(31, 'me'),
      keys.forms.results(31, 'me'),
      keys.forms.responses(31, 'me'),
      keys.forms.response(90, 'me'),
      keys.forms.openAnswers(31, 4, '', 'me'),
    ])
      expect(key[0]).toBe(all);
  });
});
