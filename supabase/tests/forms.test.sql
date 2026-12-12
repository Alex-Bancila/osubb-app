-- #1232 (ruling R67, spec 2026-11-16 section A): Forms on the server --
-- writing a Form, its Minimum Level, its limits, its lock at the first
-- Response and its wording history, archive and delete.
--
-- Sections:
--   1. the write rule: only live level >= 6, every refusal form_manage_forbidden;
--   2. the kind and a single Form's one instance; 2b. a change of kind and
--      a placing serialize (#1231, two sessions over committed fixtures);
--   3. who reads a Form: a Group Manager or Responsible anywhere, BC and the
--      Moderator, at or above its Minimum Level; an archived one only at 6;
--   4. every limit, with its boundary passing;
--   5. the lock: an edit before the first Response keeps nothing; after it
--      only wording passes, each change kept with its date, and every
--      structural change is form_locked;
--   6. Duplică;
--   7. archive and unarchive;
--   8. delete: with and without Responses, with an item on an instance;
--   9. BC's state read, and nothing for anyone else;
--  10. a Group holding a Form Instance stays;
--  11. the kind changes until the Form is placed or answered (#1231);
--  12. where each Form is placed: form_states' places (#1231).
--
-- Responses are inserted directly by the owner: send_form_response is #1233's.
-- Fixture prefix 12320000-0000-0000-0000-0000000000NN; section 2b's committed
-- fixtures 12310000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(163);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12320000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 BCE with no Group position, 4 a Voluntar who is a
-- Group Manager, 5 a Voluntar Activ who is a Group Responsible, 6 a Voluntar
-- with no position, 7 an inactive BC, 8 claimless, 9 an inactive Voluntar
-- still holding a Group Manager row.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1232@test.local' from generate_series(1, 9) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1232 ' || n, 'member.' || n || '.1232@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 3 then 'bce' when 5 then 'activ'
          when 7 then 'bc' else 'voluntar' end)::public.member_role,
  (case n when 7 then 'inactiv' when 9 then 'inactiv' else 'activ' end)::public.member_status
from generate_series(1, 9) n;

insert into public.groups (name, category, min_level) values ('Grup #1232', 'department', 0);
create function pg_temp.g() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = 'Grup #1232'
$$;
insert into public.group_members (group_id, member_id, group_role, position_title) values
  (pg_temp.g(), pg_temp.u(4), 'manager',     null),
  (pg_temp.g(), pg_temp.u(5), 'responsible', 'Responsabil #1232'),
  (pg_temp.g(), pg_temp.u(9), 'manager',     null);

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 3 then '{"member_role":"bce","member_level":5}'
    when 5 then '{"member_role":"activ","member_level":2}'
    when 7 then '{"member_role":"bc","member_level":6}'
    when 8 then '{}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.form_id(p_title text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
-- R69 (#1269): the Group every Form written here belongs to.
create function pg_temp.org() returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
-- The questions of this suite's own Forms, looked up as the owner: a seeded
-- database's Forms (seed.sql's R67 demo) stay outside the counts below.
create function pg_temp.suite_question_ids() returns bigint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(question.id), '{}'::bigint[])
    from public.form_questions as question
    join public.forms as form on form.id = question.form_id
   where form.title like '%#1232'
