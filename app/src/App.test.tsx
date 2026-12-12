import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ useAuth: vi.fn() }));
/* The server capability row (`my_capabilities()`), per test: `granted` lists
   the capabilities that are true; `pending` holds the row back. */
const capabilities = vi.hoisted(() => ({
  granted: new Set<string>(),
  pending: false,
}));
vi.mock('./lib/capabilities', () => {
  const row = () =>
    Object.fromEntries(
      EVERY_CAPABILITY.map((name) => [name, capabilities.granted.has(name)]),
    );
  return {
    useCapability: (name: string) =>
      capabilities.pending
        ? { isPending: true, data: undefined }
        : { isPending: false, data: capabilities.granted.has(name) },
    useCapabilities: (select?: (row: Record<string, boolean>) => unknown) =>
      capabilities.pending
        ? { isPending: true, data: undefined }
        : { isPending: false, data: select ? select(row()) : row() },
  };
});
const EVERY_CAPABILITY = vi.hoisted(() => [
  'managesAnyGroup',
  'manageTasks',
  'seeDirectory',
  'seeLeadership',
  'manageRoles',
  'provisionMembers',
  'createTopLevelGroups',
  'administer',
  'manageDeals',
  'manageDealsTeam',
  'pickDealsCoordinator',
]);
function grant(...names: string[]) {
  capabilities.granted = new Set(names);
}
vi.mock('./lib/auth', () => ({ useAuth: auth.useAuth }));
vi.mock('./components/shell/AppShell', async () => {
  const { Outlet } =
    await vi.importActual<typeof import('react-router')>('react-router');
  return { default: () => <Outlet /> };
});
vi.mock('./screens/login/LoginScreen', () => ({
  default: ({ initialEmail }: { initialEmail?: string }) => (
    <>
      <h1>Login screen</h1>
      <p>Prefilled: {initialEmail || '(none)'}</p>
    </>
  ),
}));
vi.mock('./screens/login/AuthCallback', () => ({
  default: () => <h1>Auth callback</h1>,
}));
vi.mock('./screens/login/AuthConfirm', () => ({
  default: () => <h1>Auth confirm</h1>,
}));
vi.mock('./screens/no-profile/NoProfileScreen', () => ({
  default: () => <h1>No profile screen</h1>,
}));
vi.mock('./screens/volunteers/VolunteersScreen', () => ({
  default: () => <h1>Voluntari</h1>,
}));
// The Administrare layout is real: its tab bar and its landing redirect are
// what these routes test. Each tab page is a stand-in.
vi.mock('./screens/administrare/AdminMembersTab', () => ({
  default: () => <h2>Membri tab</h2>,
}));
vi.mock('./screens/administrare/AdminGroupsTab', () => ({
  default: () => <h2>Grupuri tab</h2>,
}));
vi.mock('./screens/administrare/RolePanel', () => ({
  RolePanel: () => <h2>Roluri tab</h2>,
}));
vi.mock('./screens/administrare/AdminApplicationsTab', () => ({
  default: () => <h2>Cereri de aderare tab</h2>,
}));
// Whether Cereri de aderare can hold anything reads Groups; routing does not.
vi.mock('./screens/administrare/applications-tab', () => ({
  useApplicationsTabShown: () => true,
  usePendingApplicationCount: () => 0,
  applicationCount: (count: number) => `${count} cereri`,
}));
vi.mock('./screens/administrare/PrivacyPanel', () => ({
  PrivacyPanel: () => <h2>Confidențialitate tab</h2>,
}));
vi.mock('./screens/administrare/AdminSettingsTab', () => ({
  default: () => <h2>Setări tab</h2>,
}));
vi.mock('./screens/deals/DealsAdminTab', () => ({
  default: () => <h2>OSUBB Deals tab</h2>,
}));
vi.mock('./screens/groups/GroupsScreen', () => ({
  default: () => <h1>Grupuri screen</h1>,
}));
vi.mock('./screens/resources/ResourcesScreen', () => ({
  default: () => <h1>Resurse screen</h1>,
}));
vi.mock('./screens/groups/MemberGroupScreen', () => ({
  default: () => <h1>Member Group screen</h1>,
}));
vi.mock('./screens/administrare/MemberScreen', () => ({
  default: () => <h1>Membru screen</h1>,
}));
/* Counts mounts: moving between Groups must start a fresh screen (#844). */
const groupScreen = vi.hoisted(() => ({ mounts: 0 }));
vi.mock('./screens/administrare/GroupScreen', async () => {
  const { useState } = await vi.importActual<typeof import('react')>('react');
  return {
    default: function GroupScreenStub() {
      useState(() => (groupScreen.mounts += 1));
      return <h1>Grup screen</h1>;
    },
  };
});
vi.mock('./screens/administrare/portofoliu/PortofoliuInterneScreen', () => ({
  default: () => <h2>Portofoliu Interne tab</h2>,
}));
vi.mock('./screens/administrare/formulare/FormulareTab', () => ({
  default: () => <h2>Formulare tab</h2>,
}));
vi.mock('./screens/administrare/formulare/FormEditorScreen', () => ({
  default: () => <h1>Form editor screen</h1>,
}));
vi.mock('./screens/forms/FormAnswerScreen', () => ({
  default: () => <h1>Form answer screen</h1>,
}));
vi.mock('./screens/forms/FormResponsesScreen', () => ({
  default: () => <h1>Form responses screen</h1>,
}));
vi.mock('./screens/calendar/presence/PresenceListScreen', () => ({
  default: () => <h1>Presence list screen</h1>,
}));
vi.mock('./screens/calendar/presence/PresenceCodeScreen', () => ({
  default: () => <h1>Presence code screen</h1>,
}));
vi.mock('./screens/dashboard/DashboardScreen', () => ({
  default: () => <h1>Dashboard</h1>,
}));
vi.mock('./lib/supabase', () => ({ supabase: {} }));
// The Tracker route renders only its "Task nou" entry point here, so the
// per-persona check exercises the real control behind the live capability.
vi.mock('./screens/tracker/TrackerScreen', async () => {
  const { NewTaskControl } = await vi.importActual<
    typeof import('./screens/tracker/NewTaskControl')
  >('./screens/tracker/NewTaskControl');
  return {
    default: () => (
      <>
        <h1>Tracker screen</h1>
        <NewTaskControl onCreated={() => undefined} />
      </>
    ),
  };
});
vi.mock('./screens/calendar/CalendarScreen', () => ({ default: () => null }));
vi.mock('./screens/announcements/AnnouncementsScreen', () => ({
  default: () => <h1>Anunțuri screen</h1>,
}));
vi.mock('./screens/presence/PresenceScreen', () => ({
  default: () => <h1>Prezență screen</h1>,
}));
vi.mock('./screens/notifications/NotificationsScreen', () => ({
  default: () => <h1>Notificări screen</h1>,
}));
vi.mock('./screens/profile/ProfileScreen', () => ({
  default: () => <h1>Profil screen</h1>,
}));

