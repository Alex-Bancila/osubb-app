import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PresenceEntry } from '../../../queries/event-presence';
import type { EventPresentation } from '../../../queries/events';

const mock = vi.hoisted(() => ({
  event: null as unknown,
  entries: [] as unknown[],
  viewer: {
    pending: false,
    failed: false,
    retry: () => undefined,
    reads: true,
    manages: true,
    awards: true,
  },
  remove: vi.fn(),
  stop: vi.fn(),
  reopen: vi.fn(),
  setPoints: vi.fn(),
  preview: null as unknown,
  /** A refresh of the confirmation's numbers failed, its last ones kept. */
  previewFailed: false,
}));

vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));
vi.mock('../../../queries/events', () => ({
  useEvent: () => ({ data: mock.event, isError: false }),
}));
vi.mock('./use-presence-viewer', () => ({
  usePresenceViewer: () => mock.viewer,
}));
vi.mock('../../../queries/event-presence', async (importActual) => {
  const mutation = (fn: (variables: unknown) => unknown) => () => ({
    mutateAsync: fn,
    isPending: false,
  });
  return {
    ...(await importActual<typeof import('../../../queries/event-presence')>()),
    usePresenceEntries: () => ({ data: mock.entries, isError: false }),
    useRemoveEventPresence: mutation((v) => mock.remove(v)),
    useStopEventPresence: mutation((v) => mock.stop(v)),
    useReopenPresenceForm: mutation((v) => mock.reopen(v)),
    useSetEventPresencePoints: mutation((v) => mock.setPoints(v)),
    usePresencePointsPreview: (_id: number, _p: unknown, enabled: boolean) =>
      enabled
        ? {
            data: mock.preview,
            isPending: false,
            isError: mock.previewFailed,
            error: { code: '08006', message: 'connection' },
          }
        : { data: undefined, isPending: true, isError: false },
  };
});
vi.mock('../../../queries/member-identities', () => ({
  useMemberIdentities: () => ({
    data: new Map(
      [
        ['m-1', 'Ana Pop'],
        ['m-2', 'Radu Ilie'],
        ['m-3', 'Ioana Mureșan'],
        ['m-4', 'Dan Moldovan'],
        ['m-9', 'Maria Coordonatoarea'],
      ].map(([memberId, fullName]) => [
        memberId,
        { memberId, fullName, nickname: null, avatarColor: null },
      ]),
    ),
  }),
}));
vi.mock(
  '../../../queries/member-card',
  () => import('../../../test/member-card-mock'),
);
vi.mock('../../../queries/form-answers', () => ({
  useFormInstanceView: (id: number | null) => ({
    data:
      id === null ? undefined : { form: { title: 'Feedback după atelier' } },
  }),
}));
vi.mock('../../../queries/reference', async (importActual) => ({
  ...(await importActual<typeof import('../../../queries/reference')>()),
  useGroups: () => ({ data: new Map(), isPending: false }),
  useEvaluationScale: () => ({
    data: {
      ratings: [1, 2, 3, 4, 5].map((rating) => ({
        rating,
        multiplier: rating - 2,
      })),
      difficulties: [1, 2, 3, 4, 5, 6, 7, 8, 15, 20].map(
        (base_points, index) => ({ level: index + 1, base_points }),
      ),
    },
  }),
}));

import PresenceListScreen from './PresenceListScreen';

const OPEN_UNTIL = '2099-01-01T22:00:00Z';
const CLOSED_AT = '2026-01-01T22:00:00Z';

function event(
  presence: Partial<NonNullable<EventPresentation['presence']>> = {},
): EventPresentation {
  return {
    id: 31,
    title: 'Atelier de vară',
    type: 'activitate',
    groupId: 7,
    group: null,
    campaignId: null,
    startsAt: '2026-06-10T15:00:00Z',
    endsAt: '2026-06-10T17:00:00Z',
    allDay: false,
    dayKey: '2026-06-10',
    lastDayKey: '2026-06-10',
    multiDay: false,
    dayLabel: 'miercuri, 10 iunie 2026',
    startTime: '18:00',
    endTime: '20:00',
    location: null,
    capacity: null,
    description: null,
    minLevel: 0,
    createdBy: 'm-9',
    cancelledAt: null,
    cancelReason: null,
    approvalStatus: 'approved',
    rejectionReason: null,
    presence: {
      formInstanceId: 88,
      difficulty: 3,
      rating: 4,
      pointsSetBy: 'm-9',
      startedAt: '2026-06-10T15:02:00Z',
      stoppedAt: null,
      formOpenUntil: OPEN_UNTIL,
      formReopenedAt: null,
      ...presence,
    },
  };
}

