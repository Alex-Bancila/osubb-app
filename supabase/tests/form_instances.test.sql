-- #1233 (ruling R67, spec 2026-11-16 section A, decisions 4, 6, 7, 11):
-- Form Instances on Announcements and who reads their Responses.
--
-- Sections:
--   1. one instance per placement of a separate Form, one shared instance
--      for a single Form;
--   2. who reads, while open: each Group's manager only their own instance
--      and no figure from the other; the Member their own Response; BC and
--      the Moderator everything; nobody below BC a single instance;
--   3. the Group filter;
--   4. closing: deleting the Announcement, taking the Form off; a single
--      instance untouched; the former manager reads nothing, BC still does;
--   5. BC deleting a closed instance's Responses for good;
--   6. the Minimum Level: a manager below it reads the Responses on their
--      own Announcement and cannot place the Form;
--   7. closing never before the instance was made (#1255).
--
-- Fixture prefix 12331000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(69);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12331000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 Group Manager of A, 4 Group Manager of B, 5 member of
-- A, 6 member of B, 7 claimless, 8 a BCE with no position.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1233i@test.local' from generate_series(1, 8) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1233i ' || n, 'member.' || n || '.1233i@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 8 then 'bce' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
from generate_series(1, 8) n;

insert into public.groups (name, category, min_level) values
  ('Grup A #1233i', 'department', 0),
  ('Grup B #1233i', 'department', 0);
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g('Grup A #1233i'), pg_temp.u(3), 'manager'),
  (pg_temp.g('Grup B #1233i'), pg_temp.u(4), 'manager'),
  (pg_temp.g('Grup A #1233i'), pg_temp.u(5), 'member'),
  (pg_temp.g('Grup B #1233i'), pg_temp.u(6), 'member');

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 7 then '{}'
    when 8 then '{"member_role":"bce","member_level":5}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
