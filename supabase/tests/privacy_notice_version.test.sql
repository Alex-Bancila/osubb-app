-- privacy_notice_version.test.sql -- #860, R58, #1183, R66, R67, R69, R70,
-- R72: a Privacy Notice bump by migration, here the 1.9 bump.
--
-- 20261215115449_privacy_notice_1_9.sql (the 1.9 notice, #1287) moves
-- org_settings privacy_notice_version from 1.8 to 1.9, as
-- 20261214090935_privacy_notice_1_8.sql (R70, #1280) moved it from 1.7 to 1.8,
-- 20261212213000_privacy_notice_1_7.sql (R69, #1271) from 1.6 to 1.7,
-- 20261203074757_privacy_notice_1_6.sql (R67, #1236) from 1.5 to 1.6,
-- 20261112064417_privacy_notice_1_5.sql (R66, #1220) from 1.4 to 1.5,
-- 20261110221753_privacy_notice_1_4.sql (#1183) from 1.3 to 1.4,
-- 20261018180000_privacy_notice_1_3.sql (R58 part 3) from 1.2 to 1.3,
-- 20261018140000_privacy_notice_1_2.sql (R58 part 1) from 1.1 to 1.2 and
-- 20260929090000_privacy_notice_1_1.sql (#860) from #771's 1.0 to 1.1, in the
-- pull request that ships the text. A Member who acknowledged 1.8 is asked
-- again: their 1.8 row no longer answers the gate's read, acknowledging 1.8 is
-- stale, acknowledging 1.9 is recorded beside the 1.8 row, and BC's status
-- read moves from 1.8 to 1.9 for them -- and once 1.9 is recorded, the gate
-- lets them in and is not asked again. A Member who has not signed in for
-- several versions still holds only 1.3, and is asked once, for 1.9, unable
-- to record 1.8 (section 3).
--
-- Mutation guard: drop the 1.9 migration (or its update) -> "the current
-- Privacy Notice version is 1.9" reads 1.8, "acknowledging 1.8 is now stale"
-- answers privacy_notice_already_acknowledged instead, and "the Member
-- acknowledges 1.9" throws privacy_notice_version_stale.
--
-- #771's own rules (the command, the policies, the status read) stay in
-- privacy_notice_acknowledgements.test.sql.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(12);

-- ==================== Fixtures ====================

insert into auth.users (id, email) values
  ('86000000-0000-0000-0000-000000000001', 'bc860@test.local'),
  ('86000000-0000-0000-0000-000000000002', 'vol860@test.local'),
  ('86000000-0000-0000-0000-000000000003', 'vol861@test.local');

insert into profiles (id, full_name, email, role, status) values
  ('86000000-0000-0000-0000-000000000001', 'BC 860',       'bc860@test.local',  'bc',       'activ'),
  ('86000000-0000-0000-0000-000000000002', 'Voluntar 860', 'vol860@test.local', 'voluntar', 'activ'),
  ('86000000-0000-0000-0000-000000000003', 'Voluntar 861', 'vol861@test.local', 'voluntar', 'activ');

-- The Voluntar acknowledged 1.8, the version before the bump.
insert into privacy_notice_acknowledgements (member_id, notice_version, acknowledged_at)
  values ('86000000-0000-0000-0000-000000000002', '1.8', now() - interval '2 days');
-- The second Voluntar acknowledged only 1.3: they have not signed in for
-- several versions.
insert into privacy_notice_acknowledgements (member_id, notice_version, acknowledged_at)
  values ('86000000-0000-0000-0000-000000000003', '1.3', now() - interval '40 days');

create function pg_temp.login(p_n integer) returns void language sql as $$
  select pg_temp.test_login_leadership(('86000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid);
$$;

-- ==================== 1. The version ====================

select results_eq(
  $$ select value, updated_by from org_settings where key = 'privacy_notice_version' $$,
  $$ values ('1.9'::text, null::uuid) $$,
  'the current Privacy Notice version is 1.9, moved by migration (updated_by null), matching the document''s "Versiunea 1.9"');

-- ==================== 2. A Member who acknowledged 1.8 is asked again ====================

select pg_temp.login(2);
-- The gate's read (app/src/queries/privacy.ts, fetchPrivacyGate): an
-- acknowledgement of the current version, or none.
select is(
  (select count(*) from privacy_notice_acknowledgements
    where member_id = '86000000-0000-0000-0000-000000000002'
      and notice_version = (select value from org_settings where key = 'privacy_notice_version')),
  0::bigint,
  'the gate finds no 1.9 acknowledgement for a Member who acknowledged only 1.8, so the Notice is shown again');
select throws_ok($$ select public.acknowledge_privacy_notice('1.8') $$,
  'PT409', 'privacy_notice_version_stale',
  'acknowledging 1.8 is now stale: an app still showing 1.8 cannot record it');
reset role;

select pg_temp.login(1);
create temp table status_before as select * from public.privacy_acknowledgement_status();
reset role;
select is(
  (select notice_version from status_before where member_id = '86000000-0000-0000-0000-000000000002'),
  '1.8',
  'before acknowledging 1.9, BC''s status read shows the Member''s 1.8 -- not the current version');

select pg_temp.login(2);
select is((select notice_version from public.acknowledge_privacy_notice('1.9')), '1.9',
  'the Member acknowledges 1.9');
select is(
  (select count(*) from privacy_notice_acknowledgements
    where member_id = '86000000-0000-0000-0000-000000000002'
      and notice_version = (select value from org_settings where key = 'privacy_notice_version')),
  1::bigint,
  'the gate now finds the 1.9 acknowledgement and lets the Member in -- at the next sign-in it is not shown again');
select throws_ok($$ select public.acknowledge_privacy_notice('1.9') $$,
  'PT409', 'privacy_notice_already_acknowledged',
  'a second tap on 1.9 is privacy_notice_already_acknowledged');
reset role;

select results_eq(
  $$ select notice_version from privacy_notice_acknowledgements
      where member_id = '86000000-0000-0000-0000-000000000002' order by notice_version $$,
  $$ values ('1.8'::text), ('1.9'::text) $$,
  'the 1.8 acknowledgement stays beside the 1.9 one, as the record of what was shown');

select pg_temp.login(1);
create temp table status_after as select * from public.privacy_acknowledgement_status();
reset role;
select is(
  (select notice_version from status_after where member_id = '86000000-0000-0000-0000-000000000002'),
  '1.9',
  'after acknowledging, BC''s status read shows 1.9 for the Member');

-- ==================== 3. A Member who acknowledged only 1.3 is asked once ====================

select pg_temp.login(3);
select throws_ok($$ select public.acknowledge_privacy_notice('1.8') $$,
  'PT409', 'privacy_notice_version_stale',
  'a Member who last acknowledged 1.3 cannot record 1.8: the server no longer asks for it');
select is((select notice_version from public.acknowledge_privacy_notice('1.9')), '1.9',
  'the Member who last acknowledged 1.3 acknowledges 1.9 directly');
reset role;
select results_eq(
  $$ select notice_version from privacy_notice_acknowledgements
      where member_id = '86000000-0000-0000-0000-000000000003' order by notice_version $$,
  $$ values ('1.3'::text), ('1.9'::text) $$,
  'one new acknowledgement, 1.9, beside the 1.3 one: the jump asks once');

select * from finish();
rollback;
