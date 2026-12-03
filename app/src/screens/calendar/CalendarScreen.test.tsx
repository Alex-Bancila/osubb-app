import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// R43: Grupuri preferate. Nothing is unselected unless a test says so.
const preferences = vi.hoisted(() => ({
  muted: new Set<number>() as ReadonlySet<number>,
  memberId: undefined as string | undefined,
}));
vi.mock('../../queries/group-preferences', () => ({
  usePreferredGroupsData: () => ({
    muted: preferences.muted,
    memberId: preferences.memberId,
  }),
}));

// #1012 (R37): opening a thing reads its Notifications. The hook is observed
// here; its own behaviour is covered in queries/notifications-read.test.tsx.
const readNotificationsAbout = vi.hoisted(() => vi.fn());
vi.mock('../../queries/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/notifications')>()),
  useReadNotificationsAbout: readNotificationsAbout,
}));

import type { CalendarTaskRow } from '../../queries/calendar-tasks';
import type { EventGroup, EventPresentation } from '../../queries/events';
import type { MyGroup } from '../../queries/my-groups';
import type { Group } from '../../queries/reference';

const hooks = vi.hoisted(() => ({
  useEventsInRange: vi.fn(),
  useEvent: vi.fn(),
  useGroups: vi.fn(),
  useCampaigns: vi.fn(),
  useMyGroupRoles: vi.fn(),
  useMyEventAnswers: vi.fn(),
  useSetEventRsvp: vi.fn(),
  useMyTasksInRange: vi.fn(),
  usePendingCandidatureTasks: vi.fn(),
  useTaskManagement: vi.fn(),
  useManagedTasks: vi.fn(),
  useCalendarWork: vi.fn(),
}));

// The membership rule (isMemberOf) lives beside the my_groups() read; no
// request is made, but the module loads the client.
vi.mock('../../lib/supabase', () => ({ supabase: {} }));
// The requests sheet names each author; the Calendar host has no viewer here.
vi.mock('../../queries/member-identities', () => ({
  useMemberIdentities: () => ({ data: undefined }),
}));
// Spec 2026-10-11: the Cereri de aprobare icon, read through one hook.
const approvals = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock('../../queries/approvals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/approvals')>()),
  useApprovalRequests: () => ({ data: approvals.data }),
}));
vi.mock('../../queries/events', () => ({
  useEventsInRange: hooks.useEventsInRange,
  useEvent: hooks.useEvent,
}));
vi.mock('../../queries/reference', () => ({ useGroups: hooks.useGroups }));
vi.mock('../../queries/campaigns', () => ({
  useCampaigns: hooks.useCampaigns,
}));
vi.mock('../../queries/my-groups', async (importActual) => ({
  ...(await importActual<typeof import('../../queries/my-groups')>()),
  useMyGroupRoles: hooks.useMyGroupRoles,
}));
vi.mock('../../queries/event-rsvp', () => ({
  EventRsvpMutationError: class EventRsvpMutationError extends Error {},
  useSetEventRsvp: hooks.useSetEventRsvp,
  useMyEventAnswers: hooks.useMyEventAnswers,
  goingEventIds: (answers?: ReadonlyMap<number, string>) =>
    new Set(
      [...(answers ?? [])]
        .filter(([, status]) => status === 'going')
        .map(([eventId]) => eventId),
    ),
}));
vi.mock('../../queries/calendar-tasks', () => ({
  usePendingCandidatureTasks: hooks.usePendingCandidatureTasks,
}));
vi.mock('../../queries/task-tabs', () => ({
  useTaskManagement: hooks.useTaskManagement,
}));
// #1053, R55: the managed and the member's own Tasks of the month the grid
// shows, open and finished.
vi.mock('../../queries/task-lists', () => ({
  useManagedTasksInRange: hooks.useManagedTasks,
  useMyTasksInRange: hooks.useMyTasksInRange,
}));
vi.mock('../../queries/work-filter-options', () => ({
  useCalendarWork: hooks.useCalendarWork,
}));
// "Eveniment nou" has its own suite; here it only reports a created Event.
vi.mock('./NewEventControl', () => ({
  NewEventControl: ({
    onCreated,
  }: {
    onCreated?: (eventId: number) => void;
  }) => (
    <button type="button" onClick={() => onCreated?.(9)}>
      Eveniment nou
    </button>
  ),
}));
// Who may manage an Event is EventManageControls' own suite; here a card only
// has to ask for it, and shows the receipt it would show.
vi.mock('./EventManageControls', async () => {
  const { useEventReceipt } =
    await vi.importActual<typeof import('./event-receipts')>(
      './event-receipts',
    );
  return {
    EventManageControls: ({ event: shown }: { event: EventPresentation }) => (
      <span data-testid={`manage-${shown.id}`}>
        {useEventReceipt(shown.id)}
      </span>
    ),
  };
});
// BC and the Moderator decide the Cereri de aprobare (`manageRoles`); nobody
// here does unless a test says so.
const capability = vi.hoisted(() => ({ manageRoles: false }));
vi.mock('../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data: name === 'manageRoles' && capability.manageRoles,
  }),
}));
// The review surface itself is the edit sheet's own suite; here it is a stub
// that decides or closes on a click.
vi.mock('./EventReviewSheet', () => ({
  EventReviewSheet: ({
    id,
    open,
    onOpenChange,
    onDecided,
  }: {
    id: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDecided: (outcome: 'approved' | 'rejected') => void;
  }) =>
    open ? (
      <div role="dialog" aria-label={`Revizuire eveniment ${id}`}>
        <button type="button" onClick={() => onDecided('rejected')}>
          Respinge
        </button>
        <button type="button" onClick={() => onOpenChange(false)}>
          Renunță
        </button>
      </div>
    ) : null,
}));
// Likewise Cine participă (#934): EventAttendance's suite decides who sees it.
vi.mock('./EventAttendance', () => ({
  EventAttendance: ({ event: shown }: { event: EventPresentation }) => (
    <span data-testid={`attendance-${shown.id}`} />
  ),
}));
// And the Member's Presence (#1242): EventPresenceMember's suite.
vi.mock('../presence/EventPresenceMember', () => ({
  EventPresenceMember: () => null,
}));

import { filterButton, openFilters } from '../../test/filters';
import CalendarScreen from './CalendarScreen';
import { CALENDAR_VIEW_STORAGE_KEY } from './calendar-view';

