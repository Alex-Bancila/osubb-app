-- #1237 (ruling R67, spec 2026-11-16 section B, decisions 12, 13, 14):
-- a Group's Resources, who writes and reads them, and a Form on a Resource.
--
-- Sections:
--   1. the write rule per Group Role, and for the Organization Group;
--   2. what is malformed for every caller, and the Minimum Level rules;
--   3. no Notification;
--   4. the read rule for each reader and each Minimum Level, through the
--      policy and through resource_list, which decides per Group;
--   5. Grupuri preferate;
--   6. editing and deleting;
--   7. a Form on a Resource: placing, answering, stopping, who reads the
--      Responses, swapping it for an address and deleting the Resource;
--   8. a single Form on a Resource and on an Announcement: one set of
--      answers, each naming its item;
--   9. the Responses' reader set equals the manage rule for every caller;
--  10. delete_group and a Group's Resources.
--
-- Fixture prefix 12370000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(151);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12370000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 a BCE with no position, 4 the Responsible of Echipa,
-- 5 a member of Echipa, 6 a member of Sub (below Echipa), 7 a member of Soră
-- (Echipa's sibling), 8 a member of Dep (above Echipa), 9 claimless, 10 an
-- inactive member of Echipa, 11 the Manager of Dep (a Voluntar Activ),
-- 12 a member of the Private Group, 13 a Recrut member of Echipa.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1237@test.local' from generate_series(1, 13) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1237 ' || n, 'member.' || n || '.1237@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 3 then 'bce' when 11 then 'activ'
          when 13 then 'recrut' else 'voluntar' end)::public.member_role,
  (case n when 10 then 'inactiv' else 'activ' end)::public.member_status
from generate_series(1, 13) n;

insert into public.groups (name, category, min_level) values
  ('Dep #1237', 'department', 0),
  ('Înalt #1237', 'department', 3),
  ('Gol #1237', 'department', 0);
insert into public.groups (name, category, is_private) values ('Privat #1237', 'department', true);
insert into public.groups (name, category, min_level, status) values ('Arhivat #1237', 'department', 0, 'archived');
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.groups (name, category, min_level, parent_id) values
  ('Echipa #1237', 'team', 0, pg_temp.g('Dep #1237')),
  ('Soră #1237',   'team', 0, pg_temp.g('Dep #1237'));
insert into public.groups (name, category, min_level, parent_id) values
  ('Sub #1237', 'project', 0, pg_temp.g('Echipa #1237'));
insert into public.group_members (group_id, member_id, group_role, position_title) values
  (pg_temp.g('Echipa #1237'), pg_temp.u(4),  'responsible', 'Coordonator'),
  (pg_temp.g('Echipa #1237'), pg_temp.u(5),  'member', null),
  (pg_temp.g('Echipa #1237'), pg_temp.u(10), 'member', null),
  (pg_temp.g('Echipa #1237'), pg_temp.u(13), 'member', null),
  (pg_temp.g('Sub #1237'),    pg_temp.u(6),  'member', null),
  (pg_temp.g('Soră #1237'),   pg_temp.u(7),  'member', null),
  (pg_temp.g('Dep #1237'),    pg_temp.u(8),  'member', null),
  (pg_temp.g('Dep #1237'),    pg_temp.u(11), 'manager', null),
  (pg_temp.g('Privat #1237'), pg_temp.u(12), 'member', null);

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 3 then '{"member_role":"bce","member_level":5}'
    when 9 then '{}'
    when 11 then '{"member_role":"activ","member_level":2}'
    when 13 then '{"member_role":"recrut","member_level":0}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.r(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.resources where title = p_title
$$;
create function pg_temp.res(p_title text) returns public.resources
language sql stable security definer set search_path = '' as $$
  select * from public.resources where title = p_title
$$;
create function pg_temp.instance(p_id bigint) returns public.form_instances
language sql stable security definer set search_path = '' as $$
  select * from public.form_instances where id = p_id
