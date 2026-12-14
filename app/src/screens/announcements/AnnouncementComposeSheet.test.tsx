import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findFormattedText } from '../../test/formatted-text';
import { chooseOption, optionNames } from '../../test/select';
import type { MyGroup } from '../../queries/my-groups';
import type { Group } from '../../queries/reference';

const mock = vi.hoisted(() => ({
  capabilities: vi.fn(),
  roles: vi.fn(),
  groups: vi.fn(),
  create: vi.fn(),
  readsEverything: false,
  liveCapabilities: undefined as unknown,
  formsLoad: 'ready' as 'ready' | 'loading' | 'failed',
  /** R69: add a Form of Echipa A (Group 2), placeable only there and below. */
  groupForm: false,
}));
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'member-1' } },
    claims: { member_level: 3 },
  }),
}));
vi.mock('../../lib/capabilities', () => ({
  // The receipt refetches the live rank after a save; by default the refetch
  // reads what the cache holds, and mock.liveCapabilities overrides it.
  useCapabilities: (...args: unknown[]) => {
    const result = mock.capabilities(...args) as { data?: unknown };
    return {
      ...result,
      refetch: async () =>
        mock.liveCapabilities === 'failed'
          ? { isSuccess: false, data: result?.data }
          : {
              isSuccess: true,
              data: mock.liveCapabilities ?? result?.data,
            },
    };
  },
  useCapability: (name: string) => ({
    data: name === 'manageRoles' && mock.readsEverything,
  }),
}));
// R67 (#1235): the Forms a Group Manager may put on the Announcement.
vi.mock('../../queries/forms', () => {
  const forms = [
    {
      id: 7,
      title: 'Feedback după eveniment',
      description: null,
      instanceMode: 'separate',
      minLevel: 0,
      archivedAt: null,
      updatedAt: '2026-12-01T10:00:00Z',
      questionCount: 3,
      groupId: 1,
      groupName: 'Organizația',
      organization: true,
    },
    {
      id: 9,
      title: 'Chestionar anual',
      description: null,
      instanceMode: 'single',
      minLevel: 0,
      archivedAt: null,
      updatedAt: '2026-12-01T10:00:00Z',
      questionCount: 5,
      groupId: 1,
      groupName: 'Organizația',
      organization: true,
    },
    {
      id: 11,
      title: 'Formular vechi',
      description: null,
      instanceMode: 'separate',
      minLevel: 0,
      archivedAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-01T10:00:00Z',
      questionCount: 2,
      groupId: 1,
      groupName: 'Organizația',
      organization: true,
    },
  ];
  return {
    // R69: BC writes every Form, so reads every single set; below, none.
    useFormStates: () => ({
      data: mock.readsEverything
        ? new Map(
            forms.map((each) => [
              each.id,
              { locked: false, inUse: false, places: [] },
            ]),
          )
        : new Map(),
    }),
    useForms: () =>
      mock.formsLoad === 'ready'
        ? {
            data: mock.groupForm
              ? [
                  ...forms,
                  {
                    ...forms[0],
                    id: 15,
                    title: 'Feedback Echipa A',
                    groupId: 2,
                    groupName: 'Echipa A',
                    organization: false,
                  },
                  // Its writers read it at any Level; placing asks Level 5.
                  {
                    ...forms[0],
                    id: 16,
                    title: 'Doar BCE',
                    minLevel: 5,
                    groupId: 2,
                    groupName: 'Echipa A',
                    organization: false,
                  },
                ]
              : forms,
            isPending: false,
            isError: false,
          }
        : {
            data: undefined,
            isPending: mock.formsLoad === 'loading',
            isError: mock.formsLoad === 'failed',
          },
  };
});
vi.mock('../../queries/my-groups', () => ({ useMyGroupRoles: mock.roles }));
vi.mock('../../queries/reference', () => ({ useGroups: mock.groups }));
vi.mock('../../queries/announcements', () => ({
  useCreateAnnouncement: mock.create,
}));

import {
  bucharestDayKey,
  bucharestWallTimeToIso,
} from '../../lib/calendar-time';
import { pickDate } from '../../test/date-picker';
import AnnouncementComposeSheet from './AnnouncementComposeSheet';
import { announcementOrigins } from './announcement-origins';

