import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const eq = vi.hoisted(() => vi.fn());
const select = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ supabase: { rpc, from } }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));
import { CommandError } from '../lib/command-reasons';
import { keys } from './keys';
import { fetchSeenThrough, useMarkReleaseNotesSeen } from './release-notes';

beforeEach(() => {
  rpc.mockReset();
  maybeSingle.mockReset();
  eq.mockReset().mockReturnValue({ maybeSingle });
  select.mockReset().mockReturnValue({ eq });
  from.mockReset().mockReturnValue({ select });
});

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
}

it('fetchSeenThrough returns null without a row', async () => {
  maybeSingle.mockResolvedValue({ data: null, error: null });
  await expect(fetchSeenThrough('me')).resolves.toBeNull();
  expect(from).toHaveBeenCalledWith('release_note_reads');
  expect(select).toHaveBeenCalledWith('seen_through');
  expect(eq).toHaveBeenCalledWith('member_id', 'me');
});

it('fetchSeenThrough returns the instant', async () => {
  maybeSingle.mockResolvedValue({
    data: { seen_through: '2026-12-01T10:00:00+00:00' },
    error: null,
  });
  await expect(fetchSeenThrough('me')).resolves.toBe(
    '2026-12-01T10:00:00+00:00',
  );
});

it('the mutation sends p_through and caches the returned value', async () => {
  rpc.mockResolvedValue({ data: '2026-12-05T00:00:00+00:00', error: null });
  const client = new QueryClient();
  const { result } = renderHook(() => useMarkReleaseNotesSeen(), {
    wrapper: wrapper(client),
  });
  result.current.mutate('2026-12-02T00:00:00+00:00');
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(rpc).toHaveBeenCalledWith('mark_release_notes_seen', {
    p_through: '2026-12-02T00:00:00+00:00',
  });
  expect(client.getQueryData(keys.releaseNotes.seen('me'))).toBe(
    '2026-12-05T00:00:00+00:00',
  );
});

it('a failed mark throws a CommandError', async () => {
  rpc.mockResolvedValue({
    data: null,
    error: { code: 'PT400', message: 'release_note_seen_in_future' },
  });
  const client = new QueryClient();
  const { result } = renderHook(() => useMarkReleaseNotesSeen(), {
    wrapper: wrapper(client),
  });
  result.current.mutate('2999-01-01T00:00:00+00:00');
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.error).toBeInstanceOf(CommandError);
});
