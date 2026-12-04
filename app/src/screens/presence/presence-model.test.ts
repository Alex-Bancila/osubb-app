import { describe, expect, it } from 'vitest';
import type { MyPresenceEntry } from '../../queries/my-presence';
import {
  formClosingDay,
  presenceClockNeeded,
  presenceCodeOpen,
  presenceCodeWindow,
  presenceEnd,
  presenceState,
} from './presence-model';

const at = (iso: string) => new Date(iso).getTime();

describe('the code window (R67 decision 17)', () => {
  it('opens an hour before the start and closes two hours after the end', () => {
    // 3 Dec 2026, 18:00–20:00 in Bucharest (UTC+2).
    const window = presenceCodeWindow(
      '2026-12-03T16:00:00Z',
      '2026-12-03T18:00:00Z',
    );
    expect(window.opensAt.toISOString()).toBe('2026-12-03T15:00:00.000Z');
    expect(window.closesAt.toISOString()).toBe('2026-12-03T20:00:00.000Z');
  });

  it('ends an Event with no end at the midnight after its day, Romania’s time', () => {
    expect(presenceEnd('2026-12-03T16:00:00Z', null).toISOString()).toBe(
      '2026-12-03T22:00:00.000Z',
    );
    // So its code stops at 02:00.
    expect(
      presenceCodeWindow('2026-12-03T16:00:00Z', null).closesAt.toISOString(),
    ).toBe('2026-12-04T00:00:00.000Z');
  });

  it('takes an all-day Event’s exclusive end as its end', () => {
    // 3 Dec all day: 00:00 Bucharest to 00:00 the next day.
    expect(
      presenceCodeWindow(
        '2026-12-02T22:00:00Z',
        '2026-12-03T22:00:00Z',
      ).closesAt.toISOString(),
    ).toBe('2026-12-04T00:00:00.000Z');
  });

  it('is open inside the window, with one step of grace, and shut outside', () => {
    const event = {
      startsAt: '2026-12-03T16:00:00Z',
      endsAt: '2026-12-03T18:00:00Z',
    };
    expect(presenceCodeOpen(event, at('2026-12-03T14:59:59Z'))).toBe(false);
    expect(presenceCodeOpen(event, at('2026-12-03T15:00:00Z'))).toBe(true);
    expect(presenceCodeOpen(event, at('2026-12-03T20:00:30Z'))).toBe(true);
    expect(presenceCodeOpen(event, at('2026-12-03T20:00:31Z'))).toBe(false);
  });
});

describe('the Form’s last day', () => {
  it('is the minute before the midnight that closes it', () => {
    // form_open_until: midnight Bucharest starting 5 Dec.
    const now = new Date('2026-12-03T12:00:00Z');
    expect(formClosingDay('2026-12-04T22:00:00Z', now)).toBe(
      'vin., 4 dec. · 23:59',
    );
  });

  it('says the year only when it is not this one', () => {
    const now = new Date('2026-12-30T12:00:00Z');
    expect(formClosingDay('2027-01-01T22:00:00Z', now)).toBe(
      'vin., 1 ian. 2027 · 23:59',
    );
  });
});

describe('where the Member stands', () => {
  const entry = (extra: Partial<MyPresenceEntry> = {}): MyPresenceEntry => ({
    eventId: 12,
    codeGivenAt: '2026-12-03T16:10:00Z',
    formSentAt: null,
    taskId: null,
    noPointsReason: null,
    removedAt: null,
    formInstanceId: 31,
    formOpenUntil: '2026-12-04T22:00:00Z',
    ...extra,
  });

  it('owes the Form until it closes, then finds it closed', () => {
    expect(presenceState(entry(), at('2026-12-04T21:59:59Z'))).toBe('owed');
    expect(presenceState(entry(), at('2026-12-04T22:00:00Z'))).toBe('owed');
    expect(presenceState(entry(), at('2026-12-04T22:00:01Z'))).toBe('closed');
  });

  it('is done once the Form is sent, and removed above all', () => {
    const sent = entry({ formSentAt: '2026-12-03T17:00:00Z', taskId: 7 });
    expect(presenceState(sent, at('2026-12-10T00:00:00Z'))).toBe('done');
    expect(
      presenceState(
        { ...sent, taskId: null, removedAt: '2026-12-04T09:00:00Z' },
        at('2026-12-04T10:00:00Z'),
      ),
    ).toBe('removed');
  });
});

describe('presenceClockNeeded: when a page left open must keep time', () => {
  // A five-day Event: 1 December 10:00 to 6 December 10:00, Romania's time.
  const LONG = {
    startsAt: '2026-12-01T08:00:00Z',
    endsAt: '2026-12-06T08:00:00Z',
  };
  const owed: MyPresenceEntry = {
    eventId: 12,
    codeGivenAt: '2026-12-01T08:10:00Z',
    formSentAt: null,
    taskId: null,
    noPointsReason: null,
    removedAt: null,
    formInstanceId: 31,
    formOpenUntil: '2026-12-07T22:00:00Z',
  };

  it('through the whole code window of an Event that lasts days', () => {
    expect(presenceClockNeeded(LONG, null, at('2026-12-05T12:00:00Z'))).toBe(
      true,
    );
    expect(presenceClockNeeded(LONG, null, at('2026-11-30T08:00:00Z'))).toBe(
      true,
    );
  });

  it('not long before or after it', () => {
    expect(presenceClockNeeded(LONG, null, at('2026-11-25T08:00:00Z'))).toBe(
      false,
    );
    expect(presenceClockNeeded(LONG, null, at('2026-12-09T08:00:00Z'))).toBe(
      false,
    );
  });

  it('while the Form is owed, so its last day ends on screen', () => {
    expect(presenceClockNeeded(null, owed, at('2026-12-07T21:00:00Z'))).toBe(
      true,
    );
    expect(presenceClockNeeded(null, owed, at('2026-12-07T22:00:01Z'))).toBe(
      false,
    );
  });
});