/* The Privacy Acknowledgement step (#771) has its own tests; here it only
   has to sit between the member guard and the shell, so a flag holds it. */
const privacy = vi.hoisted(() => ({ blocked: false }));
vi.mock('./components/shell/PrivacyGate', () => ({
  PrivacyGate: ({ children }: { children: ReactElement }) =>
    privacy.blocked ? <h1>Privacy step</h1> : children,
}));
vi.mock('./screens/privacy/PrivacyNoticeScreen', () => ({
  default: () => <h1>Privacy Notice</h1>,
}));

vi.mock('./screens/campaigns/CampaignsScreen', () => ({
  default: () => <h1>Campanii screen</h1>,
}));
vi.mock('./screens/leadership/LeadershipScreen', () => ({
  default: () => <h1>Clasament screen</h1>,
}));
vi.mock('./screens/leadership/MemberTrackerScreen', () => ({
  default: () => <h1>Member history screen</h1>,
}));
import App from './App';

const signedOut = {
  session: null,
  claims: null,
  loading: false,
  signOut: vi.fn(),
};
const member = {
  session: { user: { id: 'member' } },
  claims: {
    member_role: 'bc',
    member_level: 6,
    group_ids: [],
  },
  loading: false,
  signOut: vi.fn(),
};
const noProfile = { ...member, claims: null };
const ordinaryMember = {
  ...member,
  claims: { ...member.claims, member_level: 1 },
};

