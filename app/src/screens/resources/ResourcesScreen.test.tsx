import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyGroup } from '../../queries/my-groups';
import type { FormSummary } from '../../queries/forms';
import type { Group } from '../../queries/reference';
import { chooseOption, optionNames } from '../../test/select';

type Row = {
  id: number;
  group_id: number;
  title: string;
  description: string | null;
  url: string | null;
  min_level: number;
  form_instance_id: number | null;
  form_id: number | null;
  form_title: string | null;
  instance_mode: string | null;
  answers_stopped_at: string | null;
  answered: boolean | null;
  can_manage: boolean;
  can_read_responses: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
};

const api = vi.hoisted(() => ({
  level: 1,
  managesAnyGroup: false,
  manageRoles: false,
  rows: [] as Row[],
  myGroups: [] as MyGroup[],
  forms: [] as FormSummary[],
  muted: new Set<number>() as ReadonlySet<number>,
  /** What each command answers; `null` is success. */
  failWith: null as { code: string; message: string } | null,
  rpc: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (name: string, args: Record<string, unknown>) => {
      api.rpc(name, args);
      if (name === 'resource_list')
        return Promise.resolve({
          data: args.p_preferred
            ? api.rows.filter((each) => !api.muted.has(each.group_id))
            : api.rows,
          error: null,
        });
      return Promise.resolve({ data: null, error: api.failWith });
    },
  },
}));
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({
    claims: { member_level: api.level },
    session: { user: { id: 'me' } },
  }),
}));
vi.mock('../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data:
      name === 'managesAnyGroup'
        ? api.managesAnyGroup
        : name === 'manageRoles'
          ? api.manageRoles
          : false,
  }),
}));
const groupsById = vi.hoisted(() => new Map<number, unknown>());
vi.mock('../../queries/reference', () => ({
  useGroups: () => ({ data: groupsById, isPending: false, isError: false }),
}));
vi.mock('../../queries/my-groups', () => ({
  useMyGroupRoles: () => ({ data: api.myGroups, isPending: false }),
}));
vi.mock('../../queries/forms', () => ({
  useForms: () => ({ data: api.forms, isPending: false, isError: false }),
  useFormStates: () => ({ data: undefined }),
  // R69: the deleted Resource's Form is the Organization's.
  useFormGroup: (formId: number | null) => ({
    data:
      formId === null
        ? undefined
        : { groupId: 1, groupName: 'Organizația', organization: true },
  }),
}));
vi.mock('../../queries/group-preferences', () => ({
  usePreferredGroupsData: () => ({ muted: api.muted, memberId: 'me' }),
}));

import ResourcesScreen from './ResourcesScreen';

function group(
  id: number,
  name: string,
  extra: Partial<Group> = {},
): Group & { path: number[] } {
  return {
    id,
    name,
    short: name,
    color: '#336699',
    category: 'department',
    path: [1, id],
    parent_id: 1,
    min_level: 0,
    status: 'active',
    is_organization: false,
    ...extra,
  };
}
const OSUBB = group(1, 'Organizația', {
  category: 'organization',
  path: [1],
  parent_id: null,
  is_organization: true,
});
const IT = group(5, 'IT');
const PR = group(6, 'Imagine & PR');
const BCE_ONLY = group(7, 'Biroul Executiv', { min_level: 5 });

function mine(
  each: Group & { path: number[] },
  role: MyGroup['group_role'],
): MyGroup {
  return {
    id: each.id,
    name: each.name,
    short: each.short ?? each.name,
    color: each.color ?? '',
    category: each.category,
    path: each.path,
    min_level: each.min_level,
    status: each.status,
    is_organization: each.is_organization,
    group_role: role,
    automatic: false,
    explicit: true,
  };
}

function row(id: number, groupId: number, extra: Partial<Row> = {}): Row {
  return {
    id,
    group_id: groupId,
    title: `Resursa ${id}`,
    description: null,
    url: `https://example.org/${id}`,
    min_level: 0,
    form_instance_id: null,
    form_id: null,
    form_title: null,
    instance_mode: null,
    answers_stopped_at: null,
    answered: null,
    can_manage: false,
    can_read_responses: false,
    created_by: 'someone',
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...extra,
  };
}

