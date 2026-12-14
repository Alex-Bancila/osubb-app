-- R71 (2026-12-14): every Announcement and Deal has a Termen. A write that
-- sends none, or an edit that clears it, is refused by name; a write that
-- leaves the column out takes a week. The backfill of the rows that had none
-- is replayed by required_announcement_termen_upgrade.test.sh.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Personas (prefix 7070): 1 Responsible of Root R71 (Voluntar), 2 BC.
create function pg_temp.u70(n integer) returns uuid language sql immutable as $$
  select ('70700000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
insert into auth.users(id,email)
select pg_temp.u70(n),'termen.'||n||'.r70@test.local' from generate_series(1,2) n;
insert into profiles(id,full_name,email,role,status)
select pg_temp.u70(n),'Termen R71 '||n,'termen.'||n||'.r70@test.local',
  (case when n=2 then 'bc' else 'voluntar' end)::member_role,'activ'
from generate_series(1,2) n;
insert into groups(name,category,min_level) values ('Root R71','team',0);
insert into group_members(group_id,member_id,group_role)
select grp.id,pg_temp.u70(1),'responsible' from groups as grp where grp.name='Root R71';
create temp table fx as
select (select id from groups where name='Root R71') as root,
       (select id from groups where is_organization) as org;
grant select on fx to authenticated;

-- ==================== 1. the column ====================
select col_not_null('public','announcements','deadline','every Announcement and Deal has a Termen');
select col_default_is('public','announcements','deadline','(now() + ''7 days''::interval)',
  'a write that leaves the Termen out takes a week');

-- ==================== 2. an Announcement ====================
select pg_temp.test_login_leadership(pg_temp.u70(1));
select throws_ok($$insert into announcements(title,body,group_id,audience,deadline)
  select 'Fără termen R71','Corp.',root,'local',null from fx$$,
  '23514','announcement_deadline_required',
  'a signed-in author cannot publish without a Termen');
select lives_ok($$insert into announcements(title,body,group_id,audience,deadline)
  select 'Cu termen R71','Corp.',root,'local',now() + interval '2 days' from fx$$,
  'with a Termen it is published');
select throws_ok($$update announcements set deadline = null where title='Cu termen R71'$$,
  '23514','announcement_deadline_required',
  'its author cannot clear the Termen');
reset role;
select is((select deadline from announcements where title='Cu termen R71'), now() + interval '2 days',
  'the refused edit kept the Termen');

-- A write with nobody signed in (seed, migrations, jobs) is held to it too.
select pg_temp.test_clear_jwt();
select throws_ok($$insert into announcements(title,body,group_id,audience,deadline)
  select 'Server fără termen R71','Corp.',root,'local',null from fx$$,
  '23514','announcement_deadline_required',
  'a server-side insert cannot send no Termen');
select throws_ok($$update announcements set deadline = null where title='Cu termen R71'$$,
  '23514','announcement_deadline_required',
  'nor can a server-side edit clear one');
select lives_ok($$insert into announcements(title,body,group_id,audience)
  select 'Implicit R71','Corp.',root,'local' from fx$$,
  'a server-side insert that leaves the Termen out is written');
select is((select deadline from announcements where title='Implicit R71'), now() + interval '7 days',
  'with a Termen a week from the write');

-- ==================== 3. a Deal ====================
select throws_ok($$insert into announcements(kind,title,body,group_id,audience,deadline)
  select 'deal','Deal fără termen R71','Corp.',org,'org',null from fx$$,
  '23514','announcement_deadline_required',
  'a Deal cannot be published without a Termen');
select lives_ok($$insert into announcements(kind,title,body,group_id,audience,deadline)
  select 'deal','Deal R71','Corp.',org,'org',now() + interval '30 days' from fx$$,
  'a Deal with a Termen is published');

select * from finish();
rollback;
