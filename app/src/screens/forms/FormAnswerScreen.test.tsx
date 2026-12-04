import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_POINTS_REASON_TEXT } from '../../lib/presence-reasons';
import type {
  FormInstanceView,
  InstanceQuestion,
} from '../../queries/form-answers';
import type { MyPresenceEntry } from '../../queries/my-presence';
import { draftStorageKey } from './answer-draft';

const state = vi.hoisted(() => ({
  memberId: 'member-1',
  view: undefined as FormInstanceView | null | undefined,
  send: vi.fn(),
  pending: false,
  // #1242: the Member's own Presence at the Event a loc sits on.
  presence: null as MyPresenceEntry | null,
  presenceFailed: false,
  refetchPresence: vi.fn(),
  points: undefined as number | undefined,
}));

vi.mock('../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: state.memberId } } }),
}));
vi.mock('../../queries/form-answers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/form-answers')>()),
  useFormInstanceView: () => ({
    data: state.view,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useSendFormResponse: () => ({ mutate: state.send, isPending: state.pending }),
}));
vi.mock('../../queries/my-presence', () => ({
  useMyPresenceEntry: () =>
    state.presenceFailed
      ? {
          data: undefined,
          isError: true,
          error: new Error('read'),
          isFetching: false,
          refetch: state.refetchPresence,
        }
      : { data: state.presence },
  usePresencePoints: (taskId: number | null) => ({
    data: taskId === null ? undefined : state.points,
    isError: false,
  }),
}));
vi.mock('../../queries/profile', () => ({
  useMyProfile: () => ({
    data: {
      full_name: 'Ana Pop',
      nickname: 'Anuța',
      avatar_color: null,
      role: 'voluntar',
    },
  }),
}));
vi.mock('../../queries/reference', () => ({
  useRoles: () => ({
    data: new Map([
      ['voluntar', { name: 'Voluntar' }],
      ['recrut', { name: 'Recrut' }],
    ]),
  }),
  useGroups: () => ({ data: new Map([[5, { id: 5, name: 'IT' }]]) }),
}));

import { FormAnswerError, SEND_FAILED } from '../../queries/form-answers';
import FormAnswerScreen from './FormAnswerScreen';

function question(
  id: number,
  type: InstanceQuestion['type'],
  text: string,
  extra: Partial<InstanceQuestion> = {},
): InstanceQuestion {
  return {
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
  };
}

const NAME = question(1, 'short_text', 'Cum te cheamă pe Discord?', {
  required: true,
});
const IDEAS = question(2, 'long_text', 'Ce ai schimba?');
const DAY = question(3, 'single_choice', 'Ce zi ți se potrivește?', {
  required: true,
  options: [
    { id: 31, position: 1, label: 'Luni', reworded: [] },
    { id: 32, position: 2, label: 'Marți', reworded: [] },
  ],
});
const TOPICS = question(4, 'multiple_choice', 'Ce te interesează?', {
  options: [
    { id: 41, position: 1, label: 'Design', reworded: [] },
    { id: 42, position: 2, label: 'Cod', reworded: [] },
    { id: 43, position: 3, label: 'Marketing', reworded: [] },
  ],
});
const RATING = question(5, 'scale', 'Cât de util a fost?', {
  scaleMinLabel: 'deloc',
  scaleMaxLabel: 'foarte',
});

function view(extra: Partial<FormInstanceView> = {}): FormInstanceView {
  return {
    instance: {
      id: 31,
      formId: 7,
      label: 'Training IT',
      groupId: 5,
      closedAt: null,
      answersStoppedAt: null,
      createdAt: '2026-12-01T10:00:00Z',
    },
    form: {
      id: 7,
      title: 'Feedback după eveniment',
      description: 'Durează două minute.',
      instanceMode: 'separate',
      archivedAt: null,
    },
    questions: [NAME, IDEAS, DAY, TOPICS, RATING],
    items: [
      {
        kind: 'announcement',
        id: 4,
        title: 'Training IT',
        groupId: 5,
        approvalStatus: 'approved',
      },
    ],
    canAnswer: true,
    canReadResponses: false,
    canManageAnswers: false,
    responseCount: null,
    ownResponse: null,
    ...extra,
  };
}

function show(path = '/formular/31?anunt=4') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/formular/:instanceId" element={<FormAnswerScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