describe('route guards', () => {
  beforeEach(() => {
    auth.useAuth.mockReset();
    grant(...EVERY_CAPABILITY);
    capabilities.pending = false;
    privacy.blocked = false;
    localStorage.removeItem('osubb.account-pending');
    window.history.pushState({}, '', '/');
  });

  it('shows the Privacy Notice to anyone, signed in or not', async () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/confidentialitate');
    const view = render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Privacy Notice' }),
    ).toBeVisible();
    expect(window.location.pathname).toBe('/confidentialitate');
    view.unmount();

    // A member who has not acknowledged yet still reads it from the link.
    auth.useAuth.mockReturnValue(member);
    privacy.blocked = true;
    window.history.pushState({}, '', '/confidentialitate');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Privacy Notice' }),
    ).toBeVisible();
  });

  it('holds every member screen while a link-signed account waits for confirmation (security audit F3)', async () => {
    auth.useAuth.mockReturnValue(member);
    localStorage.setItem('osubb.account-pending', 'member');
    window.history.pushState({}, '', '/profil');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Confirmă contul' }),
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Profil screen' })).toBeNull();
  });

  it('opens an Event’s list of those present and its Presence Code on no capability: the server decides (R67, #1241)', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    grant();
    for (const [path, page] of [
      ['/calendar/prezenta/31', 'Presence list screen'],
      ['/calendar/prezenta/31/cod', 'Presence code screen'],
    ] as const) {
      window.history.pushState({}, '', path);
      const view = render(<App />);
      expect(await screen.findByRole('heading', { name: page })).toBeVisible();
      expect(window.location.pathname).toBe(path);
      view.unmount();
    }
  });

  it('keeps the Presence Code behind the member guard and the Privacy step (R67, #1241)', async () => {
    auth.useAuth.mockReturnValue(member);
    privacy.blocked = true;
    window.history.pushState({}, '', '/calendar/prezenta/31/cod');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Privacy step' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Presence code screen' }),
    ).toBeNull();
  });

  it('puts the Privacy Acknowledgement step in front of every member screen', async () => {
    auth.useAuth.mockReturnValue(member);
    privacy.blocked = true;
    window.history.pushState({}, '', '/profil');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Privacy step' }),
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Profil screen' })).toBeNull();
  });

  it('opens Campaigns only for members who manage work in some Group', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    grant();
    window.history.pushState({}, '', '/administrare/campanii');
    const view = render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(
      screen.queryByRole('heading', { name: 'Campanii screen' }),
    ).toBeNull();
    view.unmount();

    grant('manageTasks');
    window.history.pushState({}, '', '/administrare/grupuri/2/campanii');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Campanii screen' }),
    ).toBeVisible();
  });

  it('opens Administrare behind the administer capability, and /bc is gone', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    grant('administer', 'managesAnyGroup');
    window.history.pushState({}, '', '/administrare');
    const view = render(<App />);
    expect(
      // The layout is the first lazy chunk this file loads: under a full
      // parallel run it can take more than the default second to arrive.
      await screen.findByRole(
        'heading',
        { name: 'Administrare' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    // A Group Manager lands on the first tab they may open: Grupuri.
    expect(
      await screen.findByRole('heading', { name: 'Grupuri tab' }),
    ).toBeVisible();
    expect(window.location.pathname).toBe('/administrare/grupuri');
    view.unmount();

    // A level-1 Group Manager has it; a BCE without a Group Role does not.
    grant('seeDirectory', 'seeLeadership');
    window.history.pushState({}, '', '/administrare');
    const denied = render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByRole('heading', { name: 'Administrare' })).toBeNull();
    denied.unmount();

    grant(...EVERY_CAPABILITY);
    window.history.pushState({}, '', '/bc');
    render(<App />);
    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(window.location.pathname).toBe('/');
  });

  it('opens a Group screen behind the same capability as the panel', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    // A Group Manager reaches their own Group's screen …
    grant('administer', 'managesAnyGroup');
    window.history.pushState({}, '', '/administrare/grupuri/2');
    const view = render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Grup screen' }),
    ).toBeVisible();
    view.unmount();

    // … and a member with no Group Role anywhere never does.
    grant('seeDirectory', 'seeLeadership');
    window.history.pushState({}, '', '/administrare/grupuri/2');
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByRole('heading', { name: 'Grup screen' })).toBeNull();
  });

  it('opens Portofoliu Interne only for BC and the Moderator (manageRoles, #702), and the old /administrare/evaluari and /administrare/perioade both arrive there (R58, Review Focus 5)', async () => {
    // A BCE administers a Group but does not manage Roles: sent home.
    auth.useAuth.mockReturnValue(member);
    grant('administer', 'managesAnyGroup', 'seeDirectory', 'seeLeadership');
    window.history.pushState({}, '', '/administrare/portofoliu-interne');
    const denied = render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(
      screen.queryByRole('heading', { name: 'Portofoliu Interne tab' }),
    ).toBeNull();
    denied.unmount();

    // An old Notification link (stored before R58) or bookmark carries a BC
    // member to the new page; the redirect is the same for both old paths.
    grant('administer', 'managesAnyGroup', 'manageRoles');
    for (const old of ['/administrare/evaluari', '/administrare/perioade']) {
      window.history.pushState({}, '', old);
      const view = render(<App />);
      expect(
        await screen.findByRole('heading', { name: 'Portofoliu Interne tab' }),
      ).toBeVisible();
      expect(window.location.pathname).toBe('/administrare/portofoliu-interne');
      view.unmount();
    }
  });

  it.each([
    ['/administrare/membri', 'Membri tab', ['manageRoles']],
    ['/administrare/membri', 'Membri tab', ['provisionMembers']],
    ['/administrare/grupuri', 'Grupuri tab', []],
    ['/administrare/roluri', 'Roluri tab', ['manageRoles']],
    ['/administrare/cereri', 'Cereri de aderare tab', []],
    ['/administrare/formulare', 'Formulare tab', []],
    [
      '/administrare/portofoliu-interne',
      'Portofoliu Interne tab',
      ['manageRoles'],
    ],
    [
      '/administrare/confidentialitate',
      'Confidențialitate tab',
      ['manageRoles'],
    ],
    ['/administrare/setari', 'Setări tab', ['manageRoles']],
  ])(
    'renders %s as its own tab page (%s), and only with its capability',
    async (path, page, needs) => {
      auth.useAuth.mockReturnValue(member);
      grant('administer', 'managesAnyGroup', ...needs);
      window.history.pushState({}, '', path);
      const view = render(<App />);
      expect(await screen.findByRole('heading', { name: page })).toBeVisible();
      expect(window.location.pathname).toBe(path);
      expect(
        screen.getByRole('link', { name: page.replace(' tab', '') }),
      ).toHaveAttribute('aria-current', 'page');
      view.unmount();
      if (needs.length === 0) return;

      // Without it the route refuses, even typed into the address bar.
      grant('administer', 'managesAnyGroup');
      window.history.pushState({}, '', path);
      render(<App />);
      await waitFor(() => expect(window.location.pathname).toBe('/'));
      expect(screen.queryByRole('heading', { name: page })).toBeNull();
    },
  );

  it('opens Formulare and the Form editor to BC and to a Group Role (R67 #1234, R69 #1270)', async () => {
    auth.useAuth.mockReturnValue(member);
    // BC (or the Moderator), whose level counts as leading every Group, and
    // a Group Manager or Responsible (R69): the tab and the editor, new or
    // saved. The editor itself says whose Form it is.
    for (const roles of [
      ['administer', 'manageRoles', 'managesAnyGroup'],
      ['administer', 'managesAnyGroup'],
    ] as const)
      for (const path of [
        '/administrare/formulare',
        '/administrare/formulare/nou',
        '/administrare/formulare/7',
      ]) {
        grant(...roles);
        window.history.pushState({}, '', path);
        const view = render(<App />);
        expect(
          await screen.findByRole('heading', {
            name:
              path === '/administrare/formulare'
                ? 'Formulare tab'
                : 'Form editor screen',
          }),
        ).toBeVisible();
        expect(window.location.pathname).toBe(path);
        view.unmount();
      }

    // Administrare without a Group Role (the Deals team): no editor, even
    // typed into the address bar.
    grant('administer', 'manageDeals');
    for (const path of [
      '/administrare/formulare/nou',
      '/administrare/formulare/7',
    ]) {
      window.history.pushState({}, '', path);
      const refused = render(<App />);
      await waitFor(() => expect(window.location.pathname).toBe('/'));
      expect(
        screen.queryByRole('heading', { name: 'Form editor screen' }),
      ).toBeNull();
      refused.unmount();
    }

    // The OSUBB Deals team, with no Group Role: no Formulare at all.
    grant('administer', 'manageDeals');
    window.history.pushState({}, '', '/administrare/formulare');
    render(<App />);
    await waitFor(() =>
      expect(window.location.pathname).not.toBe('/administrare/formulare'),
    );
    expect(screen.queryByRole('heading', { name: 'Formulare tab' })).toBeNull();
  });

  it('opens the answer page, Resurse and Răspunsuri on no capability: the server decides who reads what (R67, #1235, #1238)', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    grant();
    for (const [path, page] of [
      ['/formular/31', 'Form answer screen'],
      // Resurse (#1238) has no capability either: every Member reads some.
      ['/resurse', 'Resurse screen'],
      ['/administrare/formulare/raspunsuri', 'Form responses screen'],
      // The static segment wins over the editor's `:formId`.
      ['/administrare/formulare/raspunsuri/31', 'Form responses screen'],
    ] as const) {
      window.history.pushState({}, '', path);
      const view = render(<App />);
      expect(await screen.findByRole('heading', { name: page })).toBeVisible();
      expect(window.location.pathname).toBe(path);
      view.unmount();
    }
  });

  describe('Atribuții BC and OSUBB Deals (R44)', () => {
    it('opens Administrare to a Responsabil with nothing else, on OSUBB Deals alone', async () => {
      auth.useAuth.mockReturnValue(ordinaryMember);
      grant('administer', 'manageDeals');
      window.history.pushState({}, '', '/administrare');
      const view = render(<App />);
      expect(
        await screen.findByRole('heading', { name: 'OSUBB Deals tab' }),
      ).toBeVisible();
      expect(window.location.pathname).toBe('/administrare/deals');
      // One section needs no tab strip: no Grupuri, no Cereri de aderare.
      expect(screen.queryByRole('link', { name: 'Grupuri' })).toBeNull();
      view.unmount();

      // A Group page or a Member page is not theirs: sent home.
      for (const path of [
        '/administrare/grupuri',
        '/administrare/grupuri/2',
        '/administrare/membri/target',
      ]) {
        window.history.pushState({}, '', path);
        const refused = render(<App />);
        await waitFor(() => expect(window.location.pathname).toBe('/'));
        refused.unmount();
      }
    });

    it('lets BC and the Moderator into OSUBB Deals, and a member without either nowhere', async () => {
      auth.useAuth.mockReturnValue(member);
      grant('administer', 'managesAnyGroup', 'manageRoles');
      window.history.pushState({}, '', '/administrare/deals');
      const view = render(<App />);
      expect(
        await screen.findByRole('heading', { name: 'OSUBB Deals tab' }),
      ).toBeVisible();
      view.unmount();

      grant('administer', 'managesAnyGroup');
      window.history.pushState({}, '', '/administrare/deals');
      render(<App />);
      await waitFor(() => expect(window.location.pathname).toBe('/'));
      expect(
        screen.queryByRole('heading', { name: 'OSUBB Deals tab' }),
      ).toBeNull();
    });
  });

  it('lands /administrare on the first tab BC may open: Membri', async () => {
    auth.useAuth.mockReturnValue(member);
    grant(...EVERY_CAPABILITY);
    window.history.pushState({}, '', '/administrare');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Membri tab' }),
    ).toBeVisible();
    expect(window.location.pathname).toBe('/administrare/membri');
  });

  it('opens a Member screen behind the same capability as the panel', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    // A Group Manager reaches their own Group's screen …
    grant('administer', 'managesAnyGroup');
    window.history.pushState({}, '', '/administrare/membri/target');
    const view = render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Membru screen' }),
    ).toBeVisible();
    view.unmount();

    // … and a member with no Group Role anywhere never does.
    grant('seeDirectory', 'seeLeadership');
    window.history.pushState({}, '', '/administrare/membri/target');
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByRole('heading', { name: 'Membru screen' })).toBeNull();
  });

  it('decides nothing while the capability row is still loading', () => {
    auth.useAuth.mockReturnValue(member);
    capabilities.pending = true;
    window.history.pushState({}, '', '/administrare');
    render(<App />);
    expect(window.location.pathname).toBe('/administrare');
    expect(screen.queryByRole('heading', { name: 'Administrare' })).toBeNull();
  });

  it('opens the QR’s address for a signed-in Member, number and all (R67, #1242)', async () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/prezenta/12?cod=123456');
    render(<App />);
    await screen.findByRole('heading', { name: 'Prezență screen' });
    expect(window.location.pathname + window.location.search).toBe(
      '/prezenta/12?cod=123456',
    );
  });

  it('leads a signed-out Member through sign-in back to the QR’s address, without its stale number (#1242)', async () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/prezenta/12?cod=123456');
    const view = render(<App />);
    await screen.findByRole('heading', { name: 'Login screen' });
    expect(new URLSearchParams(window.location.search).get('next')).toBe(
      '/prezenta/12',
    );
    auth.useAuth.mockReturnValue(member);
    view.rerender(<App />);
    await screen.findByRole('heading', { name: 'Prezență screen' });
    expect(window.location.pathname + window.location.search).toBe(
      '/prezenta/12',
    );
  });

  it('preserves a deep link and restores it after the session arrives', async () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/anunturi?source=test#requests');
    const view = render(<App />);
    await screen.findByRole('heading', { name: 'Login screen' });
    expect(new URLSearchParams(window.location.search).get('next')).toBe(
      '/anunturi?source=test#requests',
    );
    auth.useAuth.mockReturnValue(member);
    view.rerender(<App />);
    await screen.findByRole('heading', { name: 'Anunțuri screen' });
    expect(
      window.location.pathname + window.location.search + window.location.hash,
    ).toBe('/anunturi?source=test#requests');
  });

  it('sends a Member who just signed out to a bare /login, forgetting the page (#844, D25)', async () => {
    auth.useAuth.mockReturnValue({ ...signedOut, signedOut: true });
    window.history.pushState({}, '', '/cereri?source=test');
    render(<App />);
    await screen.findByRole('heading', { name: 'Login screen' });
    expect(window.location.pathname + window.location.search).toBe('/login');
  });

  it('redirects a signed-out visitor from /no-profile to login', async () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/no-profile');

    render(<App />);

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Login screen' }),
      ).toBeInTheDocument(),
    );
    expect(window.location.pathname).toBe('/login');
  });

  it('waits for session loading before showing /no-profile', () => {
    auth.useAuth.mockReturnValue({ ...signedOut, loading: true });
    window.history.pushState({}, '', '/no-profile');

    render(<App />);

    expect(
      screen.getByRole('status', { name: 'Se încarcă aplicația' }),
    ).toBeInTheDocument();
  });

  it('shows /no-profile to a signed-in account without claims', () => {
    auth.useAuth.mockReturnValue(noProfile);
    window.history.pushState({}, '', '/no-profile');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'No profile screen' }),
    ).toBeInTheDocument();
  });

  it('waits for member loading before rendering the app shell', () => {
    auth.useAuth.mockReturnValue({ ...signedOut, loading: true });

    render(<App />);

    expect(
      screen.getByRole('status', { name: 'Se încarcă aplicația' }),
    ).toBeInTheDocument();
  });

  it('redirects a signed-in account without claims to /no-profile', async () => {
    auth.useAuth.mockReturnValue(noProfile);

    render(<App />);

    await screen.findByRole('heading', { name: 'No profile screen' });
    expect(window.location.pathname).toBe('/no-profile');
  });

  it('renders the member dashboard for an active member', () => {
    auth.useAuth.mockReturnValue(member);

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Dashboard' }),
    ).toBeInTheDocument();
  });

  it('keeps a capability route pending while its member session loads', () => {
    auth.useAuth
      .mockReturnValueOnce(member)
      .mockReturnValueOnce({ ...signedOut, loading: true });
    window.history.pushState({}, '', '/voluntari');

    render(<App />);

    expect(
      screen.getByRole('status', { name: 'Se încarcă aplicația' }),
    ).toBeInTheDocument();
  });

  it('redirects from a capability route if its composed member guard has no session', async () => {
    auth.useAuth.mockReturnValueOnce(member).mockReturnValue(signedOut);
    window.history.pushState({}, '', '/voluntari');

    render(<App />);

    await waitFor(() => expect(window.location.pathname).toBe('/login'));
  });

  it('redirects a member who lacks a route capability to the dashboard, saying why (#844)', async () => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    grant();
    window.history.pushState({}, '', '/voluntari');

    render(<App />);

    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(window.location.pathname).toBe('/');
    // AppShell reads this flag and shows "Nu ai acces la pagina cerută."
    expect(window.history.state.usr).toEqual({ denied: true });
  });

  it('keeps a member history on its own route, not the Task alias (#844)', async () => {
    auth.useAuth.mockReturnValue(member);
    const path = '/tracker/membru/35400000-0000-0000-0000-000000000001';
    window.history.pushState({}, '', path);
    render(<App />);
    await screen.findByRole('heading', { name: 'Member history screen' });
    expect(window.location.pathname).toBe(path);
  });

  it('sends a non-numeric /tracker/<x> to Acasă (#844)', async () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/tracker/abc');
    render(<App />);
    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(window.location.pathname + window.location.search).toBe('/');
  });

  it('keeps an old Task link through sign-in as /tracker?task=<id> (#844)', async () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/tracker/11');
    render(<App />);
    await screen.findByRole('heading', { name: 'Login screen' });
    expect(new URLSearchParams(window.location.search).get('next')).toBe(
      '/tracker?task=11',
    );
  });

  it.each([
    ['/grupuri/1', 'Member Group screen'],
    ['/clasament?vedere=cupa', 'Clasament screen'],
    ['/administrare/grupuri/3', 'Grup screen'],
    ['/administrare/portofoliu-interne', 'Portofoliu Interne tab'],
    [
      '/tracker/membru/35400000-0000-0000-0000-000000000001',
      'Member history screen',
    ],
  ])(
    'lands on %s after sign-in, not on Acasă (#844, D3)',
    async (path, heading) => {
      auth.useAuth.mockReturnValue(signedOut);
      window.history.pushState({}, '', path);
      const view = render(<App />);
      await screen.findByRole('heading', { name: 'Login screen' });
      expect(new URLSearchParams(window.location.search).get('next')).toBe(
        path,
      );
      auth.useAuth.mockReturnValue(member);
      view.rerender(<App />);
      await screen.findByRole('heading', { name: heading });
      expect(window.location.pathname + window.location.search).toBe(path);
    },
  );

  it('starts a fresh Group screen when moving to another Group (#844, D18)', async () => {
    auth.useAuth.mockReturnValue(member);
    groupScreen.mounts = 0;
    window.history.pushState({}, '', '/administrare/grupuri/2');
    render(<App />);
    await screen.findByRole('heading', { name: 'Grup screen' });
    expect(groupScreen.mounts).toBe(1);

    act(() => {
      window.history.pushState({}, '', '/administrare/grupuri/3');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await screen.findByRole('heading', { name: 'Grup screen' });
    expect(groupScreen.mounts).toBe(2);
  });

  it('renders a capability route for a member at the required level', () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/voluntari');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Voluntari' }),
    ).toBeInTheDocument();
  });

  it('keeps a loading session on the login front door undecided', () => {
    auth.useAuth.mockReturnValue({ ...signedOut, loading: true });
    window.history.pushState({}, '', '/login');

    render(<App />);

    expect(
      screen.getByRole('status', { name: 'Se încarcă aplicația' }),
    ).toBeInTheDocument();
  });

  it('redirects an active member away from the login front door', async () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/login');

    render(<App />);

    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(window.location.pathname).toBe('/');
  });

  it('redirects a signed-in account without claims away from login', async () => {
    auth.useAuth.mockReturnValue(noProfile);
    window.history.pushState({}, '', '/login');

    render(<App />);

    await screen.findByRole('heading', { name: 'No profile screen' });
    expect(window.location.pathname).toBe('/no-profile');
  });

  it('keeps the callback route available without a session', () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/auth/callback');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Auth callback' }),
    ).toBeInTheDocument();
  });

  it('keeps the click-to-confirm route available without a session', () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState({}, '', '/auth/confirm?token_hash=h&type=invite');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Auth confirm' }),
    ).toBeInTheDocument();
  });

  it('prefills the login screen with the address handed over in router state', () => {
    auth.useAuth.mockReturnValue(signedOut);
    window.history.pushState(
      { usr: { email: 'membru@exemplu.ro' }, key: 'retry', idx: 0 },
      '',
      '/login',
    );

    render(<App />);

    expect(
      screen.getByText('Prefilled: membru@exemplu.ro'),
    ).toBeInTheDocument();
  });

  it('sends an unknown path through the member guard to the dashboard', async () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/necunoscut');

    render(<App />);

    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(window.location.pathname).toBe('/');
  });

  it('renders the notification centre for an active member at /notificari', () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/notificari');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Notificări screen' }),
    ).toBeInTheDocument();
  });

  it('renders the announcements screen for an active member at /anunturi', () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/anunturi');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Anunțuri screen' }),
    ).toBeInTheDocument();
  });

  it('answers the OSUBB Deals tab and its deep link (R45)', () => {
    auth.useAuth.mockReturnValue(member);
    grant();
    window.history.pushState({}, '', '/anunturi/deals?deal=7');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Anunțuri screen' }),
    ).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe(
      '/anunturi/deals?deal=7',
    );
  });

  it.each([
    ['/grupuri', 'Grupuri screen'],
    ['/grupuri/2', 'Member Group screen'],
  ])('opens member Group route %s', async (path, title) => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', path);
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: title }),
    ).toBeInTheDocument();
  });

  it('renders the profile screen for an active member at /profil', () => {
    auth.useAuth.mockReturnValue(member);
    window.history.pushState({}, '', '/profil');

    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Profil screen' }),
    ).toBeInTheDocument();
  });
});

