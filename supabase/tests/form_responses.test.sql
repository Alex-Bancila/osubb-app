-- #1233 (ruling R67, spec 2026-11-16 section A, decisions 3, 7, 8, 22):
-- sending a Form Response, once and for good, and stopping and resuming
-- an instance's answers.
--
-- Sections:
--   1. malformed for every caller;
--   2. who answers: a live Member who reads an item carrying the instance;
--   3. each answer fits its question;
--   4. a Response, once: role_at, its answers, the second send refused;
--   5. a single instance: groups_at, the item it came through, its title
--      kept after the item is deleted;
--   6. stopping and resuming answers;
--   7. an archived Form, its Responses with it.
--
-- Fixture prefix 12332000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(81);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12332000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 Group Manager of Dep, 4 a Voluntar in Dep, in a
-- Project under a Department they are not in and in an archived Group, 5 a
-- Voluntar in no Group, 6 claimless, 7 an inactive Voluntar still in Dep,
-- 8 a Voluntar Activ in Dep.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1233r@test.local' from generate_series(1, 8) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1233r ' || n, 'member.' || n || '.1233r@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 8 then 'activ' else 'voluntar' end)::public.member_role,
  (case n when 7 then 'inactiv' else 'activ' end)::public.member_status
from generate_series(1, 8) n;

insert into public.groups (name, category, min_level) values
  ('Dep #1233r', 'department', 0),
  ('Părinte #1233r', 'department', 0);
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
insert into public.groups (name, category, min_level, parent_id) values
  ('Proiect #1233r', 'project', 0, pg_temp.g('Părinte #1233r'));
insert into public.groups (name, category, min_level, status) values
  ('Arhivat #1233r', 'department', 0, 'archived');
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g('Dep #1233r'),     pg_temp.u(3), 'manager'),
  (pg_temp.g('Dep #1233r'),     pg_temp.u(4), 'member'),
  (pg_temp.g('Proiect #1233r'), pg_temp.u(4), 'member'),
  (pg_temp.g('Arhivat #1233r'), pg_temp.u(4), 'member'),
  (pg_temp.g('Dep #1233r'),     pg_temp.u(7), 'member'),
  (pg_temp.g('Dep #1233r'),     pg_temp.u(8), 'member');

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 6 then '{}'
    when 8 then '{"member_role":"activ","member_level":2}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
