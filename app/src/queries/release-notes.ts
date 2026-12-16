import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { CommandError } from '../lib/command-reasons';
import { supabase } from '../lib/supabase';
import { keys } from './keys';

/**
 * Release Notes (ruling R73): the Member's own record of how far they have
 * read. `null` means no row yet; the window waits while it is `undefined`.
 * Nothing here is a security control: the server decides again.
 */
export async function fetchSeenThrough(
  memberId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('release_note_reads')
    .select('seen_through')
    .eq('member_id', memberId)
    .maybeSingle();
  if (error) throw error;
  return data?.seen_through ?? null;
}

/** Read once per load: the window decides from it, and a mark updates it. */
export function useSeenThrough() {
  const memberId = useAuth().session?.user.id;
  return useQuery({
    queryKey: keys.releaseNotes.seen(memberId),
    queryFn: memberId ? () => fetchSeenThrough(memberId) : skipToken,
    staleTime: Infinity,
  });
}

export const MARK_SEEN_FAILED =
  'Nu am putut salva ce ai citit. Verifică internetul și încearcă din nou.';

/**
 * `mark_release_notes_seen`: the server keeps the greatest instant, so the
 * value it returns, not the one sent, goes into the cache.
 */
export function useMarkReleaseNotesSeen() {
  const client = useQueryClient();
  const memberId = useAuth().session?.user.id;
  return useMutation({
    mutationFn: async (through: string) => {
      const { data, error } = await supabase.rpc('mark_release_notes_seen', {
        p_through: through,
      });
      if (error) throw new CommandError(error, MARK_SEEN_FAILED);
      return data;
    },
    onSuccess: (stored) =>
      client.setQueryData<string | null>(
        keys.releaseNotes.seen(memberId),
        stored,
      ),
  });
}