create function pg_temp.i(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select form_instance_id from public.announcements where title = p_title
$$;
create function pg_temp.a(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.announcements where title = p_title
$$;
create function pg_temp.single(p_form text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.form_instances where form_id = pg_temp.f(p_form) and group_id is null
$$;
create function pg_temp.instance(p_id bigint) returns public.form_instances
language sql stable security definer set search_path = '' as $$
  select * from public.form_instances where id = p_id
$$;
-- Instance ids kept by name, for after their Announcement is gone.
create temp table kept (name text primary key, id bigint);
create function pg_temp.keep(p_name text, p_id bigint) returns void language sql security definer set search_path = '' as $$
  insert into pg_temp.kept values (p_name, p_id)
$$;
create function pg_temp.k(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from pg_temp.kept where name = p_name
$$;
-- The answers to every Form of this suite: one option of the first question,
-- a text for the second.
create function pg_temp.answers(p_form text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(
    jsonb_build_object('question_id', first_question.id, 'option_ids', jsonb_build_array(first_option.id)),
    jsonb_build_object('question_id', second_question.id, 'text', 'Mult'))
    from public.form_questions as first_question
    join public.form_question_options as first_option
      on first_option.question_id = first_question.id and first_option.position = 1
    join public.form_questions as second_question
      on second_question.form_id = first_question.form_id and second_question.position = 2
   where first_question.form_id = pg_temp.f(p_form) and first_question.position = 1
$$;
create function pg_temp.questions() returns jsonb language sql immutable as $$
  select '[{"type": "single_choice", "text": "Ai venit?", "required": true,
            "options": [{"label": "Da"}, {"label": "Nu"}]},
           {"type": "short_text", "text": "Ce ai învățat?"}]'::jsonb
$$;

select pg_temp.as_member(1);
select public.create_form('Separat #1233i', null, 'separate', 0, pg_temp.questions());
select public.create_form('Unic #1233i', null, 'single', 0, pg_temp.questions());
select public.create_form('Înalt #1233i', null, 'separate', 6, pg_temp.questions());
reset role;

-- ==================== 1. One instance per placement ====================

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_id) values
  ('Anunț A #1233i', 'Text', pg_temp.g('Grup A #1233i'), pg_temp.f('Separat #1233i')),
  ('Unic A #1233i',  'Text', pg_temp.g('Grup A #1233i'), pg_temp.f('Unic #1233i'));
reset role;
select pg_temp.as_member(4);
insert into public.announcements (title, body, group_id, form_id) values
  ('Anunț B #1233i', 'Text', pg_temp.g('Grup B #1233i'), pg_temp.f('Separat #1233i')),
  ('Unic B #1233i',  'Text', pg_temp.g('Grup B #1233i'), pg_temp.f('Unic #1233i'));
reset role;
select pg_temp.keep('A', pg_temp.i('Anunț A #1233i'));
select pg_temp.keep('B', pg_temp.i('Anunț B #1233i'));

select isnt(pg_temp.k('A'), pg_temp.k('B'),
  'the same separate Form on two Announcements of two Groups gives two instances');
select is((pg_temp.instance(pg_temp.k('A'))).form_id, pg_temp.f('Separat #1233i'),
  'each is an instance of that Form');
select is(array[(pg_temp.instance(pg_temp.k('A'))).group_id::text, (pg_temp.instance(pg_temp.k('A'))).label],
  array[pg_temp.g('Grup A #1233i')::text, 'Anunț A #1233i'],
  'a separate instance takes its Announcement''s Group and is named after it');
select is((pg_temp.instance(pg_temp.k('B'))).group_id, pg_temp.g('Grup B #1233i'),
  'the other Group''s Announcement gets an instance of its own Group');
select is(pg_temp.i('Unic A #1233i'), pg_temp.i('Unic B #1233i'),
  'a single Form on two Announcements gives one shared instance');
select is(pg_temp.i('Unic A #1233i'), pg_temp.single('Unic #1233i'),
  'the shared instance is the one made with the Form, with no Group and no label');

-- ==================== 2. Who reads, while open ====================

select pg_temp.as_member(5);
select lives_ok(
  $$ select public.send_form_response(pg_temp.k('A'), pg_temp.answers('Separat #1233i'), null, null) $$,
  'a member of Group A answers the instance on Group A''s Announcement');
select lives_ok(
  $$ select public.send_form_response(pg_temp.single('Unic #1233i'), pg_temp.answers('Unic #1233i'),
                                      'announcement', pg_temp.a('Unic A #1233i')) $$,
  'and the single instance, through Group A''s Announcement');
reset role;
select pg_temp.as_member(6);
select lives_ok(
  $$ select public.send_form_response(pg_temp.k('B'), pg_temp.answers('Separat #1233i'), null, null) $$,
  'a member of Group B answers the instance on Group B''s Announcement');
select lives_ok(
  $$ select public.send_form_response(pg_temp.single('Unic #1233i'), pg_temp.answers('Unic #1233i'),
                                      'announcement', pg_temp.a('Unic B #1233i')) $$,
  'and the single instance, through Group B''s Announcement');
reset role;

select pg_temp.as_member(3);
select is(array(select id from public.form_instances order by id), array[pg_temp.k('A')],
  'Group A''s manager reads only the instance on their own Announcement');
select is(array(select member_id from public.form_responses order by id), array[pg_temp.u(5)],
  'the manager of Group A reads the Responses on their Announcement, none of Group B''s and none of the single set');
select is((select count(*) from public.form_answers)::integer, 2,
  'and only that Response''s answers');
select is(array(select instance_id from public.form_instance_list()), array[pg_temp.k('A')],
  'their list of instances holds only their own');
select is(array(select instance_id from public.form_instance_list(p_form_id => pg_temp.f('Separat #1233i'))),
  array[pg_temp.k('A')],
  'even for the Form both Groups use');
select is((select response_count from public.form_instance_list()), 1,
  'the count they read is their own instance''s, never one across instances');
select is((select (item_kind, item_id)::text from public.form_instance_list()),
  ('announcement', pg_temp.a('Anunț A #1233i'))::text,
  'the list names the item carrying the instance');
select is((public.form_instance_results(pg_temp.k('A'))->>'response_count')::integer, 1,
  'the counts of their own instance are computed for them');
select throws_ok($$ select public.form_instance_results(pg_temp.k('B')) $$,
  'PT404', 'form_instance_not_found', 'Group B''s counts are not found for Group A''s manager');
select throws_ok($$ select public.form_instance_view(pg_temp.k('B')) $$,
  'PT404', 'form_instance_not_found', 'nor is Group B''s instance itself');
select throws_ok($$ select public.form_instance_results(pg_temp.single('Unic #1233i')) $$,
  'PT404', 'form_instance_not_found', 'a single instance is not read below level 6, even by a manager whose Announcement carries it');
select is(public.form_instance_view(pg_temp.single('Unic #1233i'))->'can_read_responses', 'false'::jsonb,
  'the manager opens the single instance on their Announcement, without its Responses');
reset role;

select pg_temp.as_member(4);
select is(array(select member_id from public.form_responses order by id), array[pg_temp.u(6)],
  'Group B''s manager reads only the Responses on Group B''s Announcement');
reset role;

select pg_temp.as_member(5);
select is(array(select instance_id from public.form_responses order by id),
  array[pg_temp.k('A'), pg_temp.single('Unic #1233i')],
  'a Member reads their own Responses');
select is((select count(*) from public.form_responses where member_id <> pg_temp.u(5))::integer, 0,
  'and nobody else''s');
select is(array(select id from public.form_instances order by id),
  array(select x from unnest(array[pg_temp.k('A'), pg_temp.single('Unic #1233i')]) as x order by x),
  'and the instances they answered');
select is(array(select instance_id from public.form_instance_list()), '{}'::bigint[],
  'a Member who manages nothing lists no instance');
reset role;

select pg_temp.as_member(1);
select is(array(select instance_id from public.form_instance_list(p_form_id => pg_temp.f('Separat #1233i')) order by instance_id),
  array[pg_temp.k('A'), pg_temp.k('B')],
  'BC lists every instance of a Form');
select is((select count(*) from public.form_responses
            where instance_id in (pg_temp.k('A'), pg_temp.k('B'), pg_temp.single('Unic #1233i')))::integer, 4,
  'and reads every Response');
select is(public.form_instance_results(pg_temp.single('Unic #1233i'))->'items',
  jsonb_build_array(
    jsonb_build_object('kind', 'announcement', 'id', pg_temp.a('Unic A #1233i'),
                       'label', 'Unic A #1233i', 'count', 1),
    jsonb_build_object('kind', 'announcement', 'id', pg_temp.a('Unic B #1233i'),
                       'label', 'Unic B #1233i', 'count', 1)),
  'a single instance is counted per Announcement it came through');
select is(public.form_instance_results(pg_temp.single('Unic #1233i'))->'groups',
  jsonb_build_array(
    jsonb_build_object('group_id', pg_temp.g('Grup A #1233i'), 'name', 'Grup A #1233i', 'count', 1),
    jsonb_build_object('group_id', pg_temp.g('Grup B #1233i'), 'name', 'Grup B #1233i', 'count', 1)),
  'and per Group its Members belonged to');
reset role;

select pg_temp.as_member(2);
select is((select count(*) from public.form_instance_list(p_form_id => pg_temp.f('Separat #1233i')))::integer, 2,
  'the Moderator lists every instance too');
reset role;

select pg_temp.as_member(8);
select is((select count(*) from public.form_responses)::integer, 0,
  'a BCE member with no position reads no Response');
select is((select count(*) from public.form_instance_list())::integer, 0,
  'and lists no instance');
reset role;

select pg_temp.as_member(7);
select is((select count(*) from public.form_instance_list())::integer, 0,
  'a claimless caller lists nothing');
select throws_ok($$ select public.form_instance_view(pg_temp.k('A')) $$,
  'PT404', 'form_instance_not_found', 'and opens nothing');
reset role;

-- ==================== 3. The Group filter ====================

select pg_temp.as_member(1);
select is(array(select instance_id from public.form_instance_list(pg_temp.g('Grup A #1233i'), pg_temp.f('Separat #1233i'))),
  array[pg_temp.k('A')],
  'with a Group chosen, a separate instance is listed under its own Group');
select is(array(select instance_id from public.form_instance_list(pg_temp.g('Grup A #1233i'), pg_temp.f('Unic #1233i'))),
  array[pg_temp.single('Unic #1233i')],
  'a single instance is listed under Group A, whose Announcement carries it');
select is(array(select instance_id from public.form_instance_list(pg_temp.g('Grup B #1233i'), pg_temp.f('Unic #1233i'))),
  array[pg_temp.single('Unic #1233i')],
  'and under Group B, whose Announcement carries it too');
reset role;
select pg_temp.as_member(3);
select is(array(select instance_id from public.form_instance_list(pg_temp.g('Grup B #1233i'))), '{}'::bigint[],
  'a manager filtering on another Group finds nothing of it');
reset role;

-- ==================== 4. Closing ====================

select pg_temp.as_member(3);
select lives_ok($$ delete from public.announcements where title = 'Anunț A #1233i' $$,
  'Group A''s manager deletes their Announcement');
reset role;
select is(array[(pg_temp.instance(pg_temp.k('A'))).closed_at is not null,
                (pg_temp.instance(pg_temp.k('A'))).closed_by = pg_temp.u(3)],
  array[true, true],
  'deleting the Announcement closes its separate instance, naming who deleted it');
select is(array[(pg_temp.instance(pg_temp.k('A'))).group_id::text, (pg_temp.instance(pg_temp.k('A'))).label],
  array[pg_temp.g('Grup A #1233i')::text, 'Anunț A #1233i'],
  'the closed instance keeps its Group and its label');
select pg_temp.as_member(3);
select is((select count(*) from public.form_responses)::integer, 0,
  'its former manager reads none of its Responses');
select is((select count(*) from public.form_instances)::integer, 0,
  'nor the instance');
select is((select count(*) from public.form_instance_list())::integer, 0,
  'nor lists it');
reset role;
select pg_temp.as_member(5);
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('A'))::integer, 1,
  'the Member still reads their own Response on it');
