-- #1267 (ruling R68 part 1): a BCE leader runs the Groups below their Home Group.
--
-- Spec: docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md,
-- points 1-9. One Department ("Departament #1267") is run by a BC
-- Vicepreședinte (Group Manager) with three Group Responsibles: two BCE
-- Coordonatori and a Voluntar. Below it sit a Project with its own Manager and
-- Responsibles, an empty Child Group, a Child Group a second BCE member holds a
-- position in, and a private Child Group with a Child of its own. An unrelated
-- Department is outside everyone's Reach.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(49);

-- ==================== Fixtures ====================

create function pg_temp.g1267_uid(n integer) returns uuid language sql immutable as $$
  select ('12670000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

insert into auth.users (id, email)
select pg_temp.g1267_uid(n), 'member.' || n || '.1267@test.local' from generate_series(1, 11) n;

-- 1 BC, Manager of D            2 BCE A, Responsible of D (the actor)
-- 3 BCE B, Responsible of D     4 Voluntar, Responsible of D
-- 5 Voluntar, no position       6 Voluntar, Responsible of the Project
-- 7 BC, Responsible of the Project
-- 8 Voluntar, Manager of the Project
-- 9 BCE C, Responsible of "Ocupat"
-- 10 demoted to Voluntar, still Responsible of D (stale BCE token)
-- 11 Voluntar, member of the Project (appointed below)
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.g1267_uid(n), 'Member #1267 ' || n, 'member.' || n || '.1267@test.local',
  (case when n in (1, 7) then 'bc' when n in (2, 3, 9) then 'bce'
        else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
from generate_series(1, 11) n;

insert into public.groups (name, category, min_level, created_by)
values ('Departament #1267', 'department', 0, pg_temp.g1267_uid(1)),
       ('Alt departament #1267', 'department', 0, pg_temp.g1267_uid(1));

create function pg_temp.g1267_group(p_name text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;

insert into public.groups (name, category, parent_id, min_level, created_by, is_private)
values ('Proiect #1267', 'project', pg_temp.g1267_group('Departament #1267'), 0, pg_temp.g1267_uid(1), false),
       ('Gol #1267',     'team',    pg_temp.g1267_group('Departament #1267'), 0, pg_temp.g1267_uid(1), false),
       ('Ocupat #1267',  'team',    pg_temp.g1267_group('Departament #1267'), 0, pg_temp.g1267_uid(1), false),
       ('Privat #1267',  'team',    pg_temp.g1267_group('Departament #1267'), 0, pg_temp.g1267_uid(1), true);
insert into public.groups (name, category, parent_id, min_level, created_by, is_private)
values ('Echipă #1267',       'team', pg_temp.g1267_group('Proiect #1267'), 0, pg_temp.g1267_uid(1), false),
       ('Privat copil #1267', 'team', pg_temp.g1267_group('Privat #1267'),  0, pg_temp.g1267_uid(1), true);

insert into public.group_members (group_id, member_id, group_role, position_title)
values (pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(1),  'manager',     null),
       (pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(2),  'responsible', 'Coordonator A'),
       (pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(3),  'responsible', 'Coordonator B'),
       (pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(4),  'responsible', 'Coordonator V'),
       (pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(10), 'responsible', 'Coordonator fost'),
       (pg_temp.g1267_group('Proiect #1267'),     pg_temp.g1267_uid(8),  'manager',     null),
       (pg_temp.g1267_group('Proiect #1267'),     pg_temp.g1267_uid(6),  'responsible', 'Responsabil P'),
       (pg_temp.g1267_group('Proiect #1267'),     pg_temp.g1267_uid(7),  'responsible', 'Responsabil BC'),
       (pg_temp.g1267_group('Proiect #1267'),     pg_temp.g1267_uid(11), 'member',      null),
       (pg_temp.g1267_group('Ocupat #1267'),      pg_temp.g1267_uid(9),  'responsible', 'Responsabil BCE');

create function pg_temp.g1267_as(n integer) returns void language sql as $$
  select pg_temp.test_login_leadership(pg_temp.g1267_uid(n)) $$;
-- The demoted Member still carries a BCE token.
create function pg_temp.g1267_stale() returns void language sql as $$
  select pg_temp.test_login(pg_temp.g1267_uid(10),
    jsonb_build_object('member_role', 'bce', 'member_level', 5,
                       'group_ids', jsonb_build_array(pg_temp.g1267_group('Departament #1267')))) $$;

create function pg_temp.g1267_role(p_group text, n integer) returns text
language sql stable security definer set search_path = '' as $$
  select gm.group_role from public.group_members as gm
   where gm.group_id = (select id from public.groups where name = p_group)
     and gm.member_id = ('12670000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.g1267_private(p_group text) returns boolean
language sql stable security definer set search_path = '' as $$
  select is_private from public.groups where name = p_group
$$;
create function pg_temp.g1267_status(p_group text) returns text
language sql stable security definer set search_path = '' as $$
  select status from public.groups where name = p_group
$$;

-- ==================== 1 · grants ====================

select ok(has_function_privilege('authenticated', 'public.set_group_private(bigint, boolean)', 'execute')
          and not has_function_privilege('anon', 'public.set_group_private(bigint, boolean)', 'execute')
          and not has_function_privilege('service_role', 'public.set_group_private(bigint, boolean)', 'execute'),
  'set_group_private: the wrapper is executable by authenticated only');
select ok((select prosecdef and proconfig @> array['search_path=""']
             from pg_proc where oid = 'private.set_group_private_impl(bigint, boolean)'::regprocedure)
          and has_function_privilege('authenticated', 'private.set_group_private_impl(bigint, boolean)', 'execute'),
  'set_group_private_impl: security definer, empty search_path, authenticated may call it');
select ok(not has_function_privilege('authenticated', 'private.require_bce_reach(bigint, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'private.require_no_senior_leaders(bigint, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.in_bce_reach(bigint, uuid, boolean)', 'execute'),
  'the Reach helpers are callable by no client role');

-- ==================== 2 · the Home Group stays with its Managers (point 2) ====================

select pg_temp.g1267_as(2);
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'responsible', 'Nou')$$,
         pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(5)),
  '42501', 'group_manage_forbidden',
  'a BCE Coordonator appoints no Responsible in the Department they are Responsible of');
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'member')$$,
         pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(3)),
  '42501', 'group_manage_forbidden',
  'a BCE Coordonator never removes a fellow Coordonator of their Department');