const card = (text: string) =>
  screen
    .getByText(new RegExp(`^${text}`))
    .closest<HTMLElement>('[data-question-id]') as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  state.memberId = 'member-1';
  state.view = view();
  state.send.mockReset();
  state.pending = false;
  state.presence = null;
  state.presenceFailed = false;
  state.points = undefined;
});

describe('Answering a Form (R67 §D page 4, #1235)', () => {
  it('says who answers, sets every question on one page, and that a sent Response is final', () => {
    show();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Feedback după eveniment',
      }),
    ).toBeVisible();
    expect(screen.getByText('Anunț · IT')).toBeVisible();
    // The name opens the Member Card; the full name the Response records
    // shows beside the Nickname.
    const answeringAs = document.querySelector(
      '[data-slot="answering-as"]',
    ) as HTMLElement;
    expect(answeringAs).toHaveTextContent(
      /^Răspunzi ca.*Anuța.*Ana Pop.*· Voluntar$/,
    );
    expect(
      within(answeringAs).getByRole('button', {
        name: 'Profilul membrului Anuța',
      }),
    ).toHaveAttribute('aria-haspopup', 'dialog');
    // Required is the default and unmarked; only optional ones say so.
    expect(screen.queryByText('* Obligatoriu')).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-question-id]')).toHaveLength(5);
    expect(screen.getAllByText('(opțional)')).toHaveLength(3);
    expect(card('Cum te cheamă pe Discord?')).not.toHaveTextContent(
      '(opțional)',
    );
    expect(card('Ce ai schimba?')).toHaveTextContent('(opțional)');
    expect(
      screen.getByRole('textbox', { name: 'Cum te cheamă pe Discord?' }),
    ).toHaveAttribute('aria-required', 'true');
    expect(
      screen.getByText('Odată trimis, răspunsul nu se mai schimbă.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Trimite' })).toBeEnabled();
    expect(document.querySelector('[data-form-state]')).toHaveAttribute(
      'data-form-state',
      'open',
    );
  });

  it('shows its own checks under each question before anything is sent', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    expect(state.send).not.toHaveBeenCalled();
    expect(card('Cum te cheamă')).toHaveTextContent(
      'Răspunde la această întrebare.',
    );
    expect(card('Ce zi')).toHaveTextContent('Răspunde la această întrebare.');
    expect(card('Ce ai schimba')).not.toHaveTextContent('Răspunde');
    // The first question in error takes the focus.
    expect(within(card('Cum te cheamă')).getByRole('textbox')).toHaveFocus();

    await user.type(within(card('Cum te cheamă')).getByRole('textbox'), 'ana');
    expect(card('Cum te cheamă')).not.toHaveTextContent(
      'Răspunde la această întrebare.',
    );
  });

  it('refuses a text above its limit as the server would, counting near it', async () => {
    const user = userEvent.setup();
    show();
    const field = within(card('Cum te cheamă')).getByRole('textbox');
    await user.click(field);
    await user.paste('a'.repeat(401));
    expect(card('Cum te cheamă')).toHaveTextContent('401 / 400');
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    expect(card('Cum te cheamă')).toHaveTextContent(
      'Cel mult 400 de caractere.',
    );
    expect(state.send).not.toHaveBeenCalled();
  });

  it('sends one answer per question answered, in the Form’s order, through the item it was opened from', async () => {
    const user = userEvent.setup();
    show();
    await user.type(
      within(card('Cum te cheamă')).getByRole('textbox'),
      '  ana.pop  ',
    );
    await user.click(screen.getByRole('radio', { name: 'Marți' }));
    await user.click(screen.getByRole('checkbox', { name: 'Marketing' }));
    await user.click(screen.getByRole('checkbox', { name: 'Design' }));
    await user.click(screen.getByRole('radio', { name: '4' }));
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.send.mock.calls[0]?.[0]).toEqual({
      instanceId: 31,
      via: { kind: 'announcement', id: 4 },
      answers: [
        { question_id: 1, text: 'ana.pop' },
        { question_id: 3, option_ids: [32] },
        { question_id: 4, option_ids: [41, 43] },
        { question_id: 5, scale: 4 },
      ],
    });
  });

  it('puts the server’s refusal under the question it names', async () => {
    const user = userEvent.setup();
    state.send.mockImplementation(
      (_: unknown, handlers: { onError: (error: unknown) => void }) =>
        handlers.onError(
          new FormAnswerError(
            {
              code: '22023',
              message: 'answer_required',
              details: 'question_id=3',
            },
            SEND_FAILED,
          ),
        ),
    );
    // The page's own check passes: the server knows better (a reload missed).
    state.view = view({ questions: [NAME, { ...DAY, required: false }] });
    show();
    await user.type(within(card('Cum te cheamă')).getByRole('textbox'), 'ana');
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    expect(card('Ce zi')).toHaveTextContent('Răspunde la această întrebare.');
    expect(screen.getByRole('radio', { name: 'Luni' })).toHaveFocus();
  });

  it('says a refusal no question owns above Trimite', async () => {
    const user = userEvent.setup();
    state.send.mockImplementation(
      (_: unknown, handlers: { onError: (error: unknown) => void }) =>
        handlers.onError(
          new FormAnswerError(
            { code: 'P0001', message: 'form_already_answered' },
            SEND_FAILED,
          ),
        ),
    );
    show();
    await user.type(within(card('Cum te cheamă')).getByRole('textbox'), 'ana');
    await user.click(screen.getByRole('radio', { name: 'Luni' }));
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Ai trimis deja răspunsul la acest formular.',
    );
  });

  describe('the draft kept on this device', () => {
    const key = draftStorageKey('member-1', 31);

    it('keeps a half-answered Form on this device only, and brings it back', async () => {
      const user = userEvent.setup();
      const first = show();
      await user.type(
        within(card('Ce ai schimba')).getByRole('textbox'),
        'Mai multe pauze',
      );
      await user.click(screen.getByRole('radio', { name: 'Marți' }));
      // Nothing reaches the server before Trimite.
      expect(state.send).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem(key) ?? '{}')).toEqual({
        2: { text: 'Mai multe pauze' },
        3: { optionIds: [32] },
      });
      first.unmount();

      show();
      expect(within(card('Ce ai schimba')).getByRole('textbox')).toHaveValue(
        'Mai multe pauze',
      );
      expect(screen.getByRole('radio', { name: 'Marți' })).toBeChecked();
    });

    it('is never another account’s, nor another loc’s', () => {
      localStorage.setItem(
        draftStorageKey('member-2', 31),
        JSON.stringify({ 2: { text: 'al altcuiva' } }),
      );
      localStorage.setItem(
        draftStorageKey('member-1', 30),
        JSON.stringify({ 2: { text: 'alt loc' } }),
      );
      show();
      expect(within(card('Ce ai schimba')).getByRole('textbox')).toHaveValue(
        '',
      );
    });

    it('drops an option the Form no longer has', () => {
      localStorage.setItem(
        key,
        JSON.stringify({ 3: { optionIds: [99] }, 4: { optionIds: [42, 99] } }),
      );
      show();
      expect(screen.getByRole('radio', { name: 'Luni' })).not.toBeChecked();
      expect(screen.getByRole('radio', { name: 'Marți' })).not.toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'Cod' })).toBeChecked();
    });

    it('never sends an option removed while the page is open', async () => {
      const user = userEvent.setup();
      const page = show();
      await user.type(
        within(card('Cum te cheamă')).getByRole('textbox'),
        'ana',
      );
      await user.click(screen.getByRole('radio', { name: 'Marți' }));
      await user.click(screen.getByRole('checkbox', { name: 'Design' }));
      await user.click(screen.getByRole('checkbox', { name: 'Marketing' }));

      // A live refresh brings the Form back without Marketing.
      state.view = view({
        questions: [
          NAME,
          IDEAS,
          DAY,
          { ...TOPICS, options: TOPICS.options.slice(0, 2) },
          RATING,
        ],
      });
      page.rerender(
        <MemoryRouter initialEntries={['/formular/31?anunt=4']}>
          <Routes>
            <Route
              path="/formular/:instanceId"
              element={<FormAnswerScreen />}
            />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.queryByRole('checkbox', { name: 'Marketing' })).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Trimite' }));
      expect(state.send.mock.calls[0]?.[0]).toMatchObject({
        answers: [
          { question_id: 1, text: 'ana' },
          { question_id: 3, option_ids: [32] },
          { question_id: 4, option_ids: [41] },
        ],
      });
    });

    it('is dropped once the Response is sent', async () => {
      const user = userEvent.setup();
      state.send.mockImplementation(
        (_: unknown, handlers: { onSuccess: () => void }) =>
          handlers.onSuccess(),
      );
      show();
      await user.type(
        within(card('Cum te cheamă')).getByRole('textbox'),
        'ana',
      );
      await user.click(screen.getByRole('radio', { name: 'Luni' }));
      expect(localStorage.getItem(key)).not.toBeNull();
      await user.click(screen.getByRole('button', { name: 'Trimite' }));
      expect(localStorage.getItem(key)).toBeNull();
    });

    it('is dropped once the loc closes, and kept while its answers are stopped', () => {
      localStorage.setItem(key, JSON.stringify({ 2: { text: 'ceva' } }));
      state.view = view({
        canAnswer: false,
        instance: {
          ...view().instance,
          answersStoppedAt: '2026-12-02T08:00:00Z',
        },
      });
      const stopped = show();
      expect(localStorage.getItem(key)).not.toBeNull();
      stopped.unmount();

      state.view = view({
        canAnswer: false,
        instance: { ...view().instance, closedAt: '2026-12-02T08:00:00Z' },
      });
      show();
      expect(localStorage.getItem(key)).toBeNull();
    });
  });

  it('reads back exactly what was sent, final, with the Role then', () => {
    localStorage.setItem(
      draftStorageKey('member-1', 31),
      JSON.stringify({ 2: { text: 'rămas' } }),
    );
    state.view = view({
      canAnswer: false,
      ownResponse: {
        id: 90,
        sentAt: '2026-12-02T14:30:00Z',
        roleAt: 'recrut',
        answers: [
          { questionId: 1, text: 'ana.pop', scale: null, optionIds: [] },
          { questionId: 3, text: null, scale: null, optionIds: [32] },
          { questionId: 4, text: null, scale: null, optionIds: [41, 43] },
          { questionId: 5, text: null, scale: 4, optionIds: [] },
        ],
      },
    });
    show();
    expect(document.querySelector('[data-form-state]')).toHaveAttribute(
      'data-form-state',
      'sent',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      /Răspunsul tău a fost trimis pe .*, la 16:30/,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mai jos e exact ce ai trimis. Nu se mai poate schimba.',
    );
    expect(
      document.querySelector('[data-slot="answering-as"]'),
    ).toHaveTextContent(/^Ai răspuns ca.*Ana Pop.*· Recrut$/);
    expect(card('Cum te cheamă')).toHaveTextContent('ana.pop');
    expect(card('Ce ai schimba')).toHaveTextContent('Fără răspuns');
    expect(screen.getByRole('radio', { name: 'Marți' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Marketing' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '4' })).toBeChecked();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
    // Nothing more is written: the device keeps nothing.
    expect(localStorage.getItem(draftStorageKey('member-1', 31))).toBeNull();
  });

  it('says a closed Form takes no more answers, with no form to fill', () => {
    state.view = view({
      canAnswer: false,
      instance: { ...view().instance, closedAt: '2026-12-02T08:00:00Z' },
    });
    show();
    expect(document.querySelector('[data-form-state]')).toHaveAttribute(
      'data-form-state',
      'closed',
    );
    expect(
      document.querySelector('[data-slot="form-closed"]'),
    ).toHaveTextContent('Formularul nu mai primește răspunsuri');
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says an archived Form takes no more answers, with no form to fill (2026-12-04)', () => {
    state.view = view({
      canAnswer: false,
      form: { ...view().form, archivedAt: '2026-12-04T10:00:00Z' },
    });
    show();
    const closed = document.querySelector('[data-slot="form-closed"]');
    expect(closed).toHaveTextContent('Formularul nu mai primește răspunsuri');
    expect(closed).toHaveTextContent('A fost arhivat de BC.');
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
  });

  it('says answers are stopped for now', () => {
    state.view = view({
      canAnswer: false,
      instance: {
        ...view().instance,
        answersStoppedAt: '2026-12-02T08:00:00Z',
      },
    });
    show();
    expect(
      document.querySelector('[data-slot="form-closed"]'),
    ).toHaveTextContent('Răspunsurile sunt oprite deocamdată');
  });

  it('waits for BC only while no item carrying it is approved', () => {
    state.view = view({
      canAnswer: false,
      items: view().items.map((item) => ({
        ...item,
        approvalStatus: 'pending',
      })),
    });
    const pending = show();
    expect(
      document.querySelector('[data-slot="form-closed"]'),
    ).toHaveTextContent('Anunțul așteaptă aprobarea BC.');
    pending.unmount();

    // Approved, but this Member does not answer it (not in its Audience).
    state.view = view({ canAnswer: false });
    show();
    const why = document.querySelector('[data-slot="form-closed"]');
    expect(why).toHaveTextContent('Nu răspunzi la acest formular');
    expect(why).not.toHaveTextContent('aprobare');
  });

  it('says so when the loc is gone or out of reach', () => {
    state.view = null;
    show();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Formularul nu există sau nu îl poți deschide.',
    );
  });

  it('answers through the item it was opened from, else the first approved one', async () => {
    const user = userEvent.setup();
    show('/formular/31');
    await user.type(within(card('Cum te cheamă')).getByRole('textbox'), 'ana');
    await user.click(screen.getByRole('radio', { name: 'Luni' }));
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    await waitFor(() => expect(state.send).toHaveBeenCalled());
    expect(state.send.mock.calls[0]?.[0]).toMatchObject({
      via: { kind: 'announcement', id: 4 },
    });
  });

  describe('opened from a Resource (#1238)', () => {
    const RESOURCE = {
      kind: 'resource' as const,
      id: 9,
      title: 'Feedback după training',
      groupId: 5,
      // A Resource is never a Cerere de aprobare: it always takes answers.
      approvalStatus: null,
    };

    it('answers through the Resource, and goes back to it on Resurse', async () => {
      const user = userEvent.setup();
      state.view = view({ items: [RESOURCE] });
      show('/formular/31?resursa=9');
      expect(screen.getByRole('link', { name: /Resurse/ })).toHaveAttribute(
        'href',
        '/resurse?resursa=9',
      );
      await user.type(
        within(card('Cum te cheamă')).getByRole('textbox'),
        'ana',
      );
      await user.click(screen.getByRole('radio', { name: 'Luni' }));
      await user.click(screen.getByRole('button', { name: 'Trimite' }));
      await waitFor(() => expect(state.send).toHaveBeenCalled());
      expect(state.send.mock.calls[0]?.[0]).toMatchObject({
        via: { kind: 'resource', id: 9 },
      });
    });

    it('goes back to the Resource it is answered through when the address names none', () => {
      state.view = view({ items: [RESOURCE] });
      show('/formular/31');
      expect(screen.getByRole('link', { name: /Resurse/ })).toHaveAttribute(
        'href',
        '/resurse?resursa=9',
      );
    });

    it('says who answers it when this Member does not, never that it waits for BC', () => {
      state.view = view({ canAnswer: false, items: [RESOURCE] });
      show('/formular/31?resursa=9');
      const why = document.querySelector('[data-slot="form-closed"]');
      expect(why).toHaveTextContent(
        'Îl completează cei care văd resursa pe care e pus.',
      );
      expect(why).not.toHaveTextContent('aprobare');
    });
  });
});

