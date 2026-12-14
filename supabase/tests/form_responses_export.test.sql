-- #1278 (ruling R70, spec 2026-12-14-form-responses-download-design.md
-- section A): the read behind the download of a Form's Responses.
--
-- Sections:
--   1. a loc: every reader kind gets exactly the Responses it reads, and
--      nobody else gets any (a Member's own Response opens nothing);
--   2. the whole Form: its writers, BC and the Moderator, nobody else;
--   3. what comes back: the Form, its questions with earlier wordings, the
--      locuri and the Responses with their answers;
--   4. a closed loc and an archived Form;
--   5. Presence: who was taken off an Event's list, only for those who read it.
--
-- Fixture prefix 12780000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(61);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12780000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 a BCE with no position, 4 the Responsible of Echipa
-- (writes its Forms), 5 and 7 members of Echipa who answer, 6 the Manager of
-- Sub (below Echipa: manages an item there, writes none of Echipa's Forms),
-- 8 claimless, 9 a BCE who is also Echipa's second Responsible.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1278@test.local' from generate_series(1, 9) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1278 ' || n, 'member.' || n || '.1278@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 3 then 'bce' when 9 then 'bce' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
from generate_series(1, 9) n;

insert into public.groups (name, category, min_level) values ('Dep #1278', 'department', 0);
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.groups (name, category, min_level, parent_id) values
  ('Echipa #1278', 'team', 0, pg_temp.g('Dep #1278'));
insert into public.groups (name, category, min_level, parent_id) values
  ('Sub #1278', 'project', 0, pg_temp.g('Echipa #1278'));
insert into public.group_members (group_id, member_id, group_role, position_title) values
  (pg_temp.g('Echipa #1278'), pg_temp.u(4), 'responsible', 'Coordonator'),
  (pg_temp.g('Echipa #1278'), pg_temp.u(9), 'responsible', 'Coordonator adjunct'),
  (pg_temp.g('Echipa #1278'), pg_temp.u(5), 'member', null),
  (pg_temp.g('Echipa #1278'), pg_temp.u(7), 'member', null),
  (pg_temp.g('Sub #1278'),    pg_temp.u(5), 'member', null),
  (pg_temp.g('Sub #1278'),    pg_temp.u(6), 'manager', null);

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 3 then '{"member_role":"bce","member_level":5}'
    when 9 then '{"member_role":"bce","member_level":5}'
    when 8 then '{}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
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
create function pg_temp.r(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.resources where title = p_title
$$;
create function pg_temp.single(p_form text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.form_instances where form_id = pg_temp.f(p_form) and group_id is null
$$;
create function pg_temp.ann_loc(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select form_instance_id from public.announcements where title = p_title
$$;
-- Locuri kept by name, for after their item is gone.
create temp table kept (name text primary key, id bigint);
grant select, insert on kept to authenticated;
create function pg_temp.keep(p_name text, p_id bigint) returns void language sql security definer set search_path = '' as $$
  insert into pg_temp.kept values (p_name, p_id)
$$;
create function pg_temp.k(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from pg_temp.kept where name = p_name
$$;
-- The Responses the session reads on a loc (form_responses_read), and those
-- the download gives it, both as ids oldest first.
create function pg_temp.reads(p_instance bigint) returns bigint[] language sql stable as $$
  select coalesce(array_agg(id order by sent_at, id), '{}') from public.form_responses where instance_id = p_instance
$$;
create function pg_temp.reads_form(p_form text) returns bigint[] language sql stable as $$
  select coalesce(array_agg(response.id order by response.sent_at, response.id), '{}')
    from public.form_responses as response
    join public.form_instances as instance on instance.id = response.instance_id
   where instance.form_id = pg_temp.f(p_form)
$$;
create function pg_temp.gives(p_form text, p_instance bigint) returns bigint[] language sql stable as $$
  select coalesce(array_agg((response->>'id')::bigint order by ord), '{}')
    from jsonb_array_elements(public.form_responses_export(pg_temp.f(p_form), p_instance)->'responses')
         with ordinality as listed (response, ord)
$$;
create function pg_temp.answer_of(p_export jsonb, p_member uuid, p_question bigint) returns jsonb
language sql immutable as $$
  select answer
    from jsonb_array_elements(p_export->'responses') as response,
         jsonb_array_elements(response->'answers') as answer
   where (response->>'member_id')::uuid = p_member
     and (answer->>'question_id')::bigint = p_question
$$;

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
create function pg_temp.one_choice() returns jsonb language sql immutable as $$
  select '[{"type": "single_choice", "text": "Vii?", "required": true,
            "options": [{"label": "Da"}, {"label": "Nu"}]}]'::jsonb
$$;
create function pg_temp.first_option(p_form text) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('question_id', pg_temp.q(p_form, 1),
                                              'option_ids', jsonb_build_array(pg_temp.o(p_form, 1, 1))))
$$;
create function pg_temp.required_only(p_choice integer) returns jsonb language sql stable as $$
  select jsonb_build_array(
    jsonb_build_object('question_id', pg_temp.q('FE #1278', 1), 'text', 'Doar atât'),
    jsonb_build_object('question_id', pg_temp.q('FE #1278', 3),
                       'option_ids', jsonb_build_array(pg_temp.o('FE #1278', 3, p_choice))))
$$;

-- Echipa's Forms, written by its Responsible; the Organization's, by BC.
select pg_temp.as_member(4);
select public.create_form('FE #1278', null, 'separate', 0, pg_temp.all_types(), pg_temp.g('Echipa #1278'));
select public.create_form('FS #1278', null, 'single', 0, pg_temp.one_choice(), pg_temp.g('Echipa #1278'));
select public.create_resource(pg_temp.g('Echipa #1278'), 'RE #1278', null, null, pg_temp.f('FE #1278'));
select public.create_resource(pg_temp.g('Echipa #1278'), 'RS #1278', null, null, pg_temp.f('FS #1278'));
select pg_temp.as_member(1);
select public.create_form('FO #1278', null, 'separate', 0, pg_temp.one_choice());
-- Echipa's separate Form on a Resource of Sub, which Sub's Manager manages.
select public.create_resource(pg_temp.g('Sub #1278'), 'RSub #1278', null, null, pg_temp.f('FE #1278'));
-- BC's OSUBB-wide Announcement, published at once (R68 point 12: BCE reads its loc).
insert into public.announcements (title, body, group_id, audience, form_id)
values ('AO #1278', 'Text', pg_temp.org(), 'org', pg_temp.f('FO #1278'));
reset role;
select pg_temp.keep('E', (select form_instance_id from public.resources where title = 'RE #1278'));
select pg_temp.keep('Sub', (select form_instance_id from public.resources where title = 'RSub #1278'));
select pg_temp.keep('O', pg_temp.ann_loc('AO #1278'));

-- The answers: 5 answers everything on E (Mai multe variante sent out of
-- order), 7 the required ones; 5 answers Sub, the single set and O.
select pg_temp.as_member(5);
select public.send_form_response(pg_temp.k('E'), jsonb_build_array(
  jsonb_build_object('question_id', pg_temp.q('FE #1278', 1), 'text', 'Echipa'),
  jsonb_build_object('question_id', pg_temp.q('FE #1278', 2), 'text', 'Totul'),
  jsonb_build_object('question_id', pg_temp.q('FE #1278', 3), 'option_ids', jsonb_build_array(pg_temp.o('FE #1278', 3, 1))),
  jsonb_build_object('question_id', pg_temp.q('FE #1278', 4),
                     'option_ids', jsonb_build_array(pg_temp.o('FE #1278', 4, 3), pg_temp.o('FE #1278', 4, 1))),
  jsonb_build_object('question_id', pg_temp.q('FE #1278', 5), 'scale', 4)), null, null);
select public.send_form_response(pg_temp.k('Sub'), pg_temp.required_only(1), null, null);
select public.send_form_response(pg_temp.single('FS #1278'), pg_temp.first_option('FS #1278'),
                                 'resource', pg_temp.r('RS #1278'));
select public.send_form_response(pg_temp.k('O'), pg_temp.first_option('FO #1278'), null, null);
select pg_temp.as_member(7);
select public.send_form_response(pg_temp.k('E'), pg_temp.required_only(2), null, null);
reset role;
-- A question reworded after the first answer (update_form's record).
insert into public.form_wording_changes (question_id, field, previous_text, changed_at)
values (pg_temp.q('FE #1278', 1), 'text', 'Numele vechi', '2026-12-01T10:00:00Z');

-- ==================== 1. A loc ====================

select has_function('public', 'form_responses_export', array['bigint', 'bigint']);
select function_privs_are('public', 'form_responses_export', array['bigint', 'bigint'], 'anon', array[]::text[],
  'nobody signed out downloads anything');

select pg_temp.as_member(4);
select is(cardinality(pg_temp.gives('FE #1278', pg_temp.k('E'))), 2, 'a Form''s writer gets both Responses of a loc');
select is(pg_temp.gives('FE #1278', pg_temp.k('E')), pg_temp.reads(pg_temp.k('E')),
  'exactly those Răspunsuri shows them, oldest first');
select is(pg_temp.gives('FE #1278', pg_temp.k('Sub')), pg_temp.reads(pg_temp.k('Sub')),
  'and a loc on an item below, which they read as the Form''s writer');
select is(pg_temp.gives('FS #1278', pg_temp.single('FS #1278')), pg_temp.reads(pg_temp.single('FS #1278')),
  'and the single set, which only the Form''s writers read');

select pg_temp.as_member(6);
select is(cardinality(pg_temp.gives('FE #1278', pg_temp.k('Sub'))), 1, 'an item''s manager gets the loc on their item');
select is(pg_temp.gives('FE #1278', pg_temp.k('Sub')), pg_temp.reads(pg_temp.k('Sub')), 'exactly what they read');
select throws_ok($$ select public.form_responses_export(pg_temp.f('FE #1278'), pg_temp.k('E')) $$,
  'PT404', 'form_instance_not_found', 'never another item''s loc of the same Form');

select pg_temp.as_member(1);
select is(pg_temp.gives('FE #1278', pg_temp.k('E')), pg_temp.reads(pg_temp.k('E')), 'BC gets any loc');
select pg_temp.as_member(2);
select is(pg_temp.gives('FO #1278', pg_temp.k('O')), pg_temp.reads(pg_temp.k('O')), 'so does the Moderator');

select pg_temp.as_member(3);
select is(cardinality(pg_temp.gives('FO #1278', pg_temp.k('O'))), 1,
  'BCE gets the loc of a published Organization Announcement (R68 point 12)');
select is(pg_temp.gives('FO #1278', pg_temp.k('O')), pg_temp.reads(pg_temp.k('O')), 'exactly what they read');
select throws_ok($$ select public.form_responses_export(pg_temp.f('FE #1278'), pg_temp.k('E')) $$,
  'PT404', 'form_instance_not_found', 'but not a Group''s loc they do not manage');

select pg_temp.as_member(5);
select is(cardinality(pg_temp.reads(pg_temp.k('E'))), 1, 'a Member who answered reads their own Response');
select throws_ok($$ select public.form_responses_export(pg_temp.f('FE #1278'), pg_temp.k('E')) $$,
  'PT404', 'form_instance_not_found', 'and downloads nothing through it');
select throws_ok($$ select public.form_responses_export(pg_temp.f('FS #1278'), pg_temp.single('FS #1278')) $$,
  'PT404', 'form_instance_not_found', 'nor through their answer to a single set');

select pg_temp.as_member(8);
select throws_ok($$ select public.form_responses_export(pg_temp.f('FE #1278'), pg_temp.k('E')) $$,
  'PT404', 'form_not_found', 'without organization claims, nothing');

select pg_temp.as_member(1);
select throws_ok($$ select public.form_responses_export(pg_temp.f('FS #1278'), pg_temp.k('E')) $$,
  'PT404', 'form_instance_not_found', 'a loc of another Form is refused, even for BC');
select throws_ok($$ select public.form_responses_export(-1, null) $$,
  'PT404', 'form_not_found', 'an unknown Form is refused');
select throws_ok($$ select public.form_responses_export(null, null) $$,
  'PT404', 'form_not_found', 'and no Form at all');
reset role;

-- ==================== 2. The whole Form ====================

select pg_temp.as_member(4);
select is(jsonb_array_length(public.form_responses_export(pg_temp.f('FE #1278'))->'locs'), 2,
  'a Form''s writer gets the whole Form: both locuri');
select is(pg_temp.gives('FE #1278', null), pg_temp.reads_form('FE #1278'), 'and every Response on them');
select is(cardinality(pg_temp.gives('FE #1278', null)), 3, 'three in all');

select pg_temp.as_member(6);
select throws_ok($$ select public.form_responses_export(pg_temp.f('FE #1278')) $$,
  'PT404', 'form_not_found', 'an item''s manager never gets the whole Form, though they read a loc of it');
select pg_temp.as_member(3);
select throws_ok($$ select public.form_responses_export(pg_temp.f('FO #1278')) $$,
  'PT404', 'form_not_found', 'nor does BCE, who reads a loc but does not write the Form');

select pg_temp.as_member(1);
select is(pg_temp.gives('FO #1278', null), pg_temp.reads_form('FO #1278'), 'BC gets any whole Form');
select pg_temp.as_member(2);
select is(cardinality(pg_temp.gives('FE #1278', null)), 3, 'so does the Moderator');
reset role;

-- ==================== 3. What comes back ====================

create temp table got (export jsonb);
grant select, insert on got to authenticated;
select pg_temp.as_member(4);
insert into pg_temp.got select public.form_responses_export(pg_temp.f('FE #1278'), pg_temp.k('E'));
select is((select export->'form'->>'title' from pg_temp.got), 'FE #1278', 'the Form''s title');
select is((select export->'form'->>'instance_mode' from pg_temp.got), 'separate', 'and its kind');
select is((select array_agg(question->>'type' order by ord) from pg_temp.got,
                  jsonb_array_elements(export->'questions') with ordinality as listed (question, ord)),
  array['short_text', 'long_text', 'single_choice', 'multiple_choice', 'scale'],
  'the questions in order, with their types');
select is((select export->'questions'->4->>'scale_min_label' || '/' || (export->'questions'->4->>'scale_max_label')
             from pg_temp.got), 'Deloc/Foarte', 'a scale''s end labels');
select is((select array_agg(option->>'label' order by ord) from pg_temp.got,
                  jsonb_array_elements(export->'questions'->3->'options') with ordinality as listed (option, ord)),
  array['Atelierele', 'Pauzele', 'Oamenii'], 'a question''s options in order');
select is((select export->'questions'->0->'reworded'->0->>'previous_text' from pg_temp.got), 'Numele vechi',
  'a question''s earlier wording');
select ok((select (export->'questions'->0->>'required')::boolean from pg_temp.got), 'whether it is required');
select is((select export->'locs'->0->>'label' from pg_temp.got), 'RE #1278', 'the loc, named after its item');
select is((select jsonb_array_length(export->'responses') from pg_temp.got), 2, 'its two Responses');
select is((select pg_temp.answer_of(export, pg_temp.u(5), pg_temp.q('FE #1278', 1))->>'text' from pg_temp.got),
  'Echipa', 'a text answer');
select is((select (pg_temp.answer_of(export, pg_temp.u(5), pg_temp.q('FE #1278', 5))->>'scale')::integer from pg_temp.got),
  4, 'a scale answer, as a number');
select is((select pg_temp.answer_of(export, pg_temp.u(5), pg_temp.q('FE #1278', 4))->'option_ids' from pg_temp.got),
  jsonb_build_array(pg_temp.o('FE #1278', 4, 1), pg_temp.o('FE #1278', 4, 3)),
  'a Mai multe variante answer, in the options'' order whatever order it was sent in');
select is((select pg_temp.answer_of(export, pg_temp.u(7), pg_temp.q('FE #1278', 2)) from pg_temp.got), null::jsonb,
  'a question left unanswered is absent');
select is((select response->>'role_at' from pg_temp.got, jsonb_array_elements(export->'responses') as response
            where (response->>'member_id')::uuid = pg_temp.u(5)), 'voluntar', 'the Role held when answering');
select is((select export->'responses'->0->'groups_at' from pg_temp.got), 'null'::jsonb,
  'a separate loc records no Groups');
select pg_temp.as_member(4);
select is(public.form_responses_export(pg_temp.f('FS #1278'), pg_temp.single('FS #1278'))->'responses'->0
            ->'groups_at' @> jsonb_build_array(jsonb_build_object('id', pg_temp.g('Echipa #1278'), 'name', 'Echipa #1278')),
  true, 'a single set names the Groups the Member belonged to then');
select is(public.form_responses_export(pg_temp.f('FS #1278'), pg_temp.single('FS #1278'))->'responses'->0->>'via_label',
  'RS #1278', 'and the item it came through');
reset role;

-- ==================== 4. Closed and archived ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.delete_resource(pg_temp.r('RE #1278')) $$, 'the item goes, its loc closes');
select is(pg_temp.gives('FE #1278', pg_temp.k('E')), pg_temp.reads(pg_temp.k('E')),
  'the Form''s writer still gets the closed loc');
select lives_ok($$ select public.archive_form(pg_temp.f('FE #1278')) $$, 'the writer archives the Form');
select is(cardinality(pg_temp.gives('FE #1278', null)), 3, 'and still gets the whole Form from the archive');
select pg_temp.as_member(6);
select throws_ok($$ select public.form_responses_export(pg_temp.f('FE #1278'), pg_temp.k('Sub')) $$,
  'PT404', 'form_instance_not_found', 'an archived Form''s loc is no longer its item manager''s');
reset role;


-- ==================== 5. Presence ====================
-- A Form of Echipa carried by the Presence of an Event of Sub that only Level
-- 6 sees: Echipa's Responsibles (4 at level 1, 9 a BCE at level 5) still read
-- the loc's Responses as the Form's writers, but not the Event's list of those
-- present (event_presence_entries_read, whose events_read check holds even
-- at level 5). 5 was taken off that list, 7 was not.
select pg_temp.as_member(4);
select public.create_form('FP #1278', null, 'separate', 0, pg_temp.one_choice(), pg_temp.g('Echipa #1278'));
reset role;
insert into public.events (title, type, starts_at, group_id, created_by, min_level)
values ('EV #1278', 'activitate', now() - interval '1 hour', pg_temp.g('Sub #1278'), pg_temp.u(1), 6);
insert into public.form_instances (form_id, group_id, label)
values (pg_temp.f('FP #1278'), pg_temp.g('Sub #1278'), 'EV #1278');
select pg_temp.keep('P', (select id from public.form_instances where label = 'EV #1278'));
create function pg_temp.ev() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.events where title = 'EV #1278'
$$;
insert into public.event_presence (event_id, form_instance_id, form_open_until)
values (pg_temp.ev(), pg_temp.k('P'), now() + interval '6 days');
insert into public.event_presence_entries (event_id, member_id, removed_at, removed_by)
values (pg_temp.ev(), pg_temp.u(5), now(), pg_temp.u(1)),
       (pg_temp.ev(), pg_temp.u(7), null, null);
insert into public.form_responses (instance_id, member_id, role_at)
values (pg_temp.k('P'), pg_temp.u(5), 'voluntar'), (pg_temp.k('P'), pg_temp.u(7), 'voluntar');
create function pg_temp.removed_of(p_export jsonb, p_member uuid) returns jsonb language sql immutable as $$
  select response->'presence_removed'
    from jsonb_array_elements(p_export->'responses') as response
   where (response->>'member_id')::uuid = p_member
$$;

select pg_temp.as_member(1);
create temp table presence_bc as select public.form_responses_export(pg_temp.f('FP #1278'), pg_temp.k('P')) as export;
select is((select export->'locs'->0->'presence_readable' from presence_bc), 'true'::jsonb,
  'BC reads the Event''s list of those present, so the loc says so');
select is((select pg_temp.removed_of(export, pg_temp.u(5)) from presence_bc), 'true'::jsonb,
  'and the Response of a Member taken off it is marked');
select is((select pg_temp.removed_of(export, pg_temp.u(7)) from presence_bc), 'false'::jsonb,
  'and one still on it is not');

select pg_temp.as_member(4);
create temp table presence_writer as select public.form_responses_export(pg_temp.f('FP #1278'), pg_temp.k('P')) as export;
select is((select jsonb_array_length(export->'responses') from presence_writer), 2,
  'the Form''s writer reads both Responses of the Presence loc');
select is((select count(*)::integer from public.event_presence_entries where event_id = pg_temp.ev()), 0,
  'but not the Event''s list of those present, above their Level');
select is((select export->'locs'->0->'presence_readable' from presence_writer), 'false'::jsonb,
  'so the loc says the list is not theirs to read');
select is((select pg_temp.removed_of(export, pg_temp.u(5)) from presence_writer), 'null'::jsonb,
  'and who was taken off is not known to them, never "not taken off"');
select pg_temp.as_member(9);
create temp table presence_bce as select public.form_responses_export(pg_temp.f('FP #1278'), pg_temp.k('P')) as export;
select is((select jsonb_array_length(export->'responses') from presence_bce), 2,
  'a BCE who writes the Form reads both Responses too');
select is((select export->'locs'->0->'presence_readable' from presence_bce), 'false'::jsonb,
  'but level 5 does not read the list of an Event above their Level');
select is((select pg_temp.removed_of(export, pg_temp.u(5)) from presence_bce), 'null'::jsonb,
  'so the mark stays unknown to them as well');
select is((select pg_temp.removed_of(public.form_responses_export(pg_temp.f('FS #1278'), pg_temp.single('FS #1278')), pg_temp.u(5))),
  'null'::jsonb, 'off a Presence loc a Response carries no Presence mark');
reset role;

select * from finish();
rollback;
