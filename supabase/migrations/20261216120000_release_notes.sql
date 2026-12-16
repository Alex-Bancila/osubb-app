-- R73 (2026-12-16; spec docs/superpowers/specs/2026-12-16-release-notes-design.md): Release Notes -- one row per Member saying through which instant they have seen the notes.
--
-- The notes themselves live in the app's code (app/release-notes/); the
-- server keeps only each Member's seen_through, so the window Ce e nou shows
-- every note that arrived after it, on any device. Nobody reads another
-- Member's row, not even BC (decision 11), so the Privacy Notice does not
-- change.
--
-- Sections:
--   1. public.release_note_reads, its grants and its one policy.
--   2. Day one: every Member who exists now stands at the 7 December 2026
--      Release (decision 13).
--   3. public.mark_release_notes_seen, the only write path.
--   4. Member Deletion (R59): a record goes with the account.

-- ---------------------------------------------------------------------------
-- 1. The record.
-- ---------------------------------------------------------------------------
create table public.release_note_reads (
  member_id    uuid primary key references public.profiles (id) on delete cascade,
  seen_through timestamptz not null,
  updated_at   timestamptz not null default now()
);

alter table public.release_note_reads enable row level security;

-- No broadcast_change trigger: nothing reads the record live (the window
-- reads it once per session), so live_changes.test.sql excludes it by name.

comment on table public.release_note_reads is
  'R73: through which instant each Member has seen the Release Notes -- one row per Member. Seen means every note whose arrived is <= seen_through, whatever its Minimum Role. A Member reads their own row only; nobody else reads it, BC included (decision 11). public.mark_release_notes_seen is the only write path; it never moves the instant back. A Member who existed when this migration ran starts at the 7 December 2026 Release (decision 13); one created later has no row until the app marks it on their first sign-in. Goes with a deleted account (R59).';
comment on column public.release_note_reads.seen_through is
  'R73: the arrived of the newest Release Note the Member has seen; only ever moves forward.';
comment on column public.release_note_reads.updated_at is
  'R73: when the Member last marked the notes seen.';

revoke all on table public.release_note_reads from public, anon, authenticated, service_role;
grant select on table public.release_note_reads to authenticated, service_role;

create policy release_note_reads_read on public.release_note_reads
  for select to authenticated
  using ((select public.auth_is_member())
         and member_id = (select auth.uid())
         and (select private.caller_level()) >= 0);

comment on policy release_note_reads_read on public.release_note_reads is
  'R73: a live active Member reads their own record and nobody else''s, BC included (decision 11). Organization claims first, then a live activ Profile (caller_level() >= 0), since a deactivated Member keeps their uid and may keep a token that still claims membership (house rule 12, as R66''s adherence_message_reads_read).';

-- ---------------------------------------------------------------------------
-- 2. Day one (decision 13): the Release of 7 December 2026
-- (release/2026-12-07-5efb187), at its commit time. Re-runnable.
-- ---------------------------------------------------------------------------
-- day one: begin
insert into public.release_note_reads (member_id, seen_through)
select profile.id, '2026-12-04T17:22:22+02:00'::timestamptz
  from public.profiles as profile
on conflict (member_id) do nothing;
-- day one: end

