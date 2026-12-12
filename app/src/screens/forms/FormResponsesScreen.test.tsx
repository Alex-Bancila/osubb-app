import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FormInstanceResults,
  FormInstanceSummary,
  FormInstanceView,
  FormResponseSummary,
  GivenAnswer,
  InstanceQuestion,
} from '../../queries/form-answers';
import { optionNames } from '../../test/select';
import { Where } from '../../test/where';

const api = vi.hoisted(() => ({
  readsEverything: false,
  // R69: the Form's Group names who reads a single set or an archive.
  formGroup: { groupId: 1, groupName: 'Organizația', organization: true } as {
    groupId: number;
    groupName: string | null;
    organization: boolean;
  } | null,
  locs: [] as FormInstanceSummary[],
  views: new Map<number, FormInstanceView | null>(),
  results: new Map<number, FormInstanceResults>(),
  resultsAsked: vi.fn(),
  responses: new Map<number, FormResponseSummary[]>(),
  answers: new Map<number, GivenAnswer[]>(),
  open: [] as string[],
  openAsked: vi.fn(),
  /** The next page's read fails; the first stays shown. */
  nextFails: false,
  remove: vi.fn(),
}));
/** The Event's list of those present, when the loc sits on an Event. */
const presenceEntries = vi.hoisted(() => ({
  current: undefined as
    { memberId: string; removedAt: string | null }[] | undefined,
  /** The list could not be read. */
  failed: false,
  refetch: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'viewer-1' } } }),
}));
vi.mock('../../queries/forms', () => ({
  useFormGroup: (formId: number | null) => ({
    data: formId === null ? undefined : api.formGroup,
  }),
}));
vi.mock('../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data: name === 'manageRoles' && api.readsEverything,
  }),
}));
vi.mock('../../queries/form-answers', async (importOriginal) => {
  const { useState } = await import('react');
  const actual =
    await importOriginal<typeof import('../../queries/form-answers')>();
  return {
    ...actual,
    // `form_instance_list`: only the locuri the viewer reads.
    useFormInstances: () => ({
      data: api.locs,
      isPending: false,
      isError: false,
    }),
    useFormInstanceView: (id: number | null) => ({
      data: id === null ? undefined : api.views.get(id),
      isPending: false,
      isError: false,
    }),
    useFormInstanceResults: (id: number | null, enabled: boolean) => {
      api.resultsAsked(id, enabled);
      return {
        data: id === null ? undefined : api.results.get(id),
        isPending: false,
        isError: false,
      };
    },
    useFormResponses: (id: number | null) => ({
      data: id === null ? undefined : (api.responses.get(id) ?? []),
      isPending: false,
      isError: false,
    }),
    useFormResponseAnswers: (id: number | null) => ({
      data: id === null ? undefined : (api.answers.get(id) ?? []),
      isPending: false,
      isError: false,
    }),
    // The server's search over the texts, 20 a read, newest first.
    useOpenAnswers: (
      instanceId: number,
      questionId: number,
      search: string,
    ) => {
      const [pages, setPages] = useState(1);
      const [nextFailed, setNextFailed] = useState(false);
      api.openAsked(instanceId, questionId, search);
      const all = api.open
        .map((text, index) => ({
          id: index + 1,
          text,
          memberId: index % 2 === 0 ? 'm-1' : 'm-2',
        }))
        .filter((answer) => answer.text.includes(search));
      const shown = all.slice(0, pages * actual.OPEN_ANSWERS_PAGE);
      return {
        data: { pages: [{ texts: shown, total: all.length }] },
        isPending: false,
        isError: false,
        hasNextPage: shown.length < all.length,
        isFetchingNextPage: false,
        isFetchNextPageError: nextFailed,
        fetchNextPage: () =>
          api.nextFails ? setNextFailed(true) : setPages((count) => count + 1),
      };
    },
    useDeleteFormInstanceResponses: () => ({
      mutateAsync: api.remove,
      isPending: false,
    }),
  };
});
vi.mock('../../queries/event-presence', () => ({
  usePresenceEntries: () => ({
    data: presenceEntries.failed ? undefined : presenceEntries.current,
    isError: presenceEntries.failed,
    error: presenceEntries.failed ? new TypeError('Failed to fetch') : null,
    isFetching: false,
    refetch: presenceEntries.refetch,
  }),
}));
vi.mock('../../queries/member-identities', () => ({
  useMemberIdentities: () => ({
    data: new Map([
      ['m-1', { fullName: 'Ana Pop', nickname: null, avatarColor: null }],
      ['m-2', { fullName: 'Radu Ilie', nickname: 'Rad', avatarColor: null }],
    ]),
  }),
}));
vi.mock(
  '../../queries/member-card',
  () => import('../../test/member-card-mock'),
);
vi.mock('../../queries/reference', () => ({
  useRoles: () => ({
    data: new Map([
      ['voluntar', { name: 'Voluntar' }],
      ['recrut', { name: 'Recrut' }],
    ]),
  }),
  useGroups: () => ({
    data: new Map([
      [5, { id: 5, name: 'IT' }],
      [6, { id: 6, name: 'PR' }],
    ]),
  }),
}));