$$;
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
create function pg_temp.single(p_form text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.form_instances where form_id = pg_temp.f(p_form) and group_id is null
$$;
create function pg_temp.ann(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.announcements where title = p_title
$$;
create function pg_temp.notification_count() returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.notifications
$$;
-- Instance ids kept by name, for after their Resource is gone.
create temp table kept (name text primary key, id bigint);
grant select, insert on kept to authenticated;
create function pg_temp.keep(p_name text, p_id bigint) returns void language sql security definer set search_path = '' as $$
  insert into pg_temp.kept values (p_name, p_id)
$$;
create function pg_temp.k(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from pg_temp.kept where name = p_name
$$;
-- The matrix Resources are titled 'R<letter> ...': the letters the caller
-- reads, through resources_read and through resource_list.
create function pg_temp.visible() returns text language sql stable as $$
  select coalesce(string_agg(substr(title, 2, 1), '' order by title), '')
    from public.resources where title ~ '^R[A-I] '
$$;
create function pg_temp.listed(p_preferred boolean default false) returns text language sql stable as $$
  select coalesce(string_agg(substr(title, 2, 1), '' order by title), '')
    from public.resource_list(null, p_preferred) where title ~ '^R[A-I] '
$$;
-- A Response's answers for every Form of this suite: its one required question.
create function pg_temp.answers(p_form text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('question_id', question.id, 'option_ids', jsonb_build_array(option.id)))
    from public.form_questions as question
    join public.form_question_options as option on option.question_id = question.id and option.position = 1
   where question.form_id = pg_temp.f(p_form)
$$;
create function pg_temp.question() returns jsonb language sql immutable as $$
  select '[{"type": "single_choice", "text": "Ți-a folosit?", "required": true,
            "options": [{"label": "Da"}, {"label": "Nu"}]}]'::jsonb
$$;
-- The open separate instances on a Resource the caller manages, by the
-- one-row rule; read as the owner with the caller's claims.
create function pg_temp.managed_instances() returns bigint[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(instance.id order by instance.id), '{}'::bigint[])
    from public.resources as resource
    join public.form_instances as instance on instance.id = resource.form_instance_id
   where instance.group_id is not null
     and instance.closed_at is null
     and private.can_manage_resource(resource.group_id, resource.min_level)
$$;
-- The reader set, cut to Resources' instances.
create function pg_temp.resource_readers() returns bigint[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(reader.id order by reader.id), '{}'::bigint[])
    from unnest(private.form_instance_reader_ids()) as reader (id)
   where exists (select 1 from public.resources as resource where resource.form_instance_id = reader.id)
$$;

select pg_temp.as_member(1);
select public.create_form('Separat #1237', null, 'separate', 0, pg_temp.question());
select public.create_form('Altul #1237',   null, 'separate', 0, pg_temp.question());
select public.create_form('Unic #1237',    null, 'single',   0, pg_temp.question());
select public.create_form('Înalt #1237',   null, 'separate', 5, pg_temp.question());
select public.create_form('Arhivat #1237', null, 'separate', 0, pg_temp.question());
select public.archive_form(pg_temp.f('Arhivat #1237'));
reset role;

create temp table before_notifications as select pg_temp.notification_count() as n;
grant select on before_notifications to authenticated;

-- ==================== 1. The write rule ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'RA Ghid Echipa #1237', 'Pe scurt',
                                                 'https://example.org/ghid') $$,
  'a Group Responsible adds a Resource to their own Group');
select lives_ok($$ select public.create_resource(pg_temp.g('Sub #1237'), 'RB Ghid Sub #1237', null,
                                                 'https://example.org/sub') $$,
  'a Group Responsible adds a Resource to a Group below theirs');
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'RC Nivel 1 #1237', null,
                                                 'https://example.org/n1', null, 1) $$,
  'a Group Responsible sets a Minimum Level up to their own');
select throws_ok($$ select public.create_resource(pg_temp.g('Soră #1237'), 'Soră #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a Group Responsible is refused on a sibling Group');
select throws_ok($$ select public.create_resource(pg_temp.g('Dep #1237'), 'Dep #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a Group Responsible is refused on the Group above theirs');
select throws_ok($$ select public.create_resource(pg_temp.org(), 'Org #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a Group Responsible is refused on the Organization Group');
select throws_ok($$ select public.create_resource(-1, 'Nimic #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'an unknown Group is refused as "you may not"');
reset role;

select pg_temp.as_member(11);
select throws_ok($$ select public.create_resource(pg_temp.org(), 'Org #1237 m', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a Group Manager is refused on the Organization Group: no position there below BC');
select lives_ok($$ select public.create_resource(pg_temp.g('Soră #1237'), 'Soră de la manager #1237', null,
                                                 'https://example.org/sora') $$,
  'a Group Manager writes in every Group below theirs');
reset role;

select pg_temp.as_member(5);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Membru #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a member of the Group is refused');
reset role;
select pg_temp.as_member(3);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'BCE #1237 w', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a BCE member with no position reads everything but writes nowhere');
reset role;
select pg_temp.as_member(10);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Inactiv #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'an inactive Member is refused');
reset role;
select pg_temp.as_member(9);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Fără claims #1237 r', null, 'https://example.org/x') $$,
  '42501', 'resource_manage_forbidden', 'a caller without organization claims is refused');
reset role;

select pg_temp.as_member(1);
select lives_ok($$ select public.create_resource(pg_temp.org(), 'RD Pentru toți #1237', null, 'https://example.org/toti') $$,
  'BC writes on the Organization Group');
select lives_ok($$ select public.create_resource(pg_temp.g('Privat #1237'), 'RE Resursă privată #1237', null,
                                                 'https://example.org/privat') $$,
  'BC writes in a Private Group');
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'RF Nivel 6 #1237', null,
                                                 'https://example.org/n6', null, 6) $$,
  'BC writes anywhere, up to their own level');
select public.create_resource(pg_temp.g('Echipa #1237'), 'RG BCE #1237', null, 'https://example.org/n5', null, 5);
select lives_ok($$ select public.create_resource(pg_temp.g('Înalt #1237'), 'RH Resursă înaltă #1237', null,
                                                 'https://example.org/inalt', null, 3) $$,
  'a Resource at its Group''s Minimum Level is accepted');
select throws_ok($$ select public.create_resource(pg_temp.g('Arhivat #1237'), 'Arhivat #1237 r', null, 'https://example.org/x') $$,
  'PT409', 'group_archived', 'an archived Group takes no new Resource, BC included');
reset role;
select pg_temp.as_member(2);
select lives_ok($$ select public.create_resource(pg_temp.org(), 'RI Moderator #1237', null, 'https://example.org/mod') $$,
  'the Moderator writes on the Organization Group');
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Moderator nivel 6 #1237', null,
                                                 'https://example.org/mod6', null, 6) $$,
  'the Moderator sets any Minimum Level: no level of theirs to stay under');
reset role;

select is(array[(pg_temp.res('RA Ghid Echipa #1237')).created_by::text, (pg_temp.res('RA Ghid Echipa #1237')).description,
                (pg_temp.res('RA Ghid Echipa #1237')).url, (pg_temp.res('RA Ghid Echipa #1237')).form_instance_id::text],
  array[pg_temp.u(4)::text, 'Pe scurt', 'https://example.org/ghid', null],
  'the Resource keeps its writer, description and address, and carries no Form');

-- ==================== 2. Malformed, and the Minimum Level ====================

select pg_temp.as_member(9);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), '  ', null, 'https://example.org/x') $$,
  'PT400', 'title_required', 'a blank title is malformed, judged before who calls');