create function pg_temp.a(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.announcements where title = p_title
$$;
create function pg_temp.i(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select form_instance_id from public.announcements where title = p_title
$$;
create function pg_temp.single(p_form text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.form_instances where form_id = pg_temp.f(p_form) and group_id is null
$$;
create function pg_temp.q(p_form text, p_position integer) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.form_questions where form_id = pg_temp.f(p_form) and position = p_position
$$;
create function pg_temp.o(p_form text, p_question integer, p_position integer) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.form_question_options
   where question_id = pg_temp.q(p_form, p_question) and position = p_position
$$;
create function pg_temp.response(p_member integer, p_instance bigint) returns public.form_responses
language sql stable security definer set search_path = '' as $$
  select * from public.form_responses where member_id = pg_temp.u(p_member) and instance_id = p_instance
$$;
create function pg_temp.instance(p_id bigint) returns public.form_instances
language sql stable security definer set search_path = '' as $$
  select * from public.form_instances where id = p_id
$$;
create function pg_temp.missing() returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(max(id), 0) + 1000 from public.form_instances
$$;

-- 'Toate': 1 Răspuns scurt (required), 2 Paragraf, 3 O singură variantă
-- (required), 4 Mai multe variante, 5 Scală.
create function pg_temp.all_types() returns jsonb language sql immutable as $$
  select '[
    {"type": "short_text",      "text": "Numele echipei", "required": true},
    {"type": "long_text",       "text": "Ce a mers bine?"},
    {"type": "single_choice",   "text": "Ai mai participa?", "required": true,
     "options": [{"label": "Da"}, {"label": "Nu"}]},
    {"type": "multiple_choice", "text": "Ce ți-a plăcut?",
     "options": [{"label": "Atelierele"}, {"label": "Pauzele"}, {"label": "Oamenii"}]},
    {"type": "scale",           "text": "Cât de util a fost?",
     "scale_min_label": "Deloc", "scale_max_label": "Foarte"}
  ]'::jsonb
$$;
-- The two required answers of 'Toate'.
create function pg_temp.required_only() returns jsonb language sql stable as $$
  select jsonb_build_array(
    jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', 'Echipa'),
    jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 3), 'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 3, 1))))
$$;
-- The required answers of 'Toate' with one more answer.
create function pg_temp.plus(p_answer jsonb) returns jsonb language sql stable as $$
  select pg_temp.required_only() || jsonb_build_array(p_answer)
$$;
create function pg_temp.unic() returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('question_id', pg_temp.q('Unic #1233r', 1),
                                              'option_ids', jsonb_build_array(pg_temp.o('Unic #1233r', 1, 1))))
$$;

select pg_temp.as_member(1);
select public.create_form('Toate #1233r', null, 'separate', 0, pg_temp.all_types());
select public.create_form('Unic #1233r', null, 'single', 0,
  '[{"type": "single_choice", "text": "Ai venit?", "required": true, "options": [{"label": "Da"}, {"label": "Nu"}]}]');
select public.create_form('Altul #1233r', null, 'separate', 0,
  '[{"type": "short_text", "text": "Altceva?"}]');
reset role;

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_id) values
  ('Anunț #1233r',     'Text', pg_temp.g('Dep #1233r'), pg_temp.f('Toate #1233r')),
  ('Unic Dep #1233r',  'Text', pg_temp.g('Dep #1233r'), pg_temp.f('Unic #1233r'));
reset role;
select pg_temp.as_member(1);
insert into public.announcements (title, body, group_id, form_id) values
  ('Unic Proiect #1233r', 'Text', pg_temp.g('Proiect #1233r'), pg_temp.f('Unic #1233r'));
reset role;

-- ==================== 1. Malformed for every caller ====================

select pg_temp.as_member(6);
select throws_ok($$ select public.send_form_response(null, '[]', null, null) $$,
  'PT400', 'invalid_form_instance', 'a null instance is malformed, judged before who calls');
reset role;
select pg_temp.as_member(4);
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), 'announcement', null) $$,
  'PT400', 'invalid_via', 'an item kind without its id is malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), 'task', 1) $$,
  'PT400', 'invalid_via', 'an item kind other than an Announcement or a Resource is malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), '{}', null, null) $$,
  'PT400', 'invalid_answers', 'answers that are not a list are malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', 'Din nou')), null, null) $$,
  'PT400', 'invalid_answers', 'a question answered twice is malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 5), 'scale', 3, 'text', 'Trei')), null, null) $$,
  'PT400', 'invalid_answers', 'two values in one answer are malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 5), 'scale', 6)), null, null) $$,
  'PT400', 'invalid_answers', 'a scale above 5 is malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 5), 'scale', 2.5)), null, null) $$,
  'PT400', 'invalid_answers', 'a scale that is not a whole number is malformed');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 2), 'text', repeat('a', 4001))), null, null) $$,
  'PT400', 'answer_too_long', 'a text above 4000 characters is too long');

-- ==================== 2. Who answers ====================

select throws_ok(format('select public.send_form_response(%s, %L, null, null)',
    pg_temp.missing(), pg_temp.required_only()),
  'PT404', 'form_instance_not_found', 'an instance that does not exist is not found');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(),
                                                     'announcement', pg_temp.a('Unic Dep #1233r')) $$,
  'PT404', 'form_instance_not_found', 'a separate instance answered through another Announcement is not found');
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1233r'), pg_temp.unic(), null, null) $$,
  'PT404', 'form_instance_not_found', 'a single instance needs the item it is answered through');
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1233r'), pg_temp.unic(),
                                                     'announcement', pg_temp.a('Anunț #1233r')) $$,
  'PT404', 'form_instance_not_found', 'and an item that does not carry it is not found');