import FormResponsesScreen from './FormResponsesScreen';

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

const DAY = question(1, 'single_choice', 'Ce zi ți se potrivește?', {
  reworded: [
    {
      id: 0,
      field: 'text',
      previousText: 'Ce zi preferi?',
      changedAt: '2026-11-20T10:00:00Z',
    },
  ],
  options: [
    {
      id: 11,
      position: 1,
      label: 'Luni',
      reworded: [
        {
          id: 0,
          field: 'label',
          previousText: 'Lunea',
          changedAt: '2026-11-21T10:00:00Z',
        },
      ],
    },
    { id: 12, position: 2, label: 'Marți', reworded: [] },
  ],
});
const TOPICS = question(2, 'multiple_choice', 'Ce te interesează?', {
  options: [
    { id: 21, position: 1, label: 'Design', reworded: [] },
    { id: 22, position: 2, label: 'Cod', reworded: [] },
  ],
});
const RATING = question(3, 'scale', 'Cât de util a fost?', {
  scaleMinLabel: 'deloc',
  scaleMaxLabel: 'foarte',
});
const IDEAS = question(4, 'long_text', 'Ce ai schimba?');

function view(
  id: number,
  extra: Partial<FormInstanceView> = {},
  instance: Partial<FormInstanceView['instance']> = {},
): FormInstanceView {
  return {
    instance: {
      id,
      formId: 7,
      label: `Anunțul ${id}`,
      groupId: 5,
      closedAt: null,
      answersStoppedAt: null,
      createdAt: '2026-12-01T10:00:00Z',
      ...instance,
    },
    form: {
      id: 7,
      title: 'Feedback după eveniment',
      description: null,
      instanceMode: 'separate',
      archivedAt: null,
    },
    questions: [DAY, TOPICS, RATING, IDEAS],
    items: [],
    canAnswer: false,
    canReadResponses: true,
    canManageAnswers: true,
    responseCount: 20,
    ownResponse: null,
    ...extra,
  };
}

function loc(
  instanceId: number,
  extra: Partial<FormInstanceSummary> = {},
): FormInstanceSummary {
  return {
    instanceId,
    formId: 7,
    formTitle: 'Feedback după eveniment',
    instanceMode: 'separate',
    label: `Anunțul ${instanceId}`,
    groupId: 5,
    closedAt: null,
    answersStoppedAt: null,
    createdAt: '2026-12-01T10:00:00Z',
    datedAt: '2026-12-01T10:00:00Z',
    formArchivedAt: null,
    responseCount: 20,
    item: { kind: 'announcement', id: instanceId },
    ...extra,
  };
}