reset role;
select pg_temp.as_member(4);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Ab', null, 'https://example.org/x') $$,
  'PT400', 'title_too_short', 'a title under 3 characters is refused');
select throws_ok(format($$ select public.create_resource(pg_temp.g('Echipa #1237'), %L, null, 'https://example.org/x') $$,
                        repeat('t', 241)),
  'PT400', 'title_too_long', 'a title above 240 characters is refused');
select throws_ok(format($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Descriere #1237', %L, 'https://example.org/x') $$,
                        repeat('d', 601)),
  'PT400', 'resource_description_too_long', 'a description above 600 characters is refused');
select lives_ok(format($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Limite #1237', %L, %L) $$,
                       repeat('d', 600), 'https://example.org/' || repeat('a', 4096 - 20)),
  'a description of 600 and an address of 4096 characters are accepted');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Nimic #1237', null, null) $$,
  'PT400', 'invalid_resource_target', 'a Resource with neither an address nor a Form is refused');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Amândouă #1237', null,
                                                  'https://example.org/x', pg_temp.f('Separat #1237')) $$,
  'PT400', 'invalid_resource_target', 'a Resource with both an address and a Form is refused');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'FTP #1237', null, 'ftp://example.org/x') $$,
  'PT400', 'link_url_invalid', 'an address that is not http(s) is refused');
select throws_ok(format($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Lung #1237', null, %L) $$,
                        'https://example.org/' || repeat('a', 4097 - 20)),
  'PT400', 'link_url_too_long', 'an address above 4096 characters is refused');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Nivel 4 #1237', null, 'https://example.org/x', null, 4) $$,
  'PT400', 'invalid_resource_min_level', 'a Minimum Level off the ladder is refused');
select throws_ok($$ select public.create_resource(null, 'Fără grup #1237', null, 'https://example.org/x') $$,
  'PT400', 'resource_group_required', 'a Resource names its Group');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Peste mine #1237', null, 'https://example.org/x', null, 2) $$,
  'PT400', 'resource_min_level_above_actor', 'nobody sets a Minimum Level above their own');
reset role;
select pg_temp.as_member(1);
select throws_ok($$ select public.create_resource(pg_temp.g('Înalt #1237'), 'Sub grup #1237', null, 'https://example.org/x', null, 0) $$,
  'PT400', 'resource_min_level_below_group', 'a Resource is never more open than its Group');
reset role;
select throws_ok($$ insert into public.resources (group_id, title, url, form_instance_id, created_by)
                    values (pg_temp.g('Echipa #1237'), 'Direct #1237', 'https://example.org/x',
                            pg_temp.single('Unic #1237'), pg_temp.u(1)) $$,
  '23514', 'new row for relation "resources" violates check constraint "resources_target_ck"',
  'the table holds exactly one thing to open, whoever writes');

-- ==================== 3. No Notification ====================

select is(pg_temp.notification_count(), (select n from before_notifications),
  'adding Resources writes no Notification');

-- ==================== 4. Who reads ====================
-- A Ghid Echipa (Echipa, 0), B Ghid Sub (Sub, 0), C Nivel 1 (Echipa, 1),
-- D Pentru toți (Organization, 0), E Resursă privată (Privat, 0), F Nivel 6
-- (Echipa, 6), G BCE (Echipa, 5), H Resursă înaltă (Înalt, 3), I Moderator
-- (Organization, 0).

