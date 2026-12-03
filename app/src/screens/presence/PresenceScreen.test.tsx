import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reasonCopy } from '../../lib/command-reasons';
import type { EventPresentation } from '../../queries/events';
import type { MyPresenceEntry } from '../../queries/my-presence';
import { resetSupabaseMock, supabaseMock } from '../../test/supabase-mock';
import { Where } from '../../test/where';

const state = vi.hoisted(() => ({
  event: undefined as EventPresentation | null | undefined,
  entries: [] as MyPresenceEntry[],
  entriesFailed: false,
  refetchEntries: vi.fn(),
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
vi.mock('../../queries/events', () => ({
  useEvent: () => ({
    data: state.event,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
// The Member's own entries are read by the page; giving the code goes
// through the real command wrapper over a mocked `rpc`.
vi.mock('../../queries/my-presence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/my-presence')>()),
  useMyPresenceEntry: (eventId: number | null) =>
    state.entriesFailed
      ? {
          data: undefined,
          isError: true,
          error: new Error('read'),
          isFetching: false,
          refetch: state.refetchEntries,
        }
      : {
          data:
            state.entries.find((entry) => entry.eventId === eventId) ?? null,
        },
  usePresencePoints: () => ({ data: 12, isError: false }),
}));

import { presenceFailure } from './presence-text';
import PresenceScreen from './PresenceScreen';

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
};

/** What `give_presence_code` answers once the Member is present. */
const PRESENT = {
  event_id: 12,
  member_id: 'member-1',
  code_given_at: '2026-12-03T16:10:00Z',
  form_sent_at: null,
  task_id: null,
  no_points_reason: null,
  removed_at: null,
  form_instance_id: 31,
  form_open_until: '2026-12-04T22:00:00Z',
  already_present: false,
};

/** A refusal as PostgREST sends it, a raised one or the returned 409. */
/** The shared copy for a reason; empty only if the reason were unknown. */
const copy = (reason: string) => reasonCopy(reason) ?? '';

const refused = (message: string) => ({
  data: null,
  error: { code: 'PT409', message, details: null, hint: null },
});

function show(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/prezenta/:eventId"
            element={
              <>
                <PresenceScreen />
                <Where />
              </>
            }
          />
          <Route path="/formular/:instanceId" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const where = () => screen.getByTestId('where');

beforeEach(() => {
  resetSupabaseMock();
  state.event = EVENT;
  state.entries = [];
  state.entriesFailed = false;
});

describe('the QR’s address, signed in (R67 §C, #1242)', () => {
  it('gives the number at once and lands on the Event’s Form', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: PRESENT, error: null });
    show('/prezenta/12?cod=123456');
    await waitFor(() =>
      expect(where()).toHaveTextContent('/formular/31?eveniment=12'),
    );
    expect(supabaseMock.rpc).toHaveBeenCalledTimes(1);
    expect(supabaseMock.rpc).toHaveBeenCalledWith('give_presence_code', {
      p_event_id: 12,
      p_code: '123456',
    });
    // The QR's page is not a step to go back to.
    expect(where()).toHaveAttribute('data-navigation', 'REPLACE');
  });

  it('takes the number out of the address while it is given', async () => {
    supabaseMock.rpc.mockReturnValue(new Promise(() => {}));
    show('/prezenta/12?cod=123456');
    await waitFor(() => expect(where()).toHaveTextContent(/^\/prezenta\/12$/));
    expect(
      screen.getByRole('status', { name: 'Se înregistrează prezența…' }),
    ).toBeInTheDocument();
  });

  it('sends a Member already present to the Form too, whatever the number', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: { ...PRESENT, already_present: true },
      error: null,
    });
    show('/prezenta/12?cod=000000');
    await waitFor(() =>
      expect(where()).toHaveTextContent('/formular/31?eveniment=12'),
    );
  });

  it('never sends a number that is not six digits', async () => {
    show('/prezenta/12?cod=12ab');
    expect(
      await screen.findByText(copy('invalid_presence_code')),
    ).toBeVisible();
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
    expect(where()).toHaveTextContent(/^\/prezenta\/12$/);
  });
});