const RESULTS: FormInstanceResults = {
  responseCount: 20,
  questions: [
    {
      questionId: 1,
      type: 'single_choice',
      answered: 20,
      options: [
        { optionId: 11, count: 15 },
        { optionId: 12, count: 5 },
      ],
      scale: null,
    },
    {
      questionId: 2,
      type: 'multiple_choice',
      answered: 10,
      options: [
        { optionId: 21, count: 7 },
        { optionId: 22, count: 6 },
      ],
      scale: null,
    },
    {
      questionId: 3,
      type: 'scale',
      answered: 4,
      options: null,
      scale: { counts: [0, 1, 0, 2, 1], average: 3.75 },
    },
    {
      questionId: 4,
      type: 'long_text',
      answered: 45,
      options: null,
      scale: null,
    },
  ],
  items: null,
  groups: null,
};

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/administrare/formulare/raspunsuri"
          element={
            <>
              <FormResponsesScreen />
              <Where />
            </>
          }
        />
        <Route
          path="/administrare/formulare/raspunsuri/:instanceId"
          element={
            <>
              <FormResponsesScreen />
              <Where />
            </>
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const resultCard = (text: string) =>
  screen
    .getByRole('heading', { level: 3, name: text })
    .closest<HTMLElement>('[data-slot="question-result"]') as HTMLElement;

beforeEach(() => {
  api.readsEverything = false;
  api.formGroup = { groupId: 1, groupName: 'Organizația', organization: true };
  api.nextFails = false;
  api.locs = [loc(41), loc(40, { closedAt: '2026-12-02T08:00:00Z' })];
  api.views = new Map([
    [41, view(41)],
    [40, view(40, {}, { closedAt: '2026-12-02T08:00:00Z' })],
  ]);
  api.results = new Map([
    [41, RESULTS],
    [40, RESULTS],
  ]);
  api.resultsAsked.mockReset();
  api.responses = new Map();
  api.answers = new Map();
  api.open = Array.from({ length: 45 }, (_, index) => `Răspuns ${index + 1}`);
  api.openAsked.mockReset();
  api.remove.mockReset();
});

describe('Răspunsuri by question (R67 §D page 3, #1235)', () => {
  it('opens past a newer loc with nothing to read yet, an Event still to come (2026-12-04)', () => {
    api.locs = [
      loc(42, {
        item: { kind: 'event', id: 9 },
        label: 'Ședința de mâine',
        datedAt: '2026-12-09T16:00:00Z',
        formArchivedAt: null,
        responseCount: 0,
      }),
      loc(41),
    ];
    show('/administrare/formulare/raspunsuri');
    expect(
      screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
    ).toHaveTextContent('Anunțul 41');
  });

  it('opens on the newest loc the viewer reads, its own count only', () => {
    show('/administrare/formulare/raspunsuri');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Feedback după eveniment',
      }),
    ).toBeVisible();
    expect(
      within(
        document.querySelector('[data-slot=page-header]') as HTMLElement,
      ).getByText('20 de răspunsuri'),
    ).toBeVisible();
    expect(
      screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
    ).toHaveTextContent('Anunțul 41');
    expect(api.resultsAsked).toHaveBeenCalledWith(41, true);
    // Never a figure across locuri (decision 4).
    expect(document.body).not.toHaveTextContent('în total');
  });

  it('counts each option with its share, a scale per number with its average', () => {
    show('/administrare/formulare/raspunsuri/41');
    const day = resultCard('Ce zi ți se potrivește?');
    expect(day).toHaveTextContent('20 de răspunsuri · O singură variantă');
    const options = day.querySelectorAll('[data-slot="option-result"]');
    expect(options[0]).toHaveTextContent(/^Luni15 · 75%/);
    expect(options[1]).toHaveTextContent(/^Marți5 · 25%/);

    const topics = resultCard('Ce te interesează?');
    expect(topics).toHaveTextContent('Design7 · 70%');
    expect(topics).toHaveTextContent('Cod6 · 60%');
    expect(topics).toHaveTextContent(
      'Se puteau alege mai multe: procentele nu adună 100%.',
    );

    const rating = resultCard('Cât de util a fost?');
    expect(
      rating.querySelector('[data-slot="scale-average"]'),
    ).toHaveTextContent('3,75');
    const numbers = within(rating).getByRole('list', {
      name: 'Câți au ales fiecare număr',
    });
    expect(
      within(numbers)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('.sr-only')?.textContent),
    ).toEqual([
      '1: 0 răspunsuri',
      '2: 1 răspuns',
      '3: 0 răspunsuri',
      '4: 2 răspunsuri',
      '5: 1 răspuns',
    ]);
    expect(rating).toHaveTextContent('1 = deloc');
    expect(rating).toHaveTextContent('5 = foarte');
  });

  it('marks a question and an option reworded after the first answers, opening the earlier wording and its date', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41');
    const day = resultCard('Ce zi ți se potrivește?');
    const marks = day.querySelectorAll('[data-slot="wording-history"]');
    expect(marks).toHaveLength(2);
    const [questionMark, optionMark] = [...marks] as HTMLDetailsElement[];
    expect(questionMark).toHaveTextContent(
      'Reformulată după primele răspunsuri',
    );
    expect(questionMark?.open).toBe(false);
    await user.click(
      within(questionMark as HTMLElement).getByText(
        'Reformulată după primele răspunsuri',
      ),
    );
    expect(questionMark?.open).toBe(true);
    expect(questionMark).toHaveTextContent(
      'Întrebarea: „Ce zi preferi?”, până la vin., 20 nov.',
    );
    expect(optionMark).toHaveTextContent('Variantă reformulată');
    expect(optionMark).toHaveTextContent(
      'Varianta: „Lunea”, până la sâm., 21 nov.',
    );
    // An option never reworded carries no mark.
    expect(
      resultCard('Ce te interesează?').querySelector(
        '[data-slot="wording-history"]',
      ),
    ).toBeNull();
  });

  it('lists 20 open answers of 45 with a search, which finds one not shown', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41');
    const ideas = resultCard('Ce ai schimba?');
    const list = () => within(ideas).getByRole('list', { name: 'Răspunsuri' });
    expect(within(list()).getAllByRole('listitem')).toHaveLength(20);
    expect(ideas).toHaveTextContent('20 din 45');
    expect(within(list()).queryByText('Răspuns 33')).toBeNull();

    await user.type(
      within(ideas).getByRole('searchbox', { name: 'Caută în răspunsuri' }),
      'Răspuns 33',
    );
    await waitFor(() =>
      expect(api.openAsked).toHaveBeenLastCalledWith(41, 4, 'Răspuns 33'),
    );
    expect(within(ideas).getByRole('status')).toHaveTextContent(
      '1 răspuns găsit',
    );
    expect(
      Array.from(list().querySelectorAll('[data-slot="open-answer-text"]')).map(
        (text) => text.textContent,
      ),
    ).toEqual(['Răspuns 33']);
  });

  it('brings the next 20, then the last 5', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41');
    const ideas = resultCard('Ce ai schimba?');
    await user.click(
      within(ideas).getByRole('button', { name: 'Arată încă 20' }),
    );
    expect(ideas).toHaveTextContent('40 din 45');
    await user.click(
      within(ideas).getByRole('button', { name: 'Arată încă 5' }),
    );
    expect(within(ideas).getAllByRole('listitem')).toHaveLength(45);
    expect(
      within(ideas).queryByRole('button', { name: /Arată încă/ }),
    ).toBeNull();
  });

  it('keeps the answers read and says so when the next 20 cannot be read', async () => {
    const user = userEvent.setup();
    api.nextFails = true;
    show('/administrare/formulare/raspunsuri/41');
    const ideas = resultCard('Ce ai schimba?');
    await user.click(
      within(ideas).getByRole('button', { name: 'Arată încă 20' }),
    );
    expect(within(ideas).getByRole('alert')).toHaveTextContent(
      'Nu am putut încărca restul răspunsurilor. Reîncearcă.',
    );
    expect(within(ideas).getAllByRole('listitem')).toHaveLength(20);
    expect(
      within(ideas).getByRole('button', { name: 'Arată încă 20' }),
    ).toBeEnabled();
  });

  it('draws no search over 20 answers or fewer', () => {
    api.open = ['Mai multe pauze', 'Nimic'];
    api.results = new Map([
      [
        41,
        {
          ...RESULTS,
          questions: RESULTS.questions.map((result) =>
            result.questionId === 4 ? { ...result, answered: 2 } : result,
          ),
        },
      ],
    ]);
    show('/administrare/formulare/raspunsuri/41');
    const ideas = resultCard('Ce ai schimba?');
    expect(within(ideas).queryByRole('searchbox')).toBeNull();
    expect(within(ideas).getAllByRole('listitem')).toHaveLength(2);
  });

  it('steps through one question at a time', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41');
    await user.click(screen.getByRole('button', { name: 'Întrebare' }));
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(1);
    expect(screen.getByText('1 din 4')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Întrebarea următoare' }),
    );
    expect(
      screen.getByRole('heading', { level: 3, name: 'Ce te interesează?' }),
    ).toBeVisible();
    expect(screen.getByText('2 din 4')).toBeVisible();
    expect(screen.getByTestId('where')).toHaveTextContent('vedere=intrebare');
  });
});