select pg_temp.as_member(5);
select is(pg_temp.visible(), 'ACDI',
  'a member of Echipa reads its Resources at or below their level and the Organization''s, none of the Group below');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list gives a member of Echipa exactly what resources_read gives');
reset role;
select pg_temp.as_member(6);
select is(pg_temp.visible(), 'ABCDI', 'a member of a Group below reads the Resources of the Groups above it');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for a member of a Group below');
reset role;
select pg_temp.as_member(7);
select is(pg_temp.visible(), 'DI', 'a member of a sibling Group reads only the Organization''s');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for a member of a sibling Group');
reset role;
select pg_temp.as_member(8);
select is(pg_temp.visible(), 'DI', 'a member of the Group above reads none of the Group below');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for a member of the Group above');
reset role;
select pg_temp.as_member(13);
select is(pg_temp.visible(), 'ADI', 'a Recrut of Echipa reads none above their level (Nivel 1)');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for a Member below a Minimum Level');
reset role;
select pg_temp.as_member(4);
select is(pg_temp.visible(), 'ABCDI', 'the Responsible reads their Group''s and the Group below''s, at or below their level');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for the Responsible');
reset role;
select pg_temp.as_member(11);
select is(pg_temp.visible(), 'ABCDI', 'a Group Manager reads every Group on their path without being its member');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for the Group Manager');
reset role;
select pg_temp.as_member(3);
select is(pg_temp.visible(), 'ABCDGHI',
  'a BCE member reads every Group they can see, at or below level 5, and nothing of a Private Group they are not in');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for BCE');
reset role;
select pg_temp.as_member(12);
select is(pg_temp.visible(), 'DEI', 'a member of a Private Group reads its Resources');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for a member of a Private Group');
reset role;
select pg_temp.as_member(1);
select is(pg_temp.visible(), 'ABCDEFGHI', 'BC reads every Resource');
select is(pg_temp.listed(), pg_temp.visible(), 'resource_list agrees for BC');
reset role;
select pg_temp.as_member(2);
select is(pg_temp.visible(), 'ABCDEFGHI', 'the Moderator reads every Resource');
reset role;
select pg_temp.as_member(10);
select is(pg_temp.visible(), '', 'an inactive Member reads none');
select is(pg_temp.listed(), '', 'resource_list gives an inactive Member none');
reset role;
select pg_temp.as_member(9);
select is(pg_temp.visible(), '', 'a caller without organization claims reads none');
select is(pg_temp.listed(), '', 'resource_list gives a claimless caller none');
reset role;

select pg_temp.as_member(1);
select is((select string_agg(substr(title, 2, 1), '' order by title) from public.resource_list(pg_temp.g('Echipa #1237'))
            where title ~ '^R[A-I] '), 'ABCFG',
  'the Group filter keeps that Group and every Group below it');
select is((select array[bool_and(can_manage), bool_and(not can_read_responses)] from public.resource_list()
            where title ~ '^R[A-I] '), array[true, true],
  'BC manages every Resource; none opens a Form, so none has Răspunsuri');
reset role;
select pg_temp.as_member(4);
select is((select string_agg(substr(title, 2, 1) || ':' || can_manage::text, ',' order by title) from public.resource_list()
            where title ~ '^R[A-I] '), 'A:true,B:true,C:true,D:false,I:false',
  'the Responsible manages their Group''s and the Group below''s, not the Organization''s');
reset role;

-- ==================== 5. Grupuri preferate ====================

select pg_temp.as_member(3);
select public.set_unselected_groups(array[pg_temp.g('Echipa #1237')]);
select is(pg_temp.listed(true), 'BDHI',
  'with Grupuri preferate an unticked Group''s Resources leave the list, not those of the Group below it');
select is(pg_temp.listed(false), pg_temp.visible(), 'without it every Resource read is back');
reset role;
select pg_temp.as_member(1);
select public.set_unselected_groups(array[pg_temp.g('Echipa #1237'), pg_temp.g('Privat #1237')]);
select is(pg_temp.listed(true), 'BDEFGHI',
  'a Member''s own Resources stay in a Group they unticked; the others'' go');
reset role;
select pg_temp.as_member(5);
select is(pg_temp.listed(true), pg_temp.visible(), 'below level 5 Grupuri preferate changes nothing');
reset role;

-- ==================== 6. Editing and deleting ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.update_resource(pg_temp.r('RB Ghid Sub #1237'), pg_temp.g('Sub #1237'),
                                                 'RB Ghidul Sub #1237', 'Nou', 'https://example.org/sub2', null, 0) $$,
  'the Responsible edits a Resource of the Group below');
select is(array[(pg_temp.res('RB Ghidul Sub #1237')).description, (pg_temp.res('RB Ghidul Sub #1237')).url],
  array['Nou', 'https://example.org/sub2'], 'the edit is a full-state replace');