reset role;
select pg_temp.as_member(6);
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), null, null) $$,
  'PT404', 'form_instance_not_found', 'a claimless caller answers nothing');
reset role;
select pg_temp.as_member(7);
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), null, null) $$,
  'PT404', 'form_instance_not_found', 'nor does an inactive Member still in the Group');
reset role;
select pg_temp.as_member(5);
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), null, null) $$,
  'PT404', 'form_instance_not_found', 'a Member who does not read the Announcement does not find its Form');
reset role;
select pg_temp.as_member(4);
select throws_ok($$ insert into public.form_responses (instance_id, member_id, role_at)
                   values (pg_temp.i('Anunț #1233r'), pg_temp.u(4), 'voluntar') $$,
  '42501', null, 'a Response is never written directly');

-- ==================== 3. Each answer fits its question ====================

select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Altul #1233r', 1), 'text', 'Altceva')), null, null) $$,
  'PT400', 'invalid_answers', 'a question of another Form is refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    jsonb_build_array(
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', 'Echipa'),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 3),
                         'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 3, 1), pg_temp.o('Toate #1233r', 3, 2)))),
    null, null) $$,
  'PT400', 'invalid_answers', 'two options for O singură variantă are refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 4),
                                    'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 3, 2)))), null, null) $$,
  'PT400', 'invalid_answers', 'an option of another question is refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 4), 'text', 'Atelierele')), null, null) $$,
  'PT400', 'invalid_answers', 'a text for a choice question is refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 2), 'scale', 4)), null, null) $$,
  'PT400', 'invalid_answers', 'a scale for a text question is refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    pg_temp.plus(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 5), 'text', 'Patru')), null, null) $$,
  'PT400', 'invalid_answers', 'a text for a Scală is refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    jsonb_build_array(
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', repeat('a', 401)),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 3), 'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 3, 1)))),
    null, null) $$,
  'PT400', 'answer_too_long', 'a Răspuns scurt above 400 characters is too long');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    jsonb_build_array(jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', 'Echipa')), null, null) $$,
  'PT400', 'answer_required', 'a required question left unanswered is refused');
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    jsonb_build_array(
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', '   '),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 3), 'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 3, 1)))),
    null, null) $$,
  'PT400', 'answer_required', 'a blank text is no answer');
select is((select count(*) from public.form_responses)::integer, 0,
  'no refused send left a Response');

-- ==================== 4. A Response, once ====================

select lives_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'),
    jsonb_build_array(
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 1), 'text', '  Echipa  '),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 2), 'text', 'Totul'),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 3), 'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 3, 2))),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 4),
                         'option_ids', jsonb_build_array(pg_temp.o('Toate #1233r', 4, 1), pg_temp.o('Toate #1233r', 4, 3))),
      jsonb_build_object('question_id', pg_temp.q('Toate #1233r', 5), 'scale', 4)),
    'announcement', pg_temp.a('Anunț #1233r')) $$,
  'a Member of the Group answers every question, naming the Announcement');
reset role;
select is(array[(pg_temp.response(4, pg_temp.i('Anunț #1233r'))).role_at::text,
                (pg_temp.response(4, pg_temp.i('Anunț #1233r'))).groups_at::text,
                (pg_temp.response(4, pg_temp.i('Anunț #1233r'))).via_announcement_id::text,
                (pg_temp.response(4, pg_temp.i('Anunț #1233r'))).via_label],
  array['voluntar', null, null, null],
  'a separate instance''s Response records the Role held, and no Groups or item');
