import { answered } from '../../test/postgrest-fake';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findFormattedText } from '../../test/formatted-text';
import { resetSupabaseMock, supabaseMock } from '../../test/supabase-mock';

const viewer = vi.hoisted(() => ({
  id: 'd0000000-0000-0000-0000-000000000001',
  bcOrModerator: false,
  /** BCE and above by live rank (seeLeadership); BC counts too. */
  bceRank: false,
  managesAnyGroup: false,
  groups: [] as { id: number; group_role: string; status: string }[],
}));

vi.mock('../../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../../test/supabase-mock')
  >('../../test/supabase-mock');
  return { supabase: supabaseClientMock };
});
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: viewer.id } },
    claims: { member_level: 3 },
  }),
}));
vi.mock('../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data:
      name === 'managesAnyGroup'
        ? viewer.managesAnyGroup
        : name === 'seeLeadership'
          ? viewer.bceRank || viewer.bcOrModerator
          : viewer.bcOrModerator,
  }),
}));
vi.mock('../../queries/my-groups', () => ({
  useMyGroupRoles: () => ({ data: viewer.groups }),
}));
vi.mock(
  '../../queries/member-card',
  () => import('../../test/member-card-mock'),
);

// R53: opening reads its Notifications by subject, so an "actualizat" notice
// is read even for a Member who had opened the item before (the read row
// already exists, so its trigger does not fire again).
const readAbout = vi.hoisted(() => vi.fn());
vi.mock('../../queries/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/notifications')>()),
  useReadNotificationsAbout: readAbout,
}));

// R67 (#1235): the Form an Announcement carries is read on its own; the
// block itself is ItemFormBlock's suite.
const carried = vi.hoisted(() => ({
  form: null as { formId: number; instanceId: number } | null,
  failed: false,
  refetch: vi.fn(),
}));
vi.mock('../../queries/form-answers', () => ({
  useAnnouncementForm: () => ({
    data: carried.failed ? undefined : carried.form,
    isPending: false,
    isError: carried.failed,
    error: carried.failed ? new Error('boom') : null,
    isFetching: false,
    refetch: carried.refetch,
  }),
  useFormInstanceView: () => ({ data: undefined, isPending: false }),
}));
// R69: the edit sheet reads the Groups to bound the Form picker; an empty
// map keeps every Form on offer and the shared select mock for the save.
vi.mock('../../queries/reference', async (importActual) => ({
  ...(await importActual<typeof import('../../queries/reference')>()),
  useGroups: () => ({ data: new Map() }),
}));
vi.mock('../../queries/forms', () => ({
  useForms: () => ({ data: [], isPending: false, isError: false }),
  useFormStates: () => ({ data: undefined }),
}));
vi.mock('../forms/ItemFormBlock', () => ({
  ItemFormBlock: ({
    instanceId,
    via,
  }: {
    instanceId: number;
    via: { kind: string; id: number };
  }) => (
    <section data-slot="item-form">
      loc {instanceId} prin {via.kind} {via.id}
    </section>
  ),
}));

import AnnouncementDetailsSheet from './AnnouncementDetailsSheet';

