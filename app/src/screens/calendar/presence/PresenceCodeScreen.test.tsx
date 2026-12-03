import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EventPresentation } from '../../../queries/events';

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  event: null as unknown,
  entries: [] as unknown[],
  viewer: {
    pending: false,
    failed: false,
    retry: () => undefined,
    reads: true,
    manages: true,
    awards: true,
  } as Record<string, unknown>,
  request: vi.fn(),
  /** The QR's chunk failed to load. */
  qrFails: false,
  /** Every value the QR was asked to draw, in order. */
  drawn: [] as string[],
}));

vi.mock('../../../lib/supabase', () => ({ supabase: { rpc: mock.rpc } }));
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));
vi.mock('../../../queries/live-changes', () => ({
  useLiveChanges: () => undefined,
}));
vi.mock('../../../queries/events', () => ({
  useEvent: () => ({ data: mock.event, isError: false }),
}));
vi.mock('./use-presence-viewer', () => ({
  usePresenceViewer: () => mock.viewer,
}));
vi.mock('../../../queries/event-presence', async (importActual) => ({
  ...(await importActual<typeof import('../../../queries/event-presence')>()),
  usePresenceEntries: () => ({ data: mock.entries }),
}));
// The QR's own chunk: what it is asked to draw is what matters here.
vi.mock('./PresenceQr', () => ({
  default: ({ value }: { value: string }) => {
    if (mock.qrFails)
      throw new Error('Failed to fetch dynamically imported module');
    mock.drawn.push(value);
    return <div data-testid="qr" data-value={value} />;
  },
}));

import PresenceCodeScreen from './PresenceCodeScreen';

/** 18:00 in Romania on 10 June 2031; the code shows from 17:00 to 22:00. */
const STARTS = '2031-06-10T15:00:00Z';
const ENDS = '2031-06-10T17:00:00Z';

function event(extra: Partial<EventPresentation> = {}): EventPresentation {
  return {
    id: 31,
    title: 'Atelier de vară',
    type: 'activitate',
    groupId: 7,
    group: null,
    campaignId: null,
    startsAt: STARTS,
    endsAt: ENDS,
    allDay: false,
    dayKey: '2031-06-10',
    lastDayKey: '2031-06-10',
    multiDay: false,
    dayLabel: '',
    startTime: '18:00',
    endTime: '20:00',
    location: null,
    capacity: null,
    description: null,
    minLevel: 0,
    createdBy: null,
    cancelledAt: null,
    cancelReason: null,
    approvalStatus: 'approved',
    rejectionReason: null,
    presence: {
      formInstanceId: 88,
      difficulty: null,
      rating: null,
      pointsSetBy: null,
      startedAt: null,
      stoppedAt: null,
      formOpenUntil: '2031-06-11T21:00:00Z',
      formReopenedAt: null,
    },
    ...extra,
  };
}

const present = (memberId: string, removedAt: string | null = null) => ({
  memberId,
  codeGivenAt: STARTS,
  formSentAt: null,
  taskId: null,
  noPointsReason: null,
  removedAt,
  removedBy: null,
});

