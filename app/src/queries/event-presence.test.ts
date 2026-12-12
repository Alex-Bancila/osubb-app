import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: {} }));

import {
  awardsPresencePoints,
  CODE_GRACE_MS,
  CODE_RENEW_MS,
  CODE_RETRY_MS,
  codeStillGiven,
  formClosed,
  nextCodeRead,
  owingForm,
  presenceCodeWindow,
  presenceSetupChanged,
  presenceStates,
  presentCount,
  readPresenceCode,
  readPresencePointsPreview,
  refusalOf,
  type PresenceCode,
  type PresenceEntry,
} from './event-presence';

const entry = (
  memberId: string,
  extra: Partial<PresenceEntry> = {},
): PresenceEntry => ({
  memberId,
  codeGivenAt: '2031-06-10T15:00:00Z',
  formSentAt: null,
  taskId: null,
  noPointsReason: null,
  removedAt: null,
  removedBy: null,
  ...extra,
});

const ENTRIES = [
  entry('with-points', { formSentAt: '2031-06-10T16:00:00Z', taskId: 9 }),
  entry('without-points', {
    formSentAt: '2031-06-10T16:00:00Z',
    noPointsReason: 'set_by_you',
  }),
  entry('code-only'),
  entry('removed', { removedAt: '2031-06-10T17:00:00Z', taskId: 4 }),
];