select throws_ok($$ select public.update_resource(pg_temp.r('RB Ghidul Sub #1237'), pg_temp.g('Soră #1237'),
                                                  'RB Ghidul Sub #1237', null, 'https://example.org/sub2', null, 0) $$,
  '42501', 'resource_manage_forbidden', 'moving a Resource needs authority on the Group it goes to');
select throws_ok($$ select public.update_resource(pg_temp.r('RB Ghidul Sub #1237'), pg_temp.g('Sub #1237'),
                                                  'RB Ghidul Sub #1237', null, 'https://example.org/sub2', null, 2) $$,
  'PT400', 'resource_min_level_above_actor', 'an edit cannot raise the Minimum Level above the editor''s own');
select throws_ok($$ select public.update_resource(pg_temp.r('RF Nivel 6 #1237'), pg_temp.g('Echipa #1237'),
                                                  'RF Nivel 6 #1237', null, 'https://example.org/n6', null, 0) $$,
  'PT404', 'resource_not_found', 'a Resource above the manager''s level is a missing one to them');
select throws_ok($$ select public.update_resource(-1, pg_temp.g('Echipa #1237'), 'Nimic #1237', null, 'https://example.org/x', null, 0) $$,
  'PT404', 'resource_not_found', 'an unknown Resource is not found');
select throws_ok($$ select public.update_resource(null, pg_temp.g('Echipa #1237'), 'Nimic #1237', null, 'https://example.org/x', null, 0) $$,
  'PT400', 'invalid_resource', 'a null Resource id is malformed');
select throws_ok($$ select public.update_resource(pg_temp.r('RD Pentru toți #1237'), pg_temp.org(),
                                                  'RD Pentru toți #1237', null, 'https://example.org/toti', null, 0) $$,
  '42501', 'resource_manage_forbidden', 'the Responsible reads the Organization''s Resource and cannot edit it');
reset role;
select pg_temp.as_member(5);
select throws_ok($$ select public.update_resource(pg_temp.r('RA Ghid Echipa #1237'), pg_temp.g('Echipa #1237'),
                                                  'RA Ghid Echipa #1237', null, 'https://example.org/ghid', null, 0) $$,
  '42501', 'resource_manage_forbidden', 'a member who reads a Resource cannot edit it');
select throws_ok($$ select public.delete_resource(pg_temp.r('RA Ghid Echipa #1237')) $$,
  '42501', 'resource_manage_forbidden', 'nor delete it');
reset role;
select pg_temp.as_member(7);
select throws_ok($$ select public.delete_resource(pg_temp.r('RA Ghid Echipa #1237')) $$,
  'PT404', 'resource_not_found', 'a Member who does not read a Resource is told it is not found');
reset role;
select pg_temp.as_member(11);
select lives_ok($$ select public.update_resource(pg_temp.r('Soră de la manager #1237'), pg_temp.g('Echipa #1237'),
                                                 'Mutată #1237', null, 'https://example.org/mutata', null, 0) $$,
  'a Group Manager moves a Resource between two Groups they manage');
select is((pg_temp.res('Mutată #1237')).group_id, pg_temp.g('Echipa #1237'), 'the Resource now belongs to the new Group');
select lives_ok($$ select public.delete_resource(pg_temp.r('Mutată #1237')) $$, 'a Group Manager deletes a Resource');
select is(pg_temp.r('Mutată #1237'), null::bigint, 'the deleted Resource is gone');
reset role;
select pg_temp.as_member(1);
select lives_ok($$ select public.update_resource(pg_temp.r('RD Pentru toți #1237'), pg_temp.org(),
                                                 'RD Pentru toți #1237', 'Pentru fiecare', 'https://example.org/toti', null, 0) $$,
  'BC edits the Organization''s Resource');
reset role;

-- ==================== 7. A Form on a Resource ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Feedback Echipa #1237', null, null,
                                                 pg_temp.f('Separat #1237')) $$,
  'a Group Responsible places a separate Form on a Resource');
select pg_temp.keep('E', (pg_temp.res('Feedback Echipa #1237')).form_instance_id);
select is(array[(pg_temp.instance(pg_temp.k('E'))).form_id::text, (pg_temp.instance(pg_temp.k('E'))).group_id::text,
                (pg_temp.instance(pg_temp.k('E'))).label],
  array[pg_temp.f('Separat #1237')::text, pg_temp.g('Echipa #1237')::text, 'Feedback Echipa #1237'],
  'a separate Form gets a new instance with the Resource''s Group and title');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Înalt pus #1237', null, null,
                                                  pg_temp.f('Înalt #1237')) $$,
  'PT404', 'form_not_found', 'a Form above the writer''s level cannot be placed');
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Arhivat pus #1237', null, null,
                                                  pg_temp.f('Arhivat #1237')) $$,
  'PT404', 'form_not_found', 'an archived Form is out of the picker below BC');
select lives_ok($$ select public.create_resource(pg_temp.g('Sub #1237'), 'Formular Sub #1237', null, null,
                                                 pg_temp.f('Altul #1237')) $$,
  'a second separate Form on a Resource of the Group below');