describe('"Task nou" in the Tracker', () => {
  beforeEach(() => {
    auth.useAuth.mockReset();
    window.history.pushState({}, '', '/tracker');
  });

  it('shows an accessible loader while the Tracker route chunk loads', () => {
    auth.useAuth.mockReturnValue(member);
    grant('manageTasks');

    render(
      <QueryClientProvider client={new QueryClient()}>
        <App />
      </QueryClientProvider>,
    );

    expect(
      screen.getByRole('status', { name: 'Se încarcă pagina' }),
    ).toBeInTheDocument();
  });

  // Visibility follows the live manage_tasks capability, never the claims.
  it.each([
    ['a Group Manager', 'voluntar', 3, true],
    ['a Responsible', 'voluntar', 2, true],
    ['BC', 'bc', 6, true],
    ['an ordinary member', 'voluntar', 1, false],
  ] as const)(
    'for %s: shown = %s',
    async (_persona, role, level, manages) => {
      auth.useAuth.mockReturnValue({
        ...member,
        claims: { ...member.claims, member_role: role, member_level: level },
      });
      grant(...(manages ? ['manageTasks'] : []));
      render(
        <QueryClientProvider client={new QueryClient()}>
          <App />
        </QueryClientProvider>,
      );
      await screen.findByRole(
        'heading',
        { name: 'Tracker screen' },
        { timeout: 10_000 },
      );
      expect(screen.queryByRole('button', { name: 'Task nou' }) !== null).toBe(
        manages,
      );
    },
    15_000,
  );
});

