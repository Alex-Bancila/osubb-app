import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Capabilities } from '../../lib/capabilities';
import type { MyAdherenceMessage } from '../../queries/adherence-message';
import type { ReleaseNote } from '../../release-notes/types';
import { keys } from '../../queries/keys';

/* Newest `arrived` first, as the build writes them. */
const notes = vi.hoisted((): ReleaseNote[] => [
  {
    id: '2026-12-16-raport-bc',
    title: 'Raportul Portofoliului Interne',
    body: 'BC descarcă raportul.',
    minimumRole: 'bc',
    arrived: '2026-12-16T10:00:00Z',
    release: null,
  },
  {
    id: '2026-12-15-formulare',
    title: 'Formulare de grup',
    body: 'Grupurile își pot pune formularele.',
    minimumRole: 'recrut',
    link: '/grupuri',
    arrived: '2026-12-15T10:00:00Z',
    release: null,
  },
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
    id: '2026-12-01-vechi',
    title: 'O noutate veche',
    body: 'Deja văzută.',
    minimumRole: 'recrut',
    arrived: '2026-12-01T10:00:00Z',
    release: '2026-12-07',
  },
]);
vi.mock('virtual:release-notes', () => ({ releaseNotes: notes }));

/* `release_note_reads` and `mark_release_notes_seen` as the server keeps
   them: the greatest instant wins. */
const db = vi.hoisted(() => ({
  seen: null as string | null,
  markError: null as { code: string; message: string } | null,
  rpc: vi.fn(),
}));
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'release_note_reads')
        throw new Error(`unexpected ${table}`);
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({
          data: db.seen === null ? null : { seen_through: db.seen },
          error: null,
        }),
      };
      return chain;
    },
    rpc: async (name: string, args: { p_through: string }) => {
      db.rpc(name, args);
      if (name !== 'mark_release_notes_seen')
        throw new Error(`unexpected rpc ${name}`);
      if (db.markError) return { data: null, error: db.markError };
      if (db.seen === null || Date.parse(args.p_through) > Date.parse(db.seen))
        db.seen = args.p_through;
      return { data: db.seen, error: null };
    },
  },
}));

const member = vi.hoisted(() => ({
  level: 1 as number | null,
  capabilities: {} as Partial<Capabilities>,
  adherence: {
    isPending: false,
    data: null as MyAdherenceMessage | null | undefined,
  },
}));
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'member-1' } },
    claims: member.level === null ? null : { member_level: member.level },
  }),
}));
vi.mock('../../lib/capabilities', () => ({
  useCapabilities: <T,>(select?: (row: Capabilities) => T) => {
    const row = member.capabilities as Capabilities;
    return { data: select ? select(row) : row };
  },
}));
vi.mock('../../queries/adherence-message', () => ({
  useMyAdherenceMessage: () => member.adherence,
}));

import { ReleaseNotesGate } from './ReleaseNotesGate';

vi.setConfig({ testTimeout: 15_000 });

const ADHERENCE: MyAdherenceMessage = {
  title: 'Mesaj de la BC',
  body: 'Completează formularul.',
  linkUrl: null,
  linkLabel: null,
  version: 1,
  answered: false,
};

beforeEach(() => {
  // Day one: the record at the last Release, as Postgres writes it.
  db.seen = '2026-12-04 15:22:22+00';
  db.markError = null;
  db.rpc.mockReset();
  member.level = 1;
  member.capabilities = {};
  member.adherence = { isPending: false, data: null };
});

function tree(client: QueryClient) {
  // As `main.tsx` runs the app: effects run twice on mount.
  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/acasa']}>
          <Routes>
            <Route
              path="/acasa"
              element={
                <>
                  <h1>Acasă</h1>
                  <button type="button">Un buton din pagină</button>
                </>
              }
            />
            <Route path="/grupuri" element={<h1>Grupuri</h1>} />
          </Routes>
          <ReleaseNotesGate />
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>
  );
}

function show(seedClient?: (client: QueryClient) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  seedClient?.(client);
  const view = render(tree(client));
  return { ...view, rerender: () => view.rerender(tree(client)) };
}

const marks = () =>
  db.rpc.mock.calls
    .filter(([name]) => name === 'mark_release_notes_seen')
    .map(([, args]) => (args as { p_through: string }).p_through);