const code = (value: string, expiresAt: string) => ({
  data: { event_id: 31, code: value, expires_at: expiresAt },
  error: null,
});
const refusal = (message: string) => ({
  data: null,
  error: { code: 'PT409', message },
});

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/calendar/prezenta/31/cod']}>
        <Routes>
          <Route
            path="/calendar/prezenta/:eventId/cod"
            element={<PresenceCodeScreen />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sentinel = () => ({
  released: false,
  release: vi.fn().mockResolvedValue(undefined),
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2031-06-10T15:10:00Z'));
  mock.event = event();
  mock.entries = [present('m-1'), present('m-2'), present('m-3', STARTS)];
  mock.viewer = {
    pending: false,
    failed: false,
    retry: () => undefined,
    reads: true,
    manages: true,
    awards: true,
  };
  mock.qrFails = false;
  mock.drawn = [];
  mock.rpc.mockReset();
  mock.request.mockReset().mockImplementation(async () => sentinel());
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: mock.request },
  });
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('the Presence Code screen (R67, #1241)', () => {
  it('shows the QR and the six digits, counts down, and asks again when they expire', async () => {
    mock.rpc
      .mockResolvedValueOnce(code('482913', '2031-06-10T15:10:30Z'))
      // Asked again at 25 s, before it may stop being taken: the same one.
      .mockResolvedValueOnce(code('482913', '2031-06-10T15:10:30Z'))
      .mockResolvedValueOnce(code('105267', '2031-06-10T15:11:00Z'));
    show();
    expect(await screen.findByText('482 913')).toBeVisible();
    expect(mock.rpc).toHaveBeenCalledWith('presence_code', { p_event_id: 31 });
    expect(await screen.findByTestId('qr')).toHaveAttribute(
      'data-value',
      `${window.location.origin}/prezenta/31?cod=482913`,
    );
    expect(await screen.findByText('Se schimbă în 30 s')).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByText('Se schimbă în 20 s')).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(16_000));
    expect(mock.rpc).toHaveBeenCalledTimes(2);
    // Never off the wall between the two numbers.
    expect(screen.getByText('482 913')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(4_500));
    expect(await screen.findByText('105 267')).toBeVisible();
    expect(mock.rpc).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId('qr')).toHaveAttribute(
      'data-value',
      `${window.location.origin}/prezenta/31?cod=105267`,
    );
  });

  it('counts those present live, leaving out those taken off the list', async () => {
    mock.rpc.mockResolvedValue(code('482913', '2031-06-10T15:10:30Z'));
    show();
    await screen.findByText('482 913');
    expect(
      document.querySelector('[data-slot="presence-count"]'),
    ).toHaveTextContent('2 prezenți');
  });

  it('keeps the screen awake while a code shows, again after it was hidden', async () => {
    mock.rpc.mockResolvedValue(code('482913', '2031-06-10T15:10:30Z'));
    const first = sentinel();
    mock.request.mockResolvedValueOnce(first);
    show();
    await screen.findByText('482 913');
    expect(mock.request).toHaveBeenCalledWith('screen');
    // The browser drops the lock when the page hides.
    first.released = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mock.request).toHaveBeenCalledTimes(2);
  });

  it('shows the code whether or not the screen may stay awake', async () => {
    mock.rpc.mockResolvedValue(code('482913', '2031-06-10T15:10:30Z'));
    mock.request.mockRejectedValue(new Error('NotAllowedError'));
    show();
    expect(await screen.findByText('482 913')).toBeVisible();
  });

  it('says when the code opens, and shows it then', async () => {
    vi.setSystemTime(new Date('2031-06-10T13:30:00Z'));
    mock.rpc
      .mockResolvedValueOnce(refusal('presence_not_open'))
      .mockResolvedValueOnce(code('777001', '2031-06-10T14:00:30Z'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Codul se poate arăta de la .*17:00\.$/,
    );
    await act(() => vi.advanceTimersByTimeAsync(30 * 60_000 + 500));
    expect(await screen.findByText('777 001')).toBeVisible();
  });

  it('says the code has closed after its window', async () => {
    vi.setSystemTime(new Date('2031-06-10T19:30:00Z'));
    mock.rpc.mockResolvedValue(refusal('presence_not_open'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Codul s-a închis la .*22:00\.$/,
    );
    expect(mock.request).not.toHaveBeenCalled();
  });

  it('says Presence was stopped and asks no more', async () => {
    mock.rpc.mockResolvedValue(refusal('presence_stopped'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Prezența a fost oprită: codul nu mai este afișat și nu mai poate fi dat.',
    );
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });

  it('shows no cached code once the Event read says Presence stopped, and asks for none', async () => {
    mock.event = event({
      presence: {
        ...(event().presence as NonNullable<EventPresentation['presence']>),
        stoppedAt: '2031-06-10T15:05:00Z',
      },
    });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Prezența a fost oprită: codul nu mai este afișat și nu mai poate fi dat.',
    );
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it('says a cancelled Event shows no code', async () => {
    mock.event = event({ cancelledAt: '2031-06-10T15:05:00Z' });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Evenimentul a fost anulat: codul nu se mai arată.',
    );
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it('takes a number down a second before the server refuses it when its replacement hangs, and lets the screen sleep', async () => {
    const lock = sentinel();
    mock.request.mockResolvedValueOnce(lock);
    mock.rpc
      .mockResolvedValueOnce(code('482913', '2031-06-10T15:10:30Z'))
      .mockImplementation(() => new Promise(() => undefined));
    show();
    expect(await screen.findByText('482 913')).toBeVisible();
    // The replacement is asked for at 25 s and never answers. The server
    // takes the number until 30 s; the screen holds it to 29 s.
    await act(() => vi.advanceTimersByTimeAsync(28_000));
    expect(screen.getByText('482 913')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(screen.queryByText('482 913')).not.toBeInTheDocument();
    expect(screen.getByText('Se încarcă codul…')).toBeVisible();
    expect(lock.release).toHaveBeenCalled();
  });

  it('counts a slow first answer from when it was asked for, near the end of a code', async () => {
    // Asked at 15:10:00 for the code ending 15:10:01; the answer takes 4 s.
    // The server takes it until 15:10:30, so the screen holds it to 15:10:29.
    mock.rpc
      .mockImplementationOnce(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve(code('482913', '2031-06-10T15:10:01Z')),
              4000,
            ),
          ),
      )
      .mockImplementation(() => new Promise(() => undefined));
    show();
    await act(() => vi.advanceTimersByTimeAsync(4_100));
    expect(await screen.findByText('482 913')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(24_300));
    expect(screen.getByText('482 913')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(screen.queryByText('482 913')).not.toBeInTheDocument();
  });

  it('takes a number down at its deadline, not at the next second, when the answer came between seconds', async () => {
    // Asked at 15:10:00; the answer comes 1.4 s later, so the countdown
    // ticks at .4 of every second. The number goes at 15:10:29 exactly.
    mock.rpc
      .mockImplementationOnce(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve(code('482913', '2031-06-10T15:10:30Z')),
              1400,
            ),
          ),
      )
      .mockImplementation(() => new Promise(() => undefined));
    show();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(await screen.findByText('482 913')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(27_200));
    expect(screen.getByText('482 913')).toBeVisible();
    // 29.2 s: past the deadline, before the tick at 29.4 s.
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.queryByText('482 913')).not.toBeInTheDocument();
    expect(screen.getByText('Se încarcă codul…')).toBeVisible();
  });

  it('never draws a number whose answer came after the server stopped taking it', async () => {
    const lock = sentinel();
    mock.request.mockResolvedValueOnce(lock);
    // Asked at 15:10:00; the answer takes 31 s, past the code's life.
    mock.rpc
      .mockImplementationOnce(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve(code('482913', '2031-06-10T15:10:30Z')),
              31_000,
            ),
          ),
      )
      .mockImplementation(() => new Promise(() => undefined));
    show();
    await act(() => vi.advanceTimersByTimeAsync(33_000));
    expect(mock.rpc.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByText('482 913')).not.toBeInTheDocument();
    expect(screen.getByText('Se încarcă codul…')).toBeVisible();
    // Not even for one render: the QR was never asked to draw it, and the
    // screen was never kept awake for it.
    expect(mock.drawn).toEqual([]);
    expect(mock.request).not.toHaveBeenCalled();
  });

  it('keeps the six digits when the QR cannot load', async () => {
    mock.qrFails = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock.rpc.mockResolvedValue(code('482913', '2031-06-10T15:10:30Z'));
    show();
    expect(await screen.findByText('482 913')).toBeVisible();
    expect(
      await screen.findByText(
        'Codul QR nu s-a putut încărca. Cei prezenți introduc cele șase cifre.',
      ),
    ).toBeVisible();
  });

  it('offers a retry when who the viewer is cannot be read', async () => {
    const retry = vi.fn();
    // As the hook reports it: nothing known, so nothing managed.
    mock.viewer = {
      ...mock.viewer,
      failed: true,
      retry,
      reads: false,
      manages: false,
      awards: false,
    };
    show();
    const button = await screen.findByRole('button', { name: 'Reîncearcă' });
    act(() => button.click());
    expect(retry).toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it('shows no code to a Member who does not manage the Event', async () => {
    mock.viewer = {
      pending: false,
      reads: true,
      manages: false,
      awards: false,
    };
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Codul îl arată cei care gestionează evenimentul.',
    );
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});
