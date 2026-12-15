import { supabase } from '../lib/supabase';

export type MemberContact = { email: string | null; phone: string | null };

/** `member_contacts` takes this many ids per call, as the directory reads. */
const CONTACT_CHUNK = 200;

/**
 * The email and phone of many Members at once, for a downloaded file (R70,
 * R72). `public.member_contacts(p_ids)` answers only what the caller may read
 * (yourself, or every Profile at live level ≥ 5); a Member it leaves out has
 * no entry.
 */
export async function fetchMemberContacts(
  memberIds: readonly string[],
): Promise<Map<string, MemberContact>> {
  const ids = [...new Set(memberIds)];
  const contacts = new Map<string, MemberContact>();
  for (let offset = 0; offset < ids.length; offset += CONTACT_CHUNK) {
    const { data, error } = await supabase
      .rpc('member_contacts', {
        p_ids: ids.slice(offset, offset + CONTACT_CHUNK),
      })
      .select('id, email, phone');
    if (error) throw error;
    for (const row of data ?? [])
      if (row.id) contacts.set(row.id, { email: row.email, phone: row.phone });
  }
  return contacts;
}
