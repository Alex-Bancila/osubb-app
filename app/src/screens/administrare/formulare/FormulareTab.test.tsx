import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandError } from '../../../lib/command-reasons';
import type {
  FormInstanceFilters,
  FormInstanceSummary,
} from '../../../queries/form-answers';
import type {
  FormAction,
  FormState,
  FormSummary,
} from '../../../queries/forms';
import type { Group } from '../../../queries/reference';

const api = vi.hoisted(() => ({
  canWrite: false,
  forms: vi.fn(),
  states: vi.fn(),
  act: vi.fn(),
  mayPlace: false,
  // R67 (#1235): the locuri the viewer reads, as `form_instance_list`
  // answers them -- the server leaves out every loc the viewer may not read.
  locs: [] as FormInstanceSummary[],
  instances: vi.fn(),
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data:
      name === 'manageRoles'
        ? api.canWrite
        : name === 'managesAnyGroup'
          ? api.mayPlace
          : false,
  }),
}));
vi.mock('../../../queries/forms', () => ({
  useForms: api.forms,
  useFormStates: api.states,
  // The list's actions and the delete dialog's share one command.
  useFormAction: () => ({
    isPending: false,
    mutate: (
      variables: { action: FormAction; formId: number },
      handlers?: {
        onSuccess?: (id: number) => void;
        onError?: (error: unknown) => void;
      },
    ) => {
      Promise.resolve()
        .then(() => api.act(variables) as unknown)
        .then(
          (id) => handlers?.onSuccess?.(id as number),
          (error: unknown) => handlers?.onError?.(error),
        );
    },
    mutateAsync: async (variables: { action: FormAction; formId: number }) =>
      api.act(variables) as unknown,
  }),
}));
vi.mock('../../../queries/form-answers', () => ({
  useFormInstances: (filters: FormInstanceFilters = {}, enabled = true) => {
    api.instances(filters, enabled);
    const data = api.locs.filter(
      (each) =>
        filters.groupId === undefined || each.groupId === filters.groupId,
    );
    return { data, isPending: false, isError: false };
  },
}));
const groupsById = vi.hoisted(() => new Map<number, unknown>());
vi.mock('../../../queries/reference', () => ({
  useGroups: () => ({ data: groupsById, isPending: false, isError: false }),
}));
import FormulareTab from './FormulareTab';

function form(id: number, title: string, extra: Partial<FormSummary> = {}) {
  return {
    id,
    title,
    description: null,
    instanceMode: 'separate',
    minLevel: 0,
    archivedAt: null,
    updatedAt: '2026-12-01T10:00:00Z',
    questionCount: 3,
    ...extra,
  } satisfies FormSummary;
}

const FEEDBACK = form(1, 'Feedback după eveniment');
const INSCRIERE = form(2, 'Înscriere la training', {
  instanceMode: 'single',
  minLevel: 2,
  questionCount: 1,
});
const VECHI = form(3, 'Sondaj vechi', {
  archivedAt: '2026-11-01T10:00:00Z',
});

function Where() {
  const location = useLocation();
  return (
    <p data-testid="where" data-state={JSON.stringify(location.state)}>
      {location.pathname}
      {location.search}
    </p>
  );
}