reset role;
select pg_temp.as_member(1);
select throws_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Arhivat BC #1237', null, null,
                                                  pg_temp.f('Arhivat #1237')) $$,
  'PT409', 'form_archived', 'BC sees an archived Form and is told it is archived');
-- BC places a Form above the Responsible's level on their Group (decision 6).
select public.create_resource(pg_temp.g('Echipa #1237'), 'Înalt de la BC #1237', null, null, pg_temp.f('Înalt #1237'));
select throws_ok($$ select public.delete_form(pg_temp.f('Altul #1237')) $$,
  'PT409', 'form_in_use', 'a Form a Resource carries cannot be deleted');
reset role;

select pg_temp.as_member(5);
select lives_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('Separat #1237'), null, null) $$,
  'a member of the Group answers the Form on its Resource');
select is((select array[via_resource_id::text, via_label] from public.form_responses
            where instance_id = pg_temp.k('E') and member_id = pg_temp.u(5)),
  array[null, null]::text[], 'a separate instance''s Response names no item: it has one');
select is((public.form_instance_view(pg_temp.k('E')) -> 'items' -> 0 ->> 'kind'), 'resource',
  'the answer page names the Resource that carries the instance');
reset role;
select pg_temp.as_member(6);
select lives_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('Separat #1237'), 'resource',
                                                    pg_temp.r('Feedback Echipa #1237')) $$,
  'a member of a Group below answers it, naming the Resource');
reset role;
select pg_temp.as_member(7);
select throws_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('Separat #1237'), null, null) $$,
  'PT404', 'form_instance_not_found', 'a Member who does not read the Resource cannot answer its Form');
reset role;
select pg_temp.as_member(13);
select throws_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('Separat #1237'), 'announcement',
                                                     pg_temp.r('Feedback Echipa #1237')) $$,
  'PT404', 'form_instance_not_found', 'naming the wrong kind of item is refused');
reset role;

select pg_temp.as_member(4);
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('E')), 2::bigint,
  'the Responsible reads the Responses on their Resource');
select is((select array[item_kind, item_id::text] from public.form_instance_list() where instance_id = pg_temp.k('E')),
  array['resource', pg_temp.r('Feedback Echipa #1237')::text], 'Răspunsuri lists the instance under its Resource');
select is((select count(*) from public.resource_list() where title = 'Feedback Echipa #1237' and can_read_responses),
  1::bigint, 'resource_list offers the Responsible the Răspunsuri link');
select ok(pg_temp.single('Unic #1237') <> all (pg_temp.resource_readers())
          and (select count(*) from public.form_instance_list() where instance_id = pg_temp.single('Unic #1237')) = 0,
  'a single instance is never in a manager''s set');
select lives_ok($$ select public.stop_form_answers(pg_temp.k('E')) $$, 'the Resource''s manager stops its answers');
reset role;
select pg_temp.as_member(13);
select throws_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('Separat #1237'), null, null) $$,
  'PT409', 'form_closed', 'nobody answers while the answers are stopped');
reset role;
select pg_temp.as_member(5);
select throws_ok($$ select public.resume_form_answers(pg_temp.k('E')) $$,
  '42501', 'form_answers_forbidden', 'a member cannot resume the answers');
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('E')), 1::bigint,
  'a member reads only their own Response');
reset role;
select pg_temp.as_member(4);
select lives_ok($$ select public.resume_form_answers(pg_temp.k('E')) $$, 'the Resource''s manager resumes its answers');
reset role;
select pg_temp.as_member(13);
select lives_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('Separat #1237'), null, null) $$,
  'answers are taken again');
reset role;
select pg_temp.as_member(7);
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('E')), 0::bigint,
  'a Member outside the Resource reads none of its Responses');
reset role;

-- Renaming keeps the instance and its name in step; swapping the Form for an
-- address closes it for good.
select pg_temp.as_member(4);
select public.update_resource(pg_temp.r('Feedback Echipa #1237'), pg_temp.g('Echipa #1237'),
                              'Feedback Echipa nou #1237', null, null, pg_temp.f('Separat #1237'), 0);
select is(array[(pg_temp.res('Feedback Echipa nou #1237')).form_instance_id::text, (pg_temp.instance(pg_temp.k('E'))).label],
  array[pg_temp.k('E')::text, 'Feedback Echipa nou #1237'],
  'the same Form keeps its instance, which takes the Resource''s new title');
select lives_ok($$ select public.update_resource(pg_temp.r('Feedback Echipa nou #1237'), pg_temp.g('Echipa #1237'),
                                                 'Feedback Echipa nou #1237', null, 'https://example.org/gata', null, 0) $$,
  'the manager swaps the Form for an address');
select is(array[(pg_temp.instance(pg_temp.k('E'))).closed_at is not null, (pg_temp.instance(pg_temp.k('E'))).closed_by = pg_temp.u(4)],
  array[true, true], 'swapping the Form for an address closes its instance, by whom');