function group(
  id: number,
  name: string,
  path: number[],
  organization = false,
): Group {
  return {
    id,
    name,
    short: name,
    color: null,
    category: organization ? 'organization' : 'team',
    path,
    parent_id: path.length > 1 ? (path[path.length - 2] ?? null) : null,
    min_level: 0,
    status: 'active',
    is_organization: organization,
  };
}
function role(g: Group, groupRole: string): MyGroup {
  return {
    id: g.id,
    name: g.name,
    short: g.short ?? '',
    color: '',
    category: g.category,
    path: g.path,
    min_level: g.min_level,
    status: g.status,
    is_organization: g.is_organization,
    group_role: groupRole,
    explicit: true,
    automatic: false,
  };
}
const organization = group(1, 'OSUBB', [1], true);
const team = group(2, 'Echipa A', [1, 2]);
const child = group(3, 'Proiect A', [1, 2, 3]);
const unrelated = group(4, 'Echipa B', [1, 4]);
const allGroups = [organization, team, child, unrelated];
const responsibleRoles = [
  role(organization, 'member'),
  role(team, 'responsible'),
  role(child, 'responsible'),
];

// Typing a whole draft with user-event takes seconds on a loaded runner.
vi.setConfig({ testTimeout: 15_000 });

/**
 * The 15th of a month near today, as a picker value: one press of "Luna
 * următoare" / "Luna anterioară" away, where a fixed far date is dozens.
 */
function nearDate(months: number, time: string) {
  const [year = 1970, month = 1] = (bucharestDayKey(new Date()) ?? '')
    .split('-')
    .map(Number);
  const day = new Date(Date.UTC(year, month - 1 + months, 15));
  return `${day.toISOString().slice(0, 10)}T${time}`;
}

/** R71: every Announcement has a Termen; a test about something else picks next month's. */
const TERMEN = nearDate(1, '23:59');
async function setTermen(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
) {
  await pickDate(
    user,
    within(dialog).getByLabelText('Termen — ora României'),
    TERMEN,
  );
}