describe('Presence for an Event’s managers (R67, #1241)', () => {
  it('sorts those present into the three states, those removed apart', () => {
    const states = presenceStates(ENTRIES);
    expect(states.withPoints.map((each) => each.memberId)).toEqual([
      'with-points',
    ]);
    expect(states.withoutPoints.map((each) => each.memberId)).toEqual([
      'without-points',
    ]);
    expect(states.codeOnly.map((each) => each.memberId)).toEqual(['code-only']);
    expect(states.removed.map((each) => each.memberId)).toEqual(['removed']);
    expect(presentCount(ENTRIES)).toBe(3);
    // Only one on the list still owes the Form.
    expect(owingForm(ENTRIES)).toBe(1);
  });

  it('opens the code an hour before the start and closes it two hours after the end', () => {
    const window = presenceCodeWindow({
      startsAt: '2031-06-10T15:00:00Z',
      endsAt: '2031-06-10T17:00:00Z',
    });
    expect(window.opensAt.toISOString()).toBe('2031-06-10T14:00:00.000Z');
    expect(window.closesAt.toISOString()).toBe('2031-06-10T19:00:00.000Z');
  });

  it('ends an Event with no end at midnight in Romania after its start day', () => {
    // 18:00 in Romania (UTC+3 in summer); midnight after is 21:00 UTC.
    const window = presenceCodeWindow({
      startsAt: '2031-06-10T15:00:00Z',
      endsAt: null,
    });
    expect(window.closesAt.toISOString()).toBe('2031-06-10T23:00:00.000Z');
  });

  it('lets BC set points anywhere and others only in a Group of their own', () => {
    const viewer = (bc: boolean) => ({
      capabilities: { createTopLevelGroups: bc },
      options: {
        groups: [
          {
            id: 7,
            name: 'Educațional',
            path: [7],
            minLevel: 0,
            isOrganization: false,
          },
        ],
      },
    });
    const organization = { id: 1, isOrganization: true };
    const own = { id: 7, isOrganization: false };
    const other = { id: 8, isOrganization: false };
    expect(awardsPresencePoints(organization, viewer(true))).toBe(true);
    expect(awardsPresencePoints(other, viewer(true))).toBe(true);
    expect(awardsPresencePoints(own, viewer(false))).toBe(true);
    expect(awardsPresencePoints(other, viewer(false))).toBe(false);
    expect(awardsPresencePoints(organization, viewer(false))).toBe(false);
    expect(awardsPresencePoints(null, viewer(true))).toBe(false);
  });

  it('lets BCE set points on the Organization Group only (R68 #1268)', () => {
    const bce = {
      capabilities: { createTopLevelGroups: false, seeLeadership: true },
      options: { groups: [] },
    };
    expect(awardsPresencePoints({ id: 1, isOrganization: true }, bce)).toBe(
      true,
    );
    expect(awardsPresencePoints({ id: 8, isOrganization: false }, bce)).toBe(
      false,
    );
  });

  it('knows when the Form’s window has passed', () => {
    const presence = { formOpenUntil: '2031-06-11T21:00:00Z' };
    expect(formClosed(presence, Date.parse('2031-06-11T20:59:59Z'))).toBe(
      false,
    );
    expect(formClosed(presence, Date.parse('2031-06-11T21:00:01Z'))).toBe(true);
  });

  it('tells a setup that changed from one that did not', () => {
    const stored = { formId: 7, difficulty: 3, rating: 4 };
    expect(
      presenceSetupChanged({ formId: 7, difficulty: 3, rating: 4 }, stored),
    ).toBe(false);
    expect(
      presenceSetupChanged({ formId: 7, difficulty: 3, rating: 5 }, stored),
    ).toBe(true);
    expect(presenceSetupChanged(null, stored)).toBe(true);
    expect(
      presenceSetupChanged(null, {
        formId: null,
        difficulty: null,
        rating: null,
      }),
    ).toBe(false);
  });

  it('reads only the server’s refusals as reasons', () => {
    expect(refusalOf({ code: 'PT409', message: 'presence_stopped' })).toBe(
      'presence_stopped',
    );
    expect(refusalOf({ code: '42501', message: 'not_allowed' })).toBe(
      'not_allowed',
    );
    expect(refusalOf(new TypeError('Failed to fetch'))).toBeNull();
    expect(refusalOf({ code: '08006', message: 'connection' })).toBeNull();
  });

  it('reads a code and a points preview, defaulting what is missing', () => {
    expect(
      readPresenceCode({ event_id: 31, code: '482913', expires_at: 'x' }, 7),
    ).toEqual({ eventId: 31, code: '482913', expiresAt: 'x', requestedAt: 7 });
    expect(readPresenceCode(null, 7)).toEqual({
      eventId: 0,
      code: '',
      expiresAt: '',
      requestedAt: 7,
    });
    expect(
      readPresencePointsPreview({
        members: 4,
        added: 1,
        changed: 2,
        taken: 0,
        without_points: 1,
        current: { difficulty: 3, rating: null },
        form_open_until: '2031-06-11T21:00:00Z',
        form_closed: true,
        owed: 2,
      }),
    ).toEqual({
      members: 4,
      added: 1,
      changed: 2,
      taken: 0,
      withoutPoints: 1,
      current: { difficulty: 3, rating: null },
      formOpenUntil: '2031-06-11T21:00:00Z',
      formClosed: true,
      owed: 2,
    });
  });

  it('shows a number one code’s life from the moment it was asked for, never longer', () => {
    const requestedAt = Date.parse('2031-06-10T15:10:00Z');
    expect(codeStillGiven(requestedAt, requestedAt + 28_999)).toBe(true);
    // Asked for just before a change, it is refused from 30 s; a second's
    // margin for a late timer.
    expect(codeStillGiven(requestedAt, requestedAt + 29_000)).toBe(false);
  });

  describe('when the code is asked again', () => {
    const NOW = Date.parse('2031-06-10T15:10:00Z');
    const shown = (expiresAt: string, requestedAt = NOW) => ({
      state: {
        status: 'success',
        data: {
          eventId: 31,
          code: '1',
          expiresAt,
          requestedAt,
        } as PresenceCode,
        error: null,
      },
    });
    const refused = (message: string) => ({
      state: {
        status: 'error',
        data: undefined,
        error: { code: 'PT409', message },
      },
    });
    const ask = (query: unknown, opensAt: Date | null = null) =>
      nextCodeRead(query as Parameters<typeof nextCodeRead>[0], opensAt, NOW);

    it('just after the number on show expires', () => {
      expect(ask(shown('2031-06-10T15:10:12Z'))).toBe(12_000 + CODE_GRACE_MS);
      // Never sooner than a second, whatever the device clock says.
      expect(ask(shown('2031-06-10T15:09:00Z'))).toBe(1000);
    });

    it('before the number may stop being taken, so its replacement lands first', () => {
      // A fresh number expiring in 30 s: asked again at 25 s.
      expect(ask(shown('2031-06-10T15:10:30Z'))).toBe(CODE_RENEW_MS);
      // A device clock behind the server's waits no longer either.
      expect(ask(shown('2031-06-10T15:13:00Z'))).toBe(CODE_RENEW_MS);
      // Asked for 20 s ago: 5 s left.
      expect(ask(shown('2031-06-10T15:10:30Z', NOW - 20_000))).toBe(
        CODE_RENEW_MS - 20_000,
      );
    });

    it('when the window opens, and never after another refusal', () => {
      const opensAt = new Date('2031-06-10T15:40:00Z');
      expect(ask(refused('presence_not_open'), opensAt)).toBe(
        30 * 60_000 + CODE_GRACE_MS,
      );
      expect(
        ask(refused('presence_not_open'), new Date('2031-06-10T15:00:00Z')),
      ).toBe(false);
      expect(ask(refused('presence_stopped'), opensAt)).toBe(false);
    });

    it('again and again after a lost connection, on a screen nobody touches', () => {
      const lost = {
        state: {
          status: 'error',
          data: undefined,
          error: new TypeError('Failed to fetch'),
        },
      };
      expect(ask(lost)).toBe(CODE_RETRY_MS);
    });
  });
});