describe('Răspunsuri: who answered what', () => {
  it('names the author of each open answer, in Rezumat and by question', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41');
    const list = () =>
      within(resultCard('Ce ai schimba?')).getByRole('list', {
        name: 'Răspunsuri',
      });
    const items = within(list()).getAllByRole('listitem');
    expect(
      within(items[0] as HTMLElement).getByRole('button', {
        name: 'Profilul membrului Ana Pop',
      }),
    ).toBeVisible();
    expect(
      within(items[1] as HTMLElement).getByRole('button', {
        name: 'Profilul membrului Rad',
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Întrebare' }));
    await user.click(screen.getByRole('combobox', { name: 'Întrebarea' }));
    await user.click(
      await screen.findByRole('option', { name: /Ce ai schimba/ }),
    );
    expect(
      within(list()).getAllByRole('button', {
        name: 'Profilul membrului Ana Pop',
      }).length,
    ).toBeGreaterThan(0);
  });

  it('shows only counts under options and numbers, never who picked them (Alex, 2026-12-04)', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41?vedere=intrebare');
    const card = () =>
      document.querySelector('[data-slot="question-result"]') as HTMLElement;
    // A choice: the count and share of each option, no names.
    expect(within(card()).getByText('15 · 75%')).toBeVisible();
    expect(
      within(card()).queryByRole('button', { name: /Profilul membrului/ }),
    ).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Întrebarea următoare' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Întrebarea următoare' }),
    );
    // A scale: the counts and the average, no names.
    expect(within(card()).getByText('3,75')).toBeVisible();
    expect(
      within(card()).queryByRole('button', { name: /Profilul membrului/ }),
    ).toBeNull();
  });
});