select results_eq(
  format($$ select q.position, a.text, a.scale, o.position
              from public.form_answers as a
              join public.form_questions as q on q.id = a.question_id
              left join public.form_question_options as o on o.id = a.option_id
             where a.response_id = %s
             order by q.position, o.position $$, (pg_temp.response(4, pg_temp.i('Anunț #1233r'))).id),
  $$ values (1, 'Echipa'::text, null::integer, null::integer), (2, 'Totul', null, null), (3, null, null, 2),
            (4, null, null, 1), (4, null, null, 3), (5, null, 4, null) $$,
  'every answer is stored, a text trimmed, one row per option chosen');
select pg_temp.as_member(4);
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), null, null) $$,
  'PT409', 'form_already_answered', 'a second send is refused');
select is(public.form_instance_view(pg_temp.i('Anunț #1233r'))->'can_answer', 'false'::jsonb,
  'the Member is told they can no longer answer');
select is(jsonb_array_length(public.form_instance_view(pg_temp.i('Anunț #1233r'))->'own_response'->'answers'), 5,
  'and reads back their own answers');
select is(public.form_instance_view(pg_temp.i('Anunț #1233r'))->'response_count', 'null'::jsonb,
  'but no count of everyone''s');
select throws_ok($$ update public.form_answers set text = 'Alta' where text = 'Totul' $$,
  '42501', null, 'a Response is final: its answers are never changed');
select throws_ok($$ delete from public.form_responses $$,
  '42501', null, 'nor is it withdrawn');
reset role;
select pg_temp.as_member(8);
select is(public.form_instance_view(pg_temp.i('Anunț #1233r'))->'can_answer', 'true'::jsonb,
  'another Member of the Group may still answer');
reset role;

-- ==================== 5. A single instance ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.send_form_response(pg_temp.single('Unic #1233r'), pg_temp.unic(),
                                                    'announcement', pg_temp.a('Unic Proiect #1233r')) $$,
  'a Member answers a single instance through a Project''s Announcement');
select throws_ok($$ select public.send_form_response(pg_temp.single('Unic #1233r'), pg_temp.unic(),
                                                     'announcement', pg_temp.a('Unic Dep #1233r')) $$,
  'PT409', 'form_already_answered', 'once per instance, whatever item they come through');
reset role;
select is((pg_temp.response(4, pg_temp.single('Unic #1233r'))).groups_at,
  array[pg_temp.g('Dep #1233r'), pg_temp.g('Proiect #1233r')],
  'groups_at names the Department and the Project they belong to, not the Group above the Project nor an archived Group');
select is(array[(pg_temp.response(4, pg_temp.single('Unic #1233r'))).via_announcement_id::text,
                (pg_temp.response(4, pg_temp.single('Unic #1233r'))).via_label],
  array[pg_temp.a('Unic Proiect #1233r')::text, 'Unic Proiect #1233r'],
  'and the Response names the Announcement it came through, by id and by title');

select pg_temp.as_member(8);
select lives_ok($$ select public.send_form_response(pg_temp.single('Unic #1233r'), pg_temp.unic(),
                                                    'announcement', pg_temp.a('Unic Dep #1233r')) $$,
  'another Member answers it through the Department''s Announcement');
reset role;
select is(array[(pg_temp.response(8, pg_temp.single('Unic #1233r'))).role_at::text,
                (pg_temp.response(8, pg_temp.single('Unic #1233r'))).groups_at::text],
  array['activ', array[pg_temp.g('Dep #1233r')]::text],
  'their Response records their own Role and Groups');

select pg_temp.as_member(3);
delete from public.announcements where title = 'Unic Dep #1233r';
reset role;
select is(array[(pg_temp.response(8, pg_temp.single('Unic #1233r'))).via_announcement_id::text,
                (pg_temp.response(8, pg_temp.single('Unic #1233r'))).via_label],
  array[null, 'Unic Dep #1233r'],
  'after the Announcement is deleted, the Response still names it by title');
select is((pg_temp.instance(pg_temp.single('Unic #1233r'))).closed_at, null,
  'and the single instance stays open');