function show({
  canWrite,
  forms = [FEEDBACK, INSCRIERE, VECHI],
  states = new Map<number, FormState>(),
  statesPending = false,
  mayPlace = false,
  locs = [],
  at = '/administrare/formulare',
}: {
  canWrite: boolean;
  forms?: FormSummary[];
  states?: Map<number, FormState>;
  statesPending?: boolean;
  mayPlace?: boolean;
  locs?: FormInstanceSummary[];
  at?: string;
}) {
  api.canWrite = canWrite;
  api.mayPlace = mayPlace;
  api.locs = locs;
  api.forms.mockReturnValue({
    data: forms,
    isPending: false,
    isError: false,
  });
  api.states.mockReturnValue(
    statesPending
      ? { data: undefined, isPending: true }
      : { data: canWrite ? states : undefined, isPending: false },
  );
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/administrare/formulare" element={<FormulareTab />} />
        <Route path="/administrare/formulare/:id" element={<Where />} />
        <Route
          path="/administrare/formulare/raspunsuri/:instanceId"
          element={<Where />}
        />
        <Route path="/anunturi" element={<Where />} />
        <Route path="/resurse" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const activeList = () => screen.getByRole('list', { name: 'Formulare active' });
const archiveLink = () =>
  screen.getByRole('link', { name: /^Formulare arhivate/ });

/** BC opens the archive from under the last active Form. */
async function openArchive(user: ReturnType<typeof userEvent.setup>) {
  await user.click(archiveLink());
  return screen.findByRole('list', { name: 'Formulare arhivate' });
}
const card = (title: string) => screen.getByRole('article', { name: title });

async function openPost(
  user: ReturnType<typeof userEvent.setup>,
  title: string,
) {
  await user.click(
    within(card(title)).getByRole('button', {
      name: `Postează formularul ${title}`,
    }),
  );
  return screen.findByRole('menu');
}

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  title: string,
) {
  await user.click(
    within(card(title)).getByRole('button', {
      name: `Mai multe pentru ${title}`,
    }),
  );
  return screen.findByRole('menu');
}

function group(id: number, name: string): Group {
  return {
    id,
    name,
    short: name,
    color: null,
    category: 'department',
    path: [1, id],
    parent_id: 1,
    min_level: 0,
    status: 'active',
    is_organization: false,
  };
}
const IT = group(5, 'IT');
const PR = group(6, 'PR');

function loc(
  instanceId: number,
  formId: number,
  extra: Partial<FormInstanceSummary> = {},
): FormInstanceSummary {
  return {
    instanceId,
    formId,
    formTitle: 'Formular',
    instanceMode: 'separate',
    label: `Anunțul ${instanceId}`,
    groupId: IT.id,
    closedAt: null,
    answersStoppedAt: null,
    createdAt: '2026-12-01T10:00:00Z',
    datedAt: '2026-12-01T10:00:00Z',
    formArchivedAt: null,
    responseCount: 3,
    item: { kind: 'announcement', id: instanceId },
    ...extra,
  };
}

beforeEach(() => {
  groupsById.clear();
  groupsById.set(IT.id, IT);
  groupsById.set(PR.id, PR);
  api.instances.mockReset();
  api.forms.mockReset();
  api.states.mockReset();
  api.act.mockReset();
});