describe('Răspunsuri: the loc picker (R67, decision 4)', () => {
  // The year joins a date only outside the current one: fixed in 2026.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('offers every loc the viewer reads, closed ones marked, a single set under its Form’s title', async () => {
    const user = userEvent.setup();
    api.locs = [
      loc(41),
      loc(40, { closedAt: '2026-12-02T08:00:00Z', responseCount: 1 }),
      loc(39, { answersStoppedAt: '2026-12-02T08:00:00Z' }),
      loc(38, {
        formId: 9,
        formTitle: 'Chestionar anual',
        instanceMode: 'single',
        label: null,
        groupId: null,
        item: null,
        responseCount: 96,
      }),
    ];
    show('/administrare/formulare/raspunsuri/41');
    expect(
      await optionNames(
        user,
        screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
      ),
    ).toEqual([
      'Anunțul 41mar., 1 dec., 12:00 · Feedback după eveniment · Anunț · IT · 20 de răspunsuri',
      'Anunțul 40mar., 1 dec., 12:00 · Feedback după eveniment · Anunț · IT · Închis · 1 răspuns',
      'Anunțul 39mar., 1 dec., 12:00 · Feedback după eveniment · Anunț · IT · Oprit · 20 de răspunsuri',
      'Chestionar anualmar., 1 dec., 12:00 · Un singur set · toate locurile · 96 de răspunsuri',
    ]);
  });

  it('says when and where each loc is: its date, its item’s kind and Group, closed once the item is gone, and the Form only where several Forms are listed', async () => {
    const user = userEvent.setup();
    api.locs = [
      // An Event's loc is dated by the Event (2026-12-04), the server's
      // dated_at; the list keeps the server's order, newest first.
      loc(41, {
        item: { kind: 'event', id: 9 },
        label: 'Training',
        datedAt: '2026-12-09T16:00:00Z',
        formArchivedAt: null,
      }),
      loc(40, {
        closedAt: '2026-12-02T08:00:00Z',
        item: null,
        groupId: 6,
        responseCount: 1,
      }),
      loc(39, { item: { kind: 'resource', id: 3 }, groupId: 6 }),
    ];
    show('/administrare/formulare/raspunsuri/41');
    const combo = screen.getByRole('combobox', { name: 'Răspunsurile de la' });
    // One Form: its title is the page's, not each row's.
    expect(await optionNames(user, combo)).toEqual([
      'Trainingmie., 9 dec., 18:00 · Eveniment · IT · 20 de răspunsuri',
      'Anunțul 40mar., 1 dec., 12:00 · Închis · 1 răspuns',
      'Anunțul 39mar., 1 dec., 12:00 · Resursă · PR · 20 de răspunsuri',
    ]);
  });

  it('moves to the loc chosen, keeping the view', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41?vedere=persoana');
    await user.click(
      screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
    );
    await user.click(
      await screen.findByRole('option', { name: /^Anunțul 40/ }),
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/administrare/formulare/raspunsuri/40?vedere=persoana',
    );
  });

  it('shows a manager nothing of a loc they do not read: no entry, no numbers', () => {
    // A loc of another Group, opened by its address: the server answers
    // without the reader's rights and the list never named it.
    api.views.set(
      77,
      view(
        77,
        { canReadResponses: false, responseCount: null },
        { groupId: 6 },
      ),
    );
    show('/administrare/formulare/raspunsuri/77');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nu poți citi răspunsurile acestui loc.',
    );
    expect(api.resultsAsked).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.body).not.toHaveTextContent('răspunsuri ·');
    expect(document.body).not.toHaveTextContent(/\d+ de răspunsuri/);
  });

  it('says so to someone who reads no loc at all', () => {
    api.locs = [];
    show('/administrare/formulare/raspunsuri');
    expect(
      screen.getByText(/Nu citești răspunsurile niciunui loc\./),
    ).toBeVisible();
  });

  it('says a loc out of reach is unknown', () => {
    api.views.set(78, null);
    show('/administrare/formulare/raspunsuri/78');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nu poți citi răspunsurile acestui loc.',
    );
  });
});

describe('Răspunsuri of one Form, opened from it (2026-12-04)', () => {
  // Alex, 2026-12-04: from a Form only its locuri; from Formulare all.
  const SINGLE_FORM: FormInstanceView['form'] = {
    id: 9,
    title: 'Chestionar anual',
    description: null,
    instanceMode: 'single',
    archivedAt: null,
  };
  beforeEach(() => {
    api.readsEverything = true;
    api.locs = [
      loc(41),
      loc(40, { closedAt: '2026-12-02T08:00:00Z', responseCount: 1 }),
      loc(38, {
        formId: 9,
        formTitle: 'Chestionar anual',
        instanceMode: 'single',
        label: null,
        groupId: null,
        item: null,
        responseCount: 3,
      }),
    ];
    api.views.set(
      38,
      view(
        38,
        { form: SINGLE_FORM, responseCount: 3 },
        { label: null, groupId: null, formId: 9 },
      ),
    );
    api.results.set(38, { ...RESULTS, responseCount: 3 });
  });

  it('lists only that Form’s locuri', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41?formular=7');
    expect(
      (
        await optionNames(
          user,
          screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
        )
      ).map((name) => name.slice(0, 'Anunțul 41'.length)),
    ).toEqual(['Anunțul 41', 'Anunțul 40']);
  });

  it('lists every loc when opened from Formulare', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41');
    expect(
      await optionNames(
        user,
        screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
      ),
    ).toHaveLength(3);
  });

  it('shows a single set alone, with no picker', () => {
    show('/administrare/formulare/raspunsuri/38?formular=9');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Chestionar anual' }),
    ).toBeVisible();
    expect(screen.getByText(/Un singur set de răspunsuri:/)).toBeVisible();
    expect(
      screen.queryByRole('combobox', { name: 'Răspunsurile de la' }),
    ).toBeNull();
  });

  it('opens on that Form’s newest loc when none is named, though another Form’s is newer', () => {
    show('/administrare/formulare/raspunsuri?formular=9');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Chestionar anual' }),
    ).toBeVisible();
  });

  it('keeps to the Form when another of its locuri is chosen', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41?formular=7');
    await user.click(
      screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
    );
    await user.click(
      await screen.findByRole('option', { name: /^Anunțul 40/ }),
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/administrare/formulare/raspunsuri/40?formular=7',
    );
  });

  it('says so when the Form is on no loc the viewer reads', () => {
    show('/administrare/formulare/raspunsuri?formular=12');
    expect(
      screen.getByText(
        'Formularul nu e pus încă pe niciun loc ale cărui răspunsuri le citești.',
      ),
    ).toBeVisible();
  });
});