select is((pg_temp.res('Feedback Echipa nou #1237')).form_instance_id, null::bigint, 'the Resource carries no Form any more');
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('E')), 0::bigint,
  'the manager reads none of a closed instance''s Responses');
reset role;
select pg_temp.as_member(1);
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('E')), 3::bigint,
  'BC still reads every Response of the closed instance');
reset role;

-- A Form above the manager's level, placed by BC on their Resource: they read
-- its Responses all the same (decision 6).
select pg_temp.as_member(4);
select ok((pg_temp.res('Înalt de la BC #1237')).form_instance_id = any (pg_temp.resource_readers()),
  'a manager reads the Responses of a Form above their level placed on their Resource');
reset role;
-- An archived Form's Responses are in the archive, BC's alone, until it
-- comes back (2026-12-04).
select pg_temp.as_member(1);
select public.archive_form(pg_temp.f('Înalt #1237'));
reset role;
select pg_temp.as_member(4);
select ok((pg_temp.res('Înalt de la BC #1237')).form_instance_id <> all (pg_temp.resource_readers()),
  'a manager does not read the Responses on their Resource once its Form is archived');
reset role;
select pg_temp.as_member(1);
select public.unarchive_form(pg_temp.f('Înalt #1237'));
reset role;
select pg_temp.as_member(4);
select ok((pg_temp.res('Înalt de la BC #1237')).form_instance_id = any (pg_temp.resource_readers()),
  'and reads them again once it is unarchived');
reset role;
-- A Resource above the manager's own level is not theirs to read, nor its
-- Responses.
select pg_temp.as_member(1);
select public.create_resource(pg_temp.g('Echipa #1237'), 'Nivel 2 de la BC #1237', null, null,
                              pg_temp.f('Separat #1237'), 2);
reset role;
select pg_temp.as_member(4);
select ok((pg_temp.res('Nivel 2 de la BC #1237')).form_instance_id <> all (pg_temp.resource_readers()),
  'a manager does not read the Responses on a Resource above their own level');
reset role;

-- Moving a Resource takes its open instance along; deleting it closes it.
select pg_temp.as_member(4);
select pg_temp.keep('S', (pg_temp.res('Formular Sub #1237')).form_instance_id);
select public.update_resource(pg_temp.r('Formular Sub #1237'), pg_temp.g('Echipa #1237'),
                              'Formular Sub #1237', null, null, pg_temp.f('Altul #1237'), 0);
select is((pg_temp.instance(pg_temp.k('S'))).group_id, pg_temp.g('Echipa #1237'),
  'moving a Resource moves its open separate instance to the new Group');
reset role;
select pg_temp.as_member(5);
select public.send_form_response(pg_temp.k('S'), pg_temp.answers('Altul #1237'), null, null);
reset role;
select pg_temp.as_member(4);
select lives_ok($$ select public.delete_resource(pg_temp.r('Formular Sub #1237')) $$,
  'the manager deletes a Resource carrying a separate Form');
select is((pg_temp.instance(pg_temp.k('S'))).closed_at is not null, true, 'deleting the Resource closes its instance');
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('S')), 0::bigint,
  'the manager no longer reads its Responses');
reset role;
select pg_temp.as_member(1);
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('S')), 1::bigint,
  'its Responses stay for BC (level >= 6)');
select is((select count(*) from public.form_instance_list() where instance_id = pg_temp.k('S') and item_id is null), 1::bigint,
  'BC finds the closed instance in Răspunsuri, with no item now');
reset role;

-- ==================== 8. A single Form on a Resource and an Announcement ====================

select pg_temp.as_member(1);
select lives_ok($$ select public.create_resource(pg_temp.org(), 'Unic Resursă #1237', null, null, pg_temp.f('Unic #1237')) $$,
  'BC places a single Form on a Resource');
select is((pg_temp.res('Unic Resursă #1237')).form_instance_id, pg_temp.single('Unic #1237'),
  'a single Form on a Resource points at its one instance');
reset role;
select pg_temp.as_member(11);
insert into public.announcements (title, body, group_id, form_id)
values ('Unic Anunț #1237', 'Text', pg_temp.g('Echipa #1237'), pg_temp.f('Unic #1237'));
reset role;
select pg_temp.as_member(4);
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1237'), 'Unic Echipa #1237', null, null,
                                                 pg_temp.f('Unic #1237')) $$,
  'a manager places the same single Form on a Resource of their Group');
reset role;

select pg_temp.as_member(5);
select lives_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), 'resource',
                                                    pg_temp.r('Unic Resursă #1237')) $$,
  'a Member answers the single Form through the Resource');
reset role;
-- Renamed between two answers: still one item in the results.
select pg_temp.as_member(1);
select public.update_resource(pg_temp.r('Unic Resursă #1237'), pg_temp.org(), 'Unic Resursă nouă #1237', null, null,
                              pg_temp.f('Unic #1237'), 0);
reset role;
select pg_temp.as_member(13);
select lives_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), 'resource',
                                                    pg_temp.r('Unic Resursă nouă #1237')) $$,
  'a Member answers it through the renamed Resource');
