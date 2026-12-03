import { answered } from '../test/postgrest-fake';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { bucharestLastDayKey } from '../lib/calendar-time';
import type { Database } from '../lib/database.types';
import { resetSupabaseMock, supabaseMock } from '../test/supabase-mock';

vi.mock('../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../test/supabase-mock')
  >('../test/supabase-mock');
  return { supabase: supabaseClientMock };
});

import {
  eventsRangeQueryOptions,
  fetchEvent,
  fetchEventsInRange,
  toEventPresentation,
} from './events';

type EventTableRow = Database['public']['Tables']['events']['Row'];
type GroupTableRow = Database['public']['Tables']['groups']['Row'];
type EventRow = EventTableRow & {
  group: Pick<
    GroupTableRow,
    'name' | 'short' | 'color' | 'category' | 'path' | 'is_organization'
  > | null;
  presence?: Omit<
    Database['public']['Tables']['event_presence']['Row'],
    'event_id' | 'created_at' | 'updated_at'
  > | null;
};

const eduGroup = {
  name: 'Educațional',
  short: 'EDU',
  color: '#284C93',
  category: 'department',
  path: [7],
  is_organization: false,
};

function eventRow(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 42,
    approval_status: 'approved',
    approval_decided_by: null,
    approval_decided_at: null,
    rejection_reason: null,
    announce_on_approval: false,
    title: 'Ședință Educațional',
    type: 'sedinta',
    starts_at: '2026-08-29T21:30:00.000Z',
    ends_at: '2026-08-29T23:00:00.000Z',
    location: 'Sala 1',
    capacity: 30,
    description: 'Planificarea semestrului',
    created_at: '2026-08-20T10:00:00.000Z',
    updated_at: '2026-08-20T10:00:00.000Z',
    created_by: null,
    all_day: false,
    min_level: 0,
    cancelled_at: null,
    cancel_reason: null,
    group_id: 7,
    campaign_id: null,
    group: eduGroup,
    ...overrides,
  };
}

describe('event presentation', () => {
  it('maps a database row into one Bucharest-aware presentation model', () => {
    expect(toEventPresentation(eventRow())).toEqual({
      id: 42,
      title: 'Ședință Educațional',
      type: 'sedinta',
      groupId: 7,
      group: eduGroup,
      campaignId: null,
      startsAt: '2026-08-29T21:30:00.000Z',
      endsAt: '2026-08-29T23:00:00.000Z',
      allDay: false,
      dayKey: '2026-08-30',
      lastDayKey: '2026-08-30',
      multiDay: false,
      dayLabel: 'duminică, 30 august 2026',
      startTime: '00:30',
      endTime: '02:00',
      location: 'Sala 1',
      capacity: 30,
      description: 'Planificarea semestrului',
      minLevel: 0,
      createdBy: null,
      cancelledAt: null,
      cancelReason: null,
      approvalStatus: 'approved',
      rejectionReason: null,
      presence: null,
    });
  });

  // R67 (#1241): the Presence row read with the Event, in the page's names.
  it('carries its Presence, or null when it records none', () => {
    const event = toEventPresentation(
      eventRow({
        presence: {
          form_instance_id: 88,
          difficulty: 3,
          rating: 4,
          points_set_by: 'd0000000-0000-0000-0000-000000000006',
          started_at: '2026-08-29T21:00:00Z',
          stopped_at: null,
          form_open_until: '2026-08-31T21:00:00Z',
          form_reopened_at: null,
        },
      }),
    );
    expect(event?.presence).toEqual({
      formInstanceId: 88,
      difficulty: 3,
      rating: 4,
      pointsSetBy: 'd0000000-0000-0000-0000-000000000006',
      startedAt: '2026-08-29T21:00:00Z',
      stoppedAt: null,
      formOpenUntil: '2026-08-31T21:00:00Z',
      formReopenedAt: null,
    });
    expect(
      toEventPresentation(eventRow({ presence: null }))?.presence,
    ).toBeNull();
  });

  it('carries the cancellation and the creator the manage controls read (#849)', () => {
    const event = toEventPresentation(
      eventRow({
        created_by: 'd0000000-0000-0000-0000-000000000006',
        min_level: 3,
        cancelled_at: '2026-08-21T10:00:00.000Z',
        cancel_reason: 'Sala nu mai este disponibilă.',
      }),
    );
    expect(event).toMatchObject({
      createdBy: 'd0000000-0000-0000-0000-000000000006',
      minLevel: 3,
      cancelledAt: '2026-08-21T10:00:00.000Z',
      cancelReason: 'Sala nu mai este disponibilă.',
      approvalStatus: 'approved',
      rejectionReason: null,
    });
  });

  it('carries the Event Campaign label (#691)', () => {
    expect(toEventPresentation(eventRow({ campaign_id: 3 }))?.campaignId).toBe(
      3,
    );
  });

  // #1098 (R63): an all-day Event's end is the midnight after its last day.
  it('reads an all-day Event as the days it covers, its exclusive end the day after', () => {
    const event = toEventPresentation(
      eventRow({
        all_day: true,
        // Saturday 24 to Monday 26 October 2026 00:00 in Bucharest, across
        // the end of summer time (EEST, then EET).
        starts_at: '2026-10-23T21:00:00.000Z',
        ends_at: '2026-10-25T22:00:00.000Z',
      }),
    );
    expect(event).toMatchObject({
      allDay: true,
      dayKey: '2026-10-24',
      lastDayKey: '2026-10-25',
      multiDay: true,
    });
  });

  it('reads a row from before #1098 as timed', () => {
    const { all_day: _ignored, ...row } = eventRow();
    expect(toEventPresentation(row)?.allDay).toBe(false);
  });

  it('puts an end at a midnight on the day before it, and a later end on its own day', () => {
    expect(bucharestLastDayKey('2026-10-24', '2026-10-24T21:00:00.000Z')).toBe(
      '2026-10-24',
    );
    expect(bucharestLastDayKey('2026-10-24', '2026-10-24T21:30:00.000Z')).toBe(
      '2026-10-25',
    );
    expect(bucharestLastDayKey('2026-10-24', null)).toBe('2026-10-24');
  });

  it('keeps a Group this member may not read as null rather than inventing one', () => {
    expect(toEventPresentation(eventRow({ group: null }))?.group).toBeNull();
  });
});