function entry(memberId: string, extra: Partial<PresenceEntry> = {}) {
  return {
    memberId,
    codeGivenAt: '2026-06-10T15:05:00Z',
    formSentAt: null,
    taskId: null,
    noPointsReason: null,
    removedAt: null,
    removedBy: null,
    ...extra,
  } satisfies PresenceEntry;
}

const ENTRIES = [
  entry('m-1', { formSentAt: '2026-06-10T16:30:00Z', taskId: 501 }),
  entry('m-2', {
    formSentAt: '2026-06-11T08:00:00Z',
    noPointsReason: 'set_by_you',
  }),
  entry('m-3'),
  entry('m-4', { removedAt: '2026-06-10T17:00:00Z', removedBy: 'm-9' }),
];

function show() {
  render(
    <MemoryRouter initialEntries={['/calendar/prezenta/31']}>
      <Routes>
        <Route
          path="/calendar/prezenta/:eventId"
          element={<PresenceListScreen />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

const section = (name: RegExp) =>
  screen.getByRole('region', { name }) as HTMLElement;
/** Opens a row's "⋯" menu and picks **Scoate din prezență**. */
async function pickRemove(
  user: ReturnType<typeof userEvent.setup>,
  member: string,
) {
  await user.click(
    screen.getByRole('button', { name: `Mai multe pentru ${member}` }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Scoate din prezență' }),
  );
}

beforeEach(() => {
  mock.event = event();
  mock.entries = ENTRIES;
  mock.viewer = {
    pending: false,
    failed: false,
    retry: () => undefined,
    reads: true,
    manages: true,
    awards: true,
  };
  mock.previewFailed = false;
  for (const fn of [mock.remove, mock.stop, mock.reopen, mock.setPoints])
    fn.mockReset().mockResolvedValue(undefined);
  mock.setPoints.mockResolvedValue({
    added: 0,
    changed: 1,
    taken: 0,
    unchanged: 0,
    reopened: 1,
  });
  mock.preview = {
    members: 2,
    added: 0,
    changed: 1,
    taken: 0,
    withoutPoints: 1,
    current: { difficulty: 3, rating: 4 },
    formOpenUntil: CLOSED_AT,
    formClosed: true,
    owed: 1,
  };
});

describe('Prezență, the list of those present (R67, #1241)', () => {
  it('lists each Member in their state, with the reason beside each one without points, and those removed apart', () => {
    show();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Atelier de vară' }),
    ).toBeVisible();
    // The count of those present sits beside the title; the sections hold
    // the rest.
    expect(screen.getByText('3 prezenți')).toBeVisible();
    expect(
      document.querySelector('[data-slot="presence-stats"]'),
    ).not.toBeInTheDocument();

    const withPoints = section(/^Formular trimis, cu puncte/);
    expect(withPoints).toHaveTextContent('Ana Pop');
    // 3 base points x the multiplier of a 4 (2).
    expect(withPoints).toHaveTextContent('+6 puncte');
    expect(withPoints).toHaveTextContent('cod la 18:05 · formular la 19:30');

    const without = section(/^Formular trimis, fără puncte/);
    expect(without).toHaveTextContent('Radu Ilie');
    expect(without).toHaveTextContent(
      'Punctajul l-a stabilit chiar acest membru.',
    );
    // A Form sent on another day names it.
    expect(without).toHaveTextContent(/formular .*11 iun\., la 11:00/);

    expect(section(/^Doar codul/)).toHaveTextContent('Ioana Mureșan');
    const removed = section(/^Scoși din prezență/);
    expect(removed).toHaveTextContent('Dan Moldovan');
    expect(
      within(removed).queryByRole('button', { name: /Mai multe pentru/ }),
    ).not.toBeInTheDocument();
  });

  it('takes a Member with points off the list after naming the points lost', async () => {
    const user = userEvent.setup();
    show();
    await pickRemove(user, 'Ana Pop');
    const dialog = screen.getByRole('dialog', {
      name: 'Scoți membrul din prezență?',
    });
    // The Member is named through MemberName, which opens their card.
    expect(
      within(dialog).getByRole('button', {
        name: 'Profilul membrului Ana Pop',
      }),
    ).toBeVisible();
    expect(dialog).toHaveTextContent(
      'Pierde taskul de prezență și cele 6 puncte.',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Scoate din prezență' }),
    );
    expect(mock.remove).toHaveBeenCalledWith({ eventId: 31, memberId: 'm-1' });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Membrul a fost scos din prezență.',
    );
  });

  it('returns focus to the row’s menu when the confirmation is dismissed', async () => {
    const user = userEvent.setup();
    show();
    await pickRemove(user, 'Ana Pop');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Renunță',
      }),
    );
    expect(
      screen.getByRole('button', { name: 'Mai multe pentru Ana Pop' }),
    ).toHaveFocus();
  });

  it('says a Member with no Task loses no points, and keeps a refusal in the dialog', async () => {
    const user = userEvent.setup();
    mock.remove.mockRejectedValue({
      code: 'PT409',
      message: 'presence_removed',
    });
    show();
    await pickRemove(user, 'Ioana Mureșan');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Nu are puncte pentru această prezență.');
    await user.click(
      within(dialog).getByRole('button', { name: 'Scoate din prezență' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Prezența la acest eveniment a fost retrasă deja.',
    );
  });

  it('stops Presence after a confirmation', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Oprește prezența' }));
    const dialog = screen.getByRole('dialog', { name: 'Oprești prezența?' });
    expect(dialog).toHaveTextContent('Nu se poate anula.');
    await user.click(
      within(dialog).getByRole('button', { name: 'Oprește prezența' }),
    );
    expect(mock.stop).toHaveBeenCalledWith(31);
  });

  it('opens the Form again for those who owe it once it has closed', async () => {
    const user = userEvent.setup();
    mock.event = event({ formOpenUntil: CLOSED_AT });
    show();
    const banner = document.querySelector(
      '[data-slot="presence-form-closed"]',
    ) as HTMLElement;
    expect(banner).toHaveTextContent(
      'Formularul s-a închis. Un membru prezent nu l-a trimis.',
    );
    await user.click(
      within(banner).getByRole('button', {
        name: 'Redeschide formularul pentru 1 membru',
      }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Redeschizi formularul?',
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Redeschide formularul' }),
    );
    expect(mock.reopen).toHaveBeenCalledWith(31);
  });

  it('turns to closed when the Form’s window passes, the page still open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date('2026-06-11T20:59:58Z'));
      mock.event = event({ formOpenUntil: '2026-06-11T21:00:00Z' });
      show();
      expect(
        document.querySelector('[data-slot="presence-form-closed"]'),
      ).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(4000));
      expect(
        document.querySelector('[data-slot="presence-form-closed"]'),
      ).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('names only the day of an all-day Event', () => {
    mock.event = { ...event(), allDay: true };
    show();
    const line = screen.getByText(/^Prezență · /).textContent ?? '';
    expect(line).toMatch(/iun\./);
    expect(line).not.toMatch(/\d\d:\d\d/);
    // A timed Event keeps its time.
    mock.event = event();
    show();
    expect(screen.getAllByText(/^Prezență · /).at(-1)?.textContent).toMatch(
      /\d\d:\d\d/,
    );
  });

  it('offers no reopening while the Form is open', () => {
    show();
    expect(
      document.querySelector('[data-slot="presence-form-closed"]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-slot="presence-form-window"]'),
    ).toHaveTextContent('Deschis până la');
  });

  it('opens OSUBB’s rating guide in the points dialog, and what it sets lands in its fields (R67 follow-up)', async () => {
    const user = userEvent.setup();
    mock.event = event({ formOpenUntil: CLOSED_AT });
    show();
    await user.click(screen.getByRole('button', { name: 'Schimbă punctele' }));
    await user.click(screen.getByRole('button', { name: 'Ghid de evaluare' }));
    const guide = await screen.findByRole('dialog', {
      name: 'Ghid de evaluare',
    });
    // A Group without a list shows the general scale alone.
    await user.click(
      within(guide).getByRole('button', { name: 'Setează Nota 5' }),
    );
    await user.click(within(guide).getByRole('button', { name: 'Gata' }));
    expect(screen.getByRole('spinbutton', { name: 'Nota' })).toHaveAttribute(
      'aria-valuenow',
      '5',
    );
  });

  it('changes the points with a reason and a confirmation offering the reopening, unticked', async () => {
    const user = userEvent.setup();
    mock.event = event({ formOpenUntil: CLOSED_AT });
    show();
    await user.click(screen.getByRole('button', { name: 'Schimbă punctele' }));
    let dialog = screen.getByRole('dialog');
    screen.getByRole('spinbutton', { name: 'Nota' }).focus();
    await user.keyboard('5');
    await user.click(within(dialog).getByRole('button', { name: 'Continuă' }));
    expect(within(dialog).getByText('Scrie motivul.')).toBeVisible();

    await user.type(
      within(dialog).getByLabelText('Motivul'),
      'Atelierul a durat mai mult.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Continuă' }));
    dialog = screen.getByRole('dialog', {
      name: 'Schimbi punctele prezenței?',
    });
    expect(dialog).toHaveTextContent(
      'Acum: Dificultate 3, Nota 4 · 6 puncte. După: Dificultate 3, Nota 5 · 9 puncte.',
    );
    expect(dialog).toHaveTextContent('2 membri au trimis formularul:');
    expect(dialog).toHaveTextContent(
      '1 trece de la punctele vechi la cele noi',
    );
    expect(dialog).toHaveTextContent('1 rămâne fără puncte');
    const reopen = within(dialog).getByRole('checkbox', {
      name: 'Redeschide formularul pentru 1 membru',
    });
    expect(reopen).not.toBeChecked();
    await user.click(reopen);
    await user.click(
      within(dialog).getByRole('button', { name: 'Schimbă punctele' }),
    );
    expect(mock.setPoints).toHaveBeenCalledWith({
      eventId: 31,
      points: { difficulty: 3, rating: 5 },
      reason: 'Atelierul a durat mai mult.',
      reopenForm: true,
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Punctele au fost schimbate, iar formularul a fost redeschis pentru 1 membru.',
    );
  });

  it('refuses a change that changes nothing, before any confirmation', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Schimbă punctele' }));
    await user.type(screen.getByLabelText('Motivul'), 'Nimic nou.');
    await user.click(screen.getByRole('button', { name: 'Continuă' }));
    expect(
      screen.getByText('Alege alte puncte decât cele de acum.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('dialog', { name: 'Schimbi punctele prezenței?' }),
    ).not.toBeInTheDocument();
  });

  it('never confirms on numbers whose refresh failed', async () => {
    const user = userEvent.setup();
    mock.previewFailed = true;
    show();
    await user.click(screen.getByRole('button', { name: 'Schimbă punctele' }));
    screen.getByRole('spinbutton', { name: 'Nota' }).focus();
    await user.keyboard('5');
    await user.type(screen.getByLabelText('Motivul'), 'Mai mult.');
    await user.click(screen.getByRole('button', { name: 'Continuă' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Schimbi punctele prezenței?',
    });
    expect(
      within(dialog).getByRole('button', { name: 'Schimbă punctele' }),
    ).toBeDisabled();
  });

  it('offers no reopening in the confirmation while the Form is open', async () => {
    const user = userEvent.setup();
    mock.preview = { ...(mock.preview as object), formClosed: false };
    show();
    await user.click(screen.getByRole('button', { name: 'Schimbă punctele' }));
    await user.click(
      screen.getByRole('checkbox', { name: 'Puncte pentru prezență' }),
    );
    await user.type(screen.getByLabelText('Motivul'), 'Fără puncte.');
    await user.click(screen.getByRole('button', { name: 'Continuă' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Schimbi punctele prezenței?',
    });
    expect(dialog).toHaveTextContent('După: fără puncte.');
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: 'Schimbă punctele' }),
    );
    expect(mock.setPoints).toHaveBeenCalledWith(
      expect.objectContaining({ points: null, reopenForm: false }),
    );
  });

  it('shows a BCE member who does not manage the Event the list and none of the actions', () => {
    mock.viewer = {
      pending: false,
      failed: false,
      retry: () => undefined,
      reads: true,
      manages: false,
      awards: false,
    };
    mock.event = event({ formOpenUntil: CLOSED_AT });
    show();
    expect(section(/^Formular trimis, cu puncte/)).toHaveTextContent('Ana Pop');
    for (const name of [
      /Scoate din prezență/,
      /Oprește prezența/,
      /Schimbă punctele/,
      /Redeschide formularul/,
    ])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Arată codul/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Răspunsuri/ }),
    ).not.toBeInTheDocument();
  });

  it('turns away a Member who does not read the list', () => {
    mock.viewer = {
      pending: false,
      failed: false,
      retry: () => undefined,
      reads: false,
      manages: false,
      awards: false,
    };
    show();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Lista celor prezenți o văd cei care gestionează evenimentul, BCE, BC și Moderatorul.',
    );
    expect(screen.queryByText('Ana Pop')).not.toBeInTheDocument();
  });

  it('offers the code to its managers while Presence runs, and not once stopped', () => {
    show();
    expect(
      screen.getAllByRole('link', { name: /Arată codul/ }).length,
    ).toBeGreaterThan(0);
    mock.event = event({ stoppedAt: '2026-06-10T16:00:00Z' });
    show();
    expect(screen.getAllByText(/Prezența a fost oprită/).length).toBe(1);
  });
});