describe('an Event’s Form, after the code (R67 §D page 8, #1242)', () => {
  const EVENT_ITEM = {
    kind: 'event' as const,
    id: 12,
    title: 'Training IT',
    groupId: 5,
    approvalStatus: 'approved',
    formOpenUntil: '2099-12-04T22:00:00Z',
    present: true,
  };
  const present = (extra: Partial<MyPresenceEntry> = {}): MyPresenceEntry => ({
    eventId: 12,
    codeGivenAt: '2099-12-03T16:10:00Z',
    formSentAt: null,
    taskId: null,
    noPointsReason: null,
    removedAt: null,
    formInstanceId: 31,
    formOpenUntil: '2099-12-04T22:00:00Z',
    ...extra,
  });
  const SENT = {
    id: 90,
    sentAt: '2099-12-03T17:00:00Z',
    roleAt: 'voluntar',
    answers: [{ questionId: 1, text: 'ana', scale: null, optionIds: [] }],
  };

  it('says the Presence is recorded, with the day the Form closes, above the Form', async () => {
    const user = userEvent.setup();
    state.view = view({ items: [EVENT_ITEM] });
    state.presence = present();
    show('/formular/31?eveniment=12');
    expect(screen.getByText('Eveniment · IT')).toBeVisible();
    expect(screen.getByText('Prezența ta este înregistrată.')).toBeVisible();
    expect(
      document.querySelector('[data-slot="presence-status"]'),
    ).toHaveTextContent(
      'Trimite formularul până la vin., 4 dec. 2099 · 23:59.',
    );
    expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute(
      'href',
      '/calendar?event=12',
    );

    await user.type(within(card('Cum te cheamă')).getByRole('textbox'), 'ana');
    await user.click(screen.getByRole('radio', { name: 'Luni' }));
    await user.click(screen.getByRole('button', { name: 'Trimite' }));
    await waitFor(() => expect(state.send).toHaveBeenCalled());
    expect(state.send.mock.calls[0]?.[0]).toMatchObject({
      instanceId: 31,
      via: { kind: 'event', id: 12 },
    });
  });

  it('shows the points received once the Form is sent', () => {
    state.view = view({ items: [EVENT_ITEM], ownResponse: SENT });
    state.presence = present({ formSentAt: SENT.sentAt, taskId: 77 });
    state.points = 12;
    show('/formular/31?eveniment=12');
    expect(screen.getByText('Prezența ta este înregistrată.')).toBeVisible();
    expect(
      screen.getByText('Ai primit 12 puncte pentru prezență.'),
    ).toBeVisible();
    // And the Response itself, to reread.
    expect(document.querySelector('[data-slot="form-sent"]')).not.toBeNull();
  });

  it.each(Object.entries(NO_POINTS_REASON_TEXT))(
    'shows present without points, and why, for %s',
    (reason, sentence) => {
      state.view = view({ items: [EVENT_ITEM], ownResponse: SENT });
      state.presence = present({
        formSentAt: SENT.sentAt,
        noPointsReason: reason as MyPresenceEntry['noPointsReason'],
      });
      show('/formular/31?eveniment=12');
      expect(screen.getByText(sentence)).toBeVisible();
      expect(screen.queryByText(/Ai primit/)).toBeNull();
    },
  );

  it('sends a Member who gave no code to give it, in Presence’s words', () => {
    state.view = view({
      items: [{ ...EVENT_ITEM, present: false }],
      canAnswer: false,
    });
    state.presence = null;
    show('/formular/31?eveniment=12');
    const why = document.querySelector('[data-slot="form-closed"]');
    expect(why).toHaveTextContent(
      'Formularul se trimite după codul de prezență',
    );
    expect(why).not.toHaveTextContent('anunț');
    expect(
      screen.getByRole('link', { name: 'Dă codul de prezență' }),
    ).toHaveAttribute('href', '/prezenta/12');
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
  });

  it('says the Form has closed for a Member present who never sent it', () => {
    state.view = view({
      items: [{ ...EVENT_ITEM, formOpenUntil: '2020-12-04T22:00:00Z' }],
      canAnswer: false,
    });
    state.presence = present({ formOpenUntil: '2020-12-04T22:00:00Z' });
    show('/formular/31?eveniment=12');
    expect(
      document.querySelector('[data-slot="presence-status"]'),
    ).toHaveTextContent(
      'Formularul s-a închis la vin., 4 dec. 2020 · 23:59, fără răspunsul tău.',
    );
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
  });

  it('says on the Event’s loc that its Form was archived (2026-12-04)', () => {
    state.view = view({
      form: { ...view().form, archivedAt: '2026-12-04T10:00:00Z' },
      items: [EVENT_ITEM],
      canAnswer: false,
    });
    state.presence = present();
    show('/formular/31?eveniment=12');
    expect(
      document.querySelector('[data-slot="form-closed"]'),
    ).toHaveTextContent('A fost arhivat de BC.');
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
  });

  it('still says when the answers are stopped on the Event’s loc', () => {
    state.view = view({
      instance: {
        ...view().instance,
        answersStoppedAt: '2099-12-03T18:00:00Z',
      },
      items: [EVENT_ITEM],
      canAnswer: false,
    });
    state.presence = present();
    show('/formular/31?eveniment=12');
    expect(screen.getByText('Prezența ta este înregistrată.')).toBeVisible();
    expect(
      document.querySelector('[data-slot="form-closed"]'),
    ).toHaveTextContent('Răspunsurile sunt oprite deocamdată');
    expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
  });
});

describe('the Member’s own Presence fails to load on the answer page', () => {
  it('says so and reads it again on demand', async () => {
    const user = userEvent.setup();
    state.view = view({
      items: [
        {
          kind: 'event',
          id: 12,
          title: 'Training IT',
          groupId: 5,
          approvalStatus: 'approved',
          formOpenUntil: '2099-12-04T22:00:00Z',
          present: true,
        },
      ],
    });
    state.presenceFailed = true;
    show('/formular/31?eveniment=12');
    const failed = document.querySelector('[data-slot="error-state"]');
    expect(failed).toHaveTextContent(
      'Nu am putut încărca prezența ta la eveniment.',
    );
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(state.refetchPresence).toHaveBeenCalled();
  });
});