const STATUT = row(1, 1, {
  title: 'Statutul OSUBB',
  description: 'Regulile organizației, în vigoare din 2025.',
  url: 'https://www.osubb.ro/statut.pdf',
});
const GHID = row(2, 5, {
  title: 'Ghid de onboarding IT',
  description: null,
  url: 'https://docs.example.com/onboarding',
});
const FEEDBACK = row(3, 5, {
  title: 'Feedback după training',
  description: 'Spune-ne cum a fost.',
  url: null,
  form_instance_id: 41,
  form_id: 7,
  form_title: 'Feedback după eveniment',
  instance_mode: 'separate',
  answered: false,
});
const LOGO = row(4, 6, {
  title: 'Logo-uri și culori',
  url: 'https://drive.example.com/brand',
});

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
    groupId: 1,
    groupName: 'Organizația',
    organization: true,
    ...extra,
  } satisfies FormSummary;
}
const FORM_FEEDBACK = form(7, 'Feedback după eveniment');
const FORM_ANUAL = form(8, 'Chestionar anual', { instanceMode: 'single' });
const FORM_VECHI = form(9, 'Sondaj vechi', {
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

function show(at = '/resurse') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route
            path="/resurse"
            element={
              <>
                <ResourcesScreen />
                <Where />
              </>
            }
          />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The panel of one Group heading. */
const panel = (name: string) => screen.getByRole('region', { name });
const calls = (name: string) =>
  api.rpc.mock.calls.filter(([called]) => called === name);

beforeEach(() => {
  api.level = 1;
  api.managesAnyGroup = false;
  api.manageRoles = false;
  api.rows = [STATUT, GHID, FEEDBACK, LOGO];
  api.myGroups = [];
  api.forms = [FORM_FEEDBACK, FORM_ANUAL, FORM_VECHI];
  api.muted = new Set();
  api.failWith = null;
  api.rpc.mockClear();
  groupsById.clear();
  for (const each of [OSUBB, IT, PR, BCE_ONLY]) groupsById.set(each.id, each);
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Resurse for a volunteer (R67, #1238)', () => {
  it('lists the Resources under their Group headings, OSUBB first', async () => {
    show();
    expect(
      await screen.findByRole('heading', { name: 'OSUBB', level: 2 }),
    ).toBeVisible();
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual(['OSUBB', 'Imagine & PR', 'IT']);
    expect(within(panel('IT')).getAllByRole('listitem')).toHaveLength(2);
    expect(calls('resource_list')).toEqual([
      ['resource_list', { p_preferred: false }],
    ]);
  });

  it('opens an address in a new tab, without handing it this page', async () => {
    show();
    const link = await screen.findByRole('link', {
      name: 'Statutul OSUBB (se deschide într-o filă nouă)',
    });
    expect(link).toHaveAttribute('href', 'https://www.osubb.ro/statut.pdf');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // Its description under it; the host when it has none.
    const statut = within(panel('OSUBB')).getByRole('listitem');
    expect(statut).toHaveTextContent('Regulile organizației');
    expect(
      screen
        .getByRole('link', { name: /^Ghid de onboarding IT/ })
        .closest('li'),
    ).toHaveTextContent('docs.example.com');
  });

  it("opens a Form's answer page through the Resource, and says whether it is sent", async () => {
    const user = userEvent.setup();
    api.rows = [
      FEEDBACK,
      row(5, 5, {
        title: 'Înscriere',
        url: null,
        form_instance_id: 42,
        form_id: 8,
        form_title: 'Chestionar anual',
        instance_mode: 'single',
        answered: true,
      }),
    ];
    show();
    const feedback = await screen.findByRole('link', {
      name: 'Feedback după training',
    });
    expect(feedback).not.toHaveAttribute('target');
    expect(feedback.closest('li')).toHaveTextContent('De completat');
    expect(
      screen.getByRole('link', { name: 'Înscriere' }).closest('li'),
    ).toHaveTextContent('Trimis');
    await user.click(feedback);
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/formular/41?resursa=3',
    );
  });

  it('offers a volunteer nothing to add, edit or delete', async () => {
    show();
    await screen.findByRole('heading', { name: 'OSUBB', level: 2 });
    expect(screen.queryByRole('button', { name: 'Resursă nouă' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /^Acțiuni pentru/ }),
    ).toBeNull();
    // No Group unticked: no star.
    expect(
      screen.queryByRole('button', { name: 'Doar grupurile preferate' }),
    ).toBeNull();
  });

  it('says so when there is no Resource yet', async () => {
    api.rows = [];
    show();
    expect(await screen.findByText('Nicio resursă deocamdată.')).toBeVisible();
  });

  it('outlines the Resource a link names and brings it into view', async () => {
    show('/resurse?resursa=3');
    const item = (
      await screen.findByRole('link', { name: 'Feedback după training' })
    ).closest('li');
    expect(item).toHaveClass('ring-1');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('has no axe violations', async () => {
    const view = show();
    await screen.findByRole('heading', { name: 'OSUBB', level: 2 });
    const results = await axe.run(view.container);
    expect(results.violations).toEqual([]);
  });
});

describe('Resurse: the search', () => {
  it('finds a Resource by its title, description, Form or address, blind to case and diacritics', async () => {
    const user = userEvent.setup();
    show();
    const search = await screen.findByRole('searchbox', {
      name: 'Caută în resurse',
    });
    await user.type(search, 'STAT');
    await waitFor(() =>
      expect(screen.getAllByRole('listitem')).toHaveLength(1),
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('Statutul OSUBB');
    // Only the Groups with a match keep their heading.
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['OSUBB']);

    await user.clear(search);
    await user.type(search, 'eveniment');
    await waitFor(() =>
      expect(screen.getByRole('listitem')).toHaveTextContent(
        'Feedback după training',
      ),
    );
    await user.clear(search);
    await user.type(search, 'drive.example');
    await waitFor(() =>
      expect(screen.getByRole('listitem')).toHaveTextContent(
        'Logo-uri și culori',
      ),
    );
    await user.clear(search);
    await user.type(search, 'regulile organizatiei');
    await waitFor(() =>
      expect(screen.getByRole('listitem')).toHaveTextContent('Statutul OSUBB'),
    );
  });

  it('says nothing matches, and clears the search', async () => {
    const user = userEvent.setup();
    show();
    const search = await screen.findByRole('searchbox', {
      name: 'Caută în resurse',
    });
    await user.type(search, 'nimic de găsit');
    expect(
      await screen.findByText('Nicio resursă nu se potrivește căutării.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Șterge căutarea' }));
    expect(search).toHaveValue('');
    await waitFor(() =>
      expect(screen.getAllByRole('listitem')).toHaveLength(4),
    );
  });
});

describe('Resurse for a Group Manager', () => {
  beforeEach(() => {
    api.level = 2;
    api.managesAnyGroup = true;
    // Manager of IT, Responsible of Imagine & PR, a member of the rest.
    api.myGroups = [
      mine(OSUBB, 'member'),
      mine(IT, 'manager'),
      mine(PR, 'responsible'),
    ];
    api.rows = [
      STATUT,
      { ...GHID, can_manage: true },
      { ...FEEDBACK, can_manage: true, can_read_responses: true },
    ];
  });

  async function openNew(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      await screen.findByRole('button', { name: 'Resursă nouă' }),
    );
    return screen.findByRole('dialog', { name: 'Resursă nouă' });
  }

  it('offers only the Groups they write in, never the Organization Group', async () => {
    const user = userEvent.setup();
    show();
    const dialog = await openNew(user);
    expect(
      await optionNames(
        user,
        within(dialog).getByRole('combobox', { name: 'Grup' }),
      ),
    ).toEqual(['Imagine & PR', 'IT']);
  });

  it('adds a Resource that opens an address', async () => {
    const user = userEvent.setup();
    show();
    const dialog = await openNew(user);
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup' }),
      'IT',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Parole și conturi',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Descriere (opțional)' }),
      'Cum cerem acces.',
    );
    // A link is asked for, and only an http(s) one, in Resurse's words.
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    expect(dialog).toHaveTextContent(
      'Scrie linkul pe care îl deschide resursa.',
    );
    const address = within(dialog).getByRole('textbox', { name: 'Linkul' });
    await user.type(address, 'ftp://acces');
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    expect(dialog).toHaveTextContent(
      'Linkul trebuie să înceapă cu http:// sau https://.',
    );
    expect(calls('create_resource')).toEqual([]);
    await user.clear(address);
    await user.type(address, 'https://wiki.example.org/acces');
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    await waitFor(() =>
      expect(calls('create_resource')).toEqual([
        [
          'create_resource',
          {
            p_group_id: 5,
            p_title: 'Parole și conturi',
            p_description: 'Cum cerem acces.',
            p_url: 'https://wiki.example.org/acces',
            p_form_id: null,
            p_min_level: 0,
          },
        ],
      ]),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Resursa a fost adăugată.',
    );
    // The list reads again.
    await waitFor(() => expect(calls('resource_list')).toHaveLength(2));
  });

  it('adds a Resource that opens a Form, saying a single set goes to BC', async () => {
    const user = userEvent.setup();
    show();
    const dialog = await openNew(user);
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup' }),
      'Imagine & PR',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Chestionarul anual',
    );
    await user.click(
      within(dialog).getByRole('radio', { name: 'Un formular' }),
    );
    expect(
      within(dialog).queryByRole('textbox', { name: 'Linkul' }),
    ).toBeNull();
    // A Form is required: no Fără formular, and none chosen is refused.
    const picker = within(dialog).getByRole('combobox', { name: 'Formular' });
    expect(await optionNames(user, picker)).toEqual([
      'Feedback după evenimentRăspunsuri separate pe fiecare loc',
      'Chestionar anualUn singur set de răspunsuri · doar BC',
    ]);
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    expect(dialog).toHaveTextContent(
      'Alege formularul pe care îl deschide resursa.',
    );
    await chooseOption(user, picker, /^Chestionar anual/);
    expect(dialog).toHaveTextContent('Răspunsurile merg la BC.');
    await chooseOption(user, picker, /^Feedback după eveniment/);
    expect(dialog).toHaveTextContent(
      'Răspunsurile de aici sunt doar ale acestei resurse.',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    await waitFor(() =>
      expect(calls('create_resource')).toEqual([
        [
          'create_resource',
          {
            p_group_id: 6,
            p_title: 'Chestionarul anual',
            p_description: null,
            p_url: null,
            p_form_id: 7,
            p_min_level: 0,
          },
        ],
      ]),
    );
  });

  it('keeps who sees it between the Group floor and their own level', async () => {
    const user = userEvent.setup();
    show();
    const dialog = await openNew(user);
    expect(
      await optionNames(
        user,
        within(dialog).getByRole('combobox', { name: 'Cine o vede' }),
      ),
    ).toEqual(['Recrut', 'Voluntar', 'Voluntar Activ']);
  });

  it('shows the reason the server refused, under its field', async () => {
    const user = userEvent.setup();
    api.failWith = {
      code: '42501',
      message: 'resource_manage_forbidden',
    };
    show();
    const dialog = await openNew(user);
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup' }),
      'IT',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ceva',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Linkul' }),
      'https://example.org',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    await waitFor(() => expect(calls('create_resource')).toHaveLength(1));
    expect(
      within(dialog).getByRole('combobox', { name: 'Grup' }),
    ).toHaveAttribute('aria-invalid', 'true');
  });

  it('edits a Resource it manages, sending its whole state', async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole('button', {
        name: 'Acțiuni pentru Ghid de onboarding IT',
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Editează' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Editează resursa',
    });
    const title = within(dialog).getByRole('textbox', { name: 'Titlu' });
    expect(title).toHaveValue('Ghid de onboarding IT');
    await user.clear(title);
    await user.type(title, 'Ghid IT');
    await user.click(within(dialog).getByRole('button', { name: 'Salvează' }));
    await waitFor(() =>
      expect(calls('update_resource')).toEqual([
        [
          'update_resource',
          {
            p_resource_id: 2,
            p_group_id: 5,
            p_title: 'Ghid IT',
            p_description: null,
            p_url: 'https://docs.example.com/onboarding',
            p_form_id: null,
            p_min_level: 0,
          },
        ],
      ]),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Resursa a fost salvată.',
    );
  });

  it('warns that swapping a Form for an address closes its loc', async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole('button', {
        name: 'Acțiuni pentru Feedback după training',
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Editează' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Editează resursa',
    });
    expect(
      within(dialog).getByRole('combobox', { name: 'Formular' }),
    ).toHaveTextContent('Feedback după eveniment');
    await user.click(within(dialog).getByRole('radio', { name: 'Un link' }));
    expect(
      within(dialog).getByText(/închide/, { selector: 'span' }),
    ).toBeVisible();
  });

  it('deletes a Resource after one confirmation that says what happens to its answers', async () => {
    const user = userEvent.setup();
    show();
    const menu = await screen.findByRole('button', {
      name: 'Acțiuni pentru Feedback după training',
    });
    await user.click(menu);
    await user.click(await screen.findByRole('menuitem', { name: 'Șterge' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Ștergi resursa?',
    });
    expect(dialog).toHaveTextContent(
      '„Feedback după training” dispare din Resurse pentru toți.',
    );
    expect(dialog).toHaveTextContent('le citesc doar BC și Moderatorul');
    // Renunță deletes nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));
    expect(calls('delete_resource')).toEqual([]);

    await user.click(menu);
    await user.click(await screen.findByRole('menuitem', { name: 'Șterge' }));
    await user.click(
      within(
        await screen.findByRole('dialog', { name: 'Ștergi resursa?' }),
      ).getByRole('button', { name: 'Șterge resursa' }),
    );
    await waitFor(() =>
      expect(calls('delete_resource')).toEqual([
        ['delete_resource', { p_resource_id: 3 }],
      ]),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Resursa „Feedback după training” a fost ștearsă.',
    );
  });

  it('keeps the dialog open with the reason when the delete fails', async () => {
    const user = userEvent.setup();
    api.failWith = { code: 'P0001', message: 'boom' };
    show();
    await user.click(
      await screen.findByRole('button', {
        name: 'Acțiuni pentru Ghid de onboarding IT',
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Șterge' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Ștergi resursa?',
    });
    // An address has no Form to speak of.
    expect(dialog).not.toHaveTextContent('Ce se întâmplă cu formularul');
    await user.click(
      within(dialog).getByRole('button', { name: 'Șterge resursa' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Nu am putut șterge resursa. Reîncearcă.',
    );
  });

  it("links Răspunsuri and stops or resumes the Form's answers on a Resource they read", async () => {
    const user = userEvent.setup();
    show();
    // Nothing of the kind on an address.
    await user.click(
      await screen.findByRole('button', {
        name: 'Acțiuni pentru Ghid de onboarding IT',
      }),
    );
    expect(
      (await screen.findAllByRole('menuitem')).map((item) => item.textContent),
    ).toEqual(['Editează', 'Șterge']);
    await user.keyboard('{Escape}');

    const menu = screen.getByRole('button', {
      name: 'Acțiuni pentru Feedback după training',
    });
    await user.click(menu);
    await user.click(
      await screen.findByRole('menuitem', { name: 'Oprește răspunsurile' }),
    );
    await waitFor(() =>
      expect(calls('stop_form_answers')).toEqual([
        ['stop_form_answers', { p_instance_id: 41 }],
      ]),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Resursa nu mai primește răspunsuri.',
    );

    await user.click(menu);
    await user.click(
      await screen.findByRole('menuitem', { name: 'Răspunsuri' }),
    );
    const where = screen.getByTestId('where');
    expect(where).toHaveTextContent('/administrare/formulare/raspunsuri/41');
    expect(JSON.parse(where.dataset.state ?? 'null')).toEqual({
      from: { to: '/resurse', label: 'Resurse' },
    });
  });

  it('resumes stopped answers, and says why it could not', async () => {
    const user = userEvent.setup();
    api.rows = [
      {
        ...FEEDBACK,
        can_manage: true,
        can_read_responses: true,
        answers_stopped_at: '2026-12-02T10:00:00Z',
      },
    ];
    api.failWith = { code: 'P0001', message: 'boom' };
    show();
    const item = (
      await screen.findByRole('link', { name: 'Feedback după training' })
    ).closest('li') as HTMLElement;
    expect(item).toHaveTextContent('Oprit');
    await user.click(
      within(item).getByRole('button', {
        name: 'Acțiuni pentru Feedback după training',
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', {
        name: 'Primește din nou răspunsuri',
      }),
    );
    expect(await within(item).findByRole('alert')).toHaveTextContent(
      'Nu am putut relua răspunsurile. Reîncearcă.',
    );
    expect(calls('resume_form_answers')).toEqual([
      ['resume_form_answers', { p_instance_id: 41 }],
    ]);
  });

  it('says who sees a Resource above its Group floor, to those who manage it', async () => {
    api.rows = [{ ...GHID, can_manage: true, min_level: 2 }];
    show();
    expect(
      (
        await screen.findByRole('link', { name: /^Ghid de onboarding IT/ })
      ).closest('li'),
    ).toHaveTextContent('docs.example.com · Doar de la Voluntar Activ');
  });
});

describe('Postează în Resurse (decision 14)', () => {
  beforeEach(() => {
    api.level = 2;
    api.managesAnyGroup = true;
    api.myGroups = [mine(IT, 'manager')];
  });

  it('opens Resursă nouă with the Form chosen, in their one Group, and drops the parameter', async () => {
    const user = userEvent.setup();
    show('/resurse?formular=8');
    const dialog = await screen.findByRole('dialog', { name: 'Resursă nouă' });
    expect(dialog).toHaveTextContent(
      'Din Formulare: „Chestionar anual” e deja ales. Nimic nu se publică până nu salvezi resursa.',
    );
    expect(
      within(dialog).getByRole('radio', { name: 'Un formular' }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole('combobox', { name: 'Formular' }),
    ).toHaveTextContent('Chestionar anual');
    const groupField = within(dialog).getByRole('combobox', { name: 'Grup' });
    expect(groupField).toHaveTextContent('IT');
    expect(await optionNames(user, groupField)).toEqual(['IT']);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/resurse$/);
    // Nothing is placed until it is saved.
    expect(calls('create_resource')).toEqual([]);
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Chestionarul anual',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă resursa' }),
    );
    await waitFor(() =>
      expect(calls('create_resource')[0]?.[1]).toMatchObject({
        p_group_id: 5,
        p_form_id: 8,
        p_url: null,
      }),
    );
  });

  it('opens it empty for a Form no longer on offer', async () => {
    show('/resurse?formular=9');
    const dialog = await screen.findByRole('dialog', { name: 'Resursă nouă' });
    expect(dialog).not.toHaveTextContent('Din Formulare');
    expect(
      within(dialog).getByRole('radio', { name: 'Un link' }),
    ).toBeChecked();
  });

  it('opens nothing for a volunteer, and drops the parameter', async () => {
    api.level = 1;
    api.managesAnyGroup = false;
    api.myGroups = [];
    show('/resurse?formular=8');
    await screen.findByRole('heading', { name: 'OSUBB', level: 2 });
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/resurse$/),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Resurse for BC', () => {
  it('offers the Organization Group too, as OSUBB', async () => {
    const user = userEvent.setup();
    api.level = 6;
    api.managesAnyGroup = true;
    api.manageRoles = true;
    show();
    await user.click(
      await screen.findByRole('button', { name: 'Resursă nouă' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Resursă nouă' });
    expect(
      await optionNames(
        user,
        within(dialog).getByRole('combobox', { name: 'Grup' }),
      ),
    ).toEqual(['OSUBB', 'Biroul Executiv', 'Imagine & PR', 'IT']);
    // A Group's Minimum Level is the floor of who sees its Resource.
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup' }),
      'Biroul Executiv',
    );
    const level = within(dialog).getByRole('combobox', { name: 'Cine o vede' });
    expect(level).toHaveTextContent('BCE');
    expect(await optionNames(user, level)).toEqual(['BCE', 'BC']);
  });
});

describe('Resurse for a BCE member with Grupuri preferate', () => {
  beforeEach(() => {
    api.level = 5;
    api.muted = new Set([6]);
  });

  it('opens on the preferred Groups, the rest behind the star', async () => {
    const user = userEvent.setup();
    show();
    const star = await screen.findByRole('button', {
      name: 'Doar grupurile preferate',
    });
    expect(star).toHaveAttribute('aria-pressed', 'true');
    await screen.findByRole('heading', { name: 'IT', level: 2 });
    expect(screen.queryByRole('heading', { name: 'Imagine & PR' })).toBeNull();
    expect(calls('resource_list')).toEqual([
      ['resource_list', { p_preferred: true }],
    ]);

    await user.click(star);
    expect(
      await screen.findByRole('heading', { name: 'Imagine & PR', level: 2 }),
    ).toBeVisible();
    expect(star).toHaveAttribute('aria-pressed', 'false');
    expect(calls('resource_list').at(-1)).toEqual([
      'resource_list',
      { p_preferred: false },
    ]);
  });

  it('says when the preferred Groups have no Resource', async () => {
    api.rows = [LOGO];
    show();
    expect(
      await screen.findByText('Nicio resursă în grupurile tale preferate.'),
    ).toBeVisible();
  });
});

describe('Resurse when the list cannot be read', () => {
  it('says so and reads again on Încearcă din nou', async () => {
    const user = userEvent.setup();
    const { supabase } = await import('../../lib/supabase');
    const spy = vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: null,
      error: { code: '500', message: 'down' },
    } as never);
    show();
    expect(
      await screen.findByText('Nu am putut încărca resursele.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(
      await screen.findByRole('heading', { name: 'OSUBB', level: 2 }),
    ).toBeVisible();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