function renderSheet(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

beforeEach(() => {
  resetSupabaseMock();
  viewer.bcOrModerator = false;
  viewer.bceRank = false;
  viewer.managesAnyGroup = false;
  viewer.groups = [];
  carried.form = null;
  carried.failed = false;
  carried.refetch.mockReset();
});
import type { AnnouncementPresentation } from './announcements-presentation';

function presentation(
  overrides: Partial<AnnouncementPresentation> = {},
): AnnouncementPresentation {
  return {
    id: 1,
    title: 'Ședință extraordinară BC',
    body: 'Vineri la ora 18:00 în Aula Magna.\nPrezența tuturor coordonatorilor este obligatorie.',
    groupId: 1,
    group: { id: 1, name: 'OSUBB', short: 'OSUBB' },
    audience: 'org',
    audienceLabel: null,
    authorMember: null,
    priority: 'critical',
    pinned: true,
    links: [],
    publishedAt: '2026-09-18T15:00:00.000Z',
    publishedLabel: '18 septembrie 2026, 18:00',
    approvalStatus: 'approved',
    rejectionReason: null,
    deadline: null,
    expired: false,
    minLevel: 0,
    minLevelLabel: null,
    isRead: false,
    ...overrides,
  };
}

describe('AnnouncementDetailsSheet', () => {
  it('shows the Form the Announcement carries, through this Announcement (R67, #1235)', () => {
    carried.form = { formId: 7, instanceId: 31 };
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({ id: 4 })}
        onClose={vi.fn()}
      />,
    );
    expect(document.querySelector('[data-slot="item-form"]')).toHaveTextContent(
      'loc 31 prin announcement 4',
    );
  });

  it('shows no Form block on an Announcement without one (R67)', () => {
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({ id: 4 })}
        onClose={vi.fn()}
      />,
    );
    expect(document.querySelector('[data-slot="item-form"]')).toBeNull();
  });

  it('offers a retry when the placed Form cannot be read, never hiding it as if there were none (R67)', async () => {
    const user = userEvent.setup();
    carried.failed = true;
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({ id: 4 })}
        onClose={vi.fn()}
      />,
    );
    const failed = screen
      .getAllByRole('alert')
      .find((each) =>
        each.textContent?.includes('Nu am putut încărca formularul anunțului.'),
      );
    expect(failed).toBeDefined();
    await user.click(
      within(failed as HTMLElement).getByRole('button', {
        name: 'Încearcă din nou',
      }),
    );
    expect(carried.refetch).toHaveBeenCalled();
  });

  it("reads the Announcement's notifications when it opens, even one read before (R53)", () => {
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({ id: 7, isRead: true })}
        onClose={vi.fn()}
      />,
    );
    expect(readAbout).toHaveBeenLastCalledWith(['announcement:7']);
  });

  it('reads nothing while it is closed', () => {
    renderSheet(
      <AnnouncementDetailsSheet announcement={null} onClose={vi.fn()} />,
    );
    expect(readAbout).toHaveBeenLastCalledWith([]);
  });

  it('renders nothing when announcement is null', () => {
    const { container } = renderSheet(
      <AnnouncementDetailsSheet announcement={null} onClose={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders neutral fallback badge when department is unresolved and does not label it OSUBB', () => {
    const item = presentation({
      groupId: 99,
      group: { id: 99, name: 'Grup', short: 'GRUP' },
    });

    renderSheet(
      <AnnouncementDetailsSheet announcement={item} onClose={vi.fn()} />,
    );

    expect(screen.getByText('Grup')).toBeInTheDocument();
    expect(screen.queryByText('OSUBB')).not.toBeInTheDocument();
  });

  it('displays full announcement title, body, author, and date', () => {
    // #936: the author is created_by as a Member Card; no free-text byline.
    const item = presentation({
      authorMember: {
        memberId: 'd0000000-0000-0000-0000-000000000007',
        fullName: 'Cristina Șerban',
      },
    });

    renderSheet(
      <AnnouncementDetailsSheet announcement={item} onClose={vi.fn()} />,
    );

    // The sheet is titled by the Announcement itself (X11: one 19 px title).
    expect(
      screen.getByRole('dialog', { name: 'Ședință extraordinară BC' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Ședință extraordinară BC',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Vineri la ora 18:00 în Aula Magna/),
    ).toBeInTheDocument();
    expect(screen.getByText('Cristina Șerban')).toBeInTheDocument();
    expect(screen.getByText(/18 septembrie 2026/)).toBeInTheDocument();
  });

  it('reads the body as Formatted Text: bold, a list and its line breaks (R60)', () => {
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({
          body: 'Ne vedem **joi**.\nLa 18:00.\n\n- unu\n- doi',
        })}
        onClose={vi.fn()}
      />,
    );

    const sheet = screen.getByRole('dialog', {
      name: 'Ședință extraordinară BC',
    });
    expect(
      within(sheet).getByText('joi', { selector: 'strong' }),
    ).toBeVisible();
    expect(
      within(sheet)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['unu', 'doi']);
    const body = sheet.querySelector('.formatted-text');
    expect(body?.querySelector('br')).not.toBeNull();
    // The sheet no longer carries the text as a plain, pre-line string.
    expect(sheet.querySelector('.whitespace-pre-line')).toBeNull();
    expect(sheet).not.toHaveTextContent('**');
  });

  it('renders every Attached Link as "Deschide: <etichetă>" (R46)', () => {
    const item = presentation({
      links: [
        { label: 'Feedback formular', url: 'https://forms.gle/feedback' },
        { label: 'Program', url: 'https://osubb.ro/program' },
      ],
    });

    renderSheet(
      <AnnouncementDetailsSheet announcement={item} onClose={vi.fn()} />,
    );

    const formLink = screen.getByRole('link', {
      name: 'Deschide: Feedback formular (se deschide într-o filă nouă)',
    });
    expect(formLink).toHaveTextContent('Deschide: Feedback formular');
    expect(formLink).toHaveAttribute('href', 'https://forms.gle/feedback');
    expect(formLink).toHaveAttribute('target', '_blank');
    expect(formLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(
      screen.getByRole('link', { name: /^Deschide: Program/ }),
    ).toHaveAttribute('href', 'https://osubb.ro/program');
    // "Deschide formular" is retired.
    expect(screen.queryByText(/Deschide formular/)).toBeNull();
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', 'forms.gle/feedback'])(
    'renders no form link for a stored address that is not http(s): %s',
    (url) => {
      const item = presentation({
        links: [{ label: 'Feedback formular', url }],
      });

      renderSheet(
        <AnnouncementDetailsSheet announcement={item} onClose={vi.fn()} />,
      );

      expect(screen.queryByRole('link', { name: /Deschide/ })).toBeNull();
      expect(
        screen.queryByRole('list', { name: 'Linkuri atașate' }),
      ).toBeNull();
    },
  );

  it('shows the Group name, a local Audience and no Normal priority', () => {
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({
          priority: 'normal',
          group: { id: 2, name: 'Educațional', short: 'EDU' },
          audience: 'local',
          audienceLabel: 'Doar Educațional',
        })}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Educațional')).toBeInTheDocument();
    expect(screen.getByText('Doar Educațional')).toBeInTheDocument();
    expect(screen.queryByText('EDU')).not.toBeInTheDocument();
    expect(screen.queryByText('Normal')).not.toBeInTheDocument();
  });

  it('says so when a link names an Announcement the member cannot read', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={null}
        unavailable
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Anunț indisponibil' });
    expect(dialog).toHaveTextContent(
      'Acest anunț nu mai există sau nu îți este adresat.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Închide' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose when close button is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const item = presentation();

    renderSheet(
      <AnnouncementDetailsSheet announcement={item} onClose={onClose} />,
    );

    await user.click(screen.getByRole('button', { name: 'Închide' }));
    expect(onClose).toHaveBeenCalled();
  });
  describe('author and readers (R15)', () => {
    const author = {
      memberId: viewer.id,
      nickname: 'Ani',
      fullName: 'Ana Pop',
    };

    function answerReaders() {
      supabaseMock.rpc.mockReturnValue(
        answered({
          data: [
            { member_id: 'r1', read_at: '2026-09-20T09:30:00.000Z' },
            { member_id: 'r2', read_at: null },
          ],
          error: null,
        }),
      );
      supabaseMock.select.mockReturnValue({
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: 'r1',
              full_name: 'Radu Ilie',
              nickname: 'Radu',
              avatar_color: null,
            },
            {
              id: 'r2',
              full_name: 'Dana Moldovan',
              nickname: null,
              avatar_color: null,
            },
          ],
          error: null,
        }),
      });
    }

    it('names the author as a Member Card button', async () => {
      const user = userEvent.setup();
      supabaseMock.rpc.mockReturnValue(answered({ data: [], error: null }));
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={presentation({ authorMember: author })}
          onClose={vi.fn()}
        />,
      );

      await user.click(
        screen.getByRole('button', { name: 'Profilul membrului Ani' }),
      );
      expect(await screen.findByRole('dialog', { name: 'Ani' })).toBeVisible();
    });

    it('shows the author "Citit de x din y" and a dialog of readers, then the unread, each a Member Card button', async () => {
      const user = userEvent.setup();
      answerReaders();
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={presentation({ authorMember: author })}
          onClose={vi.fn()}
        />,
      );

      expect(await screen.findByText('Citit de 1 din 2')).toBeInTheDocument();
      expect(supabaseMock.rpc).toHaveBeenCalledWith('announcement_readers', {
        p_announcement_id: 1,
      });

      await user.click(
        screen.getByRole('button', { name: 'Vezi cine a citit' }),
      );
      const dialog = await screen.findByRole('dialog', {
        name: 'Cine a citit',
      });
      const read = within(dialog).getByRole('region', { name: 'Au citit (1)' });
      expect(
        within(read).getByRole('button', { name: 'Profilul membrului Radu' }),
      ).toBeInTheDocument();
      // Short, hour kept; the year only once 2026 is no longer this year.
      expect(read).toHaveTextContent(/20 sept\.( 2026)? · 12:30/);
      const unread = within(dialog).getByRole('region', {
        name: 'Nu au citit încă (1)',
      });
      await user.click(
        within(unread).getByRole('button', {
          name: 'Profilul membrului Dana Moldovan',
        }),
      );
      expect(
        await screen.findByRole('dialog', { name: 'Dana Moldovan' }),
      ).toBeVisible();
    });

    it('asks for a BC/Moderator and hides the line silently on PT404', async () => {
      viewer.bcOrModerator = true;
      supabaseMock.rpc.mockReturnValue(
        answered({
          data: null,
          error: { code: 'PT404', message: 'announcement_not_found' },
        }),
      );
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={presentation({
            authorMember: { memberId: 'someone-else', fullName: 'Ana Pop' },
          })}
          onClose={vi.fn()}
        />,
      );

      await waitFor(() =>
        expect(supabaseMock.rpc).toHaveBeenCalledWith('announcement_readers', {
          p_announcement_id: 1,
        }),
      );
      expect(screen.queryByText(/Citit de/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Vezi cine a citit' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Nu am putut/)).not.toBeInTheDocument();
    });

    it("asks for a Manager of a local Announcement's Origin", async () => {
      viewer.groups = [{ id: 1, group_role: 'manager', status: 'active' }];
      answerReaders();
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={presentation({
            audience: 'local',
            authorMember: { memberId: 'someone-else', fullName: 'Ana Pop' },
          })}
          onClose={vi.fn()}
        />,
      );

      expect(await screen.findByText('Citit de 1 din 2')).toBeInTheDocument();
    });

    it('never asks for an ordinary Member', () => {
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={presentation({
            audience: 'local',
            authorMember: { memberId: 'someone-else', fullName: 'Ana Pop' },
          })}
          onClose={vi.fn()}
        />,
      );

      expect(supabaseMock.rpc).not.toHaveBeenCalled();
      expect(screen.queryByText(/Citit de/)).not.toBeInTheDocument();
    });
  });

  describe('pin and unpin (#857)', () => {
    const local = (overrides: Partial<AnnouncementPresentation> = {}) =>
      presentation({
        groupId: 7,
        group: { id: 7, name: 'Educațional' },
        audience: 'local',
        pinned: false,
        ...overrides,
      });
    const org = (overrides: Partial<AnnouncementPresentation> = {}) =>
      presentation({
        group: { id: 1, name: 'OSUBB', isOrganization: true },
        pinned: false,
        ...overrides,
      });
    const pinButton = () =>
      screen.queryByRole('button', { name: /Fixează anunțul/ });

    it('shows no control to a Voluntar with no Group Role', () => {
      renderSheet(
        <AnnouncementDetailsSheet announcement={org()} onClose={vi.fn()} />,
      );
      expect(pinButton()).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /Anulează fixarea/ }),
      ).not.toBeInTheDocument();
    });

    it("shows none to a Responsible on another Group's Announcement", () => {
      viewer.managesAnyGroup = true;
      viewer.groups = [{ id: 9, group_role: 'responsible', status: 'active' }];
      renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );
      expect(pinButton()).not.toBeInTheDocument();
    });

    it("offers it to a Responsible of the Origin; on the Organization Group's to nobody below BC, its author included (#1042, R50)", () => {
      viewer.groups = [{ id: 7, group_role: 'responsible', status: 'active' }];
      const origin = renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );
      expect(pinButton()).toBeInTheDocument();
      origin.unmount();

      // A Group Role holder elsewhere may publish there, but manages only their own.
      viewer.groups = [{ id: 9, group_role: 'manager', status: 'active' }];
      const other = renderSheet(
        <AnnouncementDetailsSheet announcement={org()} onClose={vi.fn()} />,
      );
      expect(pinButton()).not.toBeInTheDocument();
      other.unmount();

      // The author still edits and deletes their own (R48), but only BC and
      // the Moderator pin an organisation-wide Announcement (R50).
      viewer.groups = [];
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={org({
            authorMember: { memberId: viewer.id, fullName: 'Eu' },
          })}
          onClose={vi.fn()}
        />,
      );
      expect(pinButton()).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Editează' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Șterge' })).toBeVisible();
    });

    it("lets a BCE member edit and pin another author's Organization Group Announcement, but not delete it (R68 #1268)", () => {
      viewer.bceRank = true;
      viewer.managesAnyGroup = true;
      viewer.groups = [{ id: 9, group_role: 'responsible', status: 'active' }];
      renderSheet(
        <AnnouncementDetailsSheet announcement={org()} onClose={vi.fn()} />,
      );
      expect(screen.getByRole('button', { name: 'Editează' })).toBeVisible();
      expect(pinButton()).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Șterge' }),
      ).not.toBeInTheDocument();
    });

    it('offers BC/Moderator "Anulează fixarea" on a pinned Announcement of any Group', () => {
      viewer.bcOrModerator = true;
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={local({ pinned: true })}
          onClose={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: /Anulează fixarea/ }),
      ).toBeInTheDocument();
    });

    it('pins by sending { pinned: true } for the id and says so', async () => {
      viewer.groups = [{ id: 7, group_role: 'manager', status: 'active' }];
      supabaseMock.select.mockResolvedValueOnce({
        data: [{ id: 1 }],
        error: null,
      });
      renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );

      await userEvent.click(
        screen.getByRole('button', { name: /Fixează anunțul/ }),
      );

      expect(supabaseMock.from).toHaveBeenCalledWith('announcements');
      expect(supabaseMock.update).toHaveBeenCalledWith({ pinned: true });
      expect(supabaseMock.eq).toHaveBeenCalledWith('id', 1);
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Anunțul a fost fixat.',
      );
    });

    it('shows the refusal when the server updates no row', async () => {
      viewer.groups = [{ id: 7, group_role: 'manager', status: 'active' }];
      supabaseMock.select.mockResolvedValueOnce({ data: [], error: null });
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={local({ pinned: true })}
          onClose={vi.fn()}
        />,
      );

      await userEvent.click(
        screen.getByRole('button', { name: /Anulează fixarea/ }),
      );

      expect(supabaseMock.update).toHaveBeenCalledWith({ pinned: false });
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Nu poți modifica acest anunț.',
      );
    });
  });

  describe('edit and delete (#930)', () => {
    const local = (overrides: Partial<AnnouncementPresentation> = {}) =>
      presentation({
        groupId: 7,
        group: { id: 7, name: 'Educațional' },
        audience: 'local',
        pinned: false,
        priority: 'normal',
        title: 'Recrutare toamnă',
        body: 'Detalii în formular.',
        authorMember: { memberId: viewer.id, fullName: 'Ana Pop' },
        ...overrides,
      });
    const editButton = () => screen.queryByRole('button', { name: 'Editează' });
    const deleteButton = () => screen.queryByRole('button', { name: 'Șterge' });

    it('hides both from a plain Member and from the author outside the set', () => {
      // The viewer wrote it (authorMember) but holds no Role on the Origin.
      viewer.groups = [{ id: 7, group_role: 'member', status: 'active' }];
      renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );
      expect(editButton()).not.toBeInTheDocument();
      expect(deleteButton()).not.toBeInTheDocument();
    });

    it('offers both to BC/Moderator and to a Manager inherited from above', () => {
      viewer.bcOrModerator = true;
      const { unmount } = renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );
      expect(editButton()).toBeInTheDocument();
      expect(deleteButton()).toBeInTheDocument();
      unmount();

      viewer.bcOrModerator = false;
      viewer.managesAnyGroup = true;
      // my_groups() lists the Origin with the Role held on its parent.
      viewer.groups = [
        { id: 2, group_role: 'manager', status: 'active' },
        { id: 7, group_role: 'manager', status: 'active' },
      ];
      renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );
      expect(editButton()).toBeInTheDocument();
      expect(deleteButton()).toBeInTheDocument();
    });

    it('opens the fields prefilled, the Origin read-only, and saves only what changed', async () => {
      const user = userEvent.setup();
      viewer.groups = [{ id: 7, group_role: 'responsible', status: 'active' }];
      supabaseMock.select.mockResolvedValueOnce({
        data: [{ id: 1 }],
        error: null,
      });
      renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );

      await user.click(screen.getByRole('button', { name: 'Editează' }));
      const sheet = await screen.findByRole('dialog', {
        name: 'Editează anunțul',
      });
      const title = within(sheet).getByRole('textbox', { name: 'Titlu' });
      expect(title).toHaveValue('Recrutare toamnă');
      expect(await findFormattedText('Mesaj', sheet)).toHaveTextContent(
        'Detalii în formular.',
      );
      // The Group and Audience are shown, never offered.
      expect(within(sheet).getByText('Educațional')).toBeInTheDocument();
      expect(within(sheet).getByText('Doar grupul')).toBeInTheDocument();
      expect(
        within(sheet).queryByRole('combobox', { name: /Grup de origine/ }),
      ).not.toBeInTheDocument();
      expect(
        within(sheet).queryByRole('radio', { name: 'Toată organizația' }),
      ).not.toBeInTheDocument();

      await user.clear(title);
      await user.type(title, 'Recrutare iarnă');
      await user.click(
        within(sheet).getByRole('button', { name: 'Salvează modificările' }),
      );

      expect(supabaseMock.update).toHaveBeenCalledWith({
        title: 'Recrutare iarnă',
      });
      expect(supabaseMock.eq).toHaveBeenCalledWith('id', 1);
      // No insert: an edit never fans out a new notification.
      expect(supabaseMock.insert).not.toHaveBeenCalled();
      expect(
        await screen.findByText('Anunțul a fost actualizat.'),
      ).toHaveAttribute('role', 'status');
    });

    it('says "Nu poți modifica acest anunț." when the server updates no row', async () => {
      const user = userEvent.setup();
      viewer.bcOrModerator = true;
      supabaseMock.select.mockResolvedValueOnce({ data: [], error: null });
      renderSheet(
        <AnnouncementDetailsSheet announcement={local()} onClose={vi.fn()} />,
      );

      await user.click(screen.getByRole('button', { name: 'Editează' }));
      const sheet = await screen.findByRole('dialog', {
        name: 'Editează anunțul',
      });
      await user.type(await findFormattedText('Mesaj', sheet), 'Mulțumim! ');
      await user.click(
        within(sheet).getByRole('button', { name: 'Salvează modificările' }),
      );

      expect(
        await within(sheet).findByText('Nu poți modifica acest anunț.'),
      ).toBeInTheDocument();
    });

    it('deletes after the confirmation and hands the sheet back', async () => {
      const user = userEvent.setup();
      const onDeleted = vi.fn();
      viewer.bcOrModerator = true;
      supabaseMock.select.mockResolvedValueOnce({
        data: [{ id: 1 }],
        error: null,
      });
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={local()}
          onClose={vi.fn()}
          onDeleted={onDeleted}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Șterge' }));
      const confirm = await screen.findByRole('dialog', {
        name: 'Ștergi anunțul?',
      });
      expect(confirm).toHaveTextContent('Membrii nu îl vor mai vedea.');
      expect(supabaseMock.delete).not.toHaveBeenCalled();

      await user.click(
        within(confirm).getByRole('button', { name: 'Șterge anunțul' }),
      );

      expect(supabaseMock.from).toHaveBeenCalledWith('announcements');
      expect(supabaseMock.delete).toHaveBeenCalled();
      expect(supabaseMock.eq).toHaveBeenCalledWith('id', 1);
      await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    });

    it('keeps it and says "Nu poți șterge acest anunț." on a refusal; Renunță deletes nothing', async () => {
      const user = userEvent.setup();
      const onDeleted = vi.fn();
      viewer.bcOrModerator = true;
      supabaseMock.select.mockResolvedValueOnce({ data: [], error: null });
      renderSheet(
        <AnnouncementDetailsSheet
          announcement={local()}
          onClose={vi.fn()}
          onDeleted={onDeleted}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Șterge' }));
      let confirm = await screen.findByRole('dialog', {
        name: 'Ștergi anunțul?',
      });
      await user.click(
        within(confirm).getByRole('button', { name: 'Șterge anunțul' }),
      );
      expect(await within(confirm).findByRole('alert')).toHaveTextContent(
        'Nu poți șterge acest anunț.',
      );
      expect(onDeleted).not.toHaveBeenCalled();

      await user.click(
        within(confirm).getByRole('button', { name: 'Renunță' }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Ștergi anunțul?' }),
        ).not.toBeInTheDocument(),
      );

      supabaseMock.delete.mockClear();
      await user.click(screen.getByRole('button', { name: 'Șterge' }));
      confirm = await screen.findByRole('dialog', { name: 'Ștergi anunțul?' });
      await user.click(
        within(confirm).getByRole('button', { name: 'Renunță' }),
      );
      expect(supabaseMock.delete).not.toHaveBeenCalled();
    });
  });
});

describe('AnnouncementDetailsSheet — approval (spec 2026-10-11)', () => {
  it('shows the reason a rejected Announcement was refused', () => {
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({
          approvalStatus: 'rejected',
          rejectionReason: 'Lipsesc datele de contact.',
        })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Respins')).toBeInTheDocument();
    expect(screen.getByText('Motivul respingerii')).toBeInTheDocument();
    expect(screen.getByText('Lipsesc datele de contact.')).toBeInTheDocument();
  });

  it('shows the pending badge and no reason block while BC decides', () => {
    renderSheet(
      <AnnouncementDetailsSheet
        announcement={presentation({ approvalStatus: 'pending' })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('În așteptare')).toBeInTheDocument();
    expect(screen.queryByText('Motivul respingerii')).toBeNull();
  });
});