describe('Răspunsuri of an archived Form (2026-12-04)', () => {
  const ARCHIVED_AT = '2026-12-03T10:00:00Z';
  const archivedLoc = (id: number) =>
    loc(id, {
      formId: 9,
      formTitle: 'Sondaj vechi',
      formArchivedAt: ARCHIVED_AT,
      datedAt: '2026-12-03T09:00:00Z',
    });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
    // BC reads the archive; the newest loc by date is the archived Form's.
    api.readsEverything = true;
    api.locs = [archivedLoc(51), archivedLoc(50), loc(41)];
    const archivedView = (id: number) =>
      view(id, {
        form: {
          id: 9,
          title: 'Sondaj vechi',
          description: null,
          instanceMode: 'separate',
          archivedAt: ARCHIVED_AT,
        },
        canManageAnswers: false,
      });
    api.views.set(51, archivedView(51));
    api.views.set(50, archivedView(50));
    api.results.set(51, RESULTS);
    api.results.set(50, RESULTS);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const header = () =>
    document.querySelector('[data-slot=page-header]') as HTMLElement;

  it('keeps an archived Form’s locuri out of Răspunsuri, which opens on the newest active loc', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri');
    const combo = screen.getByRole('combobox', { name: 'Răspunsurile de la' });
    expect(combo).toHaveTextContent('Anunțul 41');
    expect(await optionNames(user, combo)).toEqual([
      expect.stringMatching(/^Anunțul 41/),
    ]);
    expect(within(header()).queryByText('Arhivat')).toBeNull();
    expect(screen.getByRole('link', { name: 'Formulare' })).toHaveAttribute(
      'href',
      '/administrare/formulare',
    );
  });

  it('opens the archive’s newest loc from ?arhiva=1, marked, with only its locuri and the way back to Arhivate', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri?arhiva=1');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Sondaj vechi' }),
    ).toBeVisible();
    expect(within(header()).getByText('Arhivat')).toBeVisible();
    expect(screen.getByText(/^Formular arhivat pe/)).toHaveTextContent(
      'Formular arhivat pe joi, 3 dec.: nu mai primește răspunsuri, iar răspunsurile lui le citesc doar BC și Moderatorul.',
    );
    const combo = screen.getByRole('combobox', { name: 'Răspunsurile de la' });
    expect(combo).toHaveTextContent('Anunțul 51');
    expect(await optionNames(user, combo)).toEqual([
      expect.stringMatching(/^Anunțul 51/),
      expect.stringMatching(/^Anunțul 50/),
    ]);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('link', { name: 'Arhivate' })).toHaveAttribute(
      'href',
      '/administrare/formulare?arhiva=1',
    );
  });

  it('reads a named archived loc on the archive’s side', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/50');
    expect(within(header()).getByText('Arhivat')).toBeVisible();
    expect(
      await optionNames(
        user,
        screen.getByRole('combobox', { name: 'Răspunsurile de la' }),
      ),
    ).toEqual([
      expect.stringMatching(/^Anunțul 51/),
      expect.stringMatching(/^Anunțul 50/),
    ]);
  });

  it('says so when no archived Form has a loc', () => {
    api.locs = [loc(41)];
    show('/administrare/formulare/raspunsuri?arhiva=1');
    expect(
      screen.getByText('Niciun formular arhivat nu are locuri.'),
    ).toBeVisible();
  });
});

