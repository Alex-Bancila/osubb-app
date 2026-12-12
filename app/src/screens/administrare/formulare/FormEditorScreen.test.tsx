import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandError } from '../../../lib/command-reasons';
import type { FormDetail, FormSave } from '../../../queries/forms';
import type { Group } from '../../../queries/reference';
import { chooseOption } from '../../../test/select';

const api = vi.hoisted(() => ({
  coarse: false,
  forms: new Map<number, FormDetail>(),
  locked: new Set<number>(),
  inUse: new Set<number>(),
  /** Each Form's locuri ids, newest first (`form_instance_list`). */
  locs: new Map<number, number[]>(),
  statesFail: false,
  /** Forms the viewer reads but does not write: no `form_states` row (R69). */
  notWritten: new Set<number>(),
  statesFetching: false,
  save: vi.fn(),
  act: vi.fn(),
  refetch: vi.fn(),
  // R69: the Groups the writer writes Forms in, and every Group read.
  writeGroups: [] as Group[],
  groupsById: new Map<number, Group>(),
  level: 6,
}));
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ claims: { member_level: api.level } }),
}));
vi.mock('./form-groups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./form-groups')>()),
  useFormWriteGroups: () => ({
    groups: api.writeGroups,
    known: true,
    byId: api.groupsById,
  }),
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../lib/use-coarse-pointer', () => ({
  useCoarsePointer: () => api.coarse,
}));
vi.mock('../../../queries/forms', () => ({
  useForm: (formId: number | null) => ({
    data: formId === null ? undefined : (api.forms.get(formId) ?? null),
    isPending: formId === null,
    isError: false,
    isFetching: false,
    refetch: () => api.refetch(formId) as unknown,
  }),
  useFormStates: (enabled: boolean) => ({
    data:
      enabled && !api.statesFail
        ? new Map(
            [...api.forms.keys()]
              .filter((id) => !api.notWritten.has(id))
              .map((id) => [
                id,
                {
                  locked: api.locked.has(id),
                  inUse: api.inUse.has(id),
                  places: [],
                },
              ]),
          )
        : undefined,
    isPending: !enabled || api.statesFail,
    isError: enabled && api.statesFail,
    error: api.statesFail ? new Error('form_states failed') : null,
    isFetching: api.statesFetching,
    refetch: () => Promise.resolve(),
  }),
  useSaveForm: () => ({ mutateAsync: api.save, isPending: false }),
  useFormAction: () => ({
    isPending: false,
    // Duplică's dialog awaits the copy (R69).
    mutateAsync: async (variables: unknown) =>
      (await api.act(variables)) as unknown,
    mutate: (
      variables: unknown,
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
  }),
}));
vi.mock('../../../queries/form-answers', () => ({
  useFormInstances: (filters: { formId?: number }, enabled: boolean) => ({
    data: enabled
      ? (api.locs.get(filters.formId ?? 0) ?? []).map((instanceId) => ({
          instanceId,
          formId: filters.formId,
        }))
      : undefined,
  }),
}));
import FormEditorScreen from './FormEditorScreen';

vi.setConfig({ testTimeout: 20_000 });

/** A saved Form answered once, its first question reworded since. */
const ANSWERED: FormDetail = {
  id: 5,
  groupId: 1,
  groupName: 'Organizația',
  organization: true,
  title: 'Feedback după eveniment',
  description: 'Spune-ne cum a fost.',
  instanceMode: 'separate',
  minLevel: 1,
  archivedAt: null,
  updatedAt: '2026-12-01T10:00:00Z',
  questions: [
    {
      id: 51,
      position: 1,
      type: 'single_choice',
      text: 'Ai venit?',
      required: true,
      scaleMinLabel: null,
      scaleMaxLabel: null,
      wordingChanges: [
        {
          id: 1,
          field: 'text',
          previousText: 'Ai participat?',
          changedAt: '2026-11-20T10:00:00Z',
        },
      ],
      options: [
        { id: 511, position: 1, label: 'Da', wordingChanges: [] },
        { id: 512, position: 2, label: 'Nu', wordingChanges: [] },
      ],
    },
    {
      id: 52,
      position: 2,
      type: 'scale',
      text: 'Cât de util a fost?',
      required: false,
      scaleMinLabel: 'Deloc',
      scaleMaxLabel: 'Foarte',
      wordingChanges: [],
      options: [],
    },
  ],
};

function Where() {
  const location = useLocation();
  return (
    <p data-testid="where" data-state={JSON.stringify(location.state)}>
      {location.pathname + location.search}
    </p>
  );
}

/**
 * The app's own router, over the window's history: back is the browser's.
 * The editor is reached from `from` as by a link, each entry carrying the
 * router's own place in the tab (`idx`).
 */
function open(path: string, from = '/administrare/formulare') {
  window.history.pushState({ usr: null, key: 'from', idx: 0 }, '', from);
  window.history.pushState({ usr: null, key: 'editor', idx: 1 }, '', path);
  return render(
    <BrowserRouter>
      <Routes>
        <Route path="/administrare/formulare" element={<Where />} />
        <Route
          path="/administrare/formulare/raspunsuri/:instanceId"
          element={<Where />}
        />
        <Route
          path="/administrare/formulare/nou"
          element={<FormEditorScreen />}
        />
        <Route
          path="/administrare/formulare/:formId"
          element={<FormEditorScreen />}
        />
      </Routes>
    </BrowserRouter>,
  );
}

const card = (number: number) =>
  screen.getByRole('group', { name: `Întrebarea ${number}` });
const texts = () =>
  screen
    .getAllByRole('textbox', { name: /^Textul întrebării/ })
    .map((field) => (field as HTMLTextAreaElement).value);
/** The header's button: the form ends with a second one of the same name. */
function headerButton(name: string) {
  const [button] = screen.getAllByRole('button', { name });
  if (!button) throw new Error(`no ${name} button`);
  return button;
}
const leaveDialog = () =>
  screen.findByRole('dialog', { name: 'Pleci fără să salvezi?' });

async function addQuestion(
  user: ReturnType<typeof userEvent.setup>,
  type: string,
  text: string,
) {
  await user.click(screen.getByRole('button', { name: 'Adaugă o întrebare' }));
  const number = texts().length;
  if (type !== 'Răspuns scurt')
    await chooseOption(
      user,
      within(card(number)).getByRole('combobox', {
        name: `Tipul întrebării ${number}`,
      }),
      type,
    );
  await user.type(
    within(card(number)).getByRole('textbox', {
      name: `Textul întrebării ${number}`,
    }),
    text,
  );
  return number;
}

function group(id: number, name: string, extra: Partial<Group> = {}): Group {
  return {
    id,
    name,
    short: name,
    color: null,
    category: 'department',
    path: [id],
    parent_id: null,
    min_level: 0,
    status: 'active',
    is_organization: false,
    ...extra,
  };
}
const ORG = group(1, 'Organizația', { is_organization: true });
const IT = group(5, 'IT');
const PR = group(6, 'PR');

beforeEach(() => {
  api.coarse = false;
  // BC writes every Form; one Group on offer keeps it chosen for them.
  api.writeGroups = [ORG];
  api.groupsById = new Map([ORG, IT, PR].map((each) => [each.id, each]));
  api.level = 6;
  api.forms = new Map([[ANSWERED.id, ANSWERED]]);
  api.locked = new Set();
  api.inUse = new Set();
  api.locs = new Map();
  api.statesFail = false;
  api.notWritten = new Set();
  api.statesFetching = false;
  api.save.mockReset();
  api.act.mockReset();
  api.refetch.mockReset();
  api.refetch.mockImplementation((id: number) =>
    Promise.resolve({ data: api.forms.get(id) ?? null }),
  );
});

describe('writing a Form (R67, #1234)', () => {
  it('writes a Form with one question of each type and creates it', async () => {
    const user = userEvent.setup();
    // Created as 8: what the server stored is read on its own page.
    api.save.mockImplementation(() => {
      api.forms.set(8, {
        ...ANSWERED,
        id: 8,
        title: 'Înscriere la training',
      });
      return Promise.resolve(8);
    });
    const { container } = open('/administrare/formulare/nou');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Formular nou' }),
    ).toBeVisible();
    // The kind is a choice to make: no default, each option saying what it
    // means, and no Răspunsuri before the Form exists.
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    for (const radio of screen.getAllByRole('radio'))
      expect(radio).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: 'Răspunsuri separate pe fiecare loc' }),
    ).toHaveAccessibleDescription(
      /Doar acest fel se poate pune pe un eveniment/,
    );
    expect(screen.getByText(/se poate schimba până când/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Răspunsuri' })).toBeNull();

    // Nothing is created before the kind is chosen.
    await user.type(
      screen.getByRole('textbox', { name: 'Titlu' }),
      'Înscriere la training',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Textul întrebării 1' }),
      'Cum te cheamă echipa?',
    );
    await user.click(headerButton('Creează'));
    expect(
      await screen.findByText(
        'Alege cum se strâng răspunsurile: separat pe fiecare loc sau un singur set.',
      ),
    ).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('radio', { name: /Un singur set de răspunsuri/ }),
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Descriere (opțional)' }),
      'Pentru sesiunea din ianuarie.',
    );
    await chooseOption(
      user,
      screen.getByRole('combobox', { name: 'Nivel minim' }),
      'Voluntar Activ',
    );
    await user.click(
      within(card(1)).getByRole('switch', { name: 'Obligatoriu' }),
    );

    await addQuestion(user, 'Paragraf', 'Ce aștepți?');
    const single = await addQuestion(user, 'O singură variantă', 'Vii?');
    await user.type(
      screen.getByRole('textbox', {
        name: `Varianta 1 a întrebării ${single}`,
      }),
      'Da',
    );
    await user.type(
      screen.getByRole('textbox', {
        name: `Varianta 2 a întrebării ${single}`,
      }),
      'Nu',
    );
    const many = await addQuestion(user, 'Mai multe variante', 'Ce zile?');
    await user.click(
      within(card(many)).getByRole('button', { name: 'Adaugă o variantă' }),
    );
    for (const [at, label] of ['Luni', 'Marți', 'Miercuri'].entries())
      await user.type(
        screen.getByRole('textbox', {
          name: `Varianta ${at + 1} a întrebării ${many}`,
        }),
        label,
      );
    const scale = await addQuestion(user, 'Scală 1–5', 'Cât de pregătit ești?');
    await user.type(
      within(card(scale)).getByRole('textbox', {
        name: `1 înseamnă la întrebarea ${scale}`,
      }),
      'Deloc',
    );
    await user.type(
      within(card(scale)).getByRole('textbox', {
        name: `5 înseamnă la întrebarea ${scale}`,
      }),
      'Complet',
    );
    expect((await axe.run(container)).violations).toEqual([]);

    await user.click(headerButton('Creează'));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const [save] = api.save.mock.calls[0] as [FormSave];
    expect(save.kind).toBe('create');
    expect(save.values).toMatchObject({
      title: 'Înscriere la training',
      description: 'Pentru sesiunea din ianuarie.',
      instanceMode: 'single',
      minLevel: 2,
    });
    expect(
      save.values.questions.map((question) => ({
        type: question.type,
        text: question.text,
        required: question.required,
        options: question.options.map((option) => option.label),
      })),
    ).toEqual([
      {
        type: 'short_text',
        text: 'Cum te cheamă echipa?',
        required: true,
        options: [],
      },
      { type: 'long_text', text: 'Ce aștepți?', required: false, options: [] },
      {
        type: 'single_choice',
        text: 'Vii?',
        required: false,
        options: ['Da', 'Nu'],
      },
      {
        type: 'multiple_choice',
        text: 'Ce zile?',
        required: false,
        options: ['Luni', 'Marți', 'Miercuri'],
      },
      {
        type: 'scale',
        text: 'Cât de pregătit ești?',
        required: false,
        options: [],
      },
    ]);
    expect(save.values.questions[4]).toMatchObject({
      scaleMinLabel: 'Deloc',
      scaleMaxLabel: 'Complet',
    });

    // The new Form opens on its own page, saying so, without asking first.
    await waitFor(() =>
      expect(window.location.pathname).toBe('/administrare/formulare/8'),
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Înscriere la training',
      }),
    ).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Formularul a fost creat.',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows what the server refused, in the app’s words', async () => {
    const user = userEvent.setup();
    api.save.mockRejectedValue(
      new CommandError(
        { code: 'PT409', message: 'duplicate_option_label' },
        'x',
      ),
    );
    open('/administrare/formulare/5');
    await user.type(
      await screen.findByRole('textbox', { name: 'Textul întrebării 2' }),
      ' Spune sincer.',
    );
    await user.click(headerButton('Salvează'));
    expect(
      await within(
        screen.getByRole('region', { name: 'Întrebări' }),
      ).findByText(
        'Două variante ale aceleiași întrebări nu pot avea același text.',
      ),
    ).toBeVisible();
  });

  it('reorders the questions by dragging on a laptop', async () => {
    const user = userEvent.setup();
    open('/administrare/formulare/nou');
    await user.type(
      screen.getByRole('textbox', { name: 'Textul întrebării 1' }),
      'A',
    );
    await addQuestion(user, 'Răspuns scurt', 'B');
    await addQuestion(user, 'Răspuns scurt', 'C');
    expect(texts()).toEqual(['A', 'B', 'C']);

    // Carry C onto A: C takes A's place.
    const handle = card(3).querySelector<HTMLElement>(
      '[data-slot="drag-handle"]',
    );
    if (!handle) throw new Error('no drag handle');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
      setDragImage: vi.fn(),
    };
    fireEvent.dragStart(handle, { dataTransfer });
    expect(dataTransfer.effectAllowed).toBe('move');
    fireEvent.dragOver(card(1), { dataTransfer });
    expect(card(1)).toHaveAttribute('data-drop-target', 'true');
    fireEvent.drop(card(1), { dataTransfer });
    fireEvent.dragEnd(handle, { dataTransfer });
    expect(texts()).toEqual(['C', 'A', 'B']);

    // The keyboard's way, on a laptop too: the arrows by name.
    await user.click(within(card(1)).getByRole('button', { name: 'Mai jos' }));
    expect(texts()).toEqual(['A', 'C', 'B']);
    expect(
      within(card(1)).getByRole('button', { name: 'Mai sus' }),
    ).toBeDisabled();
    expect(
      within(card(3)).getByRole('button', { name: 'Mai jos' }),
    ).toBeDisabled();
  });

  it('reorders the questions with Mai sus and Mai jos on a phone', async () => {
    api.coarse = true;
    const user = userEvent.setup();
    open('/administrare/formulare/nou');
    await user.type(
      screen.getByRole('textbox', { name: 'Textul întrebării 1' }),
      'A',
    );
    await addQuestion(user, 'Răspuns scurt', 'B');
    await addQuestion(user, 'Răspuns scurt', 'C');
    // A finger does not drag.
    expect(document.querySelector('[data-slot="drag-handle"]')).toBeNull();

    await user.click(within(card(1)).getByRole('button', { name: 'Mai jos' }));
    expect(texts()).toEqual(['B', 'A', 'C']);
    await user.click(within(card(3)).getByRole('button', { name: 'Mai sus' }));
    expect(texts()).toEqual(['B', 'C', 'A']);
    // Labelled, not icons alone.
    expect(
      within(card(2)).getByRole('button', { name: 'Mai sus' }),
    ).toHaveTextContent('Mai sus');
  });

  it('copies and removes a question', async () => {
    const user = userEvent.setup();
    open('/administrare/formulare/nou');
    await user.type(
      screen.getByRole('textbox', { name: 'Textul întrebării 1' }),
      'A',
    );
    // The last question cannot go.
    expect(
      screen.getByRole('button', { name: 'Șterge întrebarea 1' }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: 'Copiază întrebarea 1' }),
    );
    expect(texts()).toEqual(['A', 'A']);
    await user.click(
      screen.getByRole('button', { name: 'Șterge întrebarea 2' }),
    );
    expect(texts()).toEqual(['A']);
  });

  it('asks before leaving with unsaved changes, by a link or by back', async () => {
    const user = userEvent.setup();
    open('/administrare/formulare/5', '/administrare/formulare?from=back-test');
    const title = await screen.findByRole('textbox', {
      name: 'Titlu',
    });

    // Nothing changed: the way out is free.
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);

    await user.type(title, ' 2026');

    // Closing or reloading the tab: the browser asks.
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);

    // A link in the app: held, and the page asks.
    await user.click(screen.getByRole('link', { name: /Formulare/ }));
    let dialog = await leaveDialog();
    expect(dialog).toHaveTextContent(
      'Ai modificări nesalvate în formular. Dacă pleci acum, se pierd.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Rămâi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.location.pathname).toBe('/administrare/formulare/5');
    expect(title).toHaveValue('Feedback după eveniment 2026');

    // The browser's or the phone's back: the page asks too.
    act(() => window.history.back());
    dialog = await leaveDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Rămâi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.location.pathname).toBe('/administrare/formulare/5');
    expect(title).toHaveValue('Feedback după eveniment 2026');

    act(() => window.history.back());
    dialog = await leaveDialog();
    await user.click(
      within(dialog).getByRole('button', { name: 'Pleacă fără să salvezi' }),
    );
    // Back lands where the Member came from, as it was.
    expect(await screen.findByTestId('where')).toHaveTextContent(
      '/administrare/formulare?from=back-test',
    );
    expect(window.location.search).toBe('?from=back-test');
  });

  it('leaves by back to Formulare when the editor opened first in its tab', async () => {
    const user = userEvent.setup();
    // A link from elsewhere: nothing in the tab before the editor.
    window.history.replaceState(null, '', '/administrare/formulare/5');
    render(
      <BrowserRouter>
        <Routes>
          <Route path="/administrare/formulare" element={<Where />} />
          <Route
            path="/administrare/formulare/:formId"
            element={<FormEditorScreen />}
          />
        </Routes>
      </BrowserRouter>,
    );
    await user.type(await screen.findByRole('textbox', { name: 'Titlu' }), '!');
    act(() => window.history.back());
    const dialog = await leaveDialog();
    await user.click(
      within(dialog).getByRole('button', { name: 'Pleacă fără să salvezi' }),
    );
    expect(await screen.findByTestId('where')).toHaveTextContent(
      '/administrare/formulare',
    );
    expect(window.location.pathname).toBe('/administrare/formulare');
    // In the editor's place: one more back does not return to it.
    expect((window.history.state as { idx?: number }).idx).toBe(0);
  });

  it('holds the draft still while a save runs, and keeps it when the read back fails', async () => {
    const user = userEvent.setup();
    let finish: (id: number) => void = () => undefined;
    api.save.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    // The read after the save fails: what the query still holds is the Form
    // from before it.
    api.refetch.mockResolvedValue({ isError: true, data: ANSWERED });
    open('/administrare/formulare/5');
    const title = await screen.findByRole('textbox', {
      name: 'Titlu',
    });
    await user.type(title, ' 2026');
    await user.click(headerButton('Salvează'));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));

    // Typed while saving: not taken, so nothing is lost without asking.
    await user.type(title, '!');
    expect(title).toHaveValue('Feedback după eveniment 2026');

    await act(async () => {
      finish(5);
      await Promise.resolve();
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Modificările au fost salvate.',
    );
    // What was saved stays, not the Form from before the save.
    expect(title).toHaveValue('Feedback după eveniment 2026');
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it('offers Salvează on a saved Form only once something changed, and not after the save (2026-12-04)', async () => {
    const user = userEvent.setup();
    api.save.mockResolvedValue(5);
    open('/administrare/formulare/5');
    const title = await screen.findByRole('textbox', { name: 'Titlu' });
    // Nothing changed: no Salvează, at the top or at the bottom.
    expect(screen.queryByRole('button', { name: 'Salvează' })).toBeNull();
    // Enter in a field saves nothing either.
    await user.type(title, '{Enter}');
    expect(api.save).not.toHaveBeenCalled();

    await user.type(title, ' 2026');
    expect(screen.getAllByRole('button', { name: 'Salvează' })).toHaveLength(2);
    // Back to what is stored: nothing to save again.
    await user.type(title, '{Backspace>5/}');
    expect(screen.queryByRole('button', { name: 'Salvează' })).toBeNull();

    await user.type(title, ' 2026');
    api.forms.set(5, { ...ANSWERED, title: 'Feedback după eveniment 2026' });
    await user.click(headerButton('Salvează'));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Modificările au fost salvate.',
    );
    expect(screen.queryByRole('button', { name: 'Salvează' })).toBeNull();
  });

  it('always offers Creează on a new Form', async () => {
    open('/administrare/formulare/nou');
    expect(
      await screen.findAllByRole('button', { name: 'Creează' }),
    ).toHaveLength(2);
  });

  it('leaves by a link without asking once the changes are saved', async () => {
    const user = userEvent.setup();
    api.save.mockResolvedValue(5);
    open('/administrare/formulare/5');
    await user.type(
      await screen.findByRole('textbox', { name: 'Titlu' }),
      ' 2026',
    );
    const renamed: FormDetail = {
      ...ANSWERED,
      title: 'Feedback după eveniment 2026',
    };
    api.forms.set(5, renamed);
    await user.click(headerButton('Salvează'));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Modificările au fost salvate.',
    );
    const [save] = api.save.mock.calls[0] as [FormSave];
    expect(save).toMatchObject({ kind: 'update', formId: 5 });
    expect(api.refetch).toHaveBeenCalledWith(5);

    await user.click(screen.getByRole('link', { name: /Formulare/ }));
    expect(await screen.findByTestId('where')).toHaveTextContent(
      '/administrare/formulare',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a Form with Responses (decision 10)', () => {
  beforeEach(() => {
    api.locked = new Set([ANSWERED.id]);
  });

  it('keeps the types, the order and Obligatoriu, and lets the texts change', async () => {
    const user = userEvent.setup();
    api.save.mockResolvedValue(5);
    const { container } = open('/administrare/formulare/5');

    const locked = await screen.findByRole('alert');
    expect(locked).toHaveTextContent(
      'Întrebările sunt blocate: formularul are răspunsuri',
    );
    expect(
      within(locked).getByRole('button', { name: 'Duplică' }),
    ).toBeEnabled();

    // Fixed: each question's type and Obligatoriu, the order, the options'
    // number, the Minimum Level, and the kind, which says why (#1231).
    // (Base UI marks a disabled Select or Switch `data-disabled`.)
    for (const number of [1, 2]) {
      expect(
        within(card(number)).getByRole('combobox', {
          name: `Tipul întrebării ${number}`,
        }),
      ).toHaveAttribute('data-disabled');
      expect(
        within(card(number)).getByRole('switch', { name: 'Obligatoriu' }),
      ).toHaveAttribute('data-disabled');
    }
    for (const name of [
      'Mai sus',
      'Mai jos',
      'Adaugă o întrebare',
      'Adaugă o variantă',
      'Copiază întrebarea 1',
      'Șterge întrebarea 1',
      'Șterge varianta 1',
    ])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(document.querySelector('[data-slot="drag-handle"]')).toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'Nivel minim' }),
    ).toHaveAttribute('data-disabled');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(document.querySelector('[data-slot="form-kind"]')).toHaveTextContent(
      'Răspunsuri separate pe fiecare loc.',
    );
    // The Group locks with the kind, saying the same (R69 decision 4).
    expect(
      screen.getAllByText('· nu se mai schimbă: formularul are răspunsuri'),
    ).toHaveLength(2);
    expect(
      document.querySelector('[data-slot="form-group-fixed"]'),
    ).toHaveTextContent('OSUBB');
    expect(screen.queryByRole('combobox', { name: 'Grup' })).toBeNull();

    // A question reworded after the first Response says what it asked before.
    await user.click(
      within(card(1)).getByText('Reformulată după primele răspunsuri'),
    );
    expect(card(1)).toHaveTextContent('Întrebarea: „Ai participat?”');
    expect((await axe.run(container)).violations).toEqual([]);

    // The words can change: the title, a question, an option, a scale label.
    await user.type(screen.getByRole('textbox', { name: 'Titlu' }), ' 2026');
    const question = screen.getByRole('textbox', {
      name: 'Textul întrebării 1',
    });
    await user.clear(question);
    await user.type(question, 'Ai fost acolo?');
    await user.type(
      screen.getByRole('textbox', { name: 'Varianta 2 a întrebării 1' }),
      ', din păcate',
    );
    await user.type(
      screen.getByRole('textbox', { name: '5 înseamnă la întrebarea 2' }),
      ' mult',
    );
    await user.click(headerButton('Salvează'));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const [save] = api.save.mock.calls[0] as [FormSave];
    expect(save).toMatchObject({ kind: 'update', formId: 5 });
    // Every question and option keeps its id, type, order and Obligatoriu.
    expect(save.values).toMatchObject({
      title: 'Feedback după eveniment 2026',
      minLevel: 1,
      questions: [
        {
          id: 51,
          type: 'single_choice',
          text: 'Ai fost acolo?',
          required: true,
          options: [
            { id: 511, label: 'Da' },
            { id: 512, label: 'Nu, din păcate' },
          ],
        },
        {
          id: 52,
          type: 'scale',
          required: false,
          scaleMaxLabel: 'Foarte mult',
        },
      ],
    });
  });

  it('says why when the server refuses a change past the lock', async () => {
    const user = userEvent.setup();
    api.save.mockRejectedValue(
      new CommandError({ code: 'PT409', message: 'form_locked' }, 'x'),
    );
    open('/administrare/formulare/5');
    await user.type(await screen.findByRole('textbox', { name: 'Titlu' }), '!');
    await user.click(headerButton('Salvează'));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.at(-1)).toHaveTextContent(
      'Formularul are deja răspunsuri, așa că poți schimba doar textele. Pentru altceva, folosește Duplică.',
    );
  });

  it('opens a copy to change with Duplică, asking first while changes are unsaved', async () => {
    const user = userEvent.setup();
    api.act.mockResolvedValue(9);
    // The copy: nobody has answered it.
    api.forms.set(9, {
      ...ANSWERED,
      id: 9,
      title: 'Feedback după eveniment (copie)',
    });
    open('/administrare/formulare/5');
    await user.type(await screen.findByRole('textbox', { name: 'Titlu' }), '!');
    await user.click(screen.getByRole('button', { name: 'Duplică' }));
    const dialog = await leaveDialog();
    expect(api.act).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole('button', { name: 'Pleacă fără să salvezi' }),
    );
    await waitFor(() =>
      // One Group to write in: the copy goes there, unasked (R69).
      expect(api.act).toHaveBeenCalledWith({
        action: 'duplicate',
        formId: 5,
        groupId: 1,
      }),
    );
    await waitFor(() =>
      expect(window.location.pathname).toBe('/administrare/formulare/9'),
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Feedback după eveniment (copie)',
      }),
    ).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Copia a fost creată. Schimb-o cum vrei, inclusiv unde ajung răspunsurile, apoi salveaz-o.',
    );
    // Said once: a reload of the copy does not say it again.
    await waitFor(() =>
      expect(
        (window.history.state as { usr?: unknown } | null)?.usr ?? null,
      ).toBeNull(),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Copia a fost creată.',
    );
    // The copy is not locked: its types can change, and so can its kind,
    // which starts as its source's (#1231).
    expect(
      screen.getByRole('combobox', { name: 'Tipul întrebării 1' }),
    ).not.toHaveAttribute('data-disabled');
    expect(
      screen.getByRole('radio', { name: 'Răspunsuri separate pe fiecare loc' }),
    ).toBeChecked();
  });
});