it.each(['/clasament', '/tracker/membru/35400000-0000-0000-0000-000000000001'])(
  'protects leadership route %s with an explanation',
  async (path) => {
    auth.useAuth.mockReturnValue(ordinaryMember);
    grant('manageTasks', 'managesAnyGroup', 'administer');
    window.history.pushState({}, '', path);
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(window.history.state.usr).toEqual({ leadershipDenied: true });
  },
);
it('opens the leadership page for BCE', () => {
  auth.useAuth.mockReturnValue({
    ...member,
    claims: { ...member.claims, member_level: 5 },
  });
  grant('seeDirectory', 'seeLeadership');
  window.history.pushState({}, '', '/clasament');
  render(<App />);
  expect(
    screen.getByRole('heading', { name: 'Clasament screen' }),
  ).toBeInTheDocument();
});

// After the "Task nou" block: that block's loader test needs the Tracker chunk
// still unloaded, and this one loads it.
it('forwards an old /tracker/<id> Task link to /tracker?task=<id> (#844, D1)', async () => {
  auth.useAuth.mockReturnValue(member);
  grant();
  window.history.pushState({}, '', '/tracker/12');
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App />
    </QueryClientProvider>,
  );
  await screen.findByRole(
    'heading',
    { name: 'Tracker screen' },
    { timeout: 10_000 },
  );
  expect(window.location.pathname + window.location.search).toBe(
    '/tracker?task=12',
  );
}, 15_000);

