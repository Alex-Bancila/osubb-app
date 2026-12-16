import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Capabilities } from '../../lib/capabilities';
import { formatDate } from '../../lib/format';
import type { ReleaseGroup } from '../../release-notes/select';

const member = vi.hoisted(() => ({
  capabilities: undefined as Partial<Capabilities> | undefined,
}));
vi.mock('../../lib/capabilities', () => ({
  useCapabilities: <T,>(select?: (row: Capabilities) => T) => {
    const row = member.capabilities as Capabilities | undefined;
    return { data: row && select ? select(row) : row };
  },
}));

import { ReleaseNotesList } from './ReleaseNotesList';

const GROUPS: ReleaseGroup[] = [
  {
    release: null,
    notes: [
      {
        id: '2026-12-15-formulare',
        title: 'Formulare de grup',
        body: 'Grupurile își pot pune formularele.',
        minimumRole: 'recrut',
        link: '/grupuri',
        arrived: '2026-12-15T10:00:00Z',
        release: null,
      },
    ],
  },
  {
    release: '2026-12-10',
    notes: [
      {
        id: '2026-12-09-termen',
        title: 'Termenul e obligatoriu',
        body: 'Orice Task nou are un Termen.',
        minimumRole: 'voluntar',
        link: '/administrare/grupuri',
        linkCapability: 'administer',
        arrived: '2026-12-09T10:00:00Z',
        release: '2026-12-10',
      },
      {
        id: '2026-12-08-fara-link',
        title: 'Fără link',
        body: 'O noutate fără Vezi.',
        minimumRole: 'recrut',
        arrived: '2026-12-08T10:00:00Z',
        release: '2026-12-10',
      },
    ],
  },
];

beforeEach(() => {
  member.capabilities = {};
});

function show(onFollow?: () => void) {
  return render(
    <MemoryRouter initialEntries={['/profil']}>
      <Routes>
        <Route
          path="/profil"
          element={<ReleaseNotesList groups={GROUPS} onFollow={onFollow} />}
        />
        <Route path="/grupuri" element={<h1>Grupuri</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

it('heads each group with its Release date, or În curând before any Release', () => {
  show();
  const headings = screen.getAllByRole('heading', { level: 3 });
  expect(headings.map((heading) => heading.textContent)).toEqual([
    'În curând',
    formatDate('2026-12-10'),
  ]);
  const released = screen.getByRole('region', {
    name: formatDate('2026-12-10'),
  });
  expect(within(released).getByText('Termenul e obligatoriu')).toBeVisible();
  expect(within(released).getByText('O noutate fără Vezi.')).toBeVisible();
  expect(within(released).queryByText('Formulare de grup')).toBeNull();
});

it('shows Vezi only for a note with a link the Member may follow', () => {
  show();
  expect(
    screen
      .getAllByRole('link', { name: /^Vezi/ })
      .map((link) => link.getAttribute('href')),
  ).toEqual(['/grupuri']);
});

it('hides a capability’s Vezi while the capabilities are still unknown', () => {
  member.capabilities = undefined;
  show();
  expect(
    screen
      .getAllByRole('link', { name: /^Vezi/ })
      .map((link) => link.getAttribute('href')),
  ).toEqual(['/grupuri']);
});

it('shows a capability’s Vezi to a Member who has it', () => {
  member.capabilities = { administer: true };
  show();
  expect(
    screen
      .getAllByRole('link', { name: /^Vezi/ })
      .map((link) => link.getAttribute('href')),
  ).toEqual(['/grupuri', '/administrare/grupuri']);
});

it('names each Vezi by its note, and following one calls onFollow and navigates', async () => {
  const user = userEvent.setup();
  const onFollow = vi.fn();
  show(onFollow);
  const link = screen.getByRole('link', { name: 'Vezi: Formulare de grup' });
  await user.click(link);
  expect(onFollow).toHaveBeenCalledTimes(1);
  expect(
    await screen.findByRole('heading', { name: 'Grupuri' }),
  ).toBeInTheDocument();
});