describe('the kind, until the Form is placed (#1231)', () => {
  it('changes on a saved Form placed nowhere, and the save sends it', async () => {
    const user = userEvent.setup();
    api.save.mockResolvedValue(5);
    const { container } = open('/administrare/formulare/5');

    const separate = await screen.findByRole('radio', {
      name: 'Răspunsuri separate pe fiecare loc',
    });
    expect(separate).toBeChecked();
    expect(screen.getByText(/se poate schimba până când/)).toBeVisible();
    expect(document.querySelector('[data-slot="form-kind"]')).toBeNull();
    expect((await axe.run(container)).violations).toEqual([]);

    await user.click(
      screen.getByRole('radio', { name: /Un singur set de răspunsuri/ }),
    );
    await user.click(headerButton('Salvează'));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const [save] = api.save.mock.calls[0] as [FormSave];
    expect(save).toMatchObject({
      kind: 'update',
      formId: 5,
      values: { instanceMode: 'single' },
    });
  });

  it('is fixed while the Form is placed, saying why, and the save keeps it', async () => {
    const user = userEvent.setup();
    api.inUse = new Set([ANSWERED.id]);
    api.save.mockResolvedValue(5);
    open('/administrare/formulare/5');

    await screen.findByRole('textbox', { name: 'Titlu' });
    expect(screen.queryByRole('radio')).toBeNull();
    expect(document.querySelector('[data-slot="form-kind"]')).toHaveTextContent(
      'Răspunsuri separate pe fiecare loc.',
    );
    expect(
      screen.getAllByText(
        '· nu se mai schimbă cât timp formularul e pus undeva',
      ),
    ).toHaveLength(2);
    // Placed but unanswered: the questions still change.
    expect(screen.queryByRole('alert')).toBeNull();

    await user.type(screen.getByRole('textbox', { name: 'Titlu' }), '!');
    await user.click(headerButton('Salvează'));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const [save] = api.save.mock.calls[0] as [FormSave];
    expect(save.values.instanceMode).toBe('separate');
  });

  it('says why when the server refuses a change of kind', async () => {
    const user = userEvent.setup();
    api.save.mockRejectedValue(
      new CommandError({ code: 'PT409', message: 'form_kind_locked' }, 'x'),
    );
    open('/administrare/formulare/5');
    await user.click(
      await screen.findByRole('radio', { name: /Un singur set de răspunsuri/ }),
    );
    await user.click(headerButton('Salvează'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'nu mai poți schimba unde ajung răspunsurile',
    );
  });
});

describe('Răspunsuri from the Form (#1231)', () => {
  it('opens the newest loc, with a way back to the Form', async () => {
    const user = userEvent.setup();
    api.locs = new Map([[ANSWERED.id, [31, 12]]]);
    api.inUse = new Set([ANSWERED.id]);
    open('/administrare/formulare/5');

    const link = await screen.findByRole('link', { name: 'Răspunsuri' });
    // Kept to this Form's locuri (2026-12-04).
    expect(link).toHaveAttribute(
      'href',
      `/administrare/formulare/raspunsuri/31?formular=${ANSWERED.id}`,
    );
    // Beside Save, never a second filled button.
    expect(link.closest('[data-slot="page-actions"]')).not.toBeNull();
    expect(link.className).not.toMatch(/\bbg-primary\b/);

    await user.click(link);
    const where = await screen.findByTestId('where');
    expect(where.textContent).toBe(
      `/administrare/formulare/raspunsuri/31?formular=${ANSWERED.id}`,
    );
    expect(JSON.parse(where.dataset.state ?? 'null')).toEqual({
      from: { to: '/administrare/formulare/5', label: ANSWERED.title },
    });
  });

  it('is not offered while the Form has no loc', async () => {
    open('/administrare/formulare/5');
    await screen.findByRole('textbox', { name: 'Titlu' });
    expect(screen.queryByRole('link', { name: 'Răspunsuri' })).toBeNull();
  });

  it('is not offered while nothing could be read there: a single Form placed nowhere and unanswered', async () => {
    api.forms.set(6, { ...ANSWERED, id: 6, instanceMode: 'single' });
    api.locs = new Map([[6, [60]]]);
    open('/administrare/formulare/6');
    await screen.findByRole('textbox', { name: 'Titlu' });
    expect(screen.queryByRole('link', { name: 'Răspunsuri' })).toBeNull();
  });

  it('is offered on an answered Form even once nothing carries it', async () => {
    api.locked = new Set([ANSWERED.id]);
    api.locs = new Map([[ANSWERED.id, [31]]]);
    open('/administrare/formulare/5');
    expect(
      await screen.findByRole('link', { name: 'Răspunsuri' }),
    ).toHaveAttribute(
      'href',
      `/administrare/formulare/raspunsuri/31?formular=${ANSWERED.id}`,
    );
  });
});

describe('a Form that is not there', () => {
  it('says so, for an id that is gone and for one that is not a number', () => {
    const gone = open('/administrare/formulare/77');
    expect(
      screen.getByText('Formularul nu există sau a fost șters.'),
    ).toBeVisible();
    gone.unmount();
    open('/administrare/formulare/abc');
    expect(
      screen.getByText('Formularul nu există sau a fost șters.'),
    ).toBeVisible();
  });

  it('does not open when whether it has Responses cannot be read', () => {
    api.locked = new Set([ANSWERED.id]);
    api.statesFail = true;
    open('/administrare/formulare/5');
    expect(screen.getByText('Nu am putut încărca formularul.')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Titlu' })).toBeNull();
  });
});

describe('a Form’s Group (R69, #1270)', () => {
  it('chooses the only Group a writer writes in, and the save sends it', async () => {
    const user = userEvent.setup();
    api.writeGroups = [IT];
    api.level = 2;
    api.save.mockResolvedValue(8);
    open('/administrare/formulare/nou');
    const field = await screen.findByRole('combobox', { name: 'Grup' });
    expect(field).toHaveTextContent('IT');
    await user.type(
      screen.getByRole('textbox', { name: 'Titlu' }),
      'Feedback IT',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Textul întrebării 1' }),
      'Cum a fost?',
    );
    await user.click(
      screen.getByRole('radio', { name: /Un singur set de răspunsuri/ }),
    );
    await user.click(headerButton('Creează'));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const [save] = api.save.mock.calls[0] as [FormSave];
    expect(save).toMatchObject({ kind: 'create', values: { groupId: IT.id } });
  });

  it('asks a writer in several Groups to choose, and says who reads a single set by the Group', async () => {
    const user = userEvent.setup();
    api.writeGroups = [ORG, IT, PR];
    const { container } = open('/administrare/formulare/nou');
    const field = await screen.findByRole('combobox', { name: 'Grup' });
    expect(field).toHaveTextContent('Alege grupul');
    expect(
      screen.getByRole('radio', {
        name: 'Un singur set de răspunsuri · doar conducerea grupului',
      }),
    ).toBeVisible();
    await user.click(headerButton('Creează'));
    expect(await screen.findByText('Alege grupul formularului.')).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();

    // OSUBB, BC's and the Moderator's alone: its single set is BC's.
    await chooseOption(user, field, 'OSUBB');
    expect(
      screen.getByRole('radio', {
        name: 'Un singur set de răspunsuri · doar BC',
      }),
    ).toBeVisible();
    expect(
      screen.getByText(/Le citesc doar BC și Moderatorul\./),
    ).toBeVisible();
    await chooseOption(user, field, 'PR');
    expect(
      screen.getByText(
        /Le citesc doar conducerea grupului, BC și Moderatorul\./,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/doar BC\b(?! și)/)).toBeNull();
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it('offers no Minimum Level above the writer’s own, keeping a stored one', async () => {
    const user = userEvent.setup();
    api.writeGroups = [IT];
    api.level = 2;
    api.forms.set(6, {
      ...ANSWERED,
      id: 6,
      groupId: IT.id,
      organization: false,
      groupName: 'IT',
      minLevel: 5,
    });
    open('/administrare/formulare/6');
    const level = await screen.findByRole('combobox', { name: 'Nivel minim' });
    await user.click(level);
    expect(
      (await screen.findAllByRole('option')).map(
        (option) => option.textContent,
      ),
    ).toEqual(['Recrut', 'Voluntar', 'Voluntar Activ', 'BCE']);
    await user.keyboard('{Escape}');
  });

  it('asks for the copy’s Group when the writer writes in several, the original’s first', async () => {
    const user = userEvent.setup();
    api.writeGroups = [ORG, IT];
    api.act.mockResolvedValue(9);
    api.forms.set(9, { ...ANSWERED, id: 9, title: 'Copie' });
    api.locked = new Set([ANSWERED.id]);
    open('/administrare/formulare/5');
    await user.click(await screen.findByRole('button', { name: 'Duplică' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Duplici formularul „Feedback după eveniment”?',
    });
    const field = within(dialog).getByRole('combobox', {
      name: 'Grupul copiei',
    });
    expect(field).toHaveTextContent('OSUBB');
    await chooseOption(user, field, 'IT');
    await user.click(within(dialog).getByRole('button', { name: 'Duplică' }));
    await waitFor(() =>
      expect(api.act).toHaveBeenCalledWith({
        action: 'duplicate',
        formId: 5,
        groupId: IT.id,
      }),
    );
    await waitFor(() =>
      expect(window.location.pathname).toBe('/administrare/formulare/9'),
    );
  });

  it('waits for a states read on its way rather than call a just-created Form someone else’s', async () => {
    api.notWritten = new Set([ANSWERED.id]);
    api.statesFetching = true;
    open('/administrare/formulare/5');
    expect(
      await screen.findByRole('status', { name: /Se încarcă formularul/ }),
    ).toBeVisible();
    expect(document.querySelector('[data-slot="form-not-yours"]')).toBeNull();
  });

  it('opens a Form the viewer reads but does not write as a notice, not an editor', async () => {
    api.notWritten = new Set([ANSWERED.id]);
    api.forms.set(ANSWERED.id, {
      ...ANSWERED,
      groupId: PR.id,
      groupName: 'PR',
      organization: false,
    });
    open('/administrare/formulare/5');
    expect(
      await screen.findByText(
        'Formularul e al grupului PR. Îl pot schimba doar conducerea grupului, BC și Moderatorul.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Titlu' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvează' })).toBeNull();
  });
});