select throws_ok(
  format($$select public.update_group(%s, 'Redenumit #1267', null, null, false, 1, false, 0, null, null)$$,
         pg_temp.g1267_group('Departament #1267')),
  '42501', 'group_manage_forbidden',
  'a BCE Coordonator does not edit their Department''s settings');
select throws_ok(
  format($$select public.set_group_private(%s, true)$$, pg_temp.g1267_group('Departament #1267')),
  '42501', 'group_manage_forbidden',
  'a BCE Coordonator does not switch their Department''s privacy');
select throws_ok(
  format($$select public.create_group('Afară #1267', 'team', %s)$$,
         pg_temp.g1267_group('Alt departament #1267')),
  '42501', 'group_manage_forbidden',
  'a Department where the BCE member holds no position is outside their Reach');

-- ==================== 3 · positions in the Reach (points 3-4) ====================

select lives_ok(
  format($$select public.set_group_role(%s, %L, 'responsible', 'Responsabil logistică')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(11)),
  'a BCE Coordonator appoints a Responsible in a Child Group of their Department');
select lives_ok(
  format($$select public.set_group_role(%s, %L, 'member')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(6)),
  'a BCE Coordonator demotes a Responsible below BCE rank in a Child Group');
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'member')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(7)),
  '42501', 'group_leader_protected',
  'a BCE Coordonator never demotes a BC member who is Responsible in a Child Group');
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'responsible', 'Alt titlu')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(7)),
  '42501', 'group_leader_protected',
  'a BCE Coordonator never retitles a BC member''s position in a Child Group');
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'manager')$$,
         pg_temp.g1267_group('Ocupat #1267'), pg_temp.g1267_uid(9)),
  '42501', 'group_leader_protected',
  'a BCE Coordonator never moves another BCE member''s position, upward included');
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'member')$$,
         pg_temp.g1267_group('Ocupat #1267'), pg_temp.g1267_uid(9)),
  '42501', 'group_leader_protected',
  'a BCE Coordonator never demotes another BCE member in a Child Group');
select lives_ok(
  format($$select public.set_group_role(%s, %L, 'member')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(8)),
  'a BCE Coordonator demotes a Child Group''s Manager below BCE rank');
select lives_ok(
  format($$select public.set_group_role(%s, %L, 'manager')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(6)),
  'a BCE Coordonator appoints a Child Group''s Manager');
