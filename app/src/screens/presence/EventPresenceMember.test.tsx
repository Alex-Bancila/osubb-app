import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NO_POINTS_REASONS,
  NO_POINTS_REASON_TEXT,
} from '../../lib/presence-reasons';
import type {
  EventPresenceSummary,
  EventPresentation,
} from '../../queries/events';
import type { GivenPresence, MyPresenceEntry } from '../../queries/my-presence';
import { resetSupabaseMock, supabaseMock } from '../../test/supabase-mock';
import { Where } from '../../test/where';

const state = vi.hoisted(() => ({
  entry: undefined as MyPresenceEntry | null | undefined,
  points: undefined as number | undefined,
  give: vi.fn(),
}));

vi.mock('../../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../../test/supabase-mock')
  >('../../test/supabase-mock');
  return { supabase: supabaseClientMock };
});
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'member-1' } } }),
}));
// Only the Member's own reads and the command are stood in for: any other
// read the card made would reach the mocked client and the query cache.
vi.mock('../../queries/my-presence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/my-presence')>()),
  useMyPresenceEntry: () => ({ data: state.entry }),
  usePresencePoints: (taskId: number | null) => ({
    data: taskId === null ? undefined : state.points,
    isError: false,
  }),
  useGivePresenceCode: () => ({ mutate: state.give, isPending: false }),
}));

import { EventPresenceMember } from './EventPresenceMember';

/** The Event's Presence, as every Event read carries it (#1241, #1256). */
const PRESENCE: EventPresenceSummary = {
  formInstanceId: 31,
  difficulty: null,
  rating: null,
  pointsSetBy: null,
  startedAt: '2026-12-03T16:05:00Z',
  stoppedAt: null,
  formOpenUntil: '2026-12-04T22:00:00Z',
  formReopenedAt: null,
};

/** 3 Dec 2026, 18:00–20:00 Bucharest; the code is open 17:00–22:00. */
const EVENT: EventPresentation = {
  id: 12,
  title: 'Training IT',
  type: 'eveniment',
  groupId: 5,
  group: null,
  campaignId: null,
  startsAt: '2026-12-03T16:00:00.000Z',
  endsAt: '2026-12-03T18:00:00.000Z',
  allDay: false,
  dayKey: '2026-12-03',
  lastDayKey: '2026-12-03',
  multiDay: false,
  dayLabel: 'joi, 3 decembrie 2026',
  startTime: '18:00',
  endTime: '20:00',
  location: null,
  capacity: null,
  description: null,
  minLevel: 0,
  createdBy: 'manager-1',
  cancelledAt: null,
  cancelReason: null,
  approvalStatus: 'approved',
  rejectionReason: null,
  presence: PRESENCE,
};

function entry(extra: Partial<MyPresenceEntry> = {}): MyPresenceEntry {
  return {
    eventId: 12,
    codeGivenAt: '2026-12-03T16:10:00Z',
    formSentAt: null,
    taskId: null,
    noPointsReason: null,
    removedAt: null,
    formInstanceId: 31,
    // The Form closes at the end of Friday, 4 December.
    formOpenUntil: '2026-12-04T22:00:00Z',
    ...extra,
  };
}

function tree(event: EventPresentation, client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/calendar']}>
        <Routes>
          <Route
            path="/calendar"
            element={<EventPresenceMember event={event} />}
          />
          <Route path="/formular/:instanceId" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function show(event: EventPresentation = EVENT) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(tree(event, client));
  return {
    ...view,
    client,
    /** The same card, given the Event as a later read brings it. */
    update: (next: EventPresentation) => view.rerender(tree(next, client)),
  };
}

const block = () =>
  screen.getByRole('region', { name: 'Prezența ta' }) as HTMLElement;