const osubbGroup: EventGroup = {
  name: 'OSUBB',
  short: 'ORG',
  color: '#ED2025',
  category: 'organization',
  path: [5],
  is_organization: true,
};

const eduGroup: EventGroup = {
  name: 'Educațional',
  short: 'EDU',
  color: '#284C93',
  category: 'department',
  path: [7],
  is_organization: false,
};

const socialMediaGroup: EventGroup = {
  name: 'Social Media',
  short: null,
  color: null,
  category: 'team',
  path: [7, 12],
  is_organization: false,
};

const festivalGroup: EventGroup = {
  name: 'Festival',
  short: null,
  color: '#1B9E4B',
  category: 'department',
  path: [20],
  is_organization: false,
};

function group(id: number, from: EventGroup): Group {
  return {
    id,
    name: from.name,
    short: from.short,
    color: from.color,
    category: from.category,
    path: from.path,
    parent_id: from.path.length > 1 ? (from.path.at(-2) ?? null) : null,
    min_level: 0,
    status: 'active',
    is_organization: from.is_organization,
  };
}

const groups = new Map<number, Group>([
  [5, group(5, osubbGroup)],
  [7, group(7, eduGroup)],
  [12, group(12, socialMediaGroup)],
  [20, group(20, festivalGroup)],
]);

/** An Educațional member (explicit roster row). */
const myGroups: MyGroup[] = [
  {
    id: 7,
    name: 'Educațional',
    short: 'EDU',
    color: '#284C93',
    category: 'department',
    path: [7],
    is_organization: false,
    min_level: 0,
    status: 'active',
    group_role: 'member',
    explicit: true,
    automatic: false,
  },
];

function event(overrides: Partial<EventPresentation> = {}): EventPresentation {
  return {
    id: 1,
    title: 'Ședință Educațional',
    type: 'sedinta',
    groupId: 7,
    group: eduGroup,
    campaignId: null,
    startsAt: '2026-10-20T07:00:00.000Z',
    endsAt: '2026-10-20T09:00:00.000Z',
    dayKey: '2026-10-20',
    allDay: false,
    lastDayKey: overrides.dayKey ?? '2026-10-20',
    multiDay: false,
    dayLabel: 'marți, 20 octombrie 2026',
    startTime: '10:00',
    endTime: '12:00',
    location: 'Sala 305',
    capacity: 30,
    description: 'Planificarea activităților lunii.',
    minLevel: 0,
    createdBy: null,
    cancelledAt: null,
    cancelReason: null,
    approvalStatus: 'approved',
    rejectionReason: null,
    ...overrides,
  };
}

const festivalEvent = event({
  id: 2,
  title: 'Festival deschis',
  groupId: 20,
  group: festivalGroup,
  startsAt: '2026-10-21T15:00:00.000Z',
  endsAt: null,
  dayKey: '2026-10-21',
  dayLabel: 'miercuri, 21 octombrie 2026',
  startTime: '18:00',
  endTime: null,
  location: null,
  capacity: null,
  description: null,
});

const pastEvent = event({
  id: 9,
  title: 'Ședință de septembrie',
  startsAt: '2026-09-01T15:00:00.000Z',
  endsAt: null,
  dayKey: '2026-09-01',
  dayLabel: 'marți, 1 septembrie 2026',
  startTime: '18:00',
  endTime: null,
});

function task(overrides: Partial<CalendarTaskRow> = {}): CalendarTaskRow {
  return {
    id: 100,
    title: 'Afiș pentru ședință',
    status: 'in_progress',
    deadline: '2026-10-20T15:00:00.000Z',
    group_id: 12,
    campaign_id: null,
    group: socialMediaGroup,
    ...overrides,
  };
}

function query<T>(data: T, overrides: Record<string, unknown> = {}) {
  return {
    data,
    error: null,
    isError: false,
    isPending: false,
    refetch: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
}

function setEvents(
  data: EventPresentation[] | undefined,
  overrides: Record<string, unknown> = {},
) {
  const result = query(data, overrides);
  hooks.useEventsInRange.mockReturnValue(result);
  return result;
}

/** A Storage stand-in, so a test decides what the device remembers. */
function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const storage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void store.set(key, value)),
    removeItem: vi.fn((key: string) => void store.delete(key)),
    clear: vi.fn(() => store.clear()),
    key: vi.fn(),
    length: 0,
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

function renderCalendar(url = '/calendar') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CalendarScreen />
    </MemoryRouter>,
  );
}