reset role;
select pg_temp.as_member(1);
select is((select count(*) from public.form_responses where instance_id = pg_temp.k('A'))::integer, 1,
  'BC still reads the closed instance''s Responses');
reset role;

select pg_temp.as_member(4);
update public.announcements set form_id = null where title = 'Anunț B #1233i';
reset role;
select is(array[(pg_temp.instance(pg_temp.k('B'))).closed_at is not null, pg_temp.i('Anunț B #1233i') is null],
  array[true, true],
  'taking the Form off an Announcement closes its separate instance');

select pg_temp.as_member(3);
update public.announcements set form_id = null where title = 'Unic A #1233i';
reset role;
select is((pg_temp.instance(pg_temp.single('Unic #1233i'))).closed_at, null,
  'taking a single Form off leaves its instance open');
select pg_temp.as_member(1);
select is(array(select instance_id from public.form_instance_list(pg_temp.g('Grup A #1233i'), pg_temp.f('Unic #1233i'))),
  '{}'::bigint[],
  'and Group A no longer lists it once taken off its Announcement');
reset role;
select pg_temp.as_member(4);
update public.announcements set form_id = null where title = 'Unic B #1233i';
reset role;
select pg_temp.as_member(1);
select is(array(select instance_id from public.form_instance_list(pg_temp.g('Grup B #1233i'), pg_temp.f('Unic #1233i'))),
  '{}'::bigint[],
  'placed nowhere, it is listed under no Group');