describe('the address back from sign-in, without its number', () => {
  it('asks for the number on screen and records the Member once typed', async () => {
    const user = userEvent.setup();
    supabaseMock.rpc.mockResolvedValue({ data: PRESENT, error: null });
    show('/prezenta/12');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Training IT' }),
    ).toBeVisible();
    const input = screen.getByRole('textbox', { name: 'Codul de prezență' });
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    expect(supabaseMock.rpc).not.toHaveBeenCalled();

    await user.type(input, '65 43-21');
    expect(input).toHaveValue('654321');
    await user.click(screen.getByRole('button', { name: 'Trimite codul' }));
    await waitFor(() =>
      expect(where()).toHaveTextContent('/formular/31?eveniment=12'),
    );
    expect(supabaseMock.rpc).toHaveBeenCalledWith('give_presence_code', {
      p_event_id: 12,
      p_code: '654321',
    });
  });

  it('checks the six digits before sending anything', async () => {
    const user = userEvent.setup();
    show('/prezenta/12');
    await user.type(
      screen.getByRole('textbox', { name: 'Codul de prezență' }),
      '123',
    );
    await user.click(screen.getByRole('button', { name: 'Trimite codul' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      copy('invalid_presence_code'),
    );
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it('shows a Member already present where they stand', () => {
    state.entries = [
      {
        eventId: 12,
        codeGivenAt: '2026-12-03T16:10:00Z',
        formSentAt: null,
        taskId: null,
        noPointsReason: null,
        removedAt: null,
        formInstanceId: 31,
        formOpenUntil: '2099-12-04T22:00:00Z',
      },
    ];
    show('/prezenta/12');
    expect(screen.getByText('Prezența ta este înregistrată.')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Completează formularul' }),
    ).toHaveAttribute('href', '/formular/31?eveniment=12');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says so when the Event cannot be read', () => {
    state.event = null;
    show('/prezenta/12');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Evenimentul nu există sau nu îl poți vedea',
    );
  });
});

describe('refusals, in the app’s words', () => {
  it('reads the returned 409 for a wrong or old number, and asks again', async () => {
    const user = userEvent.setup();
    supabaseMock.rpc.mockResolvedValue(refused('presence_code_invalid'));
    show('/prezenta/12?cod=123456');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(copy('presence_code_invalid'));
    expect(where()).toHaveTextContent(/^\/prezenta\/12$/);

    // Typed again from the screen, refused again: the box is emptied.
    const input = screen.getByRole('textbox', { name: 'Codul de prezență' });
    await user.type(input, '111111');
    await user.click(screen.getByRole('button', { name: 'Trimite codul' }));
    await waitFor(() => expect(input).toHaveValue(''));
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      copy('presence_code_invalid'),
    );
    expect(supabaseMock.rpc).toHaveBeenCalledTimes(2);
  });

  it('words ten wrong codes as a wait of at most an hour, never the daily cap', async () => {
    supabaseMock.rpc.mockResolvedValue(refused('rate_limited'));
    show('/prezenta/12?cod=123456');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Ai introdus prea multe coduri greșite. Mai poți încerca peste cel mult o oră.',
    );
    expect(alert.textContent).not.toContain(copy('rate_limited'));
  });

  it.each([
    ['presence_not_open', copy('presence_not_open')],
    ['presence_stopped', copy('presence_stopped')],
    ['event_not_approved', copy('event_not_approved')],
    [
      'presence_removed',
      'Ai fost scos din lista celor prezenți la acest eveniment, așa că nu mai poți da codul.',
    ],
  ])('says %s in the app’s words', async (reason, text) => {
    supabaseMock.rpc.mockResolvedValue(refused(reason));
    show('/prezenta/12?cod=123456');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(presenceFailure({ message: reason }).message).toBe(text);
  });

  it('never shows a reason it does not know', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: null,
      error: { code: '500', message: 'connection reset', details: null },
    });
    show('/prezenta/12?cod=123456');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nu am putut trimite codul. Reîncearcă.',
    );
  });
});

describe('the Member’s own Presence fails to load', () => {
  it('says so, with a retry, instead of loading for ever', async () => {
    const user = userEvent.setup();
    state.entriesFailed = true;
    show('/prezenta/12');
    expect(
      await screen.findByText('Nu am putut încărca prezența ta la eveniment.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(state.refetchEntries).toHaveBeenCalled();
  });
});