$$;
create function pg_temp.snap(p_form bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.form_questions_snapshot(p_form, true)
$$;
create function pg_temp.wordings(p_form bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*)
    from public.form_wording_changes as change
    left join public.form_questions as question on question.id = change.question_id
    left join public.form_question_options as option on option.id = change.option_id
    left join public.form_questions as option_question on option_question.id = option.question_id
   where coalesce(question.form_id, option_question.form_id) = p_form
$$;

create function pg_temp.one() returns jsonb language sql immutable as $$
  select '[{"type": "short_text", "text": "Ce?"}]'::jsonb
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

-- ==================== 1. The write rule ====================

select pg_temp.as_member(1);
select lives_ok(
  $$ select public.create_form('Feedback #1232', 'După atelier.', 'separate', 0, pg_temp.all_types()) $$,
  'a BC member creates a Form with one question of each type');
reset role;
select results_eq(
  $$ select question.type, question.required,
            (select count(*)::integer from public.form_question_options as option
              where option.question_id = question.id)
       from public.form_questions as question
      where question.form_id = pg_temp.form_id('Feedback #1232')
      order by question.position $$,
  $$ values ('short_text', true, 0), ('long_text', false, 0), ('single_choice', true, 2),
            ('multiple_choice', false, 3), ('scale', false, 0) $$,
  'its five questions keep their order, types, Obligatoriu and options');
select is(
  (select array[scale_min_label, scale_max_label] from public.form_questions
    where form_id = pg_temp.form_id('Feedback #1232') and type = 'scale'),
  array['Deloc', 'Foarte'],
  'the scale keeps both end labels');
select is((select created_by from public.forms where id = pg_temp.form_id('Feedback #1232')), pg_temp.u(1),
  'created_by is the caller, never an argument');

select pg_temp.as_member(2);
select lives_ok(
  $$ select public.create_form('Moderator #1232', null, 'single', 6, pg_temp.one()) $$,
  'the Moderator creates a Form too');

reset role;
select pg_temp.as_member(4);
select throws_ok(
  $$ select public.create_form('Manager #1232', null, 'separate', 0, pg_temp.one()) $$,
  '42501', 'form_manage_forbidden', 'a Group Manager below level 6 cannot create a Form');
select throws_ok(
  $$ select public.create_form('ab', null, 'separate', 0, pg_temp.one()) $$,
  'PT400', 'title_too_short', 'a malformed Form is refused as malformed before the gate, for every caller');
select throws_ok(
  format('select public.update_form(%s, %L, null, 0, %L)', pg_temp.form_id('Feedback #1232'), 'Altul #1232', pg_temp.one()),
  '42501', 'form_manage_forbidden', 'a Group Manager cannot update a Form');
select throws_ok(format('select public.duplicate_form(%s)', pg_temp.form_id('Feedback #1232')),
  '42501', 'form_manage_forbidden', 'nor duplicate it');
select throws_ok(format('select public.archive_form(%s)', pg_temp.form_id('Feedback #1232')),
  '42501', 'form_manage_forbidden', 'nor archive it');
select throws_ok(format('select public.unarchive_form(%s)', pg_temp.form_id('Feedback #1232')),
  '42501', 'form_manage_forbidden', 'nor unarchive it');
select throws_ok(format('select public.delete_form(%s)', pg_temp.form_id('Feedback #1232')),
  '42501', 'form_manage_forbidden', 'nor delete it');

reset role;
select pg_temp.as_member(3);
select throws_ok(
  $$ select public.create_form('BCE #1232', null, 'separate', 0, pg_temp.one()) $$,
  '42501', 'form_manage_forbidden', 'a BCE cannot create a Form');
reset role;
select pg_temp.as_member(7);
select throws_ok(
  $$ select public.create_form('Inactiv #1232', null, 'separate', 0, pg_temp.one()) $$,
  '42501', 'form_manage_forbidden', 'an inactive BC still holding a level-6 token cannot create a Form');
reset role;
select pg_temp.as_member(8);
select throws_ok(
  $$ select public.create_form('Fără drepturi #1232', null, 'separate', 0, pg_temp.one()) $$,
  '42501', 'form_manage_forbidden', 'a claimless caller cannot create a Form');
reset role;
set local role anon;
select throws_ok(
  $$ select public.create_form('Anon #1232', null, 'separate', 0, '[{"type": "short_text", "text": "Ce?"}]') $$,
  '42501', null, 'anon cannot execute create_form');
reset role;

select pg_temp.as_member(1);
select throws_ok(
  $$ insert into public.forms (title, instance_mode, created_by) values ('Direct #1232', 'separate', auth.uid()) $$,
  '42501', 'permission denied for table forms', 'even BC writes no Form directly: the commands are the only write path');
reset role;
select is(
  array(select t || ':' || p
          from unnest(array['forms', 'form_questions', 'form_question_options', 'form_wording_changes',
                            'form_instances', 'form_responses', 'form_answers']) as t,
               unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p
         where has_table_privilege('authenticated', 'public.' || t, p)
            or has_table_privilege('anon', 'public.' || t, p)
            or has_table_privilege('service_role', 'public.' || t, p)),
  '{}'::text[],
  'no client role holds a write privilege on any of the seven Form tables');
select is(
  array(select s || ':' || r
          from unnest(array['forms', 'form_questions', 'form_question_options', 'form_wording_changes',
                            'form_instances', 'form_responses', 'form_answers']) as t,
               lateral (select t || '_id_seq' as s) as seq,
               unnest(array['anon', 'authenticated', 'service_role']) as r
         where has_sequence_privilege(r, 'public.' || s, 'usage')
            or has_sequence_privilege(r, 'public.' || s, 'select')
            or has_sequence_privilege(r, 'public.' || s, 'update')),
  '{}'::text[],
  'nor any privilege on their id sequences: only the definer bodies draw ids');

-- ==================== 2. The kind ====================

select results_eq(
  $$ select count(*)::integer, bool_and(group_id is null and label is null)
       from public.form_instances where form_id = pg_temp.form_id('Moderator #1232') $$,
  $$ values (1, true) $$,
  'a single Form gets its one instance with it, with no Group and no label');
select is((select count(*)::integer from public.form_instances where form_id = pg_temp.form_id('Feedback #1232')), 0,
  'a separate Form has no instance until it is placed');
select is(
  pg_catalog.pg_get_function_arguments('public.update_form(bigint, text, text, integer, jsonb, text, bigint)'::regprocedure),
  'p_form_id bigint, p_title text, p_description text, p_min_level integer, p_questions jsonb, p_instance_mode text DEFAULT NULL::text, p_group_id bigint DEFAULT NULL::bigint',
  'update_form takes the kind, then the Group (R69), each defaulting to null: an installed app that sends five arguments still saves (#1231)');
select throws_ok(
  format('insert into public.form_instances (form_id) values (%s)', pg_temp.form_id('Moderator #1232')),
  '23505', null, 'a single Form never has a second instance (form_instances_single_uidx)');

-- ==================== 2b. A change of kind and a placing serialize (#1231) ====================
-- Two sessions over committed fixtures (prefix 12310000-...), so this runs
-- before section 8 creates a table referencing form_instances: that DDL holds
-- a lock on form_instances until this suite ends, and every placing writes
-- there. Both sessions are one BC member, through test-only bridges that call
-- the public commands; the Forms sit at level 6, out of every other
-- section's reach, and are gone before section 3 reads.

create extension if not exists dblink with schema extensions;
select extensions.dblink_connect('forms_1231_setup', format(
  'host=db.supabase.internal port=5432 dbname=%L user=postgres password=postgres', current_database()));
select extensions.dblink_exec('forms_1231_setup', 'set lock_timeout = ''2s''');
select extensions.dblink_exec('forms_1231_setup', $setup$
  drop function if exists public.test_1231_kind(text, text);
  drop function if exists public.test_1231_place(text);
  delete from public.resources where title like 'Race % #1231';
  delete from public.form_instances
   where form_id in (select id from public.forms where title like 'Race % #1231');
  delete from public.forms where title like 'Race % #1231';
  delete from public.groups where name = 'Race #1231';
  delete from auth.users where id = '12310000-0000-0000-0000-000000000001';
  insert into auth.users (id, email) values ('12310000-0000-0000-0000-000000000001', 'bc.race.1231@test.local');
  insert into public.profiles (id, full_name, email, role, status)
  values ('12310000-0000-0000-0000-000000000001', 'Race BC #1231', 'bc.race.1231@test.local', 'bc', 'activ');
  insert into public.groups (name, category, min_level) values ('Race #1231', 'department', 0);
  insert into public.forms (title, instance_mode, min_level, created_by, group_id) values
    ('Race kind first #1231',    'separate', 6, '12310000-0000-0000-0000-000000000001',
     (select id from public.groups where is_organization)),
    ('Race placing first #1231', 'separate', 6, '12310000-0000-0000-0000-000000000001',
     (select id from public.groups where is_organization));
  insert into public.form_questions (form_id, position, type, text)
  select id, 1, 'short_text', 'Ce?' from public.forms where title like 'Race % #1231';
  -- Test-only callable bridges, never a production grant.
  create function public.test_1231_kind(p_title text, p_mode text) returns text
  language plpgsql security definer set search_path = '' as $$
  declare
    v_form public.forms%rowtype;
  begin
    select * into v_form from public.forms where title = p_title;
    return (public.update_form(v_form.id, v_form.title, v_form.description, v_form.min_level,
                               private.form_questions_snapshot(v_form.id, true), p_mode)).instance_mode;
  -- Any refusal comes back as text, so a wrong one fails an assertion by name.
  exception when others then
    return sqlstate || ':' || sqlerrm;
  end;
  $$;
  create function public.test_1231_place(p_title text) returns text
  language sql security definer set search_path = '' as $$
    select (public.create_resource((select id from public.groups where name = 'Race #1231'),
                                   'Race resursă ' || p_title, null, null,
                                   (select id from public.forms where title = p_title), 6)).form_instance_id::text
  $$;
  revoke execute on function public.test_1231_kind(text, text), public.test_1231_place(text)
    from public, anon, authenticated, service_role;
  grant execute on function public.test_1231_kind(text, text), public.test_1231_place(text) to authenticated;
$setup$);

select pg_temp.test_login('12310000-0000-0000-0000-000000000001', '{"member_role":"bc","member_level":6}');
reset role;

-- A: the kind changes, held until A commits. B: a placing of the same Form.
create temp table race1231_kind as select * from pg_temp.test_race(
  $$ select public.test_1231_kind('Race kind first #1231', 'single') $$,
  $$ select public.test_1231_place('Race kind first #1231') $$);
select is((select result_a from race1231_kind), 'single', 'a Form nobody placed changes from separate to single');
select ok((select b_waited from race1231_kind), 'a placing of that Form meanwhile waits for the change of kind');
select ok(
  (select instance.group_id is null and form.instance_mode = 'single'
     from public.form_instances as instance
     join public.forms as form on form.id = instance.form_id
    where instance.id = (select result_b::bigint from race1231_kind)),
  'and then lands on the Form''s one single instance, never on a separate one of the old kind');

-- A: a placing, held until A commits. B: a change of kind of the same Form.
create temp table race1231_place as select * from pg_temp.test_race(
  $$ select public.test_1231_place('Race placing first #1231') $$,
  $$ select public.test_1231_kind('Race placing first #1231', 'single') $$);
select ok((select b_waited from race1231_place), 'a change of kind waits for a placing in flight');
select is((select result_b from race1231_place), 'PT409:form_kind_locked',
  'and is then refused: the Form is placed (PT409 form_kind_locked)');
select results_eq(
  $$ select form.instance_mode, instance.group_id is not null and instance.closed_at is null
       from public.forms as form
       join public.form_instances as instance on instance.form_id = form.id
      where form.title = 'Race placing first #1231' $$,
  $$ values ('separate', true) $$,
  'the Form stays separate, with the open loc the placing made');

select pg_temp.test_clear_jwt();
select extensions.dblink_exec('forms_1231_setup', $cleanup$
  drop function public.test_1231_kind(text, text);
  drop function public.test_1231_place(text);
  delete from public.resources where title like 'Race % #1231';
  delete from public.form_instances
   where form_id in (select id from public.forms where title like 'Race % #1231');
  delete from public.forms where title like 'Race % #1231';
  delete from public.groups where name = 'Race #1231';
  delete from auth.users where id = '12310000-0000-0000-0000-000000000001';
$cleanup$);
select extensions.dblink_disconnect('forms_1231_setup');

-- ==================== 3. Who reads a Form ====================

select pg_temp.as_member(1);
select lives_ok($$ select public.create_form('Nivel 3 #1232', null, 'separate', 3, pg_temp.one()) $$,
  'BC creates a Form for Voluntari cu Drept de Vot and above');
select lives_ok($$ select public.create_form('Arhivat #1232', null, 'separate', 0, pg_temp.one()) $$,
  'and one it will archive');
select lives_ok(format('select public.archive_form(%s)', pg_temp.form_id('Arhivat #1232')),
  'BC archives it');

create function pg_temp.visible_forms() returns text[] language sql as $$
  select coalesce(array_agg(title order by title), '{}') from public.forms where title like '%#1232'
$$;

select is(pg_temp.visible_forms(),
  array['Arhivat #1232', 'Feedback #1232', 'Moderator #1232', 'Nivel 3 #1232'],
  'BC reads every Form, the archived one and one at level 6 included');
reset role;
select pg_temp.as_member(4);
select is(pg_temp.visible_forms(), array['Feedback #1232'],
  'a Group Manager at level 1 reads the Forms at or below their Level, never one above it or an archived one');
select is(
  (select count(*)::integer from public.form_questions where id = any (pg_temp.suite_question_ids())),
  (select count(*)::integer from public.form_questions where form_id = pg_temp.form_id('Feedback #1232')),
  'the Group Manager reads the questions of that Form only');
select is((select count(*)::integer from public.form_question_options
            where question_id = any (pg_temp.suite_question_ids())), 5,
  'and its five options, nothing of a Form above their Level');
reset role;
select pg_temp.as_member(5);
select is(pg_temp.visible_forms(), array['Feedback #1232'],
  'a Group Responsible at level 2 reads the same: Nivel 3 stays above them');
reset role;
select pg_temp.as_member(6);
select is(pg_temp.visible_forms(), '{}'::text[], 'a Voluntar with no Group position reads no Form');
reset role;
select pg_temp.as_member(3);
select is(pg_temp.visible_forms(), '{}'::text[], 'nor does a BCE with no Group position');
reset role;
select pg_temp.as_member(9);
select is(pg_temp.visible_forms(), '{}'::text[], 'nor an inactive Member still holding a Group Manager row');
reset role;
select pg_temp.as_member(8);
select is(pg_temp.visible_forms(), '{}'::text[], 'nor a claimless caller');
reset role;
select pg_temp.as_member(2);
select is(pg_temp.visible_forms(),
  array['Arhivat #1232', 'Feedback #1232', 'Moderator #1232', 'Nivel 3 #1232'],
  'the Moderator reads every Form');
reset role;

-- ==================== 4. The limits ====================

select pg_temp.as_member(1);
select throws_ok($$ select public.create_form('   ', null, 'separate', 0, pg_temp.one()) $$,
  'PT400', 'title_required', 'a blank title is refused');
select throws_ok($$ select public.create_form('ab', null, 'separate', 0, pg_temp.one()) $$,
  'PT400', 'title_too_short', 'a title has at least 3 characters');
select throws_ok(format('select public.create_form(%L, null, %L, 0, %L)', repeat('a', 241), 'separate', pg_temp.one()),
  'PT400', 'title_too_long', 'a title has at most 240 characters');
select throws_ok(format('select public.create_form(%L, %L, %L, 0, %L)', 'Lung #1232', repeat('d', 2001), 'separate', pg_temp.one()),
  'PT400', 'form_description_too_long', 'a description has at most 2000 characters');
select throws_ok($$ select public.create_form('Fel #1232', null, 'both', 0, pg_temp.one()) $$,
  'PT400', 'invalid_form_instance_mode', 'the kind is separate or single');
select throws_ok($$ select public.create_form('Nivel #1232', null, 'separate', 4, pg_temp.one()) $$,
  'PT400', 'invalid_form_min_level', 'the Minimum Level is on the ladder (there is no level 4)');
select throws_ok($$ select public.create_form('Nivel #1232', null, 'separate', 9, pg_temp.one()) $$,
  'PT400', 'invalid_form_min_level', 'and no Form sits above BC');
select throws_ok($$ select public.create_form('Gol #1232', null, 'separate', 0, '[]') $$,
  'PT400', 'questions_required', 'a Form has at least one question');
select throws_ok($$ select public.create_form('Obiect #1232', null, 'separate', 0, '{"type": "short_text"}') $$,
  'PT400', 'invalid_questions', 'the questions are a list');
select throws_ok(
  format('select public.create_form(%L, null, %L, 0, %L)', 'Multe #1232', 'separate',
         (select jsonb_agg(jsonb_build_object('type', 'short_text', 'text', 'Întrebarea ' || n))
            from generate_series(1, 51) as n)),
  'PT400', 'too_many_questions', 'a Form has at most 50 questions');
select throws_ok($$ select public.create_form('Tip #1232', null, 'separate', 0, '[{"type": "date", "text": "Când?"}]') $$,
  'PT400', 'invalid_question_type', 'only the five question types');
select throws_ok($$ select public.create_form('Text #1232', null, 'separate', 0, '[{"type": "short_text", "text": "  "}]') $$,
  'PT400', 'question_text_required', 'a question has words');
select throws_ok(
  format('select public.create_form(%L, null, %L, 0, %L)', 'Text #1232', 'separate',
         jsonb_build_array(jsonb_build_object('type', 'short_text', 'text', repeat('q', 601)))),
  'PT400', 'question_text_too_long', 'a question has at most 600 characters');
select throws_ok(
  $$ select public.create_form('Unu #1232', null, 'separate', 0,
       '[{"type": "single_choice", "text": "Care?", "options": [{"label": "Doar una"}]}]') $$,
  'PT400', 'too_few_options', 'a choice question has at least 2 options');
select throws_ok(
  format('select public.create_form(%L, null, %L, 0, %L)', 'Variante #1232', 'separate',
         jsonb_build_array(jsonb_build_object('type', 'multiple_choice', 'text', 'Care?',
           'options', (select jsonb_agg(jsonb_build_object('label', 'Varianta ' || n)) from generate_series(1, 21) as n)))),
  'PT400', 'too_many_options', 'and at most 20');
select throws_ok(
  $$ select public.create_form('Opțiune #1232', null, 'separate', 0,
       '[{"type": "single_choice", "text": "Care?", "options": [{"label": "Da"}, {"label": " "}]}]') $$,
  'PT400', 'option_label_required', 'an option has words');
select throws_ok(
  format('select public.create_form(%L, null, %L, 0, %L)', 'Opțiune #1232', 'separate',
         jsonb_build_array(jsonb_build_object('type', 'single_choice', 'text', 'Care?',
           'options', jsonb_build_array(jsonb_build_object('label', 'Da'), jsonb_build_object('label', repeat('o', 241)))))),
  'PT400', 'option_label_too_long', 'an option has at most 240 characters');
select throws_ok(
  $$ select public.create_form('Dublură #1232', null, 'separate', 0,
       '[{"type": "single_choice", "text": "Care?", "options": [{"label": "Da"}, {"label": " da "}]}]') $$,
  'PT400', 'duplicate_option_label', 'two options of one question never read alike');
select throws_ok(
  $$ select public.create_form('Opțiuni #1232', null, 'separate', 0,
       '[{"type": "short_text", "text": "Ce?", "options": [{"label": "Da"}, {"label": "Nu"}]}]') $$,
  'PT400', 'invalid_questions', 'only a choice question has options');
select throws_ok(
  format('select public.create_form(%L, null, %L, 0, %L)', 'Scală #1232', 'separate',
         jsonb_build_array(jsonb_build_object('type', 'scale', 'text', 'Cât?', 'scale_min_label', repeat('s', 81)))),
  'PT400', 'scale_label_too_long', 'a scale end label has at most 80 characters');
select throws_ok(
  $$ select public.create_form('Etichete #1232', null, 'separate', 0,
       '[{"type": "short_text", "text": "Ce?", "scale_min_label": "Deloc"}]') $$,
  'PT400', 'invalid_questions', 'only a scale has end labels');
select throws_ok(
  $$ select public.create_form('Id #1232', null, 'separate', 0, '[{"id": 1, "type": "short_text", "text": "Ce?"}]') $$,
  'PT400', 'invalid_question_id', 'a new Form names no existing question');
select lives_ok(
  format('select public.create_form(%L, %L, %L, 0, %L)', repeat('t', 240), repeat('d', 2000), 'separate',
         (select jsonb_agg(q order by n)
            from (select n, case n
                    when 1 then jsonb_build_object('type', 'short_text', 'text', repeat('q', 600))
                    when 2 then jsonb_build_object('type', 'multiple_choice', 'text', 'Care?',
                      'options', (select jsonb_agg(jsonb_build_object('label', repeat('o', 238) || lpad(m::text, 2, '0')))
                                    from generate_series(1, 20) as m))
                    when 3 then jsonb_build_object('type', 'scale', 'text', 'Cât?',
                      'scale_min_label', repeat('s', 80), 'scale_max_label', repeat('S', 80))
                    else jsonb_build_object('type', 'long_text', 'text', 'Întrebarea ' || n) end as q
                    from generate_series(1, 50) as n) as listed)),
  'every limit passes at its boundary: a 240-character title, a 2000-character description, 50 questions, a 600-character question, 20 options of 240 characters, 80-character scale labels');
select lives_ok($$ select public.create_form('abc', null, 'separate', 0, pg_temp.one()) $$,
  'and a 3-character title');
select throws_ok($$ select public.update_form(null, 'Nul #1232', null, 0, pg_temp.one()) $$,
  'PT400', 'invalid_form', 'update_form names a Form');
select throws_ok($$ select public.update_form(-1, 'Lipsă #1232', null, 0, pg_temp.one()) $$,
  'PT404', 'form_not_found', 'an unknown Form is not found');
-- An id is honoured only where it belongs: another Form's question, or another
-- question's option, is refused and nothing of the other Form moves.
select throws_ok(
  format('select public.update_form(%s, %L, null, 3, %L)', pg_temp.form_id('Nivel 3 #1232'), 'Nivel 3 #1232',
         jsonb_build_array(pg_temp.snap(pg_temp.form_id('Feedback #1232'))->0)),
  'PT400', 'invalid_question_id', 'update_form never takes another Form''s question');
select throws_ok(
  format('select public.update_form(%s, %L, %L, 0, %L)', pg_temp.form_id('Feedback #1232'), 'Feedback #1232', 'După atelier.',
         (select jsonb_set(s, '{2,options,0,id}', s->3->'options'->0->'id')
            from (select pg_temp.snap(pg_temp.form_id('Feedback #1232')) as s) as current_form)),
  'PT400', 'invalid_option_id', 'nor another question''s option');
select is(pg_temp.snap(pg_temp.form_id('Feedback #1232'))->0->>'text', 'Numele echipei',
  'and the other Form''s question is untouched');
reset role;

-- The table holds each limit for any writer (constraints kit).
select throws_ok(
  format($$ insert into public.forms (title, instance_mode, created_by, group_id) values (%L, 'separate', %L, %s) $$, repeat('a', 241), pg_temp.u(1), pg_temp.org()),
  '23514', 'new row for relation "forms" violates check constraint "forms_title_length_ck"',
  'forms_title_length_ck holds the title to 240 characters');
select throws_ok(
  format($$ insert into public.forms (title, description, instance_mode, created_by, group_id) values ('Direct #1232', %L, 'separate', %L, %s) $$, repeat('d', 2001), pg_temp.u(1), pg_temp.org()),
  '23514', 'new row for relation "forms" violates check constraint "forms_description_length_ck"',
  'forms_description_length_ck holds the description to 2000');
select throws_ok(
  format($$ insert into public.form_questions (form_id, position, type, text) values (%s, 51, 'short_text', 'Ce?') $$, pg_temp.form_id('Feedback #1232')),
  '23514', 'new row for relation "form_questions" violates check constraint "form_questions_position_ck"',
  'form_questions_position_ck holds a Form to 50 questions');
select throws_ok(
  format($$ insert into public.form_questions (form_id, position, type, text) values (%s, 9, 'short_text', %L) $$, pg_temp.form_id('Feedback #1232'), repeat('q', 601)),
  '23514', 'new row for relation "form_questions" violates check constraint "form_questions_text_length_ck"',
  'form_questions_text_length_ck holds a question to 600');
select throws_ok(
  format($$ insert into public.form_question_options (question_id, position, label)
            select id, 9, %L from public.form_questions where form_id = %s and type = 'single_choice' $$,
         repeat('o', 241), pg_temp.form_id('Feedback #1232')),
  '23514', 'new row for relation "form_question_options" violates check constraint "form_question_options_label_length_ck"',
  'form_question_options_label_length_ck holds an option to 240');
select throws_ok(
  format($$ update public.form_questions set scale_max_label = %L where form_id = %s and type = 'scale' $$,
         repeat('s', 81), pg_temp.form_id('Feedback #1232')),
  '23514', 'new row for relation "form_questions" violates check constraint "form_questions_scale_label_length_ck"',
  'form_questions_scale_label_length_ck holds a scale end label to 80');

-- ==================== 5. The lock and the wording history ====================

select pg_temp.as_member(1);
select lives_ok($$ select public.create_form('Blocare #1232', null, 'separate', 0, pg_temp.all_types()) $$,
  'BC creates the Form the lock is tried on');
reset role;
create temp table lock1232 as select pg_temp.form_id('Blocare #1232') as form_id;
grant select on lock1232 to authenticated;

-- Before the first Response: any change, and nothing is kept.
select pg_temp.as_member(1);
select lives_ok(
  format('select public.update_form(%s, %L, null, 0, %L)', (select form_id from lock1232), 'Blocare #1232',
         jsonb_set(pg_temp.snap((select form_id from lock1232)), '{0,text}', '"Numele echipei tale"')),
  'before any Response a question is reworded');
select is(pg_temp.wordings((select form_id from lock1232)), 0::bigint,
  'and no earlier wording is kept: nobody has answered yet');

-- Reorder (the scale first), retype the paragraph, flip Obligatoriu, drop the
-- multiple choice, add an option and a question -- all in one save.
create temp table before1232 as
select (pg_temp.snap((select form_id from lock1232))->0->>'id')::bigint as short_id,
       (pg_temp.snap((select form_id from lock1232))->2->>'id')::bigint as choice_id,
       (pg_temp.snap((select form_id from lock1232))->4->>'id')::bigint as scale_id;
grant select on before1232 to authenticated;
select lives_ok(
  format('select public.update_form(%s, %L, null, 1, %L)', (select form_id from lock1232), 'Blocare #1232',
    (select jsonb_build_array(
       s->4,
       jsonb_set(jsonb_set(s->1, '{type}', '"short_text"'), '{required}', 'true'),
       jsonb_set(s->0, '{required}', 'false'),
       jsonb_set(s->2, '{options}', (s->2->'options') || '[{"id": null, "label": "Poate"}]'),
       '{"type": "long_text", "text": "Altceva?"}'::jsonb)
       from (select pg_temp.snap((select form_id from lock1232)) as s) as current_form)),
  'before any Response the questions are reordered, retyped, made optional or required, removed, added to, and its Minimum Level moved');
select results_eq(
  format($$ select id = %s, id = %s, id = %s, type, required,
                   (select count(*)::integer from public.form_question_options where question_id = question.id)
              from public.form_questions as question where form_id = %s order by position $$,
         (select scale_id from before1232), (select short_id from before1232), (select choice_id from before1232),
         (select form_id from lock1232)),
  $$ values (true,  false, false, 'scale',         false, 0),
            (false, false, false, 'short_text',    true,  0),
            (false, true,  false, 'short_text',    false, 0),
            (false, false, true,  'single_choice', true,  3),
            (false, false, false, 'long_text',     false, 0) $$,
  'every kept question keeps its id in its new place; the removed one is gone and the new one is added');
reset role;

-- The first Response, written as #1233's send_form_response will write it.
insert into public.form_instances (form_id, group_id, label)
values ((select form_id from lock1232), pg_temp.g(), 'Atelier #1232');
insert into public.form_responses (instance_id, member_id, role_at)
select id, pg_temp.u(6), 'voluntar' from public.form_instances where label = 'Atelier #1232';
select ok(private.form_has_responses((select form_id from lock1232)),
  'one Response on any instance locks the Form');

select pg_temp.as_member(1);
select lives_ok(
  format('select public.update_form(%s, %L, null, 1, %L)', (select form_id from lock1232), 'Blocare #1232',
         jsonb_set(pg_temp.snap((select form_id from lock1232)), '{2,text}', '"Numele echipei, din nou"')),
  'after the first Response a question''s text still changes');
reset role;
select results_eq(
  format($$ select change.field, change.previous_text, change.changed_at is not null
              from public.form_wording_changes as change
             where change.question_id = (select id from public.form_questions where form_id = %s and position = 3) $$,
         (select form_id from lock1232)),
  $$ values ('text', 'Numele echipei tale', true) $$,
  'and exactly one form_wording_changes row keeps its earlier text, with its date');

select pg_temp.as_member(1);
select lives_ok(
  format('select public.update_form(%s, %L, null, 1, %L)', (select form_id from lock1232), 'Blocare #1232',
         jsonb_set(pg_temp.snap((select form_id from lock1232)), '{3,options,0,label}', '"Da, sigur"')),
  'an option''s label changes after the lock');
reset role;
select results_eq(
  format($$ select change.field, change.previous_text from public.form_wording_changes as change
             where change.option_id = (select option.id from public.form_question_options as option
                                         join public.form_questions as question on question.id = option.question_id
                                        where question.form_id = %s and option.position = 1) $$,
         (select form_id from lock1232)),
  $$ values ('label', 'Da') $$,
  'and its earlier label is kept against the option');

select pg_temp.as_member(1);
select lives_ok(
  format('select public.update_form(%s, %L, null, 1, %L)', (select form_id from lock1232), 'Blocare #1232',
         jsonb_set(pg_temp.snap((select form_id from lock1232)), '{0,scale_min_label}', '"Puțin"')),
  'a scale''s end label changes after the lock');
reset role;
select results_eq(
  format($$ select change.field, change.previous_text from public.form_wording_changes as change
             where change.question_id = (select id from public.form_questions where form_id = %s and position = 1) $$,
         (select form_id from lock1232)),
  $$ values ('scale_min_label', 'Deloc') $$,
  'and its earlier label is kept as scale_min_label');

select pg_temp.as_member(1);
select lives_ok(
  format('select public.update_form(%s, %L, %L, 1, %L)', (select form_id from lock1232), 'Blocare redenumit #1232',
         'O descriere nouă.', pg_temp.snap((select form_id from lock1232))),
  'the title and the description change after the lock');
reset role;
select is(pg_temp.wordings((select form_id from lock1232)), 3::bigint,
  'and keep nothing: still the three earlier wordings');
select pg_temp.as_member(1);
select throws_ok(
  format('select public.update_form(%s, %L, %L, 3, %L)', (select form_id from lock1232), 'Blocare redenumit #1232',
         'O descriere nouă.', pg_temp.snap((select form_id from lock1232))),
  'PT409', 'form_locked', 'moving the Minimum Level after the first Response is PT409 form_locked: it is not wording');
reset role;

create function pg_temp.locked_change(p_questions jsonb) returns text language sql as $$
  select format('select public.update_form(%s, %L, %L, 1, %L)', (select form_id from lock1232),
                'Blocare redenumit #1232', 'O descriere nouă.', p_questions)
$$;
create temp table locked1232 as select pg_temp.snap((select form_id from lock1232)) as s;
grant select on locked1232 to authenticated;

select pg_temp.as_member(1);
select throws_ok(pg_temp.locked_change((select s || '[{"type": "short_text", "text": "Încă una?"}]' from locked1232)),
  'PT409', 'form_locked', 'adding a question after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change((select s - 4 from locked1232)),
  'PT409', 'form_locked', 'removing a question after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change((select jsonb_build_array(s->1, s->0, s->2, s->3, s->4) from locked1232)),
  'PT409', 'form_locked', 'reordering the questions after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change((select jsonb_set(s, '{4,type}', '"short_text"') from locked1232)),
  'PT409', 'form_locked', 'retyping a question after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change((select jsonb_set(s, '{4,required}', 'true') from locked1232)),
  'PT409', 'form_locked', 'changing Obligatoriu after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change((select jsonb_set(s, '{3,options}', (s->3->'options') || '[{"label": "Nicicând"}]') from locked1232)),
  'PT409', 'form_locked', 'adding an option after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change((select jsonb_set(s, '{3,options}', (s->3->'options') - 2) from locked1232)),
  'PT409', 'form_locked', 'removing an option after the first Response is PT409 form_locked');
select throws_ok(pg_temp.locked_change(
    (select jsonb_set(s, '{3,options}', jsonb_build_array(s->3->'options'->1, s->3->'options'->0, s->3->'options'->2)) from locked1232)),
  'PT409', 'form_locked', 'reordering the options after the first Response is PT409 form_locked');
reset role;

select pg_temp.as_member(4);
select is(
  (select count(*)::integer from public.form_wording_changes),
  3, 'a Group Manager who reads the Form reads its earlier wordings');
reset role;

-- ==================== 6. Duplică ====================

select pg_temp.as_member(1);
select is(
  (select title from public.duplicate_form((select form_id from lock1232))),
  'Blocare redenumit #1232', 'BC duplicates the locked Form under its title');
reset role;
create temp table copy1232 as
select max(id) as form_id from public.forms where title = 'Blocare redenumit #1232';
select is(private.form_questions_snapshot((select form_id from copy1232), false),
          private.form_questions_snapshot((select form_id from lock1232), false),
  'the copy asks the same questions, with the same options, in the same order');
select results_eq(
  format('select %s, instance_mode, min_level, archived_at is null, created_by from public.forms where id = %s',
         pg_temp.wordings((select form_id from copy1232)), (select form_id from copy1232)),
  format($$ values (0, 'separate', 1, true, %L::uuid) $$, pg_temp.u(1)),
  'with the same kind and Minimum Level, none of the earlier wordings, by its own author');
select ok(not private.form_has_responses((select form_id from copy1232)),
  'and it is not locked: it asks something different');
select pg_temp.as_member(1);
select lives_ok(format('select public.duplicate_form(%s)', pg_temp.form_id('Moderator #1232')),
  'a single Form is duplicated too');
reset role;
select is(
  (select count(*)::integer from public.form_instances as instance
     join public.forms as form on form.id = instance.form_id
    where form.title = 'Moderator #1232'),
  2, 'and the copy has its own single instance');

-- ==================== 7. Archive ====================

create temp table counts1232 as
select (select count(*) from public.form_instances where form_id = (select form_id from lock1232)) as instances,
       (select count(*) from public.form_responses) as responses;
select pg_temp.as_member(1);
select ok((select archived_at is not null from public.archive_form((select form_id from lock1232))),
  'BC archives a Form that has a Response');
reset role;
select results_eq(
  $$ select (select count(*) from public.form_instances where form_id = (select form_id from lock1232)),
            (select count(*) from public.form_responses) $$,
  $$ select instances, responses from counts1232 $$,
  'archiving leaves its instances and Responses untouched');
select pg_temp.as_member(1);
select throws_ok(format('select public.archive_form(%s)', (select form_id from lock1232)),
  'PT409', 'form_archived', 'an archived Form is not archived again');
select ok((select archived_at is null from public.unarchive_form((select form_id from lock1232))),
  'BC brings it back');
select throws_ok(format('select public.unarchive_form(%s)', (select form_id from lock1232)),
  'PT409', 'form_not_archived', 'an active Form is not unarchived');
reset role;

-- ==================== 8. Delete ====================

select pg_temp.as_member(1);
select throws_ok(format('select public.delete_form(%s)', (select form_id from lock1232)),
  'PT409', 'form_has_responses', 'a Form with a Response is not deleted');
reset role;

-- An item that carries an instance, as an Announcement will (#1233).
create table public.test_1232_items (form_instance_id bigint references public.form_instances (id));
insert into public.test_1232_items (form_instance_id)
select id from public.form_instances where form_id = pg_temp.form_id('Moderator #1232');

select pg_temp.as_member(1);
select results_eq(
  format('select locked, in_use from public.form_states() where form_id in (%s, %s) order by form_id',
         (select form_id from lock1232), pg_temp.form_id('Moderator #1232')),
  $$ values (false, true), (true, false) $$,
  'BC reads which Form is locked and which an item carries');
select throws_ok(format('select public.delete_form(%s)', pg_temp.form_id('Moderator #1232')),
  'PT409', 'form_in_use', 'a Form an item carries is not deleted');
reset role;
delete from public.test_1232_items;

select pg_temp.as_member(1);
select is((select id from public.delete_form(pg_temp.form_id('Moderator #1232'))), pg_temp.form_id('Moderator #1232'),
  'once no item carries it, a single Form nobody answered is deleted');
reset role;
select is(
  (select count(*)::integer from public.form_instances as instance
    where not exists (select 1 from public.forms as form where form.id = instance.form_id)),
  0, 'its instance went with it');

select pg_temp.as_member(1);
select lives_ok(format('select public.delete_form(%s)', pg_temp.form_id('Feedback #1232')),
  'a separate Form with no Response and no item is deleted');
reset role;
select is(
  (select count(*)::integer from public.form_questions as question
    where not exists (select 1 from public.forms as form where form.id = question.form_id)),
  0, 'its questions, options and wording history cascade with it');

-- The lock reads live: once the last Response goes, the Form is open again.
delete from public.form_responses
 where instance_id in (select id from public.form_instances where form_id = (select form_id from lock1232));
select pg_temp.as_member(1);
select lives_ok(pg_temp.locked_change((select s || '[{"type": "short_text", "text": "Încă una?"}]' from locked1232)),
  'with every Response gone the questions change freely again');
select lives_ok(format('select public.delete_form(%s)', (select form_id from lock1232)),
  'and the Form, carried by nothing, is deleted with its closed instance');
reset role;

-- ==================== 9. The state read, and the claimless ====================

select pg_temp.as_member(4);
select is((select count(*)::integer from public.form_states()), 0,
  'a Group Manager reads no Form''s state: nothing below BC tells its use across instances');
reset role;

-- A Response for the claimless sweep: their own row, which no limb may show.
insert into public.form_instances (form_id, group_id, label)
values (pg_temp.form_id('Nivel 3 #1232'), pg_temp.g(), 'Ședință #1232');
insert into public.form_responses (instance_id, member_id, role_at)
select id, pg_temp.u(8), 'voluntar' from public.form_instances where label = 'Ședință #1232';
insert into public.form_answers (response_id, question_id, text)
select response.id, question.id, 'Răspuns #1232'
  from public.form_responses as response
  join public.form_instances as instance on instance.id = response.instance_id
  join public.form_questions as question on question.form_id = instance.form_id
 where instance.label = 'Ședință #1232';

select pg_temp.as_member(1);
select results_eq(
  $$ select (select count(*)::integer from public.form_instances where label = 'Ședință #1232'),
            (select count(*)::integer from public.form_responses where member_id = pg_temp.u(8)),
            (select count(*)::integer from public.form_answers where text = 'Răspuns #1232') $$,
  $$ values (1, 1, 1) $$,
  'BC reads every instance, Response and answer');
reset role;
select pg_temp.as_member(4);
select results_eq(
  $$ select (select count(*)::integer from public.form_instances),
            (select count(*)::integer from public.form_responses),
            (select count(*)::integer from public.form_answers) $$,
  $$ values (0, 0, 0) $$,
  'a Group Manager reads no instance, Response or answer here (#1233 adds their item''s)');
reset role;
select pg_temp.as_member(8);
select results_eq(
  $$ select (select count(*)::integer from public.forms), (select count(*)::integer from public.form_questions),
            (select count(*)::integer from public.form_question_options), (select count(*)::integer from public.form_wording_changes),
            (select count(*)::integer from public.form_instances), (select count(*)::integer from public.form_responses),
            (select count(*)::integer from public.form_answers) $$,
  $$ values (0, 0, 0, 0, 0, 0, 0) $$,
  'a claimless caller reads none of the seven tables, their own Response included');
select is((select count(*)::integer from public.form_states()), 0, 'nor any Form''s state');
reset role;

-- ==================== 10. A Form Instance moves with a deleted Group ====================
-- 'Ședință #1232' sits on Grup #1232. Its Responses outlive their item.
-- R67 kept the Group for them (group_has_form_instances); since R69 decision
-- 6 (#1269) the instance moves to the nearest Group above that remains --
-- the Organization Group for this top-level one -- and never blocks.
create temp table seat_1232 as
  select instance.id,
         (select count(*)::integer from public.form_responses as response where response.instance_id = instance.id) as responses
    from public.form_instances as instance
   where instance.label = 'Ședință #1232';

select pg_temp.as_member(1);
select is((public.group_delete_preview(pg_temp.g())->>'form_instances')::integer, 1,
  'the delete preview counts the Form Instances placed in the Group');
select lives_ok(format('select public.delete_group(%s, %L)', pg_temp.g(), 'empty'),
  'an empty-mode delete of a Group holding a Form Instance goes ahead (R69)');
reset role;
select is((select count(*)::integer from public.groups where name = 'Grup #1232'), 0, 'the Group is gone');
select results_eq(
  $$ select instance.group_id, (select count(*)::integer from public.form_responses as response where response.instance_id = instance.id)
       from public.form_instances as instance join seat_1232 on seat_1232.id = instance.id $$,
  $$ select pg_temp.org(), responses from seat_1232 $$,
  'its Form Instance stays with every Response, now naming the Organization Group');

-- ==================== 11. The kind changes until the Form is placed (#1231) ====================
-- "Never placed": no Response on any instance and no item carrying one. A
-- Group of its own, so section 10's count of Grup #1232's locuri holds.

insert into public.groups (name, category, min_level) values ('Grup Locuri #1232', 'department', 0);
create function pg_temp.g2() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = 'Grup Locuri #1232'
$$;
create function pg_temp.mode(p_title text) returns text
language sql stable security definer set search_path = '' as $$
  select instance_mode from public.forms where title = p_title
$$;
-- A Form's instances, oldest first: single or separate, and whether closed.
create function pg_temp.instances(p_title text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(case when instance.group_id is null then 'single' else 'separate' end
                            || case when instance.closed_at is null then '' else ' closed' end
                            order by instance.id), '{}'::text[])
    from public.form_instances as instance
   where instance.form_id = (select form.id from public.forms as form where form.title = p_title)
$$;
create function pg_temp.res(p_title text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.resources where title = p_title
$$;
create function pg_temp.ev(p_title text) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.events where title = p_title
$$;
-- A save of the Form as it stands, with a kind.
create function pg_temp.kind_change(p_title text, p_mode text) returns text language sql as $$
  select format('select public.update_form(%s, %L, null, 0, %L, %L)', pg_temp.form_id(p_title), p_title,
                pg_temp.snap(pg_temp.form_id(p_title)), p_mode)
$$;

select pg_temp.as_member(1);
select lives_ok($$ select public.create_form('Fel #1231', null, 'separate', 0, pg_temp.one()) $$,
  'BC creates a separate Form');
select lives_ok($$ select public.create_form('Unic fel #1231', null, 'single', 0, pg_temp.one()) $$,
  'and a single one');
reset role;
create temp table single1231 as
select array_agg(id) as ids from public.form_instances where form_id = pg_temp.form_id('Unic fel #1231');

select pg_temp.as_member(1);
select lives_ok(
  format('select public.update_form(%s, %L, %L, 0, %L)', pg_temp.form_id('Unic fel #1231'), 'Unic fel #1231',
         'Descriere nouă.', pg_temp.snap(pg_temp.form_id('Unic fel #1231'))),
  'a save without the kind, as an installed app sends it, still saves');
select is(
  (public.update_form(pg_temp.form_id('Unic fel #1231'), 'Unic fel #1231', 'Descriere nouă.', 0,
                      pg_temp.snap(pg_temp.form_id('Unic fel #1231')), null)).instance_mode,
  'single', 'and so does one naming no kind');
reset role;
select results_eq(
  $$ select pg_temp.mode('Unic fel #1231'),
            (select array_agg(id) from public.form_instances where form_id = pg_temp.form_id('Unic fel #1231'))
              = (select ids from single1231) $$,
  $$ values ('single', true) $$,
  'both leave the kind as it was, and the single Form''s one instance with it');

select pg_temp.as_member(1);
select is((public.update_form(pg_temp.form_id('Fel #1231'), 'Fel #1231', null, 0,
                              pg_temp.snap(pg_temp.form_id('Fel #1231')), 'single')).instance_mode,
  'single', 'a Form placed nowhere and never answered changes from separate to single');
reset role;
select is(pg_temp.instances('Fel #1231'), array['single'],
  'and gets its one single instance, as create_form makes it');
select pg_temp.as_member(1);
select is((public.update_form(pg_temp.form_id('Fel #1231'), 'Fel #1231', null, 0,
                              pg_temp.snap(pg_temp.form_id('Fel #1231')), 'separate')).instance_mode,
  'separate', 'and back from single to separate');
reset role;
select is(pg_temp.instances('Fel #1231'), '{}'::text[], 'which deletes the single instance nobody used');

-- A copy made with Duplică has never been placed, whatever its source was.
select pg_temp.as_member(1);
select lives_ok(format('select public.duplicate_form(%s)', pg_temp.form_id('Unic fel #1231')),
  'BC duplicates the single Form');
reset role;
create temp table kindcopy1231 as select max(id) as form_id from public.forms where title = 'Unic fel #1231';
grant select on kindcopy1231 to authenticated;
select pg_temp.as_member(1);
select is((public.update_form((select form_id from kindcopy1231), 'Copie fel #1231', null, 0,
                              pg_temp.snap((select form_id from kindcopy1231)), 'separate')).instance_mode,
  'separate', 'and its copy changes to separate: a copy is placed nowhere');
reset role;
select is(pg_temp.instances('Copie fel #1231'), '{}'::text[], 'with no instance left until it is placed');

-- Placed: the kind holds, everything else still saves.
select pg_temp.as_member(1);
select lives_ok(
  format('select public.create_resource(%s, %L, null, null, %s)', pg_temp.g2(), 'Ghid fel #1231', pg_temp.form_id('Fel #1231')),
  'BC places the separate Form on a Resource');
select throws_ok(pg_temp.kind_change('Fel #1231', 'single'), 'PT409', 'form_kind_locked',
  'once an item carries it the kind no longer changes: PT409 form_kind_locked');
select lives_ok(
  format('select public.update_form(%s, %L, %L, 0, %L, %L)', pg_temp.form_id('Fel #1231'), 'Fel #1231', 'Pus.',
         pg_temp.snap(pg_temp.form_id('Fel #1231')), 'separate'),
  'naming the kind it already has still saves the rest');
reset role;
select results_eq(
  $$ select pg_temp.mode('Fel #1231'), pg_temp.instances('Fel #1231') $$,
  $$ values ('separate', array['separate']) $$,
  'the Form stays separate, its loc on the Resource untouched');

-- Taken off before anyone answered: placed nowhere again.
select pg_temp.as_member(1);
select lives_ok(format('select public.delete_resource(%s)', pg_temp.res('Ghid fel #1231')),
  'BC deletes the Resource, which closes its loc');
select is((public.update_form(pg_temp.form_id('Fel #1231'), 'Fel #1231', 'Pus.', 0,
                              pg_temp.snap(pg_temp.form_id('Fel #1231')), 'single')).instance_mode,
  'single', 'with no item carrying it and no Response, the kind changes again');
reset role;
select is(pg_temp.instances('Fel #1231'), array['single'],
  'and the closed, unanswered loc goes with the change: the single Form keeps only its one instance');

-- Answered, carried by nothing: the Response alone holds the kind.
insert into public.form_responses (instance_id, member_id, role_at)
select id, pg_temp.u(6), 'voluntar' from public.form_instances where form_id = pg_temp.form_id('Unic fel #1231');
select pg_temp.as_member(1);
select throws_ok(pg_temp.kind_change('Unic fel #1231', 'separate'), 'PT409', 'form_kind_locked',
  'a Form with a Response keeps its kind even when no item carries it');
reset role;
select is(pg_temp.mode('Unic fel #1231'), 'single', 'and stays single');

select pg_temp.as_member(4);
select throws_ok(pg_temp.kind_change('Fel #1231', 'both'), 'PT400', 'invalid_form_instance_mode',
  'a kind other than separate or single is malformed for every caller, before the gate');
reset role;

-- ==================== 12. Where a Form is placed (#1231) ====================

select pg_temp.as_member(1);
select lives_ok($$ select public.create_form('Locuri unic #1231', null, 'single', 0, pg_temp.one()) $$,
  'BC creates a single Form to place twice');
select lives_ok($$ select public.create_form('Locuri separat #1231', null, 'separate', 0, pg_temp.one()) $$,
  'a separate one to place on an Event');
select lives_ok($$ select public.create_form('Nicăieri #1231', null, 'separate', 0, pg_temp.one()) $$,
  'and one it places nowhere');
select lives_ok(
  format($$ insert into public.announcements (title, body, group_id, form_id) values ('Aici întrebări #1231', 'Text', %s, %s) $$,
         pg_temp.g2(), pg_temp.form_id('Locuri unic #1231')),
  'BC places the single Form on an Announcement');
select lives_ok(
  format('select public.create_resource(%s, %L, null, null, %s)', pg_temp.g2(), 'Ghid unic #1231', pg_temp.form_id('Locuri unic #1231')),
  'and on a Resource');
select lives_ok(
  format($$ select public.create_event(p_title => 'Atelier #1231', p_type => 'activitate', p_group_id => %s,
                                       p_starts_at => now() + interval '2 days', p_presence_form_id => %s) $$,
         pg_temp.g2(), pg_temp.form_id('Locuri separat #1231')),
  'and the separate Form on an Event''s Presence');
select is(
  (select array(select place->>'kind' || ':' || (place->>'title')
                  from jsonb_array_elements(state.places) as place order by 1)
     from public.form_states() as state where state.form_id = pg_temp.form_id('Locuri unic #1231')),
  array['announcement:Aici întrebări #1231', 'resource:Ghid unic #1231'],
  'BC reads every item carrying the single Form: the Announcement and the Resource pointing at its one instance');
select results_eq(
  format($$ select place->>'kind', (place->>'id')::bigint, place->>'title', (place->>'group_id')::bigint
              from public.form_states() as state, jsonb_array_elements(state.places) as place
             where state.form_id = %s $$, pg_temp.form_id('Locuri separat #1231')),
  format($$ values ('event', %s::bigint, 'Atelier #1231', %s::bigint) $$, pg_temp.ev('Atelier #1231'), pg_temp.g2()),
  'and the Event carrying the separate one, by its id, title and Group');
select is((select places from public.form_states() where form_id = pg_temp.form_id('Nicăieri #1231')), '[]'::jsonb,
  'a Form placed nowhere has no places');
select is((select places from public.form_states() where form_id = pg_temp.form_id('Unic fel #1231')), '[]'::jsonb,
  'nor has a single Form whose one instance no item points at');
reset role;
select pg_temp.as_member(5);
select is((select count(*)::integer from public.form_states()), 0,
  'a Group Responsible reads no Form''s places: below BC nothing tells where else a Form is placed');
reset role;

select * from finish();
rollback;