select pg_temp.as_member(1);
select is((select jsonb_agg(item->>'label' order by item->>'label')
             from jsonb_array_elements(public.form_instance_results(pg_temp.single('Unic #1233r'))->'items') as item),
  '["Unic Dep #1233r", "Unic Proiect #1233r"]'::jsonb,
  'BC reads the single instance''s counts per item, a deleted item by its title');
reset role;

-- ==================== 6. Stopping and resuming answers ====================

select pg_temp.as_member(4);
select throws_ok($$ select public.stop_form_answers(pg_temp.i('Anunț #1233r')) $$,
  '42501', 'form_answers_forbidden', 'a Member who does not manage the Announcement cannot stop its answers');
reset role;
select pg_temp.as_member(6);
select throws_ok($$ select public.stop_form_answers(pg_temp.i('Anunț #1233r')) $$,
  '42501', 'form_answers_forbidden', 'nor can a claimless caller');
select throws_ok($$ select public.stop_form_answers(null) $$,
  'PT400', 'invalid_form_instance', 'a null instance is malformed, judged before who calls');
reset role;
select pg_temp.as_member(3);
select lives_ok($$ select public.stop_form_answers(pg_temp.i('Anunț #1233r')) $$,
  'the Announcement''s manager stops its answers');
select isnt((pg_temp.instance(pg_temp.i('Anunț #1233r'))).answers_stopped_at, null,
  'the instance records when');
select throws_ok($$ select public.stop_form_answers(pg_temp.i('Anunț #1233r')) $$,
  'PT409', 'form_answers_stopped', 'stopping twice is refused');
select is(public.form_instance_view(pg_temp.i('Anunț #1233r'))->'can_manage_answers', 'true'::jsonb,
  'the manager is told they manage its answers');
reset role;
select pg_temp.as_member(8);
select throws_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), null, null) $$,
  'PT409', 'form_closed', 'a stopped instance takes no answer');
select is(public.form_instance_view(pg_temp.i('Anunț #1233r'))->'can_answer', 'false'::jsonb,
  'and the Member is told so');
reset role;
select pg_temp.as_member(3);
select lives_ok($$ select public.resume_form_answers(pg_temp.i('Anunț #1233r')) $$,
  'the manager resumes them');
select throws_ok($$ select public.resume_form_answers(pg_temp.i('Anunț #1233r')) $$,
  'PT409', 'form_answers_not_stopped', 'resuming answers that run is refused');
select throws_ok($$ select public.stop_form_answers(pg_temp.single('Unic #1233r')) $$,
  '42501', 'form_answers_forbidden', 'a single instance''s answers are not a Group Manager''s to stop');
reset role;
select pg_temp.as_member(8);
select lives_ok($$ select public.send_form_response(pg_temp.i('Anunț #1233r'), pg_temp.required_only(), null, null) $$,
  'a resumed instance takes answers again');
reset role;

select pg_temp.as_member(1);
select lives_ok($$ select public.stop_form_answers(pg_temp.single('Unic #1233r')) $$,
  'BC stops a single instance''s answers');
select throws_ok(format('select public.stop_form_answers(%s)', pg_temp.missing()),
  'PT404', 'form_instance_not_found', 'an unknown instance is not found');
reset role;
select pg_temp.as_member(2);
select lives_ok($$ select public.resume_form_answers(pg_temp.single('Unic #1233r')) $$,
  'and the Moderator resumes them');
reset role;

create temp table closed_instance as select pg_temp.i('Anunț #1233r') as id;
grant select on closed_instance to authenticated;
select pg_temp.as_member(3);
update public.announcements set form_id = null where title = 'Anunț #1233r';
select throws_ok($$ select public.send_form_response((select id from closed_instance), pg_temp.required_only(), null, null) $$,
  'PT409', 'form_closed', 'a closed instance takes no answer');
reset role;
select pg_temp.as_member(1);
select throws_ok($$ select public.stop_form_answers((select id from closed_instance)) $$,
  'PT409', 'form_closed', 'nor are its answers stopped');
