import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandError } from '../../../lib/command-reasons';
import type {
  FormAction,
  FormState,
  FormSummary,
} from '../../../queries/forms';

const api = vi.hoisted(() => ({
  canWrite: false,
  forms: vi.fn(),
  states: vi.fn(),
  act: vi.fn(),
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data: name === 'manageRoles' ? api.canWrite : false,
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
    </p>
  );
}

function show({
  canWrite,
  forms = [FEEDBACK, INSCRIERE, VECHI],
  states = new Map<number, FormState>(),
  statesPending = false,
}: {
  canWrite: boolean;
  forms?: FormSummary[];
  states?: Map<number, FormState>;
  statesPending?: boolean;
}) {
  api.canWrite = canWrite;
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
    <MemoryRouter initialEntries={['/administrare/formulare']}>
      <Routes>
        <Route path="/administrare/formulare" element={<FormulareTab />} />
        <Route path="/administrare/formulare/:id" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const activeList = () => screen.getByRole('list', { name: 'Formulare active' });
const card = (title: string) => screen.getByRole('article', { name: title });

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

beforeEach(() => {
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
        [1, { locked: true, inUse: true }],
        [2, { locked: false, inUse: false }],
      ]),
    });
    // BC's state of each Form is read only for BC.
    expect(api.states).toHaveBeenCalledWith(true);

    expect(within(activeList()).getAllByRole('article')).toHaveLength(2);
    // The tab already says Formulare: the lists are Active and Arhivate.
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['Active', 'Arhivate']);
    const feedback = card('Feedback după eveniment');
    expect(feedback).toHaveTextContent('3 întrebări · de la Recrut');
    expect(feedback).toHaveTextContent('Răspunsuri separate pe fiecare loc');
    expect(feedback).toHaveTextContent('Are răspunsuri');
    expect(feedback).toHaveTextContent('Pus pe un anunț sau o resursă');
    const inscriere = card('Înscriere la training');
    expect(inscriere).toHaveTextContent('1 întrebare · de la Voluntar Activ');
    expect(inscriere).toHaveTextContent(
      'Un singur set de răspunsuri · doar BC',
    );
    expect(inscriere).not.toHaveTextContent('Are răspunsuri');

    // The archived Form apart, marked, and only for BC.
    const archived = screen.getByRole('list', { name: 'Formulare arhivate' });
    expect(within(archived).getByRole('article')).toHaveTextContent('Arhivat');
    expect(within(activeList()).queryByText('Sondaj vechi')).toBeNull();

    // Editează: the title and the button both open the editor.
    expect(
      within(feedback).getByRole('link', { name: 'Feedback după eveniment' }),
    ).toHaveAttribute('href', '/administrare/formulare/1');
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
    const archivedMenu = await openMenu(user, 'Sondaj vechi');
    expect(
      within(archivedMenu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Duplică', 'Scoate din arhivă', 'Șterge']);
    await user.keyboard('{Escape}');

    expect((await axe.run(container)).violations).toEqual([]);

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
    expect(screen.getByText(/pe care le poți pune/)).toBeVisible();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('says so when there is no Form yet, in each one’s words', () => {
    const bc = show({ canWrite: true, forms: [] });
    expect(
      screen.getByText(
        'Niciun formular încă. Scrie primul cu „Creează formular”.',
      ),
    ).toBeVisible();
    bc.unmount();
    show({ canWrite: false, forms: [] });
    expect(
      screen.getByText('Niciun formular pentru nivelul tău încă.'),
    ).toBeVisible();
  });

  it('archives and brings back a Form, and opens a duplicate on its own page', async () => {
    const user = userEvent.setup();
    api.act.mockResolvedValue(1);
    show({ canWrite: true });

    await user.click(
      within(await openMenu(user, 'Feedback după eveniment')).getByRole(
        'menuitem',
        { name: 'Arhivează' },
      ),
    );
    expect(api.act).toHaveBeenCalledWith({ action: 'archive', formId: 1 });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Formularul „Feedback după eveniment” a fost arhivat.',
    );

    await user.click(
      within(await openMenu(user, 'Sondaj vechi')).getByRole('menuitem', {
        name: 'Scoate din arhivă',
      }),
    );
    expect(api.act).toHaveBeenLastCalledWith({
      action: 'unarchive',
      formId: 3,
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Formularul „Sondaj vechi” a fost scos din arhivă.',
    );

    // A refusal in the app's words.
    api.act.mockRejectedValueOnce(
      new CommandError({ code: 'PT409', message: 'form_archived' }, 'x'),
    );
    await user.click(
      within(await openMenu(user, 'Înscriere la training')).getByRole(
        'menuitem',
        { name: 'Arhivează' },
      ),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Formularul este deja arhivat.',
    );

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

  it('deletes for good only a Form nobody answered and nothing carries', async () => {
    const user = userEvent.setup();
    show({
      canWrite: true,
      states: new Map([
        [1, { locked: true, inUse: false }],
        [2, { locked: false, inUse: true }],
        [3, { locked: false, inUse: false }],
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

    // Neither: deleted for good, archived or not.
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