select is(array(select instance_id from public.form_instance_list(null, pg_temp.f('Unic #1233i'))),
  array[pg_temp.single('Unic #1233i')],
  'and only with no Group chosen');
reset role;

-- ==================== 5. Deleting a closed instance's Responses ====================

select pg_temp.as_member(3);
select throws_ok($$ select public.delete_form_instance_responses(pg_temp.k('A')) $$,
  '42501', 'form_manage_forbidden', 'only BC and the Moderator delete Responses');
reset role;
select pg_temp.as_member(1);
select throws_ok($$ select public.delete_form_instance_responses(null) $$,
  'PT400', 'invalid_form_instance', 'a null instance is malformed');
select throws_ok($$ select public.delete_form_instance_responses(pg_temp.single('Unic #1233i')) $$,
  'PT409', 'form_instance_not_closed', 'an open instance keeps its Responses');
select lives_ok($$ select public.delete_form_instance_responses(pg_temp.k('A')) $$,
  'BC deletes a closed instance''s Responses for good');
reset role;
select is(array[(select count(*) from public.form_responses where instance_id = pg_temp.k('A')),
                (select count(*) from public.form_instances where id = pg_temp.k('A'))],
  array[0::bigint, 0::bigint],
  'its Responses, their answers and the instance are gone');