it('keeps the id of the Notification a push tap opened through the old Task link (#1012)', async () => {
  auth.useAuth.mockReturnValue(member);
  grant();
  window.history.pushState({}, '', '/tracker/12?notificare=9');
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App />
    </QueryClientProvider>,
  );
  await screen.findByRole(
    'heading',
    { name: 'Tracker screen' },
    { timeout: 10_000 },
  );
  // The shell, mocked here, reads it and takes it out of the address.
  expect(window.location.pathname + window.location.search).toBe(
    '/tracker?task=12&notificare=9',
  );
}, 15_000);

// After the "Task nou" block too, for the same reason.
it('lands a /cereri link restored after the session arrives on Taskuri’s Cereri view (#973)', async () => {
  auth.useAuth.mockReturnValue(signedOut);
  grant();
  window.history.pushState({}, '', '/cereri?source=test#requests');
  const client = new QueryClient();
  const tree = () => (
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  );
  const view = render(tree());
  await screen.findByRole('heading', { name: 'Login screen' });
  expect(new URLSearchParams(window.location.search).get('next')).toBe(
    '/cereri?source=test#requests',
  );
  auth.useAuth.mockReturnValue(member);
  view.rerender(tree());
  await screen.findByRole(
    'heading',
    { name: 'Tracker screen' },
    { timeout: 10_000 },
  );
  // The forward names its own address: the old link's query and hash do not
  // come along.
  expect(
    window.location.pathname + window.location.search + window.location.hash,
  ).toBe('/tracker?vedere=cereri');
}, 15_000);