describe('Announcement composer', () => {
  const mutateAsync = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    mock.readsEverything = false;
    mock.liveCapabilities = undefined;
    mock.formsLoad = 'ready';
    mock.groupForm = false;
    mock.capabilities.mockReturnValue({
      data: { managesAnyGroup: true, createTopLevelGroups: false },
    });
    mock.roles.mockReturnValue({
      data: responsibleRoles,
      isPending: false,
      isError: false,
    });
    mock.groups.mockReturnValue({
      data: new Map(allGroups.map((g) => [g.id, g])),
      isPending: false,
      isError: false,
    });
    mock.create.mockReturnValue({ mutateAsync, isPending: false });
    mutateAsync.mockResolvedValue(undefined);
  });

  it('offers a Responsible only their Team, inherited Child, and Organization Origin', () => {
    expect(
      announcementOrigins(allGroups, responsibleRoles, false).map(
        (g) => g.name,
      ),
    ).toEqual(['OSUBB', 'Echipa A', 'Proiect A']);
    expect(
      announcementOrigins(allGroups, responsibleRoles, true).map((g) => g.name),
    ).toEqual(['OSUBB', 'Echipa A', 'Echipa B', 'Proiect A']);
  });

  it('posts the selected Origin and organization Audience without requesting a returned row', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    // The list holds only the Groups the author may publish from.
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    expect(
      (await screen.findAllByRole('option')).map(
        (option) => option.textContent,
      ),
    ).toEqual(['OSUBB', 'Echipa A', 'Proiect A']);
    await user.click(screen.getByRole('option', { name: 'Echipa A' }));
    await user.click(
      within(dialog).getByRole('radio', { name: 'Toată organizația' }),
    );
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ședință',
        body: 'Vineri la 18:00',
        group_id: 2,
        audience: 'org',
        // The Termen read in Romania (#909); one is required (R71).
        deadline: bucharestWallTimeToIso(TERMEN),
        // Everyone in the Audience unless a Minimum Level is chosen (#909).
        min_level: 0,
      }),
    );
    // The server stamps the author and the date (security pass M1).
    expect(mutateAsync.mock.calls[0]?.[0]).not.toHaveProperty('created_by');
    expect(mutateAsync.mock.calls[0]?.[0]).not.toHaveProperty('published_at');
    // A level-3 writer speaking to the whole organisation: the server leaves
    // the row pending, and the receipt says so (spec 2026-10-11).
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Anunțul așteaptă aprobarea BC.',
    );
  });

  it('says the Announcement is published when it stays in its own Group (spec 2026-10-11)', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'Echipa A' }));
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ group_id: 2, audience: 'local' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Anunțul a fost publicat.',
    );
  });

  it('says the Announcement waits for BC when its Origin is the Organization Group (spec 2026-10-11)', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'OSUBB' }));
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ group_id: 1 }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Anunțul așteaptă aprobarea BC.',
    );
  });

  it('says a live BCE member published it at once, whatever the token says (R68 #1268)', async () => {
    // The token still says level 3; the live rank (my_capabilities) is BCE.
    mock.capabilities.mockReturnValue({
      data: {
        managesAnyGroup: true,
        createTopLevelGroups: false,
        seeLeadership: true,
      },
    });
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'OSUBB' }));
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Anunțul a fost publicat.',
    );
  });

  it('says it waits for BC when the live rank fell below BCE after the page cached it (R68 #1268)', async () => {
    mock.capabilities.mockReturnValue({
      data: {
        managesAnyGroup: true,
        createTopLevelGroups: false,
        seeLeadership: true,
      },
    });
    mock.liveCapabilities = {
      managesAnyGroup: true,
      createTopLevelGroups: false,
      seeLeadership: false,
    };
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'OSUBB' }));
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Anunțul așteaptă aprobarea BC.',
    );
  });

  it('says only that it was sent when the live rank cannot be read after the save (R68 #1268)', async () => {
    mock.capabilities.mockReturnValue({
      data: {
        managesAnyGroup: true,
        createTopLevelGroups: false,
        seeLeadership: true,
      },
    });
    mock.liveCapabilities = 'failed';
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'OSUBB' }));
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Anunțul a fost trimis.',
    );
  });

  it('offers Fixează anunțul below BC only for a local Announcement of a Group (R50)', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    const pin = () =>
      within(dialog).queryByRole('checkbox', { name: 'Fixează anunțul' });
    expect(pin()).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'OSUBB' }));
    expect(pin()).toBeNull();

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
    );
    await user.click(await screen.findByRole('option', { name: 'Echipa A' }));
    expect(pin()).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('radio', { name: 'Toată organizația' }),
    );
    expect(pin()).toBeNull();
  });

  it('is a form sheet: segmented Audiență and Prioritate, the Termen picker, a pinned footer and no boxed links', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    expect(dialog).toHaveAttribute('data-slot', 'form-sheet');

    const audience = within(dialog).getByRole('radiogroup', {
      name: 'Audiență',
    });
    expect(audience).toHaveAttribute('data-slot', 'segmented-radio');
    expect(
      within(audience).getByRole('radio', { name: 'Doar grupul' }),
    ).toBeChecked();
    const priority = within(dialog).getByRole('radiogroup', {
      name: 'Prioritate',
    });
    expect(priority).toHaveAttribute('data-slot', 'segmented-radio');
    expect(
      within(priority)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Normală', 'Importantă', 'Critică']);
    expect(
      within(priority).getByRole('radio', { name: 'Normală' }),
    ).toBeChecked();

    expect(
      within(dialog).getByLabelText('Termen — ora României'),
    ).toHaveAttribute('data-slot', 'date-picker');
    expect(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
    ).toHaveAttribute('data-slot', 'input');
    expect(
      (await findFormattedText('Mesaj', dialog)).closest('[data-slot]'),
    ).toHaveAttribute('data-slot', 'formatted-text-input');
    expect(
      within(dialog).getByRole('checkbox', { name: 'Fixează anunțul' }),
    ).not.toBeChecked();

    const publish = within(dialog).getByRole('button', {
      name: 'Publică anunțul',
    });
    expect(publish.parentElement).toHaveAttribute('data-pinned', 'true');
    expect(publish.previousElementSibling).toHaveTextContent('Renunță');
    // The links are a section of the form, not a box inside it.
    const links = within(dialog).getByRole('group', {
      name: /Linkuri atașate/,
    });
    expect(links.parentElement?.tagName).toBe('FORM');
  });

  it('sends the Prioritate chosen in the segmented control', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Ședință',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Vineri la 18:00',
    );
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await user.click(within(dialog).getByRole('radio', { name: 'Importantă' }));
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ priority: 'important', audience: 'local' }),
    );
  });

  async function draftWithTermen(termen: string) {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Înscrieri',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Formularul se închide vineri.',
    );
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await pickDate(
      user,
      within(dialog).getByLabelText('Termen — ora României'),
      termen,
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    return dialog;
  }

  it('sends an optional Termen read in Romania (#909)', async () => {
    const termen = nearDate(1, '23:59');
    await draftWithTermen(termen);
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ deadline: bucharestWallTimeToIso(termen) }),
    );
    expect(mutateAsync.mock.calls[0]?.[0].deadline).toMatch(
      /T2[01]:59:00\.000Z$/,
    );
  });

  it('offers "Cine îl vede" by Role name up to the author\'s level and sends it (#909)', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    const picker = within(dialog).getByRole('combobox', {
      name: 'Cine îl vede',
    });
    expect(picker).toHaveAttribute('data-value', '0');
    await user.click(picker);
    expect(
      (await screen.findAllByRole('option')).map(
        (option) => option.textContent,
      ),
    ).toEqual([
      'Recrut',
      'Voluntar',
      'Voluntar Activ',
      'Voluntar cu Drept de Vot',
    ]);
    await user.keyboard('{Escape}');
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Adunare',
    );
    await user.type(
      await findFormattedText('Mesaj', dialog),
      'Doar pentru votanți.',
    );
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await chooseOption(user, picker, 'Voluntar cu Drept de Vot');
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ min_level: 3 }),
    );
  });

  it('refuses to publish without a Termen (R71)', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Fără termen',
    );
    await user.type(await findFormattedText('Mesaj', dialog), 'Corp.');
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(
      within(dialog).getByLabelText('Termen — ora României'),
    ).toHaveAccessibleDescription('Alege termenul.');
  });

  it('refuses a Termen in the past under its field (#909, R8)', async () => {
    const dialog = await draftWithTermen(nearDate(-1, '10:00'));
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText('Termenul nu poate fi în trecut.'),
    ).toBeInTheDocument();
  });

  it('explains a database refusal without losing the draft', async () => {
    mutateAsync.mockRejectedValue({ code: '42501' });
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Titlu',
    );
    await user.type(await findFormattedText('Mesaj', dialog), 'Mesaj');
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Nu ai permisiunea',
    );
    expect(within(dialog).getByRole('textbox', { name: 'Titlu' })).toHaveValue(
      'Titlu',
    );
  });

  it('puts a server refusal of the Mesaj under it (R60)', async () => {
    mutateAsync.mockRejectedValue({ code: 'PT400', message: 'body_too_long' });
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Titlu',
    );
    const message = await findFormattedText('Mesaj', dialog);
    await user.type(message, 'Mesaj');
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );

    await waitFor(() =>
      expect(message).toHaveAccessibleDescription(
        /Mesajul are cel mult 4000 de caractere\./,
      ),
    );
    expect(message).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(message).toHaveFocus());
  });

  it('does not call the Origin missing while its list is open', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    const origin = within(dialog).getByRole('combobox', {
      name: 'Grup de origine',
    });
    expect(origin).toHaveTextContent('Alege grupul');
    // Opening moves focus into the list: the member has not left the field.
    await user.click(origin);
    await screen.findByRole('option', { name: 'Echipa A' });
    expect(origin).not.toHaveAttribute('aria-invalid');
    // Closing it without a choice and moving on is leaving it empty.
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('textbox', { name: 'Titlu' }));
    expect(origin).toHaveAttribute('aria-invalid', 'true');
  });

  it('rejects whitespace-only content and incomplete or non-web form links', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    const title = within(dialog).getByRole('textbox', { name: 'Titlu' });
    const message = await findFormattedText('Mesaj', dialog);
    const publish = within(dialog).getByRole('button', {
      name: 'Publică anunțul',
    });
    await user.type(title, '   ');
    await user.type(message, 'Text');
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await user.click(publish);
    expect(title).toHaveAccessibleDescription('Scrie titlul.');
    expect(title).toHaveFocus();
    expect(mutateAsync).not.toHaveBeenCalled();
    await user.clear(title);
    await user.type(title, 'Anunț');
    // R46: links are added one row at a time.
    await user.click(
      within(dialog).getByRole('button', { name: 'Adaugă link' }),
    );
    const formName = within(dialog).getByRole('textbox', {
      name: 'Etichetă link 1',
    });
    const formUrl = within(dialog).getByRole('textbox', {
      name: 'Adresă link 1',
    });
    await user.type(formName, 'Formular');
    await user.click(publish);
    expect(formUrl).toHaveAccessibleDescription(
      /Scrie adresa linkului sau lasă linkul gol\./,
    );
    await user.type(formUrl, 'ftp://example.com');
    await user.click(publish);
    expect(formUrl).toHaveAccessibleDescription(
      /Adresa trebuie să înceapă cu http:\/\/ sau https:\/\/\./,
    );
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('hides publishing when the server capability says no', () => {
    mock.capabilities.mockReturnValue({
      data: { managesAnyGroup: false, createTopLevelGroups: false },
    });
    render(<AnnouncementComposeSheet />);
    expect(
      screen.queryByRole('button', { name: 'Anunț nou' }),
    ).not.toBeInTheDocument();
  });

  it('closes on Escape and returns keyboard focus to the compose button', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    const trigger = screen.getByRole('button', { name: 'Anunț nou' });
    await user.click(trigger);
    expect(
      screen.getByRole('dialog', { name: 'Anunț nou' }),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: 'Anunț nou' }),
    ).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('has accessible form labels and no structural axe violations', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const result = await axe.run(document.body, {
      runOnly: [
        'label',
        'aria-required-attr',
        'aria-valid-attr',
        'aria-dialog-name',
        'button-name',
      ],
    });
    expect(result.violations).toEqual([]);
  });
});