/** Lets the reads and any mark settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

it('a newcomer is marked silently and sees no window', async () => {
  db.seen = null;
  const { rerender } = show();
  await waitFor(() => expect(marks()).toEqual(['2026-12-16T10:00:00Z']));
  rerender();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('a Voluntar sees only notes their Role reaches, grouped by Release date', async () => {
  const { container } = show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  expect(
    within(dialog)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(['În curând', '10 dec. 2026']);
  expect(within(dialog).getByText('Formulare de grup')).toBeVisible();
  expect(
    within(dialog).getByText('Grupurile își pot pune formularele.'),
  ).toBeVisible();
  expect(within(dialog).getByText('Termenul e obligatoriu')).toBeVisible();
  // Above their Role, and already seen.
  expect(
    within(dialog).queryByText('Raportul Portofoliului Interne'),
  ).toBeNull();
  expect(within(dialog).queryByText('O noutate veche')).toBeNull();
  expect(marks()).toEqual([]);
  expect((await axe.run(container)).violations).toEqual([]);
});

it('a Role change while the window is open shows what the new Role reaches', async () => {
  const { rerender } = show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  expect(
    within(dialog).queryByText('Raportul Portofoliului Interne'),
  ).toBeNull();
  // A promotion to BC reaches the app through a token refresh.
  member.level = 6;
  rerender();
  expect(
    await within(screen.getByRole('dialog', { name: 'Ce e nou' })).findByText(
      'Raportul Portofoliului Interne',
    ),
  ).toBeVisible();
  expect(marks()).toEqual([]);
});

it('Am înțeles marks through the newest unseen note, hidden ones included', async () => {
  const user = userEvent.setup();
  show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  await user.click(within(dialog).getByRole('button', { name: 'Am înțeles' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('the × marks too', async () => {
  const user = userEvent.setup();
  show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  await user.click(within(dialog).getByRole('button', { name: 'Închide' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('Escape and a tap outside mark too', async () => {
  const user = userEvent.setup();
  const first = show();
  await screen.findByRole('dialog', { name: 'Ce e nou' });
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
  first.unmount();

  db.seen = '2026-12-04 15:22:22+00';
  db.rpc.mockReset();
  show();
  await screen.findByRole('dialog', { name: 'Ce e nou' });
  const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
  expect(backdrop).not.toBeNull();
  await user.click(backdrop as HTMLElement);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('Vezi marks, navigates and closes', async () => {
  const user = userEvent.setup();
  show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  const link = within(dialog).getByRole('link', { name: /^Vezi/ });
  expect(link).toHaveAttribute('href', '/grupuri');
  await user.click(link);
  expect(
    await screen.findByRole('heading', { name: 'Grupuri' }),
  ).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('Vezi is hidden without the note’s capability', async () => {
  show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  // Only Formulare de grup's link: Termen's needs `administer`.
  expect(within(dialog).getAllByRole('link', { name: /^Vezi/ })).toHaveLength(
    1,
  );
});

it('Vezi shows with the note’s capability', async () => {
  member.capabilities = { administer: true };
  show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  const links = within(dialog).getAllByRole('link', { name: /^Vezi/ });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/grupuri',
    '/administrare/grupuri',
  ]);
});

it('nothing opens while the Adherence Message waits', async () => {
  member.adherence = { isPending: true, data: undefined };
  const { rerender } = show();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();

  member.adherence = { isPending: false, data: ADHERENCE };
  rerender();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();

  member.adherence = {
    isPending: false,
    data: { ...ADHERENCE, answered: true },
  };
  rerender();
  expect(
    await screen.findByRole('dialog', { name: 'Ce e nou' }),
  ).toBeInTheDocument();
  expect(marks()).toEqual([]);
});

it('a failed mark still closes the window', async () => {
  db.markError = { code: '08006', message: 'network down' };
  const user = userEvent.setup();
  const { rerender } = show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  await user.click(within(dialog).getByRole('button', { name: 'Am înțeles' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await settle();
  rerender();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('a Member whose Role reaches none of the unseen notes is marked silently', async () => {
  member.level = 0;
  db.seen = '2026-12-15T12:00:00Z';
  show();
  await waitFor(() => expect(marks()).toEqual(['2026-12-16T10:00:00Z']));
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('a failed silent mark is not retried in this load', async () => {
  db.seen = null;
  db.markError = { code: '08006', message: 'network down' };
  const { rerender } = show();
  await waitFor(() => expect(marks()).toEqual(['2026-12-16T10:00:00Z']));
  await settle();
  rerender();
  await settle();
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('marks a newcomer once when the record is already read at mount', async () => {
  // A shell mounted again over a warm cache decides on its first render,
  // and StrictMode runs that render's effects twice.
  db.seen = null;
  show((client) =>
    client.setQueryData(keys.releaseNotes.seen('member-1'), null),
  );
  await waitFor(() => expect(marks()).toEqual(['2026-12-16T10:00:00Z']));
  await settle();
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});

it('a failed Adherence read does not hold the window', async () => {
  // As `AdherenceMessageGate` shows nothing on an error.
  member.adherence = { isPending: false, data: undefined };
  show();
  expect(
    await screen.findByRole('dialog', { name: 'Ce e nou' }),
  ).toBeInTheDocument();
});

it('does nothing for a session that is not an active Member', async () => {
  member.level = null;
  db.seen = null;
  show();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(db.rpc).not.toHaveBeenCalled();
});

it('opens with Am înțeles focused', async () => {
  show();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  const understood = within(dialog).getByRole('button', { name: 'Am înțeles' });
  await waitFor(() => expect(understood).toHaveFocus());
});

it('closes smoothly after a successful mark, hands focus back and stays closed', async () => {
  const user = userEvent.setup();
  const { rerender } = show();
  const page = screen.getByRole('button', { name: 'Un buton din pagină' });
  page.focus();
  const dialog = await screen.findByRole('dialog', { name: 'Ce e nou' });
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: 'Am înțeles' }),
    ).toHaveFocus(),
  );
  // An exit transition that is still running when the mark lands: jsdom has
  // none, so Base UI is handed one to wait for.
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [{ finished } as unknown as Animation],
  });
  try {
    await user.click(
      within(dialog).getByRole('button', { name: 'Am înțeles' }),
    );
    // The mark landed: the record moved and the decision is now `none`.
    await waitFor(() => expect(db.seen).toBe('2026-12-16T10:00:00Z'));
    await settle();
    // Still mounted, closing: not cut off mid-transition.
    const popup = document.querySelector('[data-release-notes]');
    expect(popup).not.toBeNull();
    expect(popup).toHaveAttribute('data-closed');
    finish();
    await waitFor(() =>
      expect(document.querySelector('[data-release-notes]')).toBeNull(),
    );
  } finally {
    // jsdom has no `getAnimations` of its own.
    delete (Element.prototype as Partial<Element>).getAnimations;
  }
  await waitFor(() => expect(page).toHaveFocus());
  rerender();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(marks()).toEqual(['2026-12-16T10:00:00Z']);
});