select lives_ok(
  format($$select public.set_group_role(%s, %L, 'responsible', 'Responsabil echipă')$$,
         pg_temp.g1267_group('Echipă #1267'), pg_temp.g1267_uid(5)),
  'the Reach carries down: a BCE Coordonator appoints in a grandchild Group');
-- Security review of #1267: a position a BCE leader gave themselves would be
-- a real one, past both protections, so the Reach never appoints its caller.
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'manager')$$,
         pg_temp.g1267_group('Gol #1267'), pg_temp.g1267_uid(2)),
  '42501', 'group_manage_forbidden',
  'through the Reach a BCE Coordonator never appoints themselves a Child Group''s Manager');
select throws_ok(
  format($$select public.create_group('Al meu #1267', 'project', %s, null, %L)$$,
         pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(2)),
  '42501', 'group_manage_forbidden',
  'through the Reach a BCE Coordonator never names themselves a new Group''s Manager');
reset role;
select is(
  array[pg_temp.g1267_role('Proiect #1267', 11), pg_temp.g1267_role('Proiect #1267', 6),
        pg_temp.g1267_role('Proiect #1267', 7),  pg_temp.g1267_role('Proiect #1267', 8),
        pg_temp.g1267_role('Echipă #1267', 5)],
  array['responsible', 'manager', 'responsible', 'member', 'responsible'],
  'the roster holds exactly the changes the BCE Coordonator was allowed');

select pg_temp.g1267_as(4);
select throws_ok(
  format($$select public.set_group_role(%s, %L, 'responsible', 'Nu')$$,
         pg_temp.g1267_group('Gol #1267'), pg_temp.g1267_uid(5)),
  '42501', 'group_manage_forbidden',
  'a Responsible below BCE rank gains nothing: no appointment in a Child Group');
reset role;
select pg_temp.g1267_as(1);
select lives_ok(
  format($$select public.set_group_role(%s, %L, 'member')$$,
         pg_temp.g1267_group('Proiect #1267'), pg_temp.g1267_uid(7)),
  'the protection binds only the Reach: the BC Vicepreședinte demotes a BC Responsible below');
reset role;

-- ==================== 4 · creating Child Groups (points 5, 8) ====================

select pg_temp.g1267_as(2);
select lives_ok(
  format($$select public.create_group('Nou public #1267', 'project', %s)$$,
         pg_temp.g1267_group('Departament #1267')),
  'a BCE Coordonator creates a Child Group under their Department');
select lives_ok(
  format($$select public.create_group('Nou privat #1267', 'project', %s, null, %L, null, null, true)$$,
         pg_temp.g1267_group('Departament #1267'), pg_temp.g1267_uid(5)),
  'a BCE Coordonator creates a private Child Group under a public parent, naming its Manager');
reset role;
select is(
  array[pg_temp.g1267_private('Nou privat #1267')::text, pg_temp.g1267_role('Nou privat #1267', 5)],
  array['true', 'manager'],
  'the new Group is private and its Manager is appointed');

select pg_temp.g1267_as(4);
select throws_ok(
  format($$select public.create_group('Voluntar #1267', 'team', %s)$$,
         pg_temp.g1267_group('Departament #1267')),
  '42501', 'group_manage_forbidden',
  'a Responsible below BCE rank creates no Child Group');
reset role;
select pg_temp.g1267_stale();
select throws_ok(
  format($$select public.create_group('Fost #1267', 'team', %s)$$,
         pg_temp.g1267_group('Departament #1267')),
  '42501', 'group_manage_forbidden',
  'a Member demoted below BCE is refused although their token still says BCE');
reset role;

-- ==================== 5 · settings (point 6) ====================

select pg_temp.g1267_as(2);
select lives_ok(
  format($$select public.update_group(%s, 'Proiect redenumit #1267', null, 'Responsabil', true, 1, true, 0, null, null)$$,
         pg_temp.g1267_group('Proiect #1267')),
  'a BCE Coordonator edits a Child Group''s settings');
select throws_ok(
  format($$select public.update_group_structure(%s, 'team', false, true, false, 0, null, null, false, false)$$,
         pg_temp.g1267_group('Proiect redenumit #1267')),
  '42501', 'group_manage_forbidden',
  'structure stays BC''s: a BCE Coordonator does not change a Child Group''s category');