describe('CalendarScreen', () => {
  beforeEach(() => {
    // Only Date is faked: today is 14 October 2026 in Bucharest.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T09:00:00.000Z'));
    stubStorage();
    Element.prototype.scrollIntoView = vi.fn();
    hooks.useGroups.mockReturnValue(query(groups));
    hooks.useCalendarWork.mockReturnValue({
      ready: true,
      work: undefined,
      failed: false,
      error: undefined,
      retry: vi.fn(),
    });
    hooks.useCampaigns.mockReturnValue(
      query([{ id: 3, name: 'Bun venit', group_id: 7, is_active: true }]),
    );
    hooks.useMyGroupRoles.mockReturnValue(query(myGroups));
    hooks.useMyEventAnswers.mockReturnValue(query(new Map()));
    hooks.useEvent.mockReturnValue(query(undefined, { isPending: true }));
    hooks.useSetEventRsvp.mockReturnValue({
      isPending: false,
      mutateAsync: vi.fn(),
    });
    hooks.useMyTasksInRange.mockReturnValue(query([task()]));
    hooks.usePendingCandidatureTasks.mockReturnValue(query([]));
    hooks.useTaskManagement.mockReturnValue(query(false));
    hooks.useManagedTasks.mockReturnValue(
      query(undefined, { isPending: true }),
    );
    setEvents([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('Agendă', () => {
    it('opens on the agenda from today, open-ended, by default', () => {
      renderCalendar();

      expect(
        screen.getByRole('heading', { level: 1, name: 'Calendar' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Agendă' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      // Today's Bucharest midnight, no end: a window, not a `now` floor.
      expect(hooks.useEventsInRange).toHaveBeenLastCalledWith({
        from: '2026-10-13T21:00:00.000Z',
      });
    });

    it('shows a screen-specific loading state', () => {
      setEvents(undefined, { isPending: true });
      renderCalendar();
      expect(screen.getByText('Se încarcă evenimentele…')).toBeInTheDocument();
    });

    it('explains when the member has no upcoming visible events', () => {
      renderCalendar();
      expect(
        screen.getByText('Nu sunt evenimente viitoare pentru tine.'),
      ).toBeInTheDocument();
    });

    it('says the interval is empty when the range starts another day', () => {
      renderCalendar('/calendar?de_la=2026-11-01&pana_la=2026-11-30');
      expect(
        screen.getByText('Nu sunt evenimente în acest interval.'),
      ).toBeInTheDocument();
      expect(hooks.useEventsInRange).toHaveBeenLastCalledWith({
        from: '2026-10-31T22:00:00.000Z',
        to: '2026-11-30T22:00:00.000Z',
      });
    });

    // An end alone bounds only the end: the today floor is for no range at
    // all. Mutation this catches: defaulting `from` to today whenever it is
    // unset, which makes this window empty.
    it('reads everything up to an end day when only Până la is set', () => {
      setEvents([pastEvent]);
      renderCalendar('/calendar?pana_la=2026-09-01');

      expect(hooks.useEventsInRange).toHaveBeenLastCalledWith({
        to: '2026-09-01T21:00:00.000Z',
      });
      expect(
        screen.getByRole('heading', { level: 1, name: 'Calendar' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('article', { name: 'Ședință de septembrie' }),
      ).toBeInTheDocument();
    });

    it('sends nothing while the range is inverted', () => {
      renderCalendar('/calendar?de_la=2026-11-10&pana_la=2026-11-01');
      expect(hooks.useEventsInRange).toHaveBeenLastCalledWith(null);
    });

    it('shows a safe error and retries the query', async () => {
      const user = userEvent.setup();
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const { refetch } = setEvents(undefined, {
        error: { code: '42501', message: 'permission denied' },
        isError: true,
      });

      renderCalendar();
      await user.click(
        screen.getByRole('button', { name: 'Încearcă din nou' }),
      );

      expect(
        screen.getByText('Nu am putut încărca evenimentele.'),
      ).toBeInTheDocument();
      expect(refetch).toHaveBeenCalledOnce();
      consoleError.mockRestore();
    });

    it('renders chronological day groups as a semantic agenda', () => {
      setEvents([event(), festivalEvent]);
      renderCalendar();

      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'marți, 20 octombrie 2026',
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'miercuri, 21 octombrie 2026',
        }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(2);
    });

    it('shows Group identity, time, place, and informational capacity', () => {
      setEvents([event()]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Ședință Educațional' });
      expect(card).toHaveStyle({ '--event-accent': '#284C93' });
      expect(within(card).getByText('Ședință')).toBeInTheDocument();
      expect(within(card).getByText('Educațional')).toBeInTheDocument();
      expect(within(card).getByText('10:00–12:00')).toBeInTheDocument();
      expect(within(card).getByText('Sala 305')).toBeInTheDocument();
      // One label for one number (B5): the icon draws it, a screen reader
      // hears "Locuri", and the three sit on one line of `dl.event-details`.
      for (const label of ['Ora', 'Loc', 'Locuri']) {
        const term = within(card).getByText(label);
        expect(term).toHaveClass('sr-only');
        expect(term.closest('dl')).toHaveClass('event-details');
        expect(
          term.nextElementSibling?.querySelector('svg[aria-hidden="true"]'),
        ).not.toBeNull();
      }
      expect(within(card).getByText('30')).toBeInTheDocument();
      expect(within(card).queryByText(/Capacitate/)).not.toBeInTheDocument();
      expect(within(card).queryByText(/persoane/)).not.toBeInTheDocument();
      expect(
        within(card).getByLabelText('Răspuns pentru Ședință Educațional'),
      ).toBeInTheDocument();
      // Under the Agendă's day heading the card repeats only the time.
      expect(within(card).queryByText(/Data/)).not.toBeInTheDocument();
      expect(card.querySelectorAll('time')).toHaveLength(1);
    });

    // B25: nobody answers a deadline, past or future.
    it('offers no RSVP on a deadline Event', () => {
      setEvents([
        event({ type: 'deadline', title: 'Deadline: raport trimestrial' }),
      ]);
      renderCalendar();

      const card = screen.getByRole('article', {
        name: 'Deadline: raport trimestrial',
      });
      expect(within(card).getByText('Deadline')).toBeInTheDocument();
      expect(within(card).queryByText('Participi?')).not.toBeInTheDocument();
      expect(
        within(card).queryByRole('button', { name: 'Particip' }),
      ).not.toBeInTheDocument();
    });

    // #849: a cancelled Event stays as history — the badge, its reason, and
    // no RSVP, even though it has not started yet.
    it('shows a cancelled Event as Anulat with its reason and no RSVP', () => {
      setEvents([
        event({
          title: 'Ședință anulată',
          cancelledAt: '2026-10-19T10:00:00.000Z',
          cancelReason: 'Sala nu mai este disponibilă.',
          approvalStatus: 'approved',
          rejectionReason: null,
        }),
      ]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Ședință anulată' });
      expect(within(card).getByText('Anulat')).toBeInTheDocument();
      expect(
        within(card).getByText('Sala nu mai este disponibilă.'),
      ).toBeInTheDocument();
      expect(within(card).queryByText('Participi?')).not.toBeInTheDocument();
      expect(
        within(card).queryByRole('button', { name: 'Particip' }),
      ).not.toBeInTheDocument();
    });

    it('asks each Agendă card for its manage controls', () => {
      setEvents([event({ id: 9, title: 'Ședință de gestionat' })]);
      renderCalendar();

      const card = screen.getByRole('article', {
        name: 'Ședință de gestionat',
      });
      expect(within(card).getByTestId('manage-9')).toBeInTheDocument();
      expect(within(card).getByTestId('attendance-9')).toBeInTheDocument();
    });

    it('asks no card for Cine participă on a deadline, which takes no answers', () => {
      setEvents([event({ id: 10, type: 'deadline', title: 'Termen raport' })]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Termen raport' });
      expect(within(card).queryByTestId('attendance-10')).toBeNull();
    });

    it('keeps Cine participă on a cancelled Event: its answers are history', () => {
      setEvents([
        event({
          id: 11,
          title: 'Ședință anulată',
          cancelledAt: '2026-10-19T10:00:00.000Z',
          cancelReason: 'Sala nu mai este disponibilă.',
          approvalStatus: 'approved',
          rejectionReason: null,
        }),
      ]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Ședință anulată' });
      expect(within(card).getByTestId('attendance-11')).toBeInTheDocument();
    });

    // Mutation this catches: delete the ancestor walk in groupAccentColor and
    // a Department Team's card goes flat grey; stop passing the Groups into
    // EventCard and it loses its Department's name.
    it("gives a Child Group's card its Department's colour and name", () => {
      // A Social Media member: the Team's Events are theirs.
      hooks.useMyGroupRoles.mockReturnValue(
        query([
          { ...myGroups[0], id: 12, name: 'Social Media', path: [7, 12] },
        ]),
      );
      setEvents([
        event({
          title: 'Ședință Social Media',
          groupId: 12,
          group: socialMediaGroup,
        }),
      ]);
      renderCalendar();

      const card = screen.getByRole('article', {
        name: 'Ședință Social Media',
      });
      expect(card).toHaveStyle({ '--event-accent': '#284C93' });
      expect(
        within(card).getByText('Social Media · Educațional'),
      ).toBeInTheDocument();
    });

    // Ruling of 2026-09-28: an Other OSUBB Event is grey and named by its
    // Group; the "Alt eveniment OSUBB" label is gone from every surface.
    it('greys an Other OSUBB Event named by its Group, until the member says Vin', () => {
      setEvents([
        festivalEvent,
        event({ id: 3, title: 'AG', groupId: 5, group: osubbGroup }),
      ]);
      const { unmount } = renderCalendar();

      const other = screen.getByRole('article', { name: 'Festival deschis' });
      expect(other).toHaveStyle({ '--event-accent': 'var(--event-other)' });
      expect(within(other).getByText('Festival')).toBeInTheDocument();
      const organization = screen.getByRole('article', { name: 'AG' });
      expect(organization).toHaveStyle({
        '--event-accent': 'var(--scope-org)',
      });
      expect(within(organization).getByText('OSUBB')).toBeInTheDocument();
      expect(screen.queryByText(/Alt eveniment OSUBB/)).not.toBeInTheDocument();
      unmount();

      hooks.useMyEventAnswers.mockReturnValue(query(new Map([[2, 'going']])));
      renderCalendar();
      const answered = screen.getByRole('article', {
        name: 'Festival deschis',
      });
      expect(answered).toHaveStyle({ '--event-accent': '#1B9E4B' });
      expect(within(answered).getByText('Festival')).toBeInTheDocument();
    });

    it('omits absent optional event details instead of rendering placeholders', () => {
      setEvents([
        event({
          location: null,
          capacity: null,
          description: null,
          endsAt: null,
          endTime: null,
        }),
      ]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Ședință Educațional' });
      expect(within(card).getByText('10:00')).toBeInTheDocument();
      expect(within(card).queryByText('Locuri')).not.toBeInTheDocument();
      expect(within(card).queryByText('Sala 305')).not.toBeInTheDocument();
    });

    it('narrows Events by the Work Filter in the URL', () => {
      setEvents([
        event(),
        festivalEvent,
        event({ id: 4, title: 'Campanie', campaignId: 3 }),
      ]);
      renderCalendar('/calendar?grup=7');

      expect(screen.queryByRole('article', { name: 'Festival deschis' })).toBe(
        null,
      );
      expect(screen.getAllByRole('article')).toHaveLength(2);
    });

    it('says the range is empty for a chosen Group with nothing in it (R40)', () => {
      setEvents([event()]);
      renderCalendar('/calendar?grup=20');
      expect(
        screen.getByText('Nimic programat de acum înainte.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Arată toate grupurile' }),
      ).toBeInTheDocument();
    });

    it('narrows Events by the Campaign level', () => {
      setEvents([
        event(),
        event({ id: 4, title: 'Eveniment de campanie', campaignId: 3 }),
      ]);
      renderCalendar('/calendar?grup=7&campanie=3');

      expect(screen.getAllByRole('article')).toHaveLength(1);
      expect(
        screen.getByRole('article', { name: 'Eveniment de campanie' }),
      ).toBeInTheDocument();
    });
  });

  describe('the ?event= deep link', () => {
    it('opens the Agendă on a past Event, scrolled to and focused', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      hooks.useEvent.mockReturnValue(query(pastEvent));
      setEvents([pastEvent, event()]);

      renderCalendar('/calendar?event=9');

      expect(hooks.useEvent).toHaveBeenCalledWith(9);
      // #1012 (R37): the linked Event is open, so its Notifications are read.
      expect(readNotificationsAbout).toHaveBeenCalledWith(['event:9']);
      expect(screen.getByRole('button', { name: 'Agendă' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      // The window widens back to the Event's day (1 September, Bucharest).
      expect(hooks.useEventsInRange).toHaveBeenLastCalledWith({
        from: '2026-08-31T21:00:00.000Z',
      });
      const card = screen.getByRole('article', {
        name: 'Ședință de septembrie',
      });
      expect(card).toHaveFocus();
      expect(card.scrollIntoView).toHaveBeenCalled();
      expect(card).toHaveAttribute('aria-current', 'true');
      // RSVP stays meaningful only on future Events (ADR-0008 amended).
      expect(
        within(card).getByText('Evenimentul a avut loc.'),
      ).toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: 'Particip' })).toBe(
        null,
      );
    });

    it('does not overwrite the remembered view', () => {
      const storage = stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      hooks.useEvent.mockReturnValue(query(pastEvent));
      setEvents([pastEvent]);

      renderCalendar('/calendar?event=9');

      expect(storage.setItem).not.toHaveBeenCalled();
    });

    /* Audit D-11: a created Event comes into view (its card carries the
       receipt, NewEventControl's suite). */
    it('opens the Agendă on a newly created Event', async () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      const user = userEvent.setup();
      renderCalendar();

      hooks.useEvent.mockReturnValue(query(pastEvent));
      setEvents([pastEvent]);
      await user.click(screen.getByRole('button', { name: 'Eveniment nou' }));

      expect(hooks.useEvent).toHaveBeenLastCalledWith(9);
      expect(screen.getByRole('button', { name: 'Agendă' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('says so when RLS hides the Event', () => {
      hooks.useEvent.mockReturnValue(query(null));
      setEvents([event()]);

      renderCalendar('/calendar?event=404');

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Evenimentul nu este disponibil.',
      );
      expect(screen.getAllByRole('article')).toHaveLength(1);
    });

    describe('Grupuri preferate (R43)', () => {
      afterEach(() => {
        preferences.muted = new Set();
      });

      it('opens on the preferred Groups, with the chip in the toolbar', () => {
        preferences.muted = new Set([20]);
        setEvents([event(), festivalEvent]);
        renderCalendar();
        expect(
          screen.getByRole('article', { name: 'Ședință Educațional' }),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole('article', { name: 'Festival deschis' }),
        ).toBeNull();
        expect(
          screen.getByRole('button', { name: 'Doar grupurile preferate' }),
        ).toBeInTheDocument();
      });

      it('keeps an Event the member answered Particip to', () => {
        preferences.muted = new Set([20]);
        hooks.useMyEventAnswers.mockReturnValue(query(new Map([[2, 'going']])));
        setEvents([event(), festivalEvent]);
        renderCalendar();
        expect(
          screen.getByRole('article', { name: 'Festival deschis' }),
        ).toBeInTheDocument();
      });

      it('shows everything after Arată tot, and says when the preferred Groups hold nothing', async () => {
        preferences.muted = new Set([20]);
        setEvents([festivalEvent]);
        const user = userEvent.setup();
        renderCalendar();
        expect(
          screen.getByText(
            'Nimic în grupurile tale preferate în acest interval.',
          ),
        ).toBeInTheDocument();
        await user.click(
          screen.getByRole('button', { name: 'Doar grupurile preferate' }),
        );
        expect(
          screen.getByRole('article', { name: 'Festival deschis' }),
        ).toBeInTheDocument();
      });

      it('lets a Group chosen in the Work Filter win', () => {
        preferences.muted = new Set([20]);
        setEvents([event(), festivalEvent]);
        renderCalendar('/calendar?grup=20');
        expect(
          screen.getByRole('article', { name: 'Festival deschis' }),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole('button', { name: 'Doar grupurile preferate' }),
        ).toBeNull();
      });
    });
  });

  describe('Lună', () => {
    // Fails if the month loads as a stack of bars: its grid is known before
    // any Event arrives, so the page keeps its shape while they come.
    it('holds the month’s grid, its days numbered, while its Events load', async () => {
      const user = userEvent.setup();
      stubStorage();
      setEvents(undefined, { isPending: true });
      renderCalendar();
      await user.click(screen.getByRole('button', { name: 'Lună' }));
      const status = screen.getByRole('status', { name: 'Se încarcă luna…' });
      const grid = status.querySelector('table.calendar-grid');
      expect(grid).not.toBeNull();
      expect(grid?.querySelectorAll('th')).toHaveLength(7);
      expect(grid?.querySelectorAll('tbody tr').length).toBeGreaterThanOrEqual(
        4,
      );
      expect(grid?.textContent).toContain('31');
      expect(
        status.querySelectorAll('[data-slot="skeleton"]').length,
      ).toBeGreaterThan(0);
      // Nothing to press until the month is read.
      expect(status.querySelector('button')).toBeNull();
      expect(
        screen.queryByRole('table', { name: 'octombrie 2026' }),
      ).toBeNull();
    });

    it('marks the chip of a pending or rejected Event (final review, 2026-10-13)', async () => {
      const user = userEvent.setup();
      stubStorage();
      setEvents([
        event({ id: 71, title: 'Gala', approvalStatus: 'pending' }),
        event({
          id: 72,
          title: 'Bal',
          approvalStatus: 'rejected',
          rejectionReason: 'Se suprapune.',
        }),
        event({ id: 73, title: 'Ședință' }),
      ]);
      renderCalendar();
      await user.click(screen.getByRole('button', { name: 'Lună' }));
      const chips = Array.from(
        document.querySelectorAll<HTMLElement>('.calendar-chip'),
      );
      const byTitle = (title: string) =>
        chips.find((chip) => chip.textContent?.includes(title));
      expect(byTitle('Gala')).toHaveClass('is-pending');
      expect(byTitle('Bal')).toHaveClass('is-rejected');
      expect(byTitle('Ședință')).not.toHaveClass('is-pending');
      expect(byTitle('Ședință')).not.toHaveClass('is-rejected');
    });

    // #1098 (R63): one bar across the days, broken at the week row, its
    // title on the first piece of each row; each day lists the Event.
    it('draws a several-day Event as one bar across its days and lists it on each', async () => {
      const user = userEvent.setup();
      stubStorage();
      setEvents([
        event({
          id: 81,
          title: 'Tabăra de toamnă',
          allDay: true,
          multiDay: true,
          // Friday 23 to Tuesday 27 October 2026.
          dayKey: '2026-10-23',
          lastDayKey: '2026-10-27',
          startsAt: '2026-10-22T21:00:00.000Z',
          endsAt: '2026-10-27T22:00:00.000Z',
        }),
      ]);
      renderCalendar();
      await user.click(screen.getByRole('button', { name: 'Lună' }));
      const pieces = Array.from(
        document.querySelectorAll<HTMLElement>('[data-event-bar="81"]'),
      );
      expect(pieces).toHaveLength(5);
      const titled = pieces.filter((piece) => piece.textContent !== '');
      expect(titled.map((piece) => piece.textContent)).toEqual([
        'Tabăra de toamnă',
        'Tabăra de toamnă',
      ]);
      // Friday's piece opens the bar and goes on; Sunday's ends the row.
      expect(pieces[0]).toHaveClass('joins-after');
      expect(pieces[0]).not.toHaveClass('goes-on-before');
      expect(pieces[2]).toHaveClass('goes-on-after');
      expect(pieces[2]).not.toHaveClass('joins-after');
      expect(pieces[3]).toHaveClass('goes-on-before');
      // It is a bar, never a chip of its own as well.
      expect(
        Array.from(document.querySelectorAll('.calendar-chip-text')).filter(
          (text) => text.textContent === 'Tabăra de toamnă',
        ),
      ).toHaveLength(2);

      await user.click(
        screen.getByRole('button', {
          name: 'duminică, 25 octombrie 2026: 1 eveniment',
        }),
      );
      const list = screen.getByRole('list', { name: 'Evenimente' });
      expect(
        within(list).getByRole('article', { name: 'Tabăra de toamnă' }),
      ).toHaveTextContent('Toată ziua · până marți, 27 oct.');
    });

    it('remembers the view on this device across a reload', async () => {
      const user = userEvent.setup();
      const storage = stubStorage();
      const { unmount } = renderCalendar();

      await user.click(screen.getByRole('button', { name: 'Lună' }));

      expect(storage.setItem).toHaveBeenCalledWith(
        CALENDAR_VIEW_STORAGE_KEY,
        'month',
      );
      expect(
        screen.getByRole('table', { name: 'octombrie 2026' }),
      ).toBeInTheDocument();
      unmount();

      renderCalendar();
      expect(screen.getByRole('button', { name: 'Lună' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(
        screen.getByRole('heading', { level: 1, name: 'Calendar' }),
      ).toBeInTheDocument();
    });

    // C2: the month's name sits between its arrows, not only in the title.
    it('puts the month label between the arrows', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      renderCalendar();

      const label = screen.getByRole('heading', {
        level: 2,
        name: 'octombrie 2026',
      });
      const previous = screen.getByRole('button', {
        name: 'Luna anterioară: septembrie 2026',
      });
      const next = screen.getByRole('button', {
        name: 'Luna următoare: noiembrie 2026',
      });
      expect(label.previousElementSibling).toBe(previous);
      expect(label.nextElementSibling).toBe(next);
      expect(screen.queryByText(/Alt eveniment OSUBB/)).not.toBeInTheDocument();
    });

    // C1: one column, the kit's header (weekday eyebrow, date title) and an
    // EmptyState in a box as tall as its sentence.
    it('shows the selected day as a kit panel with an empty state', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      renderCalendar();

      const panel = screen.getByRole('region', { name: '14 octombrie 2026' });
      expect(panel).toHaveAttribute('data-slot', 'panel');
      expect(within(panel).getByText('miercuri')).toHaveAttribute(
        'data-slot',
        'section-eyebrow',
      );
      const empty = within(panel).getByText('Nimic programat în această zi.');
      expect(empty.closest('[data-slot=empty-state]')).not.toBeNull();
      expect(empty.closest('[data-slot=panel-box]')).not.toBeNull();
    });

    it('still works when storage is unavailable', async () => {
      const user = userEvent.setup();
      vi.stubGlobal('localStorage', {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      });
      renderCalendar();

      await user.click(screen.getByRole('button', { name: 'Lună' }));

      expect(
        screen.getByRole('table', { name: 'octombrie 2026' }),
      ).toBeInTheDocument();
    });

    it('reads the whole grid, past days included, and marks today', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      renderCalendar();

      // 28 September → 1 November: the grid's weeks, Bucharest midnights.
      expect(hooks.useEventsInRange).toHaveBeenLastCalledWith({
        from: '2026-09-27T21:00:00.000Z',
        to: '2026-11-01T22:00:00.000Z',
      });
      expect(
        screen.getByRole('button', { name: /^miercuri, 14 octombrie 2026/ }),
      ).toHaveAttribute('aria-current', 'date');
    });

    // Fails if the month reads the member's whole list (every Task they ever
    // finished) instead of the month the grid shows (ruling R55).
    it('reads only the member’s own Tasks of the month the grid shows', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      renderCalendar();
      expect(hooks.useMyTasksInRange).toHaveBeenLastCalledWith({
        from: '2026-09-27T21:00:00.000Z',
        to: '2026-11-01T22:00:00.000Z',
      });
      await user.click(screen.getByRole('button', { name: /^Luna următoare/ }));
      expect(hooks.useMyTasksInRange).toHaveBeenLastCalledWith({
        from: '2026-10-25T22:00:00.000Z',
        to: '2026-12-06T22:00:00.000Z',
      });
    });

    it('lists a tapped day below the grid: Events as cards, Tasks as rows', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      setEvents([event(), festivalEvent]);
      renderCalendar();

      const day = screen.getByRole('button', {
        name: 'marți, 20 octombrie 2026: 1 eveniment, 1 termen de task',
      });
      await user.click(day);

      expect(day).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: '20 octombrie 2026',
        }),
      ).toBeInTheDocument();
      expect(screen.getByText('marți')).toHaveAttribute(
        'data-slot',
        'section-eyebrow',
      );
      // The cards are the day's content: no box around them.
      const card = screen.getByRole('article', { name: 'Ședință Educațional' });
      expect(card.closest('[data-slot=panel-box]')).toBeNull();
      expect(card.closest('[data-slot=panel-body]')).not.toBeNull();
      const row = screen.getByRole('link', { name: /Afiș pentru ședință/ });
      expect(row).toHaveAttribute('href', '/tracker?task=100');
      expect(row).toHaveTextContent('În lucru');
      expect(row).toHaveTextContent('Taskul tău');
      expect(screen.queryByRole('article', { name: 'Festival deschis' })).toBe(
        null,
      );
    });

    it('adds pending candidatures to the own deadlines', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      hooks.useMyTasksInRange.mockReturnValue(query([]));
      hooks.usePendingCandidatureTasks.mockReturnValue(
        query([task({ id: 101, title: 'Voluntar la stand' })]),
      );
      renderCalendar();

      expect(
        screen.getByRole('button', {
          name: 'marți, 20 octombrie 2026: 1 termen de task',
        }),
      ).toBeInTheDocument();
    });

    it('offers managers the managed Tasks behind a toggle', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      hooks.useTaskManagement.mockReturnValue(query(true));
      hooks.useManagedTasks.mockImplementation(
        (_range: unknown, enabled: boolean) =>
          enabled
            ? query([
                task({
                  id: 102,
                  title: 'Raport trimestrial',
                  deadline: '2026-10-22T09:00:00.000Z',
                }),
                // A finished managed Task keeps its deadline on the grid.
                task({
                  id: 103,
                  title: 'Raport predat',
                  status: 'completed',
                  deadline: '2026-10-22T10:00:00.000Z',
                }),
              ])
            : query(undefined, { isPending: true }),
      );
      renderCalendar();

      const toggle = screen.getByRole('button', {
        name: 'Taskurile gestionate',
      });
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
      expect(
        screen.getByRole('button', { name: 'joi, 22 octombrie 2026' }),
      ).toBeInTheDocument();

      await user.click(toggle);

      expect(toggle).toHaveAttribute('aria-pressed', 'true');
      // Only the month the grid shows is read: 28 September to 1 November,
      // Bucharest days, the clock change of 25 October inside it.
      expect(hooks.useManagedTasks).toHaveBeenLastCalledWith(
        { from: '2026-09-27T21:00:00.000Z', to: '2026-11-01T22:00:00.000Z' },
        true,
      );
      // The Work Filter offers the managed deadlines' Groups too (Rule W).
      expect(hooks.useCalendarWork).toHaveBeenLastCalledWith(true);
      expect(
        screen.getByRole('button', {
          name: 'joi, 22 octombrie 2026: 2 termene de task',
        }),
      ).toBeInTheDocument();
      // Another month is another read.
      await user.click(screen.getByRole('button', { name: /^Luna următoare/ }));
      expect(hooks.useManagedTasks).toHaveBeenLastCalledWith(
        { from: '2026-10-25T22:00:00.000Z', to: '2026-12-06T22:00:00.000Z' },
        true,
      );
      await user.click(
        screen.getByRole('button', { name: /^Luna anterioară/ }),
      );
      // The Agendă draws no managed deadline, so it offers none of their Groups.
      await user.click(screen.getByRole('button', { name: 'Agendă' }));
      expect(hooks.useCalendarWork).toHaveBeenLastCalledWith(false);
    });

    it('offers every Group, those with no work included, and Campaigns by Rule W (R40)', async () => {
      const user = userEvent.setup();
      hooks.useCalendarWork.mockReturnValue({
        ready: true,
        work: [
          { group_id: 12, campaign_id: 3 },
          { group_id: 20, campaign_id: null },
        ],
      });
      renderCalendar();
      // Filtrează sits on the header's row, beside the view switch.
      expect(
        filterButton().closest('[data-slot="page-actions"]'),
      ).not.toBeNull();
      const sheet = await openFilters(user);
      await user.click(
        screen.getByRole('combobox', { name: 'Grup principal' }),
      );
      // OSUBB owns nothing here, and is offered all the same.
      expect(
        (await screen.findAllByRole('option')).map((o) => o.textContent),
      ).toEqual(['OSUBB', 'Educațional', 'Festival']);
      // One Campaign only: Rule W still hides the level.
      expect(screen.queryByRole('combobox', { name: 'Campanie' })).toBeNull();
      expect(sheet).toHaveAccessibleDescription(
        'Grupul include subgrupurile sale.',
      );
    });

    it('draws both Group levels with the managed toggle off and a single root (R40)', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      // Everything sits under the Organization and the only item is in
      // Social Media, so Rule W would draw no Group level at all.
      hooks.useGroups.mockReturnValue(
        query(
          new Map<number, Group>([
            [5, group(5, osubbGroup)],
            [7, group(7, { ...eduGroup, path: [5, 7] })],
            [12, group(12, { ...socialMediaGroup, path: [5, 7, 12] })],
            [20, group(20, { ...festivalGroup, path: [5, 20] })],
          ]),
        ),
      );
      hooks.useCalendarWork.mockReturnValue({
        ready: true,
        work: [{ group_id: 12, campaign_id: null }],
      });
      hooks.useTaskManagement.mockReturnValue(query(true));
      renderCalendar();
      expect(
        screen.getByRole('button', { name: 'Taskurile gestionate' }),
      ).toHaveAttribute('aria-pressed', 'false');
      expect(hooks.useCalendarWork).toHaveBeenLastCalledWith(false);

      await openFilters(user);
      await user.click(
        screen.getByRole('combobox', { name: 'Grup principal' }),
      );
      expect(
        (await screen.findAllByRole('option')).map((o) => o.textContent),
      ).toEqual(['OSUBB']);
      await user.keyboard('{Escape}');
      await user.click(screen.getByRole('combobox', { name: 'Subgrup' }));
      // Every Group below, in tree order: Educațional directly before its
      // Child Group, and Festival, which owns nothing.
      expect(
        (await screen.findAllByRole('option')).map(
          (o) => o.textContent?.split('·')[0]?.trim() ?? '',
        ),
      ).toEqual(['Educațional', 'Social Media', 'Festival']);
    });

    it('keeps the Subgrup drawn, disabled, under a Group with none below it (R40)', async () => {
      const user = userEvent.setup();
      renderCalendar('/calendar?grup=20');
      await openFilters(user);
      const sub = screen.getByRole('combobox', { name: 'Subgrup' });
      expect(sub).toBeDisabled();
      expect(sub).toHaveTextContent('Fără subgrupuri');
    });

    it('says the month is empty for a Group with nothing in it, and shows every Group again (R40)', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      setEvents([event()]);
      renderCalendar('/calendar?grup=20');

      expect(screen.getByText('Nimic în luna aceasta.')).toBeInTheDocument();
      expect(screen.queryByRole('table')).toBeNull();

      await user.click(
        screen.getByRole('button', { name: 'Arată toate grupurile' }),
      );
      expect(screen.queryByText('Nimic în luna aceasta.')).toBeNull();
      expect(
        screen.getByRole('table', { name: 'octombrie 2026' }),
      ).toBeInTheDocument();
    });

    it('keeps the grid for a chosen Group with something that month (R40)', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      // Only a Task deadline in Social Media, below Educațional.
      renderCalendar('/calendar?grup=7');
      expect(screen.queryByText('Nimic în luna aceasta.')).toBeNull();
      expect(
        screen.getByRole('table', { name: 'octombrie 2026' }),
      ).toBeInTheDocument();
    });

    it('does not call a Group empty while its deadlines are still loading (R40)', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      hooks.useMyTasksInRange.mockReturnValue(
        query(undefined, { isPending: true }),
      );
      renderCalendar('/calendar?grup=20');
      expect(screen.queryByText('Nimic în luna aceasta.')).toBeNull();
    });

    it('shows a retry when the Events or deadlines behind the filter fail', async () => {
      const user = userEvent.setup();
      const retry = vi.fn();
      hooks.useCalendarWork.mockReturnValue({
        ready: true,
        work: undefined,
        failed: true,
        error: new Error('network'),
        retry,
      });
      renderCalendar();
      await user.click(
        screen.getByRole('button', { name: 'Reîncarcă filtrele' }),
      );
      expect(retry).toHaveBeenCalled();
    });

    it('hides the managed toggle from a member without management', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      renderCalendar();
      expect(
        screen.queryByRole('button', { name: 'Taskurile gestionate' }),
      ).toBeNull();
    });

    it('narrows Events and Task chips alike by the Work Filter', () => {
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      setEvents([event(), festivalEvent]);
      hooks.useMyTasksInRange.mockReturnValue(
        query([
          task(),
          task({
            id: 103,
            title: 'Standul festivalului',
            group_id: 20,
            group: festivalGroup,
            deadline: '2026-10-21T09:00:00.000Z',
          }),
        ]),
      );
      renderCalendar('/calendar?grup=20');

      expect(
        screen.getByRole('button', {
          name: 'miercuri, 21 octombrie 2026: 1 eveniment, 1 termen de task',
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'marți, 20 octombrie 2026' }),
      ).toBeInTheDocument();
    });

    it('lets the range pick the month and the arrows move it', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      renderCalendar('/calendar?de_la=2026-12-05');

      expect(
        screen.getByRole('table', { name: 'decembrie 2026' }),
      ).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Luna următoare: ianuarie 2027' }),
      );
      expect(
        screen.getByRole('table', { name: 'ianuarie 2027' }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Luna curentă' }));
      expect(
        screen.getByRole('table', { name: 'octombrie 2026' }),
      ).toBeInTheDocument();
    });
  });

  /* Alex, 2026-10-18: an Event "În așteptare", clicked by someone who may
     publish it, opens on Publică / Respinge. */
  describe('a pending Event, for a Member who decides it', () => {
    const gala = event({
      id: 71,
      title: 'Gala OSUBB',
      groupId: 5,
      group: osubbGroup,
      approvalStatus: 'pending',
    });
    const reviewButton = { name: 'Revizuiește evenimentul Gala OSUBB' };
    const galaChip = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.calendar-chip')).find(
        (chip) => chip.textContent?.includes('Gala OSUBB'),
      );

    beforeEach(() => {
      capability.manageRoles = true;
    });
    afterEach(() => {
      capability.manageRoles = false;
    });

    it('opens its review from its Agendă card', async () => {
      const user = userEvent.setup();
      setEvents([gala]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Gala OSUBB' });
      await user.click(within(card).getByRole('button', reviewButton));

      expect(
        screen.getByRole('dialog', { name: 'Revizuire eveniment 71' }),
      ).toBeVisible();
    });

    it('closes on the decision and leaves its receipt on the card', async () => {
      const user = userEvent.setup();
      setEvents([gala]);
      renderCalendar();

      const card = screen.getByRole('article', { name: 'Gala OSUBB' });
      await user.click(within(card).getByRole('button', reviewButton));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Respinge',
        }),
      );

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(within(card).getByTestId('manage-71')).toHaveTextContent(
        'Evenimentul a fost respins.',
      );
    });

    it('opens its review from its chip in Lună, and lists its day', async () => {
      const user = userEvent.setup();
      stubStorage({ [CALENDAR_VIEW_STORAGE_KEY]: 'month' });
      setEvents([gala]);
      renderCalendar();

      const chip = galaChip();
      expect(chip).toBeDefined();
      await user.click(chip as HTMLElement);

      expect(
        screen.getByRole('dialog', { name: 'Revizuire eveniment 71' }),
      ).toBeVisible();
      expect(chip?.closest('button')).toHaveAttribute('aria-pressed', 'true');
    });

    it('opens its review once from the ?event= link its request Notification carries', async () => {
      const user = userEvent.setup();
      hooks.useEvent.mockReturnValue(query(gala));
      setEvents([gala]);
      renderCalendar('/calendar?event=71');

      expect(
        screen.getByRole('dialog', { name: 'Revizuire eveniment 71' }),
      ).toBeVisible();
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Renunță',
        }),
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      // The card stays where the link landed, its review a click away.
      expect(
        screen.getByRole('article', { name: 'Gala OSUBB' }),
      ).toHaveAttribute('aria-current', 'true');
    });

    // Review I1 (2026-10-13): a cancelled pending Event is no request, and
    // the server refuses to decide it (`event_cancelled`).
    it('offers no review of a cancelled request: not on its card, its link or its chip', async () => {
      const user = userEvent.setup();
      const cancelled = event({
        ...gala,
        cancelledAt: '2026-10-15T10:00:00.000Z',
        cancelReason: 'Sala nu mai e liberă.',
      });
      hooks.useEvent.mockReturnValue(query(cancelled));
      setEvents([cancelled]);
      renderCalendar('/calendar?event=71');

      const card = screen.getByRole('article', { name: 'Gala OSUBB' });
      expect(card).not.toHaveClass('is-reviewable');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Lună' }));
      await user.click(galaChip() as HTMLElement);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('offers no review of an approved or a rejected Event', async () => {
      const user = userEvent.setup();
      setEvents([
        event({ id: 72, title: 'Bal', approvalStatus: 'rejected' }),
        event({ id: 73, title: 'Ședință' }),
      ]);
      renderCalendar();

      expect(
        screen.queryByRole('button', { name: /^Revizuiește/ }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Lună' }));
      const bal = Array.from(
        document.querySelectorAll<HTMLElement>('.calendar-chip'),
      ).find((chip) => chip.textContent?.includes('Bal'));
      await user.click(bal as HTMLElement);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('offers a Member who does not decide no review of a pending Event: not on its card, its link or its chip', async () => {
    const user = userEvent.setup();
    const gala = event({
      id: 71,
      title: 'Gala OSUBB',
      groupId: 5,
      group: osubbGroup,
      approvalStatus: 'pending',
    });
    hooks.useEvent.mockReturnValue(query(gala));
    setEvents([gala]);
    renderCalendar('/calendar?event=71');

    const card = screen.getByRole('article', { name: 'Gala OSUBB' });
    expect(within(card).getByText('Așteaptă aprobarea BC.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /^Revizuiește/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lună' }));
    const chip = Array.from(
      document.querySelectorAll<HTMLElement>('.calendar-chip'),
    ).find((element) => element.textContent?.includes('Gala OSUBB'));
    await user.click(chip as HTMLElement);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The chip still picks its day, as for everyone.
    expect(chip?.closest('button')).toHaveAttribute('aria-pressed', 'true');
  });
});

it('shows the request icon in both views only while OSUBB-wide Events wait (spec 2026-10-11)', async () => {
  approvals.data = [
    {
      kind: 'event',
      id: 7,
      title: 'Gala',
      groupId: 1,
      createdBy: null,
      createdAt: '2026-10-11T10:00:00Z',
      startsAt: '2026-11-01T18:00:00Z',
    },
  ];
  const user = userEvent.setup();
  renderCalendar();
  expect(
    screen.getByRole('button', { name: '1 cerere de aprobare' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Lună' }));
  expect(
    screen.getByRole('button', { name: '1 cerere de aprobare' }),
  ).toBeVisible();
  approvals.data = [];
});
