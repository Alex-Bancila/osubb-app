-- release_note_reads.test.sql -- R73 (spec
-- docs/superpowers/specs/2026-12-16-release-notes-design.md, section B): the
-- one row per Member that says through which instant they have seen the
-- Release Notes, and public.mark_release_notes_seen, its only write path.
--
-- In order: the schema and its grants, day one (every Member who existed
-- before this suite's fixtures sits at the 7 December 2026 Release, a Member
-- created afterwards has no row), the command (it creates the row, never
-- moves it back, refuses a null or a far-future instant before the gate),
-- who is refused, who reads what (the Member their own row only, BC nobody
-- else's, a claimless session nothing), and Member Deletion (R59).
--
-- Mutation guards, each named against the assertion that turns red:
--   * drop greatest(...) from the upsert -> "an older instant never moves
--     the record back" returns the older instant;
--   * make the upsert do nothing on conflict -> "a newer instant moves the
--     record forward" returns the first instant;
--   * drop the future check -> "two days ahead is release_note_seen_in_future"
--     succeeds;
--   * move the null check after the gate -> "a claimless null is malformed
--     before the gate" answers 42501;
--   * drop the member_id limb of the policy -> "the Member reads only their
--     own row" and "BC reads no other Member's row" read more rows;
--   * drop release_note_reads from member_deletion_holds' exclusion list ->
--     "a record does not hold the account" fails, and delete_member refuses.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(38);

-- ==================== 1. Schema and grants ====================

select has_table('public', 'release_note_reads', 'public.release_note_reads exists');
select is((select relrowsecurity from pg_class where oid = 'public.release_note_reads'::regclass), true,
  'release_note_reads enables RLS (house rule 2)');
select is(
  (select count(*)::int from pg_trigger as t
    where t.tgname = 'broadcast_change' and not t.tgisinternal
      and t.tgrelid = 'public.release_note_reads'::regclass),
  0,
  'release_note_reads does not broadcast (nothing reads it live; excluded in live_changes)');
select is(
  (select array_agg(policyname || ':' || cmd order by policyname)::text[] from pg_policies
    where schemaname = 'public' and tablename = 'release_note_reads'),
  array['release_note_reads_read:SELECT'],
  'the only policy is a read -- no client write policy');
select is(
  array[has_table_privilege('authenticated', 'public.release_note_reads', 'select'),
        has_table_privilege('authenticated', 'public.release_note_reads', 'insert'),
        has_table_privilege('authenticated', 'public.release_note_reads', 'update'),
        has_table_privilege('authenticated', 'public.release_note_reads', 'delete'),
        has_table_privilege('anon', 'public.release_note_reads', 'select')],
  array[true, false, false, false, false],
  'authenticated may select and write nothing; anon holds no privilege');
select is(
  array[(select p.prosecdef from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'mark_release_notes_seen'),
        (select p.prosecdef from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
          where n.nspname = 'private' and p.proname = 'mark_release_notes_seen_impl')],
  array[false, true],
  'the wrapper is security invoker and its body security definer (conventions section 2)');
select is(
  array[has_function_privilege('authenticated', 'public.mark_release_notes_seen(timestamptz)', 'execute'),
        has_function_privilege('anon', 'public.mark_release_notes_seen(timestamptz)', 'execute'),
        has_function_privilege('service_role', 'public.mark_release_notes_seen(timestamptz)', 'execute'),
        has_function_privilege('authenticated', 'private.mark_release_notes_seen_impl(timestamptz)', 'execute'),
        has_function_privilege('anon', 'private.mark_release_notes_seen_impl(timestamptz)', 'execute'),
        has_function_privilege('service_role', 'private.mark_release_notes_seen_impl(timestamptz)', 'execute')],
  array[true, false, false, true, false, false],
  'execute on the wrapper and its body is granted to authenticated only');

-- ==================== 2. Day one (decision 13) ====================
-- Read before this suite adds anyone: the demo seed's Members stand where
-- production's did when the migration ran.

select ok((select count(*) from public.profiles) > 0,
  'Members exist before the fixtures, so the day-one check below is not vacuous');
select is(
  (select count(*) from public.profiles as profile
    where not exists (select 1 from public.release_note_reads as record
                       where record.member_id = profile.id
                         and record.seen_through = '2026-12-04T17:22:22+02:00'::timestamptz)),
  0::bigint,
  'every Member who existed before the fixtures has a record at the 7 December 2026 Release');

-- ==================== Fixtures ====================

create function pg_temp.u(p_n integer) returns uuid language sql immutable as $$
  select ('73000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$;

insert into auth.users (id, email)
select pg_temp.u(n), 'r73.' || n || '@test.local' from generate_series(1, 5) as n;

insert into public.profiles (id, full_name, email, role, status) values
  (pg_temp.u(1), 'Membru A R73',          'r73.1@test.local', 'voluntar', 'activ'),
  (pg_temp.u(2), 'Membru B R73',          'r73.2@test.local', 'voluntar', 'activ'),
  (pg_temp.u(3), 'BC R73',                'r73.3@test.local', 'bc',       'activ'),
  -- Deactivated, still holding the token it was issued (ADR-0003).
  (pg_temp.u(4), 'Membru dezactivat R73', 'r73.4@test.local', 'voluntar', 'inactiv'),
  -- An active Profile signed in without organization claims.
  (pg_temp.u(5), 'Membru fără claims R73', 'r73.5@test.local', 'voluntar', 'activ');

select is((select count(*) from public.release_note_reads where member_id = pg_temp.u(1)), 0::bigint,
  'a Member created after the migration has no record (the app marks it on their first sign-in)');

-- Rows the sessions below must not see: B's, and the deactivated and the
-- claimless uids' own.
insert into public.release_note_reads (member_id, seen_through) values
  (pg_temp.u(2), '2026-12-11T10:00Z'),
  (pg_temp.u(4), '2026-12-11T10:00Z'),
  (pg_temp.u(5), '2026-12-11T10:00Z');

create function pg_temp.as_member(p_n integer) returns void language sql as $$
  select pg_temp.test_login_leadership(pg_temp.u(p_n)) $$;

-- ==================== 3. The command ====================

select pg_temp.as_member(1);
select is(public.mark_release_notes_seen('2026-12-10T10:00Z'), '2026-12-10T10:00Z'::timestamptz,
  'the first mark returns the instant it stored');
select results_eq(
  $$ select member_id, seen_through from public.release_note_reads $$,
  format($$ values (%L::uuid, '2026-12-10T10:00Z'::timestamptz) $$, pg_temp.u(1)),
  'the Member reads only their own row, which the first mark created');
select is(public.mark_release_notes_seen('2026-12-08T10:00Z'), '2026-12-10T10:00Z'::timestamptz,
  'an older instant never moves the record back (an old build in a second tab)');
select is((select seen_through from public.release_note_reads), '2026-12-10T10:00Z'::timestamptz,
  'the stored instant is still the newer one');
select is(public.mark_release_notes_seen('2026-12-12T10:00Z'), '2026-12-12T10:00Z'::timestamptz,
  'a newer instant moves the record forward');
select throws_ok($$ select public.mark_release_notes_seen(null) $$,
  'PT400', 'release_note_seen_through_required', 'no instant is malformed');
select throws_ok($$ select public.mark_release_notes_seen(now() + interval '2 days') $$,
  'PT400', 'release_note_seen_in_future', 'two days ahead is release_note_seen_in_future (a bad clock)');
select is(public.mark_release_notes_seen(now() + interval '23 hours'), now() + interval '23 hours',
  'within a day ahead is accepted (a build stamped a little ahead of this clock)');
reset role;

select is(
  (select array_agg(member_id order by member_id) from public.release_note_reads
    where member_id::text like '73000000-%'),
  array[pg_temp.u(1), pg_temp.u(2), pg_temp.u(4), pg_temp.u(5)],
  'the marks wrote one row, the caller''s own, and touched no one else''s');
select is((select seen_through from public.release_note_reads where member_id = pg_temp.u(2)),
  '2026-12-11T10:00Z'::timestamptz,
  'another Member''s record is untouched');

-- ==================== 4. Who is refused ====================

select pg_temp.test_login(pg_temp.u(5), '{}'::jsonb);
select throws_ok($$ select public.mark_release_notes_seen('2026-12-10T10:00Z') $$,
  '42501', 'release_note_seen_forbidden', 'a claimless session cannot mark');
select throws_ok($$ select public.mark_release_notes_seen(null) $$,
  'PT400', 'release_note_seen_through_required',
  'a claimless null is malformed before the gate (conventions section 2, step 1)');
select throws_ok($$ select public.mark_release_notes_seen(now() + interval '2 days') $$,
  'PT400', 'release_note_seen_in_future',
  'a claimless far-future instant is malformed before the gate too');
select is((select count(*) from public.release_note_reads), 0::bigint,
  'a claimless session reads nothing, its own row included (house rule 12)');
reset role;

select pg_temp.as_member(4);
select throws_ok($$ select public.mark_release_notes_seen('2026-12-10T10:00Z') $$,
  '42501', 'release_note_seen_forbidden', 'a deactivated Member with a stale token cannot mark');
select is((select count(*) from public.release_note_reads), 0::bigint,
  'a deactivated Member whose claims still say member reads nothing, their own row included (house rule 12)');
reset role;
select is((select seen_through from public.release_note_reads where member_id = pg_temp.u(4)),
  '2026-12-11T10:00Z'::timestamptz,
  'the refused mark left the deactivated Member''s record where it was');

select pg_temp.test_clear_jwt();
set local role anon;
select throws_ok($$ select public.mark_release_notes_seen('2026-12-10T10:00Z') $$,
  '42501', null, 'anon cannot even execute the command');
reset role;

select pg_temp.as_member(1);
select throws_ok(
  format($$ insert into public.release_note_reads (member_id, seen_through) values (%L, now()) $$, pg_temp.u(1)),
  '42501', null, 'a Member cannot write their row directly: the command is the only write path');
reset role;

-- ==================== 5. Who reads (decision 11) ====================

select pg_temp.as_member(2);
select results_eq($$ select member_id from public.release_note_reads $$,
  format($$ values (%L::uuid) $$, pg_temp.u(2)),
  'Member B reads their own row and nobody else''s');
reset role;

select pg_temp.as_member(3);
select is((select count(*) from public.release_note_reads), 0::bigint,
  'BC reads no other Member''s row (and has none of their own yet)');
select is(public.mark_release_notes_seen('2026-12-10T10:00Z'), '2026-12-10T10:00Z'::timestamptz,
  'BC marks their own record like any Member');
select results_eq($$ select member_id from public.release_note_reads $$,
  format($$ values (%L::uuid) $$, pg_temp.u(3)),
  'BC then reads exactly their own row');
reset role;

-- ==================== 6. Member Deletion (R59) ====================

select is(private.member_deletion_goes(pg_temp.u(1)) ? 'release_note_reads', false,
  'the deletion preview does not count the record: nobody reads it, BC included (decision 11)');
select is(private.member_deletion_holds(pg_temp.u(1)) ? 'release_note_reads.member_id', false,
  'a record does not hold the account');
select is(private.member_deletion_holds(pg_temp.u(1)), '{}'::jsonb,
  'nothing else holds Member A''s account, so the deletion below is not refused');

select pg_temp.as_member(3);
select is(public.delete_member(pg_temp.u(1)), jsonb_build_object('member_id', pg_temp.u(1)),
  'BC deletes Member A');
reset role;
select is((select count(*) from public.release_note_reads where member_id = pg_temp.u(1)), 0::bigint,
  'the deletion took the record with the account');

select * from finish();
rollback;
