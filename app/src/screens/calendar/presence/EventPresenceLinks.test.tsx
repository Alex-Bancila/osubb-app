import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EventPresentation } from '../../../queries/events';

const mock = vi.hoisted(() => ({
  viewer: { pending: false, reads: true, manages: true, awards: true },
}));

vi.mock('./use-presence-viewer', () => ({
  usePresenceViewer: () => mock.viewer,
}));

import { EventPresenceLinks } from './EventPresenceLinks';

const PRESENCE: NonNullable<EventPresentation['presence']> = {
  formInstanceId: 88,
  difficulty: null,
  rating: null,
  pointsSetBy: null,
  startedAt: null,
  stoppedAt: null,
  formOpenUntil: '2031-06-11T21:00:00Z',
  formReopenedAt: null,
};

function show(presence: EventPresentation['presence']) {
  const event = { id: 31, presence } as EventPresentation;
  render(
    <MemoryRouter>
      <EventPresenceLinks event={event} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mock.viewer = { pending: false, reads: true, manages: true, awards: true };
});

describe('the Event card’s Presence links (R67, #1241)', () => {
  it('opens Prezență and the loc’s Răspunsuri for a manager', () => {
    show(PRESENCE);
    expect(screen.getByRole('link', { name: 'Prezență' })).toHaveAttribute(
      'href',
      '/calendar/prezenta/31',
    );
    expect(screen.getByRole('link', { name: 'Răspunsuri' })).toHaveAttribute(
      'href',
      '/administrare/formulare/raspunsuri/88',
    );
  });

  it('gives a BCE who does not manage the Event only the list', () => {
    mock.viewer = {
      pending: false,
      reads: true,
      manages: false,
      awards: false,
    };
    show(PRESENCE);
    expect(screen.getByRole('link', { name: 'Prezență' })).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Răspunsuri' }),
    ).not.toBeInTheDocument();
  });

  it('shows nothing to whoever does not read who came, or without Presence', () => {
    mock.viewer = {
      pending: false,
      reads: false,
      manages: false,
      awards: false,
    };
    show(PRESENCE);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('shows nothing on an Event that records no Presence', () => {
    show(null);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