reset role;
select pg_temp.as_member(5);
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), 'announcement',
                                                     pg_temp.ann('Unic Anunț #1237')) $$,
  'PT409', 'form_already_answered', 'one set of answers: the same Member cannot answer it again through the Announcement');
reset role;
select pg_temp.as_member(6);
select lives_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), 'announcement',
                                                    pg_temp.ann('Unic Anunț #1237')) $$,
  'another Member answers it through the Announcement');
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), null, null) $$,
  'PT404', 'form_instance_not_found', 'a single instance is answered through an item');
reset role;
select pg_temp.as_member(7);
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), 'resource',
                                                     pg_temp.r('Unic Echipa #1237')) $$,
  'PT404', 'form_instance_not_found', 'a Resource the Member does not read is no way in');
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1237'), pg_temp.answers('Unic #1237'), 'resource',
                                                     pg_temp.r('RD Pentru toți #1237')) $$,
  'PT404', 'form_instance_not_found', 'a Resource that does not carry the instance is no way in');
reset role;

select pg_temp.as_member(1);
select is((select array_agg(coalesce(via_resource_id::text, '-') || '/' || coalesce(via_announcement_id::text, '-') || '/' || via_label
                            order by member_id)
             from public.form_responses where instance_id = pg_temp.single('Unic #1237')),
  array[pg_temp.r('Unic Resursă nouă #1237')::text || '/-/Unic Resursă #1237',
        '-/' || pg_temp.ann('Unic Anunț #1237')::text || '/Unic Anunț #1237',
        pg_temp.r('Unic Resursă nouă #1237')::text || '/-/Unic Resursă nouă #1237'],
  'each Response of the one set names the Resource or the Announcement it came through');
select is((select jsonb_agg(item - 'id' order by item ->> 'label')
             from jsonb_array_elements(public.form_instance_results(pg_temp.single('Unic #1237')) -> 'items') as item),
  '[{"kind": "announcement", "label": "Unic Anunț #1237", "count": 1},
    {"kind": "resource", "label": "Unic Resursă nouă #1237", "count": 2}]'::jsonb,
  'the results count the answers per item, a Resource beside an Announcement, one entry however often it was renamed');
select is((select count(*) from public.form_instance_list(pg_temp.org()) where instance_id = pg_temp.single('Unic #1237')),
  1::bigint, 'the Group filter finds a single instance under a Group where only a Resource carries it');
select is((select count(*) from public.form_instance_list(pg_temp.g('Echipa #1237')) where instance_id = pg_temp.single('Unic #1237')),
  1::bigint, 'the Group filter finds a single instance under a Group whose Resource carries it');
select lives_ok($$ select public.delete_resource(pg_temp.r('Unic Resursă nouă #1237')) $$, 'BC deletes the single Form''s Resource');
select is((pg_temp.instance(pg_temp.single('Unic #1237'))).closed_at, null::timestamptz,
  'deleting a Resource leaves a single instance open');
select is((select array[(via_resource_id is null)::text, via_label] from public.form_responses
            where instance_id = pg_temp.single('Unic #1237') and member_id = pg_temp.u(5)),
  array['true', 'Unic Resursă #1237'], 'the Response keeps the deleted Resource''s title');
reset role;

-- ==================== 9. The reader set is the manage rule ====================

select pg_temp.as_member(4);
select is(pg_temp.resource_readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (Responsible)');
reset role;
select pg_temp.as_member(11);
select is(pg_temp.resource_readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (Group Manager)');
reset role;
select pg_temp.as_member(3);
select is(pg_temp.resource_readers(), '{}'::bigint[], 'a BCE member reads a Resource''s Responses only through BC''s level, never as its manager');
reset role;
select pg_temp.as_member(5);
select is(pg_temp.resource_readers(), '{}'::bigint[], 'a member manages nothing and reads no Resource''s Responses');
reset role;
select pg_temp.as_member(1);
select is(pg_temp.resource_readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (BC)');
reset role;
select pg_temp.as_member(9);
select is(pg_temp.resource_readers(), '{}'::bigint[], 'a caller without organization claims reads none');
reset role;

-- ==================== 10. delete_group and a Group's Resources ====================

select pg_temp.as_member(1);
select public.create_resource(pg_temp.g('Gol #1237'), 'Doar resursă #1237', null, 'https://example.org/gol');
select is((public.group_delete_preview(pg_temp.g('Gol #1237')) ->> 'resources')::integer, 1,
  'the Group delete preview counts the subtree''s Resources');
select throws_ok($$ select public.delete_group(pg_temp.g('Gol #1237'), 'empty') $$,
  'PT409', 'group_not_empty', 'a Group holding a Resource is not empty');
select lives_ok($$ select public.delete_group(pg_temp.g('Gol #1237'), 'everything') $$,
  'deleting everything takes the Resources with the Group');
select is(pg_temp.r('Doar resursă #1237'), null::bigint, 'the Resource went with its Group');
reset role;

select * from finish();
rollback;