-- ---------------------------------------------------------------------------
-- 3. The command.
-- ---------------------------------------------------------------------------
create function private.mark_release_notes_seen_impl(p_through timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor        uuid;
  v_seen_through timestamptz;
begin
  -- 1. Malformed for every caller (conventions section 2): no instant, or
  -- one more than a day ahead of this clock -- a bad device clock must not
  -- silence every future note.
  if p_through is null then
    raise sqlstate 'PT400' using message = 'release_note_seen_through_required';
  end if;
  if p_through > now() + interval '1 day' then
    raise sqlstate 'PT400' using message = 'release_note_seen_in_future';
  end if;

  -- 2. The gate: claims and a live activ Profile.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'release_note_seen_forbidden';
  end;

  -- 3. Write. The record only moves forward, so an old build open in a
  -- second tab never moves it back.
  insert into public.release_note_reads (member_id, seen_through, updated_at)
  values (v_actor, p_through, clock_timestamp())
  on conflict (member_id) do update
     set seen_through = greatest(release_note_reads.seen_through, excluded.seen_through),
         updated_at   = excluded.updated_at
  returning release_note_reads.seen_through into v_seen_through;

  return v_seen_through;
end;
$$;

comment on function private.mark_release_notes_seen_impl(timestamptz) is
  'R73: body of public.mark_release_notes_seen. PT400 release_note_seen_through_required for a null p_through and PT400 release_note_seen_in_future for one later than now() + 1 day, both before the gate; 42501 release_note_seen_forbidden without claims or a live activ Profile. Upserts the caller''s release_note_reads row to the later of its seen_through and p_through and returns the stored value.';

create function public.mark_release_notes_seen(p_through timestamptz)
returns timestamptz
language sql
security invoker
set search_path = ''
as $$
  select private.mark_release_notes_seen_impl(p_through);
$$;

comment on function public.mark_release_notes_seen(timestamptz) is
  'R73: the caller has seen every Release Note that arrived at or before p_through (the newest arrived in their build). Never moves the record back. PT400 release_note_seen_through_required; PT400 release_note_seen_in_future (more than a day ahead); 42501 release_note_seen_forbidden. Returns the stored seen_through.';

revoke execute on function private.mark_release_notes_seen_impl(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.mark_release_notes_seen(timestamptz) from public, anon, authenticated, service_role;
grant execute on function private.mark_release_notes_seen_impl(timestamptz) to authenticated;
grant execute on function public.mark_release_notes_seen(timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Member Deletion (R59): a record is the account's own.
-- ---------------------------------------------------------------------------
-- Rebuilt from 20261203011827_event_presence.sql, their latest definitions;
-- only the release_note_reads rows are new.
create or replace function private.member_deletion_goes(p_member_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(goes.kind, goes.n) filter (where goes.n > 0), '{}'::jsonb)
    from (values
      ('adherence_message_reads',         (select count(*) from public.adherence_message_reads where member_id = p_member_id)),
      ('announcement_reads',              (select count(*) from public.announcement_reads where member_id = p_member_id)),
      ('deal_code_reveals',               (select count(*) from public.deal_code_reveals where member_id = p_member_id)),
      ('email_digests',                   (select count(*) from private.email_digests where member_id = p_member_id)),
      -- An ordinary membership only: a Group position is history.
      ('group_members',                   (select count(*) from public.group_members
                                            where member_id = p_member_id and group_role = 'member')),
      ('member_group_unselected',         (select count(*) from public.member_group_unselected where member_id = p_member_id)),
      ('member_imports',                  (select count(*) from public.member_imports where member_id = p_member_id)),
      ('notification_email_preferences',  (select count(*) from public.notification_email_preferences where member_id = p_member_id)),
      ('notification_push_preferences',   (select count(*) from public.notification_push_preferences where member_id = p_member_id)),
      ('notifications',                   (select count(*) from public.notifications where member_id = p_member_id)),
      -- #1239: wrong Presence Codes of the last hour, kept only for the limit.
      ('presence_code_misses',            (select count(*) from private.presence_code_misses where member_id = p_member_id)),
      ('privacy_notice_acknowledgements', (select count(*) from public.privacy_notice_acknowledgements where member_id = p_member_id)),
      ('push_tokens',                     (select count(*) from public.push_tokens where member_id = p_member_id)),
      -- R73: through which instant the Member has seen the Release Notes.
      ('release_note_reads',              (select count(*) from public.release_note_reads where member_id = p_member_id)),
      -- The Role and Status History about the Member, an earlier deactivation
      -- included (R59 decision 2).
      ('role_history',                    (select count(*) from public.role_history where member_id = p_member_id))
    ) as goes(kind, n);
$$;

comment on function private.member_deletion_goes(uuid) is
  'R59 (#1087): the rows that go with a deleted account, counted by table, only the non-zero ones. These columns are the only foreign keys into profiles that private.member_deletion_holds does not count. R66 adds the Member''s answer to the Adherence Message (adherence_message_reads); #1239 the wrong Presence Codes of the last hour (private.presence_code_misses), never history; R73 the Member''s Release Note record (release_note_reads).';

create or replace function private.member_deletion_holds(p_member_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_fk    record;
  v_n     bigint;
  v_holds jsonb := '{}'::jsonb;
begin
  for v_fk in
    select namespace.nspname as schema_name,
           relation.relname  as table_name,
           attribute.attname as column_name
      from pg_catalog.pg_constraint as fk
      join pg_catalog.pg_class as relation on relation.oid = fk.conrelid
      join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
      join pg_catalog.pg_attribute as attribute
        on attribute.attrelid = fk.conrelid and attribute.attnum = fk.conkey[1]
     where fk.contype = 'f'
       and fk.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
       -- Auth's own tables, and the key profiles.id -> auth.users itself, are
       -- the account. Any other column of profiles naming a Member counts.
       and namespace.nspname <> 'auth'
       and not (fk.conrelid = 'public.profiles'::regclass
                and fk.confrelid = 'auth.users'::regclass)
       and (namespace.nspname, relation.relname, attribute.attname) not in (
         ('public',  'adherence_message_reads',         'member_id'),
         ('public',  'announcement_reads',              'member_id'),
         ('public',  'deal_code_reveals',               'member_id'),
         ('private', 'email_digests',                   'member_id'),
         ('public',  'member_group_unselected',         'member_id'),
         ('public',  'member_imports',                  'member_id'),
         ('public',  'notification_email_preferences',  'member_id'),
         ('public',  'notification_push_preferences',   'member_id'),
         ('public',  'notifications',                   'member_id'),
         -- #1239
         ('private', 'presence_code_misses',            'member_id'),
         ('public',  'privacy_notice_acknowledgements', 'member_id'),
         ('public',  'push_tokens',                     'member_id'),
         -- R73
         ('public',  'release_note_reads',              'member_id'),
         ('public',  'role_history',                    'member_id'))
     order by 1, 2, 3
  loop
    if (v_fk.schema_name, v_fk.table_name, v_fk.column_name) = ('public', 'group_members', 'member_id') then
      -- A Group Manager or Group Responsible position holds the account; an
      -- ordinary membership goes with it.
      select count(*) into v_n
        from public.group_members
       where member_id = p_member_id and group_role <> 'member';
    elsif (v_fk.schema_name, v_fk.table_name) = ('public', 'profiles') then
      -- A column of profiles naming the Member on their own row goes with
      -- that row; naming them on someone else's holds the account.
      execute format('select count(*) from public.profiles where %I = $1 and id <> $1',
                     v_fk.column_name)
         into v_n
        using p_member_id;
    elsif (v_fk.schema_name, v_fk.table_name, v_fk.column_name) = ('public', 'role_history', 'changed_by') then
      -- A Role change the Member decided for someone else; a row about the
      -- Member themselves goes with them.
      select count(*) into v_n
        from public.role_history
       where changed_by = p_member_id and member_id <> p_member_id;
    else
      execute format('select count(*) from %I.%I where %I = $1',
                     v_fk.schema_name, v_fk.table_name, v_fk.column_name)
         into v_n
        using p_member_id;
    end if;
    if v_n > 0 then
      v_holds := v_holds || jsonb_build_object(
        case when v_fk.schema_name = 'public' then '' else v_fk.schema_name || '.' end
          || v_fk.table_name || '.' || v_fk.column_name,
        v_n);
    end if;
  end loop;
  return v_holds;
end;
$$;

comment on function private.member_deletion_holds(uuid) is
  'R59 (#1087): what holds an account, one key per referencing column ("tasks.created_by") with its count, only the non-zero ones. Read from the catalog: every foreign key into profiles or auth.users outside the auth schema counts, a SET NULL actor column and any other column of profiles included, except the login key profiles.id itself, the account''s own columns (private.member_deletion_goes, R66''s adherence_message_reads, #1239''s presence_code_misses and R73''s release_note_reads among them), an ordinary Group membership, the Role History about the Member and a profiles column naming the Member on their own row. #1239: event_presence_entries.member_id (a Presence) and event_presence.points_set_by hold an account.';