function at(iso: string) {
  vi.setSystemTime(new Date(iso));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-12-03T16:30:00Z');
  resetSupabaseMock();
  state.entry = null;
  state.points = undefined;
  state.give.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('typing the code on the Event (R67 §D page 8, #1242)', () => {
  it('offers the six digits while the code is given, and goes on to the Form', async () => {
    const user = userEvent.setup();
    state.give.mockImplementation(
      (
        _vars: unknown,
        callbacks: { onSuccess: (given: GivenPresence) => void },
      ) =>
        callbacks.onSuccess({
          eventId: 12,
          formInstanceId: 31,
          formOpenUntil: PRESENCE.formOpenUntil,
          formSentAt: null,
          alreadyPresent: false,
        }),
    );
    show();
    const input = within(block()).getByRole('textbox', {
      name: 'Codul de prezență',
    });
    // The phone's own camera reads the QR: the app offers no camera.
    expect(within(block()).queryByRole('button', { name: /scan/i })).toBeNull();
    await user.type(input, '123456');
    await user.click(screen.getByRole('button', { name: 'Trimite codul' }));
    expect(state.give).toHaveBeenCalledWith(
      { eventId: 12, code: '123456' },
      expect.anything(),
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/formular/31?eveniment=12',
    );
  });

  it('takes the Presence from the Event and asks for nothing of its own (#1256)', () => {
    const { client } = show();
    expect(
      within(block()).getByRole('textbox', { name: 'Codul de prezență' }),
    ).toBeVisible();
    // No `event_presence` request, nor any other read beside the Event's.
    expect(supabaseMock.from).not.toHaveBeenCalledWith('event_presence');
    expect(supabaseMock.from).not.toHaveBeenCalled();
    expect(client.getQueryCache().getAll()).toEqual([]);
  });

  it('opens an hour before the start and closes two hours after the end', () => {
    at('2026-12-03T14:59:00Z');
    const { unmount } = show();
    expect(screen.queryByRole('region', { name: 'Prezența ta' })).toBeNull();
    unmount();

    at('2026-12-03T20:00:00Z');
    show();
    expect(
      within(block()).getByRole('textbox', { name: 'Codul de prezență' }),
    ).toBeVisible();
  });

  it.each([
    ['records no Presence', { ...EVENT, presence: null }],
    ['was read without its Presence', { ...EVENT, presence: undefined }],
    [
      'has stopped Presence',
      {
        ...EVENT,
        presence: { ...PRESENCE, stoppedAt: '2026-12-03T16:20:00Z' },
      },
    ],
    ['is cancelled', { ...EVENT, cancelledAt: '2026-12-02T10:00:00Z' }],
    ['awaits approval', { ...EVENT, approvalStatus: 'pending' as const }],
  ])('offers nothing on an Event that %s', (_case, event) => {
    show(event);
    expect(screen.queryByRole('region', { name: 'Prezența ta' })).toBeNull();
  });

  it('hides the code on an open card once the Event comes back with Presence stopped', () => {
    const { update } = show();
    expect(
      within(block()).getByRole('textbox', { name: 'Codul de prezență' }),
    ).toBeVisible();
    // A change of `event_presence` refreshes the Event reads (live-changes).
    update({
      ...EVENT,
      presence: { ...PRESENCE, stoppedAt: '2026-12-03T16:31:00Z' },
    });
    expect(screen.queryByRole('region', { name: 'Prezența ta' })).toBeNull();
  });

  it('waits for the Member’s own entries before offering the code', () => {
    state.entry = undefined;
    show();
    expect(screen.queryByRole('region', { name: 'Prezența ta' })).toBeNull();
  });
});

describe('the Member’s own Presence on the Event', () => {
  it('shows the Form owed, with the day it closes', () => {
    state.entry = entry();
    at('2026-12-04T09:00:00Z');
    show();
    const status = within(block());
    expect(status.getByText('Prezența ta este înregistrată.')).toBeVisible();
    expect(block()).toHaveTextContent(
      'Completează formularul până la sfârșitul zilei de vineri, 4 decembrie 2026.',
    );
    expect(
      status.getByRole('link', { name: 'Completează formularul' }),
    ).toHaveAttribute('href', '/formular/31?eveniment=12');
    expect(status.queryByRole('textbox')).toBeNull();
  });

  it('says the Form has closed once its day is over', () => {
    state.entry = entry();
    at('2026-12-04T22:00:01Z');
    show();
    expect(block()).toHaveTextContent(
      'Formularul s-a închis la sfârșitul zilei de vineri, 4 decembrie 2026, fără răspunsul tău.',
    );
    expect(
      within(block()).queryByRole('link', { name: 'Completează formularul' }),
    ).toBeNull();
  });

  it('keeps the Member’s own Presence once Presence is stopped', () => {
    state.entry = entry();
    at('2026-12-03T17:00:00Z');
    show({
      ...EVENT,
      presence: { ...PRESENCE, stoppedAt: '2026-12-03T16:40:00Z' },
    });
    expect(
      within(block()).getByText('Prezența ta este înregistrată.'),
    ).toBeVisible();
    expect(within(block()).queryByRole('textbox')).toBeNull();
  });

  it('shows the points received and the Response to reread', () => {
    state.entry = entry({ formSentAt: '2026-12-03T17:00:00Z', taskId: 77 });
    state.points = 12;
    show();
    const status = within(block());
    expect(status.getByText('Prezența ta este înregistrată.')).toBeVisible();
    expect(
      status.getByText('Ai primit 12 puncte pentru prezență.'),
    ).toBeVisible();
    expect(
      status.getByRole('link', { name: 'Recitește răspunsul' }),
    ).toHaveAttribute('href', '/formular/31?eveniment=12');
  });

  it.each(NO_POINTS_REASONS)(
    'shows present without points, and why, for %s',
    (reason) => {
      state.entry = entry({
        formSentAt: '2026-12-03T17:00:00Z',
        noPointsReason: reason,
      });
      show();
      const status = within(block());
      expect(status.getByText('Prezența ta este înregistrată.')).toBeVisible();
      expect(status.getByText(NO_POINTS_REASON_TEXT[reason])).toBeVisible();
      expect(status.queryByText(/Ai primit/)).toBeNull();
    },
  );

  it('says when the Member was taken off the list', () => {
    state.entry = entry({
      formSentAt: '2026-12-03T17:00:00Z',
      removedAt: '2026-12-04T08:00:00Z',
    });
    show();
    expect(block()).toHaveTextContent(
      'Ai fost scos din lista celor prezenți la acest eveniment.',
    );
    expect(
      within(block()).queryByText('Prezența ta este înregistrată.'),
    ).toBeNull();
    // The Response sent stays theirs to reread.
    expect(
      within(block()).getByRole('link', { name: 'Recitește răspunsul' }),
    ).toHaveAttribute('href', '/formular/31?eveniment=12');
  });
});
