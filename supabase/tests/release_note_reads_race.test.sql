-- release_note_reads_race.test.sql -- R73 (#1295): two marks of the same
-- Member's Release Note record at once, an old build in one tab and a new
-- build in another, never move the record back.
--
-- public.mark_release_notes_seen upserts with greatest(stored, given). The
-- sequential cases in release_note_reads.test.sql cannot tell that apart from
-- a read-then-write body that a concurrent stale read would overwrite, so
-- these races hold the newer mark uncommitted in session A and send the
-- older one from session B (pg_temp.test_race, conventions: "anything that
-- serializes concurrent writers"). B must wait for A and then answer A's
-- newer instant, once for the first mark (no row yet: B waits on A's
-- uncommitted insert) and once for a row that exists (B waits on its lock).
--
-- Mutation guard: set seen_through = excluded.seen_through in the upsert ->
-- both "B answers A's newer instant" assertions return the older one.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(6);

-- ==================== Committed fixtures ====================
-- test_race's sessions cannot see this transaction's rows, so the Member is
-- committed through a setup connection and removed the same way; both steps
-- are idempotent so an interrupted run can be retried.
select extensions.dblink_connect('setup_1295', format(
  'host=db.supabase.internal port=5432 dbname=%L user=postgres password=postgres', current_database()));
select extensions.dblink_exec('setup_1295', 'set lock_timeout = ''2s''');
select extensions.dblink_exec('setup_1295', $setup$
  delete from auth.users where id = '12950000-0000-0000-0000-000000000001';
  insert into auth.users (id, email) values
    ('12950000-0000-0000-0000-000000000001', 'voluntar.race.1295@test.local');
  insert into public.profiles (id, full_name, email, role, status) values
    ('12950000-0000-0000-0000-000000000001', 'Race Voluntar 1295', 'voluntar.race.1295@test.local', 'voluntar', 'activ');
$setup$);

select pg_temp.test_login_leadership('12950000-0000-0000-0000-000000000001');

-- ==================== 1. The first mark: no row yet ====================
create temporary table race_first on commit drop as
select * from pg_temp.test_race(
  $$ select public.mark_release_notes_seen('2026-12-12T10:00Z')::text $$,
  $$ select public.mark_release_notes_seen('2026-12-08T10:00Z')::text $$);
select is((select b_waited from race_first), true,
  'the older first mark waits for the newer one''s uncommitted insert');
select is((select result_b::timestamptz from race_first), '2026-12-12T10:00Z'::timestamptz,
  'and then B answers A''s newer instant: the record is not moved back');

-- ==================== 2. A row that exists ====================
create temporary table race_again on commit drop as
select * from pg_temp.test_race(
  $$ select public.mark_release_notes_seen('2026-12-16T10:00Z')::text $$,
  $$ select public.mark_release_notes_seen('2026-12-14T10:00Z')::text $$);
select is((select b_waited from race_again), true,
  'an older mark of an existing record waits for the newer one''s row lock');
select is((select result_b::timestamptz from race_again), '2026-12-16T10:00Z'::timestamptz,
  'and then B answers A''s newer instant again');

select pg_temp.test_clear_jwt();
select is((select seen_through from extensions.dblink('setup_1295', $q$
    select seen_through from public.release_note_reads
     where member_id = '12950000-0000-0000-0000-000000000001' $q$) as remote(seen_through timestamptz)),
  '2026-12-16T10:00Z'::timestamptz,
  'the committed record holds the newest instant either session sent');
select is((select n from extensions.dblink('setup_1295', $q$
    select count(*) from public.release_note_reads
     where member_id = '12950000-0000-0000-0000-000000000001' $q$) as remote(n bigint)),
  1::bigint,
  'and the Member still has one row');

-- ==================== Cleanup ====================
select extensions.dblink_exec('setup_1295', $cleanup$
  delete from auth.users where id = '12950000-0000-0000-0000-000000000001';
$cleanup$);
select extensions.dblink_disconnect('setup_1295');

select * from finish();
rollback;