select pg_temp.as_member(1);
select throws_ok($$ select public.delete_form_instance_responses(pg_temp.k('A')) $$,
  'PT404', 'form_instance_not_found', 'and a second delete finds nothing');
reset role;

-- ==================== 6. The Minimum Level ====================

select pg_temp.as_member(1);
insert into public.announcements (title, body, group_id, form_id)
values ('Înalt A #1233i', 'Text', pg_temp.g('Grup A #1233i'), pg_temp.f('Înalt #1233i'));
reset role;
select pg_temp.as_member(5);
select lives_ok(
  $$ select public.send_form_response(pg_temp.i('Înalt A #1233i'), pg_temp.answers('Înalt #1233i'), null, null) $$,
  'a Form''s Minimum Level never limits who answers it');
reset role;
select pg_temp.as_member(3);
select is((select count(*) from public.forms where title = 'Înalt #1233i')::integer, 0,
  'a Form above a manager''s Level stays out of their Forms list');
select is((select count(*) from public.form_responses where instance_id = pg_temp.i('Înalt A #1233i'))::integer, 1,
  'yet the manager reads the Responses on their own Announcement that carries it');
select is(jsonb_array_length(public.form_instance_view(pg_temp.i('Înalt A #1233i'))->'questions'), 2,
  'with its questions');
select throws_ok(
  $$ insert into public.announcements (title, body, group_id, form_id)
     values ('Înalt al meu #1233i', 'Text', pg_temp.g('Grup A #1233i'), pg_temp.f('Înalt #1233i')) $$,
  'PT404', 'form_not_found', 'and placing that Form themselves is refused');
reset role;

-- ==================== 7. Closing never before the instance was made ====================
-- now() is when the closing transaction began. An instance another
-- transaction placed and committed after that has a later created_at, and a
-- closed_at of now() would break form_instances_closed_at_ck (23514). Here
-- created_at moves to the wall clock: later than this transaction's now(),
-- never later than the closing update's updated_at (form_instances_updated_at_ck,
-- stamped with clock_timestamp()), as in the race itself.

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_id) values
  ('Șters târziu #1233i', 'Text', pg_temp.g('Grup A #1233i'), pg_temp.f('Separat #1233i')),
  ('Scos târziu #1233i',  'Text', pg_temp.g('Grup A #1233i'), pg_temp.f('Separat #1233i'));
reset role;
select pg_temp.keep('Șters târziu', pg_temp.i('Șters târziu #1233i'));
select pg_temp.keep('Scos târziu', pg_temp.i('Scos târziu #1233i'));
update public.form_instances set created_at = clock_timestamp()
 where id in (pg_temp.k('Șters târziu'), pg_temp.k('Scos târziu'));
select ok((pg_temp.instance(pg_temp.k('Șters târziu'))).created_at > now()
          and (pg_temp.instance(pg_temp.k('Scos târziu'))).created_at > now(),
  'two separate instances made after this transaction began');

select pg_temp.as_member(3);
select lives_ok($$ delete from public.announcements where title = 'Șters târziu #1233i' $$,
  'deleting an Announcement closes an instance made after the deleting transaction began');
select lives_ok($$ update public.announcements set form_id = null where title = 'Scos târziu #1233i' $$,
  'so does taking the Form off an Announcement');
reset role;
select is((pg_temp.instance(pg_temp.k('Șters târziu'))).closed_at,
          (pg_temp.instance(pg_temp.k('Șters târziu'))).created_at,
  'the deleted Announcement''s instance is closed when it was made, never before');
select is((pg_temp.instance(pg_temp.k('Scos târziu'))).closed_at,
          (pg_temp.instance(pg_temp.k('Scos târziu'))).created_at,
  'and so is the one taken off');

select * from finish();
rollback;