describe('Răspunsuri by person (R67 §D page 3)', () => {
  beforeEach(() => {
    api.responses.set(41, [
      {
        id: 501,
        memberId: 'm-1',
        roleAt: 'recrut',
        groupsAt: null,
        via: null,
        viaLabel: null,
        sentAt: '2026-12-02T10:00:00Z',
      },
      {
        id: 502,
        memberId: 'm-2',
        roleAt: 'voluntar',
        groupsAt: null,
        via: null,
        viaLabel: null,
        sentAt: '2026-12-02T11:00:00Z',
      },
    ]);
    api.answers.set(501, [
      { questionId: 1, text: null, scale: null, optionIds: [12] },
      { questionId: 4, text: 'Mai multe pauze', scale: null, optionIds: [] },
    ]);
    api.answers.set(502, [
      { questionId: 3, text: null, scale: 5, optionIds: [] },
    ]);
  });

  it('names who sent it, as a Member Card, with the Role then, when, and each answer', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41?vedere=persoana');
    expect(screen.getByText('1 din 2')).toBeVisible();
    const header = document.querySelector(
      '[data-slot="response-header"]',
    ) as HTMLElement;
    expect(
      within(header).getByRole('button', { name: /Ana Pop/ }),
    ).toBeVisible();
    expect(header).toHaveTextContent(/Recrut la trimitere · /);
    expect(screen.getByRole('radio', { name: 'Marți' })).toBeChecked();
    expect(screen.getByText('Mai multe pauze')).toBeVisible();
    // A separate loc names no Group and no item.
    expect(header).not.toHaveTextContent('Prin anunț');

    await user.click(screen.getByRole('button', { name: 'Răspunsul următor' }));
    expect(screen.getByText('2 din 2')).toBeVisible();
    expect(
      document.querySelector('[data-slot="response-header"]'),
    ).toHaveTextContent(/Voluntar la trimitere/);
    expect(screen.getByRole('radio', { name: '5' })).toBeChecked();
  });

  it('opens the Member Card from the name', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/41?vedere=persoana');
    await user.click(screen.getByRole('button', { name: /Ana Pop/ }));
    expect(await screen.findByRole('dialog')).toBeVisible();
  });

  // R67 (#1241, decision 21): the Response stays, marked.
  it('marks the Response of a Member taken off the Event’s list of those present', async () => {
    const user = userEvent.setup();
    api.views.set(
      41,
      view(41, {
        items: [
          {
            kind: 'event',
            id: 90,
            title: 'Atelier de vară',
            groupId: 5,
            approvalStatus: 'approved',
          },
        ],
      }),
    );
    presenceEntries.current = [
      { memberId: 'm-1', removedAt: null },
      { memberId: 'm-2', removedAt: '2026-12-02T18:00:00Z' },
    ];
    try {
      show('/administrare/formulare/raspunsuri/41?vedere=persoana');
      const header = () =>
        document.querySelector('[data-slot="response-header"]') as HTMLElement;
      expect(header()).not.toHaveTextContent('scos din prezență');
      await user.click(
        screen.getByRole('button', { name: 'Răspunsul următor' }),
      );
      expect(header()).toHaveTextContent('scos din prezență');
    } finally {
      presenceEntries.current = undefined;
    }
  });

  // #1241: a failed read of the list is said, never taken for an empty one.
  it('keeps the Responses readable and offers to read the list again', async () => {
    const user = userEvent.setup();
    api.views.set(
      41,
      view(41, {
        items: [
          {
            kind: 'event',
            id: 90,
            title: 'Atelier de vară',
            groupId: 5,
            approvalStatus: 'approved',
          },
        ],
      }),
    );
    presenceEntries.failed = true;
    try {
      show('/administrare/formulare/raspunsuri/41?vedere=persoana');
      expect(
        await screen.findByText(
          'Nu am putut verifica cine a fost scos din prezență.',
        ),
      ).toBeVisible();
      expect(
        document.querySelector('[data-slot="response-header"]'),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: 'Încearcă din nou' }),
      );
      expect(presenceEntries.refetch).toHaveBeenCalled();
    } finally {
      presenceEntries.failed = false;
    }
  });
});