describe('Administrare › Formulare (R67, #1234)', () => {
  it('shows BC every Form with its kind, and the ways to write them', async () => {
    const user = userEvent.setup();
    const { container } = show({
      canWrite: true,
      states: new Map([
        [
          1,
          {
            locked: true,
            inUse: true,
            places: [
              { kind: 'event', id: 7, title: 'Atelier de vară', groupId: 5 },
              {
                kind: 'announcement',
                id: 9,
                title: 'Întrebări pentru voluntari',
                groupId: null,
              },
            ],
          },
        ],
        [2, { locked: false, inUse: false, places: [] }],
      ]),
    });
    // BC's state of each Form is read only for BC.
    expect(api.states).toHaveBeenCalledWith(true);

    expect(within(activeList()).getAllByRole('article')).toHaveLength(2);
    // The tab already says Formulare: the active list needs no heading.
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    const feedback = card('Feedback după eveniment');
    expect(feedback).toHaveTextContent('3 întrebări · de la Recrut');
    expect(feedback).toHaveTextContent('Răspunsuri separate pe fiecare loc');
    expect(feedback).toHaveTextContent('Are răspunsuri');
    // Where it is placed, by item, rather than a count or a chip (#1231).
    expect(
      within(within(feedback).getByRole('list', { name: 'Locuri' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Eveniment · Atelier de vară',
      'Anunț · Întrebări pentru voluntari',
    ]);
    expect(feedback).not.toHaveTextContent('Pus pe un anunț sau o resursă');
    const inscriere = card('Înscriere la training');
    expect(inscriere).toHaveTextContent('1 întrebare · de la Voluntar Activ');
    expect(inscriere).toHaveTextContent(
      'Un singur set de răspunsuri · doar BC',
    );
    expect(inscriere).not.toHaveTextContent('Are răspunsuri');
    // Placed nowhere: no list at all.
    expect(
      within(inscriere).queryByRole('list', { name: 'Locuri' }),
    ).toBeNull();

    // The archived Form is in the archive, behind a button with its count
    // under the last active Form (2026-12-04).
    expect(screen.queryByText('Sondaj vechi')).toBeNull();
    expect(
      screen.queryByRole('list', { name: 'Formulare arhivate' }),
    ).toBeNull();
    expect(archiveLink()).toHaveTextContent('Formulare arhivate1');
    expect(archiveLink()).toHaveAttribute(
      'href',
      '/administrare/formulare?arhiva=1',
    );
    expect(
      activeList().compareDocumentPosition(archiveLink()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Editează: the card itself opens the editor.
    expect(
      within(feedback).getByRole('link', {
        name: 'Editează formularul Feedback după eveniment',
      }),
    ).toHaveAttribute('href', '/administrare/formulare/1');

    const menu = await openMenu(user, 'Feedback după eveniment');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Duplică', 'Arhivează', 'Șterge']);
    await user.keyboard('{Escape}');
    expect((await axe.run(container)).violations).toEqual([]);

    // The archive: only the archived Form, marked, with its own menu, and
    // the way back.
    const archived = await openArchive(user);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Arhivate',
    );
    expect(within(archived).getByRole('article')).toHaveTextContent('Arhivat');
    expect(screen.queryByRole('list', { name: 'Formulare active' })).toBeNull();
    expect(screen.queryByText('Feedback după eveniment')).toBeNull();
    // No Creează from the archive.
    expect(
      screen.queryByRole('button', { name: 'Creează formular' }),
    ).toBeNull();
    const archivedMenu = await openMenu(user, 'Sondaj vechi');
    expect(
      within(archivedMenu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Duplică', 'Scoate din arhivă', 'Șterge']);
    await user.keyboard('{Escape}');
    expect((await axe.run(container)).violations).toEqual([]);
    await user.click(screen.getByRole('link', { name: 'Formulare active' }));
    expect(activeList()).toBeVisible();

    // Creează opens a blank Form.
    await user.click(screen.getByRole('button', { name: 'Creează formular' }));
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/administrare/formulare/nou',
    );
  });

  it('shows a Group Manager the Forms they may place, with nothing to write them', () => {
    show({ canWrite: false, forms: [FEEDBACK, INSCRIERE] });
    expect(api.states).toHaveBeenCalledWith(false);
    expect(within(activeList()).getAllByRole('article')).toHaveLength(2);
    const feedback = card('Feedback după eveniment');
    expect(feedback).toHaveTextContent('3 întrebări · de la Recrut');
    expect(feedback).toHaveTextContent('Răspunsuri separate pe fiecare loc');
    // No Creează, no edit, no menu (Duplică, Arhivează, Șterge).
    expect(
      screen.queryByRole('button', { name: 'Creează formular' }),
    ).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Mai multe pentru/ }),
    ).toBeNull();
    expect(
      screen.queryByRole('list', { name: 'Formulare arhivate' }),
    ).toBeNull();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(
      screen.queryByRole('link', { name: /^Formulare arhivate/ }),
    ).toBeNull();
  });

  it('opens the archive only for BC: a Group Manager at ?arhiva=1 sees their list', () => {
    show({
      canWrite: false,
      forms: [FEEDBACK],
      at: '/administrare/formulare?arhiva=1',
    });
    expect(within(activeList()).getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Formulare active' })).toBeNull();
  });

  it('says so when there is no Form yet, in each one’s words', () => {
    const bc = show({ canWrite: true, forms: [] });
    expect(
      screen.getByText(
        'Niciun formular încă. Scrie primul cu „Creează formular”.',
      ),
    ).toBeVisible();
    bc.unmount();
    // Every Form archived: none active, and the archive still under it.
    const onlyArchived = show({ canWrite: true, forms: [VECHI] });
    expect(
      screen.getByText(
        'Niciun formular activ. Scrie unul cu „Creează formular”.',
      ),
    ).toBeVisible();
    expect(archiveLink()).toBeVisible();
    onlyArchived.unmount();
    // An empty archive, reached by its address.
    const emptyArchive = show({
      canWrite: true,
      forms: [FEEDBACK],
      at: '/administrare/formulare?arhiva=1',
    });
    expect(screen.getByText('Niciun formular arhivat.')).toBeVisible();
    emptyArchive.unmount();
    show({ canWrite: false, forms: [] });
    expect(
      screen.getByText('Niciun formular pentru nivelul tău încă.'),
    ).toBeVisible();
  });

  it('archives a Form with its Responses after asking, brings it back, and opens a duplicate on its own page', async () => {
    const user = userEvent.setup();
    api.act.mockResolvedValue(1);
    show({
      canWrite: true,
      states: new Map([
        [
          1,
          {
            locked: true,
            inUse: true,
            places: [
              { kind: 'event', id: 7, title: 'Atelier de vară', groupId: 5 },
              { kind: 'announcement', id: 9, title: 'Întrebări', groupId: 5 },
            ],
          },
        ],
        [2, { locked: false, inUse: false, places: [] }],
      ]),
    });

    // Arhivează asks first, and says what goes into the archive with it.
    await user.click(
      within(await openMenu(user, 'Feedback după eveniment')).getByRole(
        'menuitem',
        { name: 'Arhivează' },
      ),
    );
    let dialog = await screen.findByRole('dialog', {
      name: 'Arhivezi formularul „Feedback după eveniment”?',
    });
    expect(api.act).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(
      'Intră în arhivă cu răspunsurile lui: nu mai poate fi pus nicăieri, nimeni nu-i mai răspunde și răspunsurile le citesc doar BC și Moderatorul.',
    );
    // The items still carrying it, whose readers stop answering there.
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Eveniment · Atelier de vară', 'Anunț · Întrebări']);
    expect(dialog).toHaveTextContent(
      'La un eveniment, codul de prezență merge în continuare, dar formularul nu se mai trimite, deci nici punctele lui nu vin.',
    );
    expect((await axe.run(dialog)).violations).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Arhivează' }));
    expect(api.act).toHaveBeenCalledWith({ action: 'archive', formId: 1 });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Formularul „Feedback după eveniment” a fost arhivat, cu răspunsurile lui.',
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Renunță archives nothing; a Form placed nowhere names no item.
    api.act.mockClear();
    await user.click(
      within(await openMenu(user, 'Înscriere la training')).getByRole(
        'menuitem',
        { name: 'Arhivează' },
      ),
    );
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('list')).toBeNull();
    expect(dialog).not.toHaveTextContent('La un eveniment');
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.act).not.toHaveBeenCalled();

    // A refusal in the app's words, in the dialog.
    api.act.mockRejectedValueOnce(
      new CommandError({ code: 'PT409', message: 'form_archived' }, 'x'),
    );
    await user.click(
      within(await openMenu(user, 'Înscriere la training')).getByRole(
        'menuitem',
        { name: 'Arhivează' },
      ),
    );
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Arhivează' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Formularul este deja arhivat.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    api.act.mockResolvedValueOnce(42);
    await user.click(
      within(await openMenu(user, 'Feedback după eveniment')).getByRole(
        'menuitem',
        { name: 'Duplică' },
      ),
    );
    expect(api.act).toHaveBeenLastCalledWith({
      action: 'duplicate',
      formId: 1,
    });
    const where = await screen.findByTestId('where');
    expect(where).toHaveTextContent('/administrare/formulare/42');
    expect(where.dataset.state).toContain('Copia a fost creată');
  });

  it('brings an archived Form back from the archive, at once', async () => {
    const user = userEvent.setup();
    api.act.mockResolvedValue(3);
    show({ canWrite: true, at: '/administrare/formulare?arhiva=1' });
    await user.click(
      within(await openMenu(user, 'Sondaj vechi')).getByRole('menuitem', {
        name: 'Scoate din arhivă',
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.act).toHaveBeenLastCalledWith({
      action: 'unarchive',
      formId: 3,
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Formularul „Sondaj vechi” a fost scos din arhivă, cu răspunsurile lui.',
    );
  });

  it('deletes for good only a Form nobody answered and nothing carries', async () => {
    const user = userEvent.setup();
    show({
      canWrite: true,
      states: new Map([
        [1, { locked: true, inUse: false, places: [] }],
        [
          2,
          {
            locked: false,
            inUse: true,
            places: [{ kind: 'resource', id: 4, title: 'Ghid', groupId: 5 }],
          },
        ],
        [3, { locked: false, inUse: false, places: [] }],
      ]),
    });

    // Answered: no delete, Arhivează instead.
    await user.click(
      within(await openMenu(user, 'Feedback după eveniment')).getByRole(
        'menuitem',
        { name: 'Șterge' },
      ),
    );
    let dialog = await screen.findByRole('dialog', {
      name: 'Ștergi definitiv formularul „Feedback după eveniment”?',
    });
    expect(dialog).toHaveTextContent(
      'Formularul are răspunsuri și nu poate fi șters definitiv.',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Șterge definitiv' }),
    ).toBeNull();
    // Arhivează instead asks as the menu's does.
    await user.click(within(dialog).getByRole('button', { name: 'Arhivează' }));
    dialog = await screen.findByRole('dialog', {
      name: 'Arhivezi formularul „Feedback după eveniment”?',
    });
    expect(api.act).not.toHaveBeenCalled();
    api.act.mockResolvedValueOnce(1);
    await user.click(within(dialog).getByRole('button', { name: 'Arhivează' }));
    expect(api.act).toHaveBeenCalledWith({ action: 'archive', formId: 1 });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Placed on an item: taken off first.
    await user.click(
      within(await openMenu(user, 'Înscriere la training')).getByRole(
        'menuitem',
        { name: 'Șterge' },
      ),
    );
    dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Formularul este încă pus pe un anunț, un eveniment sau o resursă.',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Șterge definitiv' }),
    ).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Păstrează' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Neither: deleted for good, archived or not (from the archive).
    await openArchive(user);
    await user.click(
      within(await openMenu(user, 'Sondaj vechi')).getByRole('menuitem', {
        name: 'Șterge',
      }),
    );
    dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Nu poate fi recuperat.');
    // An archived Form has nothing to archive instead.
    expect(
      within(dialog).queryByRole('button', { name: 'Arhivează' }),
    ).toBeNull();
    api.act.mockResolvedValueOnce(3);
    await user.click(
      within(dialog).getByRole('button', { name: 'Șterge definitiv' }),
    );
    expect(api.act).toHaveBeenLastCalledWith({ action: 'delete', formId: 3 });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Formularul „Sondaj vechi” a fost șters definitiv.',
    );
  });

  it('shows the server’s refusal of a delete in the dialog', async () => {
    const user = userEvent.setup();
    show({ canWrite: true, states: new Map() });
    api.act.mockRejectedValueOnce(
      new CommandError({ code: 'PT409', message: 'form_has_responses' }, 'x'),
    );
    await user.click(
      within(await openMenu(user, 'Feedback după eveniment')).getByRole(
        'menuitem',
        { name: 'Șterge' },
      ),
    );
    const dialog = await screen.findByRole('dialog');
    // Its state is not known: the dialog does not say nothing holds it.
    expect(dialog).toHaveTextContent(
      'Se șterg formularul și întrebările lui, dacă nimeni nu i-a răspuns și nu este pus nicăieri.',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Șterge definitiv' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Formularul are răspunsuri și nu poate fi șters definitiv.',
    );
  });

  it('waits for the Forms’ states before offering Șterge', async () => {
    const user = userEvent.setup();
    show({ canWrite: true, statesPending: true });
    const menu = await openMenu(user, 'Feedback după eveniment');
    expect(
      within(menu).getByRole('menuitem', { name: 'Șterge' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      within(menu).getByRole('menuitem', { name: 'Duplică' }),
    ).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Administrare › Formulare: placing and answers (R67, #1235)', () => {
  it('offers everyone who may place a Form Postează în Anunțuri, opening the create form with it chosen', async () => {
    const user = userEvent.setup();
    show({ canWrite: false, mayPlace: true, forms: [FEEDBACK, INSCRIERE] });
    expect(
      within(card('Înscriere la training')).getByRole('button', {
        name: /^Postează/,
      }),
    ).toBeVisible();
    const menu = await openPost(user, 'Feedback după eveniment');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['În Anunțuri', 'În Resurse']);
    await user.click(
      within(menu).getByRole('menuitem', { name: 'În Anunțuri' }),
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/anunturi?formular=1',
    );
  });

  it('offers everyone who may place a Form Postează în Resurse too, opening Resursă nouă with it chosen (#1238)', async () => {
    const user = userEvent.setup();
    show({ canWrite: false, mayPlace: true, forms: [FEEDBACK, INSCRIERE] });
    expect(
      within(card('Înscriere la training')).getByRole('button', {
        name: /^Postează/,
      }),
    ).toBeVisible();
    await user.click(
      within(await openPost(user, 'Feedback după eveniment')).getByRole(
        'menuitem',
        { name: 'În Resurse' },
      ),
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/resurse?formular=1',
    );
  });

  it('offers no Postează to a viewer who may place nothing', () => {
    show({ canWrite: false, mayPlace: false, forms: [FEEDBACK] });
    expect(screen.queryByRole('button', { name: /^Postează/ })).toBeNull();
  });

  it('offers BC no Postează on an archived Form', () => {
    const active = show({ canWrite: true, mayPlace: true });
    expect(
      within(card('Feedback după eveniment')).getByRole('button', {
        name: /^Postează/,
      }),
    ).toBeVisible();
    active.unmount();
    show({
      canWrite: true,
      mayPlace: true,
      at: '/administrare/formulare?arhiva=1',
    });
    expect(
      within(card('Sondaj vechi')).queryByRole('button', { name: /^Postează/ }),
    ).toBeNull();
  });

  it('reads the active Forms’ locuri beside Filtrează and the archived ones from the archive (2026-12-04)', async () => {
    const user = userEvent.setup();
    const archivedLoc = loc(50, VECHI.id, {
      formArchivedAt: '2026-12-04T10:00:00Z',
    });
    const onlyArchived = show({ canWrite: true, locs: [archivedLoc] });
    // The archived Form's loc is not counted among the active ones.
    expect(screen.queryByRole('link', { name: 'Răspunsuri' })).toBeNull();
    onlyArchived.unmount();

    show({ canWrite: true, locs: [loc(41, FEEDBACK.id), archivedLoc] });
    expect(screen.getByRole('link', { name: 'Răspunsuri' })).toHaveAttribute(
      'href',
      '/administrare/formulare/raspunsuri',
    );
    await openArchive(user);
    const answers = screen.getByRole('link', { name: 'Răspunsuri' });
    expect(answers).toHaveAttribute(
      'href',
      '/administrare/formulare/raspunsuri?arhiva=1',
    );
    await user.click(answers);
    const where = screen.getByTestId('where');
    expect(JSON.parse(where.dataset.state ?? 'null')).toMatchObject({
      from: { to: '/administrare/formulare?arhiva=1', label: 'Arhivate' },
    });
  });

  it('opens Răspunsuri from the card for a viewer who reads one of its locuri, and from beside Filtrează for all of them', async () => {
    const user = userEvent.setup();
    const { container } = show({
      canWrite: false,
      mayPlace: true,
      forms: [FEEDBACK, INSCRIERE],
      locs: [
        loc(41, FEEDBACK.id),
        loc(40, FEEDBACK.id, {
          item: { kind: 'event', id: 8 },
          label: 'Atelier',
        }),
      ],
    });
    // Beside Filtrează, an outline button of its size (#1231).
    const all = screen.getByRole('link', { name: 'Răspunsuri' });
    expect(all).toHaveAttribute('href', '/administrare/formulare/raspunsuri');
    expect(all.closest('[data-slot="filter-toolbar"]')).not.toBeNull();
    expect(all.className).not.toMatch(/\bbg-primary\b/);
    // The list has no heading of its own, so no Răspunsuri in one.
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();

    // Where the Form is placed, from the locuri the viewer reads.
    const feedback = card('Feedback după eveniment');
    expect(
      within(within(feedback).getByRole('list', { name: 'Locuri' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Anunț · Anunțul 41', 'Eveniment · Atelier']);
    expect(feedback).not.toHaveTextContent('2 locuri');
    // No loc of this Form is the viewer's to read: nothing to open or list.
    const inscriere = card('Înscriere la training');
    expect(within(inscriere).queryByRole('link')).toBeNull();
    expect(
      within(inscriere).queryByRole('list', { name: 'Locuri' }),
    ).toBeNull();

    // A placer without write access has no ⋯: the card is the way in.
    expect(
      screen.queryByRole('button', { name: /^Mai multe pentru/ }),
    ).toBeNull();
    expect((await axe.run(container)).violations).toEqual([]);
    await user.click(
      within(feedback).getByRole('link', {
        name: 'Răspunsuri la formularul Feedback după eveniment',
      }),
    );
    const where = screen.getByTestId('where');
    // Kept to this Form's locuri (2026-12-04).
    expect(where.textContent).toBe(
      '/administrare/formulare/raspunsuri/41?formular=1',
    );
    expect(JSON.parse(where.dataset.state ?? 'null')).toMatchObject({
      from: { to: '/administrare/formulare', label: 'Formulare' },
    });
  });

  it('shows a manager no Răspunsuri at all when every loc of a Form belongs to another Group', () => {
    // The server's list leaves out the other Group's locuri: there is no
    // entry to open and no place to show.
    show({ canWrite: false, mayPlace: true, forms: [FEEDBACK], locs: [] });
    expect(
      screen.queryByRole('button', { name: /^Mai multe pentru/ }),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: /Răspunsuri/ })).toBeNull();
    expect(
      within(card('Feedback după eveniment')).queryByRole('list', {
        name: 'Locuri',
      }),
    ).toBeNull();
  });

  it('keeps BC’s card on the editor, with Răspunsuri behind ⋯ and beside Filtrează', async () => {
    const user = userEvent.setup();
    show({
      canWrite: true,
      forms: [FEEDBACK],
      locs: [loc(41, FEEDBACK.id)],
    });
    expect(screen.getByRole('link', { name: 'Răspunsuri' })).toHaveAttribute(
      'href',
      '/administrare/formulare/raspunsuri',
    );
    expect(
      within(card('Feedback după eveniment')).getByRole('link', {
        name: 'Editează formularul Feedback după eveniment',
      }),
    ).toBeVisible();
    const menu = await openMenu(user, 'Feedback după eveniment');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Răspunsuri', 'Duplică', 'Arhivează', 'Șterge']);
    // ⋯ Răspunsuri keeps to this Form's locuri; the page's own lists every
    // loc (2026-12-04).
    await user.click(
      within(menu).getByRole('menuitem', { name: 'Răspunsuri' }),
    );
    expect(screen.getByTestId('where').textContent).toBe(
      '/administrare/formulare/raspunsuri/41?formular=1',
    );
  });

  it('lists three places, counts the rest, and marks a closed loc that kept answers (#1231)', () => {
    show({
      canWrite: true,
      forms: [FEEDBACK],
      states: new Map([
        [
          FEEDBACK.id,
          {
            locked: true,
            inUse: true,
            places: [
              { kind: 'announcement', id: 1, title: 'Unu', groupId: 5 },
              { kind: 'resource', id: 2, title: 'Doi', groupId: 6 },
              { kind: 'event', id: 3, title: 'Trei', groupId: 5 },
            ],
          },
        ],
      ]),
      locs: [
        loc(50, FEEDBACK.id, {
          closedAt: '2026-11-20T10:00:00Z',
          item: null,
          label: 'Anunț vechi',
        }),
        // Closed and never answered: no place at all.
        loc(49, FEEDBACK.id, {
          closedAt: '2026-11-19T10:00:00Z',
          item: null,
          label: 'Gol',
          responseCount: 0,
        }),
      ],
    });
    const places = within(card('Feedback după eveniment')).getByRole('list', {
      name: 'Locuri',
    });
    expect(
      within(places)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Anunț · Unu',
      'Resursă · Doi',
      'Eveniment · Trei',
      '+1și încă 1 loc',
    ]);
    expect(places).not.toHaveTextContent('Gol');
  });

  it('lists only the places in the chosen Group (#1231)', () => {
    show({
      canWrite: true,
      forms: [FEEDBACK],
      states: new Map([
        [
          FEEDBACK.id,
          {
            locked: false,
            inUse: true,
            places: [
              { kind: 'announcement', id: 1, title: 'În PR', groupId: PR.id },
              { kind: 'resource', id: 2, title: 'În IT', groupId: IT.id },
            ],
          },
        ],
      ]),
      locs: [loc(41, FEEDBACK.id, { groupId: PR.id })],
      at: `/administrare/formulare?grup=${PR.id}`,
    });
    const places = within(card('Feedback după eveniment')).getByRole('list', {
      name: 'Locuri',
    });
    expect(places).toHaveTextContent('Anunț · În PR');
    expect(places).not.toHaveTextContent('În IT');
  });

  it('narrows to the Forms placed on something in the chosen Group, asking the server for that Group', () => {
    show({
      canWrite: true,
      forms: [FEEDBACK, INSCRIERE],
      locs: [loc(41, FEEDBACK.id, { groupId: PR.id })],
      at: `/administrare/formulare?grup=${PR.id}`,
    });
    expect(api.instances).toHaveBeenCalledWith({ groupId: PR.id }, true);
    expect(within(activeList()).getAllByRole('article')).toHaveLength(1);
    expect(card('Feedback după eveniment')).toBeVisible();
    expect(
      screen.queryByRole('article', { name: 'Înscriere la training' }),
    ).toBeNull();
  });

  it('says no Form is placed in a Group with none', () => {
    show({
      canWrite: true,
      forms: [FEEDBACK],
      locs: [loc(41, FEEDBACK.id, { groupId: PR.id })],
      at: `/administrare/formulare?grup=${IT.id}`,
    });
    expect(
      screen.getByText('Niciun formular pus pe ceva din acest grup.'),
    ).toBeVisible();
  });

  it('asks for no Group’s locuri while no Group is chosen', () => {
    show({ canWrite: true, forms: [FEEDBACK, INSCRIERE] });
    expect(api.instances).toHaveBeenCalledWith({}, false);
    expect(within(activeList()).getAllByRole('article')).toHaveLength(2);
  });
});