describe('Announcement composer and its Form (R67, #1235)', () => {
  const mutateAsync = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    mock.readsEverything = false;
    mock.formsLoad = 'ready';
    mock.groupForm = false;
    mock.capabilities.mockReturnValue({
      data: { managesAnyGroup: true, createTopLevelGroups: false },
    });
    mock.roles.mockReturnValue({
      data: responsibleRoles,
      isPending: false,
      isError: false,
    });
    mock.groups.mockReturnValue({
      data: new Map(allGroups.map((g) => [g.id, g])),
      isPending: false,
      isError: false,
    });
    mock.create.mockReturnValue({ mutateAsync, isPending: false });
    mutateAsync.mockResolvedValue(undefined);
  });

  async function fillAndPublish(
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ) {
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Titlu' }),
      'Feedback',
    );
    await user.type(await findFormattedText('Mesaj', dialog), 'Spune-ne.');
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Grup de origine' }),
      'Echipa A',
    );
    await setTermen(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: 'Publică anunțul' }),
    );
  }

  it('offers the Forms not archived, says a single set goes to BC, and sends the one chosen', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    const picker = within(dialog).getByRole('combobox', {
      name: 'Formular (opțional)',
    });
    expect(picker).toHaveTextContent('Fără formular');
    expect(await optionNames(user, picker)).toEqual([
      'Fără formular',
      'Feedback după evenimentRăspunsuri separate pe fiecare loc',
      'Chestionar anualUn singur set de răspunsuri · doar BC',
    ]);

    await chooseOption(user, picker, /^Chestionar anual/);
    expect(dialog).toHaveTextContent('Răspunsurile merg la BC.');
    expect(dialog).toHaveTextContent(
      'le citesc doar BC și Moderatorul. Tu nu le vei vedea.',
    );
    await chooseOption(user, picker, /^Feedback după eveniment/);
    expect(dialog).toHaveTextContent('Răspunsuri separate.');
    expect(dialog).toHaveTextContent(
      'Răspunsurile de aici sunt doar ale acestui anunț.',
    );
    expect(dialog).not.toHaveTextContent('Răspunsurile merg la BC.');

    // Publishing from Echipa A: an Organization Form reaches it too.
    await fillAndPublish(user, dialog);
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ group_id: 2, form_id: 7 }),
    );
  });

  it('tells BC a single set is theirs to read, without "Tu nu le vei vedea"', async () => {
    const user = userEvent.setup();
    mock.readsEverything = true;
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await chooseOption(
      user,
      within(dialog).getByRole('combobox', { name: 'Formular (opțional)' }),
      /^Chestionar anual/,
    );
    expect(dialog).toHaveTextContent('Răspunsurile merg la BC.');
    expect(dialog).not.toHaveTextContent('Tu nu le vei vedea.');
  });

  it('offers a Group’s Form only in its Group and below, and takes it off when the Origin leaves its reach (R69)', async () => {
    const user = userEvent.setup();
    mock.groupForm = true;
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    const origin = within(dialog).getByRole('combobox', {
      name: 'Grup de origine',
    });
    const picker = within(dialog).getByRole('combobox', {
      name: 'Formular (opțional)',
    });
    await chooseOption(user, origin, 'Proiect A');
    const offered = await optionNames(user, picker);
    expect(offered).toContain(
      'Feedback Echipa ARăspunsuri separate pe fiecare loc',
    );
    // The author is at Level 3: a Form for Level 5 is not theirs to place.
    expect(offered.filter((name) => name.startsWith('Doar BCE'))).toEqual([]);
    await chooseOption(user, picker, /^Feedback Echipa A/);
    expect(picker).toHaveTextContent('Feedback Echipa A');

    // OSUBB is above Echipa A: the Form is taken off, saying which and why.
    await chooseOption(user, origin, 'OSUBB');
    await waitFor(() => expect(picker).toHaveTextContent('Fără formular'));
    expect(dialog).toHaveTextContent(
      'Formularul a fost scos. „Feedback Echipa A” aparține altui grup și nu poate fi pus în grupul ales. Alege alt formular sau alt grup.',
    );
    expect(
      (await optionNames(user, picker)).filter((name) =>
        name.startsWith('Feedback Echipa A'),
      ),
    ).toEqual([]);
    // The Organization's Forms stay on offer anywhere.
    await chooseOption(user, picker, /^Feedback după eveniment/);
    expect(dialog).not.toHaveTextContent('Formularul a fost scos.');
    await fillAndPublish(user, dialog);
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ group_id: 2, form_id: 7 }),
    );
  });

  it('sends no Form when none is chosen', async () => {
    const user = userEvent.setup();
    render(<AnnouncementComposeSheet />);
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    await fillAndPublish(
      user,
      screen.getByRole('dialog', { name: 'Anunț nou' }),
    );
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ form_id: null }),
    );
  });

  it('opens from Postează în Anunțuri with the Form chosen, says so, and publishes nothing until saved', async () => {
    const user = userEvent.setup();
    const used = vi.fn();
    render(<AnnouncementComposeSheet presetFormId={7} onPresetUsed={used} />);
    const dialog = await screen.findByRole('dialog', { name: 'Anunț nou' });
    expect(used).toHaveBeenCalledTimes(1);
    expect(
      within(dialog).getByRole('combobox', { name: 'Formular (opțional)' }),
    ).toHaveTextContent('Feedback după eveniment');
    expect(dialog).toHaveTextContent(
      'Din Formulare: „Feedback după eveniment” e deja ales. Nimic nu se publică până nu salvezi anunțul.',
    );
    expect(mutateAsync).not.toHaveBeenCalled();

    await fillAndPublish(user, dialog);
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ form_id: 7 }),
    );
  });

  it('still opens Anunț nou when the Forms cannot be read, and says why none is chosen', async () => {
    mock.formsLoad = 'failed';
    const used = vi.fn();
    render(<AnnouncementComposeSheet presetFormId={7} onPresetUsed={used} />);
    const dialog = await screen.findByRole('dialog', { name: 'Anunț nou' });
    expect(used).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveTextContent('Nu am putut încărca formularele.');
    expect(
      within(dialog).getByRole('combobox', { name: 'Formular (opțional)' }),
    ).toHaveTextContent('Fără formular');
  });

  it('keeps what was written while the Forms loaded, and only sets the Form', async () => {
    const user = userEvent.setup();
    mock.formsLoad = 'loading';
    const used = vi.fn();
    const { rerender } = render(
      <AnnouncementComposeSheet presetFormId={7} onPresetUsed={used} />,
    );
    expect(used).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Anunț nou' }));
    const dialog = screen.getByRole('dialog', { name: 'Anunț nou' });
    await user.type(within(dialog).getByLabelText('Titlu'), 'Feedback Gala');

    mock.formsLoad = 'ready';
    rerender(<AnnouncementComposeSheet presetFormId={7} onPresetUsed={used} />);
    await waitFor(() => expect(used).toHaveBeenCalledTimes(1));
    expect(within(dialog).getByLabelText('Titlu')).toHaveValue('Feedback Gala');
    expect(
      within(dialog).getByRole('combobox', { name: 'Formular (opțional)' }),
    ).toHaveTextContent('Feedback după eveniment');
  });

  it('chooses nothing from a link to a Form no longer on offer', () => {
    const used = vi.fn();
    render(<AnnouncementComposeSheet presetFormId={99} onPresetUsed={used} />);
    expect(used).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('dialog', { name: 'Anunț nou' }),
    ).not.toBeInTheDocument();
  });

  it('drops the preset quietly for someone who may not publish', () => {
    mock.capabilities.mockReturnValue({
      data: { managesAnyGroup: false, createTopLevelGroups: false },
    });
    const used = vi.fn();
    render(<AnnouncementComposeSheet presetFormId={7} onPresetUsed={used} />);
    expect(used).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('dialog', { name: 'Anunț nou' }),
    ).not.toBeInTheDocument();
  });
});