reset role;

-- ==================== 7. An archived Form, its Responses with it ====================
-- 2026-12-04: none of its locuri takes an answer and only BC and the
-- Moderator read their Responses; nothing is written to the locuri, so
-- unarchiving brings each back as it was.

create function pg_temp.altul() returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('question_id', pg_temp.q('Altul #1233r', 1), 'text', 'Da'))
$$;
select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_id) values
  ('Arhivă #1233r', 'Text', pg_temp.g('Dep #1233r'), pg_temp.f('Altul #1233r'));
reset role;
select pg_temp.as_member(8);
select lives_ok($$ select public.send_form_response(pg_temp.i('Arhivă #1233r'), pg_temp.altul(), null, null) $$,
  'a Member answers the Form before it is archived');
reset role;
select pg_temp.as_member(1);
select public.archive_form(pg_temp.f('Altul #1233r'));
reset role;

select pg_temp.as_member(4);
select throws_ok($$ select public.send_form_response(pg_temp.i('Arhivă #1233r'), pg_temp.altul(), null, null) $$,
  'PT409', 'form_archived', 'an archived Form''s loc takes no answer');
select is(public.form_instance_view(pg_temp.i('Arhivă #1233r'))->'can_answer', 'false'::jsonb,
  'and the Member is told so');
select isnt(public.form_instance_view(pg_temp.i('Arhivă #1233r'))->'form'->>'archived_at', null,
  'with when the Form was archived');
reset role;
select pg_temp.as_member(5);
select throws_ok($$ select public.send_form_response(pg_temp.i('Arhivă #1233r'), pg_temp.altul(), null, null) $$,
  'PT404', 'form_instance_not_found', 'a Member who could not answer it anyway hears not found, never that it is archived');
reset role;

select pg_temp.as_member(3);
select is(public.form_instance_view(pg_temp.i('Arhivă #1233r'))->'can_read_responses', 'false'::jsonb,
  'the Announcement''s manager no longer reads its Responses');
select is((select count(*)::integer from public.form_responses where instance_id = pg_temp.i('Arhivă #1233r')),
  0, 'nor through the table');
select ok(not exists (select 1 from public.form_instance_list() where instance_id = pg_temp.i('Arhivă #1233r')),
  'and the loc leaves their list');
reset role;
select pg_temp.as_member(1);
select is(public.form_instance_view(pg_temp.i('Arhivă #1233r'))->'can_read_responses', 'true'::jsonb,
  'BC reads them in the archive');
select is(public.form_instance_view(pg_temp.i('Arhivă #1233r'))->'can_manage_answers', 'false'::jsonb,
  'but stops or resumes nothing there');
select isnt((select form_archived_at from public.form_instance_list() where instance_id = pg_temp.i('Arhivă #1233r')), null,
  'BC''s list marks the loc archived');
select is((select form_archived_at from public.form_instance_list() where instance_id = pg_temp.single('Unic #1233r')), null,
  'and leaves an active Form''s loc unmarked');
select is((pg_temp.instance(pg_temp.i('Arhivă #1233r'))).closed_at, null, 'nothing is written to the loc');
reset role;

select pg_temp.as_member(2);
select lives_ok($$ select public.unarchive_form(pg_temp.f('Altul #1233r')) $$, 'the Moderator brings the Form back');
reset role;
select pg_temp.as_member(3);
select is(public.form_instance_view(pg_temp.i('Arhivă #1233r'))->'can_read_responses', 'true'::jsonb,
  'its manager reads the Responses again');
select is((select response_count from public.form_instance_list() where instance_id = pg_temp.i('Arhivă #1233r')),
  1, 'the answer sent before the archiving among them');
reset role;
select pg_temp.as_member(4);
select lives_ok($$ select public.send_form_response(pg_temp.i('Arhivă #1233r'), pg_temp.altul(), null, null) $$,
  'and the loc takes answers again');
reset role;

select * from finish();
rollback;