reset role;
select pg_temp.g1267_as(4);
select throws_ok(
  format($$select public.update_group(%s, 'Nu #1267', null, null, false, 1, false, 0, null, null)$$,
         pg_temp.g1267_group('Gol #1267')),
  '42501', 'group_manage_forbidden',
  'a Responsible below BCE rank edits no Child Group');
reset role;

-- ==================== 6 · privacy, both ways (point 8) ====================

select pg_temp.g1267_as(2);
select lives_ok(
  format($$select public.set_group_private(%s, true)$$, pg_temp.g1267_group('Proiect redenumit #1267')),
  'a BCE Coordonator makes a Child Group private');
reset role;
select is(
  array[pg_temp.g1267_private('Proiect redenumit #1267'), pg_temp.g1267_private('Echipă #1267')],
  array[true, true],
  'turning private cascades down the subtree');
select is(
  (select accepts_applications from public.groups where name = 'Proiect redenumit #1267'),
  false,
  'a Group turned private accepts no Applications');
select pg_temp.g1267_as(2);
select lives_ok(
  format($$select public.set_group_private(%s, false)$$, pg_temp.g1267_group('Proiect redenumit #1267')),
  'a BCE Coordonator makes it public again');
select throws_ok(
  format($$select public.set_group_private(%s, false)$$, pg_temp.g1267_group('Privat copil #1267')),
  'PT400', 'private_parent',
  'a Group under a private parent stays private');
select throws_ok(
  format($$select public.set_group_private(%s, false)$$, pg_temp.g1267_group('Proiect redenumit #1267')),
  'PT409', 'nothing_to_update',
  'switching to the state it is in changes nothing');
select throws_ok(
  format($$select public.set_group_private(%s, null)$$, pg_temp.g1267_group('Gol #1267')),
  'PT400', 'invalid_group_privacy',
  'a null is never read as public');
reset role;
select is(pg_temp.g1267_private('Echipă #1267'), true,
  'turning a Group public leaves its Child Groups as they are');
select pg_temp.g1267_as(4);
select throws_ok(
  format($$select public.set_group_private(%s, true)$$, pg_temp.g1267_group('Gol #1267')),
  '42501', 'group_manage_forbidden',
  'a Responsible below BCE rank does not switch privacy');
reset role;
select pg_temp.test_login(pg_temp.g1267_uid(2), '{"provider":"email"}'::jsonb);
select throws_ok(
  format($$select public.set_group_private(%s, true)$$, pg_temp.g1267_group('Gol #1267')),
  '42501', 'group_manage_forbidden',
  'a caller without organization claims is refused');
reset role;
select pg_temp.g1267_as(1);
select lives_ok(
  format($$select public.set_group_private(%s, true)$$, pg_temp.g1267_group('Alt departament #1267')),
  'BC switches the privacy of any Group, a top-level one included');
reset role;

-- ==================== 7 · archive, unarchive, delete (point 7) ====================

select pg_temp.g1267_as(4);
select throws_ok(
  format($$select public.archive_group(%s)$$, pg_temp.g1267_group('Gol #1267')),
  '42501', 'group_manage_forbidden',
  'a Responsible below BCE rank archives no Child Group');
reset role;
select pg_temp.g1267_as(2);
select throws_ok(
  format($$select public.archive_group(%s)$$, pg_temp.g1267_group('Ocupat #1267')),
  'PT409', 'group_has_senior_leaders',
  'a BCE Coordonator never archives a Child Group where another BCE member holds a position');
select throws_ok(
  format($$select public.group_archive_preview(%s)$$, pg_temp.g1267_group('Ocupat #1267')),
  'PT409', 'group_has_senior_leaders',
  'the archive preview answers the same refusal');
select throws_ok(
  format($$select public.delete_group(%s, 'empty')$$, pg_temp.g1267_group('Ocupat #1267')),
  'PT409', 'group_has_senior_leaders',
  'nor deletes it');
select lives_ok(
  format($$select public.archive_group(%s)$$, pg_temp.g1267_group('Gol #1267')),
  'a BCE Coordonator archives a Child Group of their Department');
select lives_ok(
  format($$select public.unarchive_group(%s)$$, pg_temp.g1267_group('Gol #1267')),
  'and unarchives it');
select lives_ok(
  format($$select public.delete_group(%s, 'empty')$$, pg_temp.g1267_group('Gol #1267')),
  'and deletes it for good');
reset role;
select is(pg_temp.g1267_status('Gol #1267'), null,
  'the deleted Group is gone');

select * from finish();
rollback;