describe('Răspunsuri of a single set (R67, decisions 5 and 7)', () => {
  beforeEach(() => {
    api.readsEverything = true;
    api.locs = [
      loc(38, {
        formId: 9,
        formTitle: 'Chestionar anual',
        instanceMode: 'single',
        label: null,
        groupId: null,
        item: null,
        responseCount: 3,
      }),
    ];
    api.views.set(
      38,
      view(
        38,
        {
          form: {
            id: 9,
            title: 'Chestionar anual',
            description: null,
            instanceMode: 'single',
            archivedAt: null,
          },
          responseCount: 3,
        },
        { label: null, groupId: null, formId: 9 },
      ),
    );
    api.results.set(38, {
      ...RESULTS,
      responseCount: 3,
      items: [
        {
          via: { kind: 'announcement', id: 4 },
          label: 'Training IT',
          count: 2,
        },
        { via: null, label: 'Anunț șters', count: 1 },
      ],
      groups: [
        { groupId: 5, name: 'IT', count: 2 },
        { groupId: 6, name: 'PR', count: 2 },
      ],
    });
    api.responses.set(38, [
      {
        id: 601,
        memberId: 'm-1',
        roleAt: 'voluntar',
        groupsAt: [5, 6],
        via: { kind: 'announcement', id: 4 },
        viaLabel: 'Training IT',
        sentAt: '2026-12-02T10:00:00Z',
      },
    ]);
  });

  it('names who reads the set by its Form’s Group: BC for an Organization Form, the Group’s leadership for any other (R69)', () => {
    const org = show('/administrare/formulare/raspunsuri/38');
    expect(document.body).toHaveTextContent(
      'Un singur set de răspunsuri: vin din toate locurile unde e pus formularul. Le citesc doar BC și Moderatorul.',
    );
    org.unmount();
    api.formGroup = { groupId: 5, groupName: 'IT', organization: false };
    show('/administrare/formulare/raspunsuri/38');
    expect(document.body).toHaveTextContent(
      'Le citesc doar conducerea grupului, BC și Moderatorul.',
    );
    expect(document.body).not.toHaveTextContent('doar BC și Moderatorul');
  });

  it('says it is one set, and counts where they answered and their Groups as a question’s options, with what each counts (2026-12-04)', () => {
    show('/administrare/formulare/raspunsuri/38');
    expect(document.body).toHaveTextContent(
      'Un singur set de răspunsuri: vin din toate locurile unde e pus formularul.',
    );
    const places = document.querySelector(
      '[data-slot="single-set-places"]',
    ) as HTMLElement;
    expect(
      within(places).getByRole('heading', {
        level: 3,
        name: 'Unde au răspuns',
      }),
    ).toBeVisible();
    expect(places).toHaveTextContent(
      '3 răspunsuri · anunțul sau resursa din care au deschis formularul',
    );
    expect(
      within(places)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Anunț „Training IT”2 · 67%', 'Anunț șters1 · 33%']);
    const groups = document.querySelector(
      '[data-slot="single-set-groups"]',
    ) as HTMLElement;
    expect(
      within(groups).getByRole('heading', {
        level: 3,
        name: 'Cine a răspuns, pe grupuri',
      }),
    ).toBeVisible();
    expect(groups).toHaveTextContent(
      '3 răspunsuri · grupurile în care era fiecare când a răspuns',
    );
    expect(
      within(groups)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['IT2 · 67%', 'PR2 · 67%']);
    expect(groups).toHaveTextContent(
      'Cine e în mai multe grupuri e numărat la fiecare: procentele nu adună 100%.',
    );
  });

  it('counts only in Rezumat, not by question or by person (2026-12-04)', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/38');
    expect(
      document.querySelector('[data-slot="single-set-places"]'),
    ).not.toBeNull();
    for (const mode of ['Întrebare', 'Persoană']) {
      await user.click(screen.getByRole('button', { name: mode }));
      expect(document.querySelector('[data-slot^="single-set-"]')).toBeNull();
    }
  });

  it('adds by person the Groups then and the item the Response came through', async () => {
    const user = userEvent.setup();
    show('/administrare/formulare/raspunsuri/38');
    await user.click(screen.getByRole('button', { name: 'Persoană' }));
    const header = document.querySelector(
      '[data-slot="response-header"]',
    ) as HTMLElement;
    expect(
      within(header).getByRole('list', { name: 'Grupurile în care era atunci' })
        .textContent,
    ).toBe('ITPR');
    expect(
      within(header).getByRole('link', { name: '„Training IT”' }),
    ).toHaveAttribute('href', '/anunturi?anunt=4');
    expect(header).toHaveTextContent('Prin anunț „Training IT”');
  });

  it('shows no per-item counts on a separate loc', () => {
    api.readsEverything = false;
    show('/administrare/formulare/raspunsuri/41');
    expect(document.querySelector('[data-slot^="single-set-"]')).toBeNull();
  });
});

describe('Răspunsuri of a closed loc (R67, decision 11)', () => {
  it('lets BC delete its Responses for good after a confirmation', async () => {
    const user = userEvent.setup();
    api.readsEverything = true;
    api.remove.mockResolvedValue(undefined);
    show('/administrare/formulare/raspunsuri/40');
    const closed = document.querySelector(
      '[data-slot="loc-closed"]',
    ) as HTMLElement;
    expect(closed).toHaveTextContent('Nimeni nu mai răspunde aici.');
    expect(closed).toHaveTextContent(
      'Cele 20 de răspunsuri au rămas: le citesc doar BC și Moderatorul.',
    );
    await user.click(
      within(closed).getByRole('button', { name: 'Șterge definitiv' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Ștergi definitiv răspunsurile acestui loc?',
    });
    expect(dialog).toHaveTextContent(
      'Se șterg cele 20 de răspunsuri de la „Anunțul 40”, cu locul. Formularul rămâne.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Păstrează' }));
    expect(api.remove).not.toHaveBeenCalled();

    await user.click(
      within(closed).getByRole('button', { name: 'Șterge definitiv' }),
    );
    await user.click(
      within(
        await screen.findByRole('dialog', {
          name: 'Ștergi definitiv răspunsurile acestui loc?',
        }),
      ).getByRole('button', { name: 'Șterge definitiv' }),
    );
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(40));
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(
        /^\/administrare\/formulare\/raspunsuri$/,
      ),
    );
  });

  it('offers a manager no delete, and none on an open loc', () => {
    show('/administrare/formulare/raspunsuri/40');
    expect(
      screen.queryByRole('button', { name: 'Șterge definitiv' }),
    ).toBeNull();
  });

  it('offers BC no delete on an open loc', () => {
    api.readsEverything = true;
    show('/administrare/formulare/raspunsuri/41');
    expect(document.querySelector('[data-slot="loc-closed"]')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Șterge definitiv' }),
    ).toBeNull();
  });
});