describe('events range query', () => {
  beforeEach(() => {
    resetSupabaseMock();
  });

  const range = {
    from: '2026-09-30T21:00:00.000Z',
    to: '2026-10-31T22:00:00.000Z',
  };

  it('reads the Events that overlap a window, half-open, in chronological order', async () => {
    supabaseMock.order.mockReturnValue(
      answered({ data: [eventRow()], error: null }),
    );

    const result = await fetchEventsInRange(range);

    expect(supabaseMock.from).toHaveBeenCalledWith('events');
    expect(supabaseMock.select).toHaveBeenCalledWith(
      'id, title, type, group_id, campaign_id, starts_at, ends_at, all_day, location, capacity, description, min_level, created_by, cancelled_at, cancel_reason, approval_status, rejection_reason, group:groups(name, short, color, category, path, is_organization), presence:event_presence(form_instance_id, difficulty, rating, points_set_by, started_at, stopped_at, form_open_until, form_reopened_at)',
    );
    expect(supabaseMock.or).toHaveBeenCalledWith(
      `starts_at.gte."${range.from}",ends_at.gt."${range.from}"`,
    );
    expect(supabaseMock.lt).toHaveBeenCalledWith('starts_at', range.to);
    expect(supabaseMock.order).toHaveBeenCalledWith('starts_at', {
      ascending: true,
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.dayKey).toBe('2026-08-30');
  });

  // #691 / ADR-0008 amended 2026-09-23: past Events are readable, so the read
  // has no `now` floor — the window is the caller's, and an open window sends
  // no bound at all. Mutation this catches: putting `.gte('starts_at', now)`
  // back into the read.
  it('sends no now floor: an open window asks for every readable Event', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-24T10:00:00.000Z'));
    supabaseMock.order.mockReturnValue(answered({ data: [], error: null }));

    await fetchEventsInRange({});

    expect(supabaseMock.or).not.toHaveBeenCalled();
    expect(supabaseMock.lt).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('bounds only the ends it is given', async () => {
    supabaseMock.order.mockReturnValue(answered({ data: [], error: null }));

    await fetchEventsInRange({ from: range.from });

    expect(supabaseMock.or).toHaveBeenCalledWith(
      `starts_at.gte."${range.from}",ends_at.gt."${range.from}"`,
    );
    expect(supabaseMock.lt).not.toHaveBeenCalled();
  });

  // R13: `events_read` (Minimum Level) is the whole visibility rule, so the
  // calendar does not second-guess it. Mutation this catches: putting the
  // `.neq('scope', 'project')` filter back.
  it('asks for every visible Event, Project Events included', async () => {
    supabaseMock.order.mockReturnValue(
      answered({ data: [eventRow()], error: null }),
    );

    await fetchEventsInRange(range);

    expect(supabaseMock.neq).not.toHaveBeenCalled();
  });

  it('surfaces the Supabase error to React Query', async () => {
    const error = { code: '42501', message: 'permission denied' };
    supabaseMock.order.mockReturnValue(answered({ data: null, error }));

    await expect(fetchEventsInRange(range)).rejects.toBe(error);
  });

  it('treats a successful null payload as an empty event list', async () => {
    supabaseMock.order.mockReturnValue(answered({ data: null, error: null }));

    await expect(fetchEventsInRange(range)).resolves.toEqual([]);
  });

  it('isolates RLS-dependent event caches by member and window', () => {
    const ioana = eventsRangeQueryOptions('member-ioana', range);
    const vlad = eventsRangeQueryOptions('member-vlad', range);

    expect(ioana.queryKey).not.toEqual(vlad.queryKey);
    expect(ioana.queryKey).toEqual([
      'events',
      'range',
      { memberId: 'member-ioana', from: range.from, to: range.to },
    ]);
  });
});

describe('one Event by id', () => {
  beforeEach(() => {
    resetSupabaseMock();
  });

  it('reads the linked Event through RLS', async () => {
    supabaseMock.maybeSingle.mockResolvedValue({
      data: eventRow(),
      error: null,
    });

    const event = await fetchEvent(42);

    expect(supabaseMock.eq).toHaveBeenCalledWith('id', 42);
    expect(event?.id).toBe(42);
  });

  it('answers null for an Event RLS hides', async () => {
    supabaseMock.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(fetchEvent(42)).resolves.toBeNull();
  });
});
