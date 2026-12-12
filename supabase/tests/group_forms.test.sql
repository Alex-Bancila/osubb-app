-- #1269 (ruling R69, spec 2026-12-12-group-forms-design.md section C):
-- a Form belongs to a Group.
--
-- Sections:
--   1. the backfill and the column;
--   2. who writes Forms in a Group, and the Minimum Level cap;
--   3. who sees a Form (forms_read): writers, placers, everyone else;
--   4. the other commands on a Group's Form, and form_states;
--   5. changing a Form's Group, and Duplică;
--   6. placing inside and outside a Form's reach;
--   7. moving an item that carries a Form;
--   8. who reads a Group Form's Responses;
--   9. deleting a Group for good moves its Forms up.
--
-- Fixture prefix 12690000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(122);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12690000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 a BCE with no position, 4 the Responsible of Echipa,
-- 5 a member of Echipa, Temp and Gol, 6 the Manager of Sub (below Echipa),
-- 7 the Manager of Soră (Echipa's sibling), 8 claimless, 11 the Manager of
-- Dep (above Echipa, a Voluntar Activ), 12 the Manager of Alt (another
-- Department).
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1269@test.local' from generate_series(1, 12) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1269 ' || n, 'member.' || n || '.1269@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 3 then 'bce' when 11 then 'activ'
          else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
from generate_series(1, 12) n;

insert into public.groups (name, category, min_level) values
  ('Dep #1269', 'department', 0),
  ('Alt #1269', 'department', 0),
  ('Top #1269', 'department', 0);
insert into public.groups (name, category, min_level, status) values ('Arhivat #1269', 'department', 0, 'archived');
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.groups (name, category, min_level, parent_id) values
  ('Echipa #1269', 'team', 0, pg_temp.g('Dep #1269')),
  ('Soră #1269',   'team', 0, pg_temp.g('Dep #1269')),
  ('Temp #1269',   'team', 0, pg_temp.g('Dep #1269')),
  ('Gol #1269',    'team', 0, pg_temp.g('Dep #1269'));
insert into public.groups (name, category, min_level, parent_id) values
  ('Sub #1269', 'project', 0, pg_temp.g('Echipa #1269'));
insert into public.group_members (group_id, member_id, group_role, position_title) values
  (pg_temp.g('Echipa #1269'), pg_temp.u(4),  'responsible', 'Coordonator'),
  (pg_temp.g('Echipa #1269'), pg_temp.u(5),  'member', null),
  (pg_temp.g('Temp #1269'),   pg_temp.u(5),  'member', null),
  (pg_temp.g('Gol #1269'),    pg_temp.u(5),  'member', null),
  (pg_temp.g('Sub #1269'),    pg_temp.u(6),  'manager', null),
  (pg_temp.g('Soră #1269'),   pg_temp.u(7),  'manager', null),
  (pg_temp.g('Dep #1269'),    pg_temp.u(11), 'manager', null),
  (pg_temp.g('Alt #1269'),    pg_temp.u(12), 'manager', null);

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 3 then '{"member_role":"bce","member_level":5}'
    when 8 then '{}'
    when 11 then '{"member_role":"activ","member_level":2}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
-- The oldest Form of a title: a copy made with Duplică keeps its source's.
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title order by id limit 1
$$;
create function pg_temp.form(p_title text) returns public.forms language sql stable security definer set search_path = '' as $$
  select * from public.forms where title = p_title order by id limit 1
$$;
create function pg_temp.r(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.resources where title = p_title
$$;
create function pg_temp.loc(p_resource text) returns bigint language sql stable security definer set search_path = '' as $$
  select form_instance_id from public.resources where title = p_resource
$$;
create function pg_temp.instance(p_id bigint) returns public.form_instances
language sql stable security definer set search_path = '' as $$
  select * from public.form_instances where id = p_id
$$;
create function pg_temp.single(p_form text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.form_instances where form_id = pg_temp.f(p_form) and group_id is null
$$;
create function pg_temp.ev(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.events where title = p_title
$$;
create function pg_temp.response_count(p_instance bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.form_responses where instance_id = p_instance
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
-- Whether the session reads a Form (forms_read), and the Responses of a loc
-- it reads (form_responses_read).
create function pg_temp.sees(p_title text) returns boolean language sql stable as $$
  select exists (select 1 from public.forms where title = p_title)
$$;
create function pg_temp.reads(p_instance bigint) returns bigint language sql stable as $$
  select count(*) from public.form_responses where instance_id = p_instance
$$;
create function pg_temp.question() returns jsonb language sql immutable as $$
  select '[{"type": "single_choice", "text": "Vii?", "required": true,
            "options": [{"label": "Da"}, {"label": "Nu"}]}]'::jsonb
$$;
create function pg_temp.answers(p_form text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('question_id', question.id, 'option_ids', jsonb_build_array(option.id)))
    from public.form_questions as question
    join public.form_question_options as option on option.question_id = question.id and option.position = 1
   where question.form_id = pg_temp.f(p_form)
$$;
-- The refusal a statement raises, as {state, message, detail}.
create function pg_temp.refusal(p_sql text) returns jsonb language plpgsql as $$
declare
  v_state   text;
  v_message text;
  v_detail  text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  return jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail);
end;
$$;

-- Events written as the owner, approved.
insert into public.events (title, type, group_id, starts_at, ends_at, min_level, created_by) values
  ('EvE #1269', 'activitate', pg_temp.g('Echipa #1269'), now() + interval '1 day', null, 0, pg_temp.u(4)),
  ('EvS #1269', 'activitate', pg_temp.g('Soră #1269'),   now() + interval '1 day', null, 0, pg_temp.u(7));

-- ==================== 1. The backfill ====================

select col_not_null('public', 'forms', 'group_id', 'every Form belongs to a Group');
select fk_ok('public', 'forms', 'group_id', 'public', 'groups', 'id');
select is((select count(*) from public.forms where group_id is distinct from pg_temp.org()), 0::bigint,
  'every Form written before R69 belongs to the Organization Group');

-- ==================== 2. Writing ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.create_form('FE #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  'a Group Responsible writes a Form in their own Group');
select lives_ok($$ select public.create_form('FS #1269', null, 'single', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  'and a single one');
select lives_ok($$ select public.create_form('FA #1269', null, 'separate', 1, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  'a Minimum Level up to their own');
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 2, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  'PT400', 'form_min_level_above_actor', 'never above it');
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question()) $$,
  '42501', 'form_manage_forbidden', 'no Group named is the Organization Group, which they do not write');
reset role;
select is((pg_temp.form('FE #1269')).group_id, pg_temp.g('Echipa #1269'), 'the Form belongs to the Group named');

select pg_temp.as_member(11);
select lives_ok($$ select public.create_form('FM #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  'a Group Manager above writes in the Groups below');
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.org()) $$,
  '42501', 'form_manage_forbidden', 'a Group Manager does not write in the Organization Group');
reset role;

select pg_temp.as_member(6);
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  '42501', 'form_manage_forbidden', 'a Manager of a Group below does not write above it');
select pg_temp.as_member(7);
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  '42501', 'form_manage_forbidden', 'nor a sibling Group''s Manager');
select pg_temp.as_member(5);
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  '42501', 'form_manage_forbidden', 'nor a plain member of the Group');
select pg_temp.as_member(3);
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  '42501', 'form_manage_forbidden', 'nor a BCE without a Group Role there');
select pg_temp.as_member(8);
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  '42501', 'form_manage_forbidden', 'nor a caller without organization claims');
reset role;

select pg_temp.as_member(1);
select lives_ok($$ select public.create_form('FO #1269', null, 'separate', 0, pg_temp.question(), pg_temp.org()) $$,
  'BC writes in the Organization Group');
select lives_ok($$ select public.create_form('FN #1269', null, 'separate', 0, pg_temp.question()) $$,
  'BC names no Group');
select lives_ok($$ select public.create_form('FH #1269', null, 'separate', 6, pg_temp.question(), pg_temp.g('Echipa #1269')) $$,
  'BC writes in any Group, at any Minimum Level');
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Arhivat #1269')) $$,
  'PT409', 'group_archived', 'an archived Group takes no new Form');
select throws_ok($$ select public.create_form('FX #1269', null, 'separate', 0, pg_temp.question(), -1) $$,
  '42501', 'form_manage_forbidden', 'an unknown Group is refused as forbidden');
select pg_temp.as_member(2);
select lives_ok($$ select public.create_form('FMod #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Sub #1269')) $$,
  'the Moderator writes in any Group');
reset role;
select is((pg_temp.form('FN #1269')).group_id, pg_temp.org(), 'no Group named is the Organization Group');

-- ==================== 3. Seeing ====================

select pg_temp.as_member(4);
select ok(pg_temp.sees('FH #1269'), 'a writer sees their Group''s Form above their own Level');
select ok(pg_temp.sees('FO #1269'), 'a Group Role sees the Organization Group''s Forms, as in R67');
select pg_temp.as_member(11);
select ok(pg_temp.sees('FE #1269'), 'a Manager above sees the Forms below');
select pg_temp.as_member(6);
select ok(pg_temp.sees('FE #1269'), 'a Manager below sees a Form that reaches their Group');
select ok(not pg_temp.sees('FH #1269'), 'but not above their Level: they only place it');
select pg_temp.as_member(7);
select ok(not pg_temp.sees('FE #1269'), 'a sibling Group''s Manager does not see it');
select pg_temp.as_member(12);
select ok(not pg_temp.sees('FE #1269') and pg_temp.sees('FO #1269'),
  'another Department''s Manager sees the Organization Group''s Forms only');
select pg_temp.as_member(5);
select ok(not pg_temp.sees('FE #1269') and not pg_temp.sees('FO #1269'), 'a member without a Group Role sees none');
reset role;

-- ==================== 4. The other commands ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.archive_form(pg_temp.f('FA #1269')) $$, 'a writer archives their Group''s Form');
select ok(pg_temp.sees('FA #1269'), 'and still sees it in the archive');
select pg_temp.as_member(6);
select ok(not pg_temp.sees('FA #1269'), 'a placer does not see an archived Form');
select pg_temp.as_member(7);
select throws_ok($$ select public.unarchive_form(pg_temp.f('FA #1269')) $$,
  'PT404', 'form_not_found', 'a non-writer who does not see it cannot bring it back, nor learn it is there');
select pg_temp.as_member(6);
select throws_ok($$ select public.archive_form(pg_temp.f('FE #1269')) $$,
  '42501', 'form_manage_forbidden', 'a placer does not archive it');
select throws_ok($$ select public.delete_form(pg_temp.f('FE #1269')) $$,
  '42501', 'form_manage_forbidden', 'nor delete it');
select pg_temp.as_member(4);
select lives_ok($$ select public.unarchive_form(pg_temp.f('FA #1269')) $$, 'a writer brings it back');
select lives_ok($$ select public.update_form(pg_temp.f('FE #1269'), 'FE #1269', 'Descriere', 0,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', 'Vii la eveniment?',
                                                          'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FE #1269'))) $$,
  'a writer edits their Group''s Form');
select throws_ok($$ select public.update_form(pg_temp.f('FE #1269'), 'FE #1269', 'Descriere', 2,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FE #1269'))) $$,
  'PT400', 'form_min_level_above_actor', 'never raising its Minimum Level above their own');
select lives_ok($$ select public.update_form(pg_temp.f('FH #1269'), 'FH #1269 cu text', null, 6,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FH #1269'))) $$,
  'a level BC set above theirs stays when they leave it alone');
select lives_ok($$ select public.create_form('FD #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Sub #1269')) $$,
  'a Group Responsible writes in a Group below theirs');
select lives_ok($$ select public.delete_form(pg_temp.f('FD #1269')) $$, 'and deletes an unused Form there');
select is((select array_agg(form_id order by form_id) from public.form_states()
            where form_id in (pg_temp.f('FE #1269'), pg_temp.f('FO #1269'), pg_temp.f('FMod #1269'))),
  array[pg_temp.f('FE #1269'), pg_temp.f('FMod #1269')],
  'form_states names the Forms they write, below them included, never the Organization Group''s');
select pg_temp.as_member(6);
select is((select count(*) from public.form_states() where form_id = pg_temp.f('FE #1269')), 0::bigint,
  'and none to a placer');
-- A Form the caller does not see answers as a missing one (conventions,
-- PT404): no command tells anyone which Form ids exist.
select pg_temp.as_member(12);
select throws_ok(format('select public.archive_form(%s)', pg_temp.f('FE #1269')),
  'PT404', 'form_not_found', 'another Department''s Manager is told an unseen Form is not found');
select throws_ok('select public.archive_form(-1)',
  'PT404', 'form_not_found', 'as for an id that does not exist');
select throws_ok(format('select public.unarchive_form(%s)', pg_temp.f('FE #1269')),
  'PT404', 'form_not_found', 'unarchive_form answers the same');
select throws_ok(format('select public.delete_form(%s)', pg_temp.f('FE #1269')),
  'PT404', 'form_not_found', 'and delete_form');
select throws_ok(format('select public.duplicate_form(%s)', pg_temp.f('FE #1269')),
  'PT404', 'form_not_found', 'and duplicate_form');
select throws_ok(format($q$ select public.update_form(%s, 'FE #1269', null, 0, pg_temp.question()) $q$, pg_temp.f('FE #1269')),
  'PT404', 'form_not_found', 'and update_form');
select throws_ok(format('select public.archive_form(%s)', pg_temp.f('FO #1269')),
  '42501', 'form_manage_forbidden', 'a Form they see but do not write is refused as forbidden');
select pg_temp.as_member(5);
select throws_ok(format('select public.archive_form(%s)', pg_temp.f('FO #1269')),
  'PT404', 'form_not_found', 'and a member who sees no Form finds none');
reset role;

-- ==================== 5. A Form's Group, and Duplică ====================

select pg_temp.as_member(4);
select throws_ok($$ select public.update_form(pg_temp.f('FM #1269'), 'FM #1269', null, 0,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FM #1269')),
                     null, pg_temp.g('Soră #1269')) $$,
  '42501', 'form_manage_forbidden', 'a Form moves only to a Group its writer writes in too');
select pg_temp.as_member(11);
select lives_ok($$ select public.update_form(pg_temp.f('FM #1269'), 'FM #1269', null, 0,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FM #1269')),
                     null, pg_temp.g('Soră #1269')) $$,
  'a writer of both Groups moves a Form never placed');
select throws_ok($$ select public.update_form(pg_temp.f('FM #1269'), 'FM #1269', null, 0,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FM #1269')),
                     null, -1) $$,
  '42501', 'form_manage_forbidden', 'never to an unknown Group');
reset role;
select is((pg_temp.form('FM #1269')).group_id, pg_temp.g('Soră #1269'), 'the Form now belongs to the new Group');

select pg_temp.as_member(4);
select is((select group_id from public.duplicate_form(pg_temp.f('FE #1269'))), pg_temp.g('Echipa #1269'),
  'Duplică without a Group copies into the source''s');
select throws_ok($$ select public.duplicate_form(pg_temp.f('FE #1269'), pg_temp.g('Soră #1269')) $$,
  '42501', 'form_manage_forbidden', 'never into a Group the copier does not write');
select is((select min_level from public.duplicate_form(pg_temp.f('FH #1269 cu text'))), 1,
  'a copy of a Form above the copier''s Level asks their own Level');
select pg_temp.as_member(11);
select is((select group_id from public.duplicate_form(pg_temp.f('FE #1269'), pg_temp.g('Soră #1269'))), pg_temp.g('Soră #1269'),
  'a writer of both Groups copies across');
select pg_temp.as_member(6);
select throws_ok($$ select public.duplicate_form(pg_temp.f('FE #1269'), pg_temp.g('Sub #1269')) $$,
  '42501', 'form_manage_forbidden', 'Duplică is the source''s writers''');
reset role;

-- ==================== 6. Placing ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1269'), 'RE #1269', null, null, pg_temp.f('FE #1269')) $$,
  'a Group''s Form goes on an item of its own Group');
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1269'), 'RM #1269', null, null, pg_temp.f('FE #1269')) $$,
  'on a second one');
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1269'), 'RSingle #1269', null, null, pg_temp.f('FS #1269')) $$,
  'a Group''s single Form too');
select lives_ok($$ select public.create_resource(pg_temp.g('Echipa #1269'), 'RO #1269', null, null, pg_temp.f('FO #1269')) $$,
  'an Organization Group Form goes anywhere');
select lives_ok($$ insert into public.announcements (title, body, group_id, form_id)
                   values ('AE #1269', 'Text', pg_temp.g('Echipa #1269'), pg_temp.f('FE #1269')) $$,
  'on an Announcement of its Group');
select lives_ok($$ select public.set_event_presence(pg_temp.ev('EvE #1269'), pg_temp.f('FE #1269')) $$,
  'on an Event''s Presence in its Group');
select pg_temp.as_member(6);
select lives_ok($$ select public.create_resource(pg_temp.g('Sub #1269'), 'RS #1269', null, null, pg_temp.f('FE #1269')) $$,
  'a Manager below places it in their Group');
select pg_temp.as_member(11);
select throws_ok($$ select public.create_resource(pg_temp.g('Soră #1269'), 'RX #1269', null, null, pg_temp.f('FE #1269')) $$,
  'PT409', 'form_outside_group', 'never on a sibling Group');
select throws_ok($$ select public.create_resource(pg_temp.g('Dep #1269'), 'RX #1269', null, null, pg_temp.f('FE #1269')) $$,
  'PT409', 'form_outside_group', 'nor on the Group above');
select throws_ok($$ select public.set_event_presence(pg_temp.ev('EvS #1269'), pg_temp.f('FE #1269')) $$,
  'PT409', 'form_outside_group', 'nor on a sibling''s Event');
select pg_temp.as_member(1);
select throws_ok($$ insert into public.announcements (title, body, group_id, form_id)
                    values ('AX #1269', 'Text', pg_temp.org(), pg_temp.f('FE #1269')) $$,
  'PT409', 'form_outside_group', 'nor on the Organization Group''s own items, even by BC');
select is(pg_temp.refusal($$ select public.create_resource(pg_temp.g('Soră #1269'), 'RX #1269', null, null, pg_temp.f('FE #1269')) $$)->>'detail',
  jsonb_build_object('form_id', pg_temp.f('FE #1269'), 'title', 'FE #1269')::text,
  'the refusal names the Form');
select pg_temp.as_member(6);
select throws_ok($$ select public.create_resource(pg_temp.g('Sub #1269'), 'RX #1269', null, null, pg_temp.f('FH #1269 cu text')) $$,
  'PT404', 'form_not_found', 'a placer below the Minimum Level does not find it');
select pg_temp.as_member(12);
select throws_ok($$ select public.create_resource(pg_temp.g('Alt #1269'), 'RX #1269', null, null, pg_temp.f('FE #1269')) $$,
  'PT404', 'form_not_found', 'another Department''s Manager does not find a Form outside their reach, rather than learn it is there');
reset role;
select pg_temp.keep('E', pg_temp.loc('RE #1269'));
select pg_temp.keep('O', pg_temp.loc('RO #1269'));

-- ==================== 7. Moving an item ====================

select pg_temp.as_member(4);
select lives_ok($$ select public.update_resource(pg_temp.r('RM #1269'), pg_temp.g('Sub #1269'), 'RM #1269', null, null,
                                                 pg_temp.f('FE #1269'), 0) $$,
  'an item moves inside its Form''s reach');
select pg_temp.as_member(11);
select throws_ok($$ select public.update_resource(pg_temp.r('RM #1269'), pg_temp.g('Soră #1269'), 'RM #1269', null, null,
                                                  pg_temp.f('FE #1269'), 0) $$,
  'PT409', 'form_outside_group', 'never out of it');
select lives_ok($$ select public.update_resource(pg_temp.r('RO #1269'), pg_temp.g('Soră #1269'), 'RO #1269', null, null,
                                                 pg_temp.f('FO #1269'), 0) $$,
  'an item with an Organization Group Form moves anywhere');
select lives_ok($$ select public.update_resource(pg_temp.r('RO #1269'), pg_temp.g('Echipa #1269'), 'RO #1269', null, null,
                                                 pg_temp.f('FO #1269'), 0) $$,
  'and back');
select throws_ok($$ select public.update_event(pg_temp.ev('EvE #1269'), 'EvE #1269', 'activitate', pg_temp.g('Soră #1269'),
                                               (select starts_at from public.events where id = pg_temp.ev('EvE #1269')), null,
                                               null, null, null, 0, null, false) $$,
  'PT409', 'form_outside_group', 'an Event whose Presence carries a Group''s Form stays in its reach');
reset role;
select pg_temp.test_clear_jwt();
select throws_ok($$ update public.announcements set group_id = pg_temp.g('Soră #1269') where title = 'AE #1269' $$,
  'PT409', 'form_outside_group', 'and so does an Announcement, whoever moves it');

select pg_temp.as_member(1);
select throws_ok($$ select public.update_form(pg_temp.f('FE #1269'), 'FE #1269', 'Descriere', 0,
                     (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'required', q.required,
                                                          'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.position)
                                                                        from public.form_question_options o where o.question_id = q.id)))
                        from public.form_questions q where q.form_id = pg_temp.f('FE #1269')),
                     null, pg_temp.g('Soră #1269')) $$,
  'PT409', 'form_group_locked', 'a placed Form keeps its Group');
reset role;

-- ==================== 8. Reading Responses ====================

select pg_temp.as_member(5);
select lives_ok($$ select public.send_form_response(pg_temp.single('FS #1269'), pg_temp.answers('FS #1269'),
                                                    'resource', pg_temp.r('RSingle #1269')) $$,
  'a member answers the Group''s single Form');
select lives_ok($$ select public.send_form_response(pg_temp.k('E'), pg_temp.answers('FE #1269'), null, null) $$,
  'and its separate one');
select lives_ok($$ select public.send_form_response(pg_temp.k('O'), pg_temp.answers('FO #1269'), null, null) $$,
  'and an Organization Group Form on the Group''s Resource');
select pg_temp.as_member(4);
select is(pg_temp.reads(pg_temp.single('FS #1269')), 1::bigint, 'the Group''s writers read its single set');
select ok((public.form_instance_view(pg_temp.single('FS #1269'))->>'can_read_responses')::boolean,
  'and the answer page says so');
select ok((select can_read_responses from public.resource_list(null, false) where id = pg_temp.r('RSingle #1269')),
  'and Resurse links Răspunsuri');
select is(pg_temp.reads(pg_temp.k('O')), 1::bigint, 'an item manager reads an open loc on their item, as in R67');
select pg_temp.as_member(11);
select is(pg_temp.reads(pg_temp.single('FS #1269')), 1::bigint, 'so do the writers above');
select pg_temp.as_member(6);
select is(pg_temp.reads(pg_temp.single('FS #1269')), 0::bigint, 'a placer below does not');
select pg_temp.as_member(7);
select is(pg_temp.reads(pg_temp.k('E')), 0::bigint, 'nor a sibling Group''s Manager');
select pg_temp.as_member(4);
select lives_ok($$ select public.delete_resource(pg_temp.r('RE #1269')) $$, 'the item goes, its loc closes');
select lives_ok($$ select public.delete_resource(pg_temp.r('RO #1269')) $$, 'and the Organization Form''s too');
reset role;
select ok((pg_temp.instance(pg_temp.k('E'))).closed_at is not null, 'the loc is closed');
select pg_temp.as_member(4);
select is(pg_temp.reads(pg_temp.k('E')), 1::bigint, 'the Form''s writers still read a closed loc');
select is(pg_temp.reads(pg_temp.k('O')), 0::bigint, 'an item manager who does not write the Form no longer does');
select lives_ok($$ select public.archive_form(pg_temp.f('FE #1269')) $$, 'a writer archives an answered Form');
select is(pg_temp.reads(pg_temp.k('E')), 1::bigint, 'and reads it in the archive');
select throws_ok($$ select public.delete_form_instance_responses(pg_temp.k('E')) $$,
  '42501', 'form_manage_forbidden', 'deleting Responses for good stays BC''s');
reset role;
select is((select count(*) from public.form_instances where form_id = pg_temp.f('FE #1269')), 5::bigint,
  'five locuri of FE exist');
select pg_temp.as_member(4);
select is((select count(*) from public.form_instances where form_id = pg_temp.f('FE #1269')), 5::bigint,
  'and its writer reads all five, closed and archived ones included');
reset role;

-- ==================== 9. Deleting a Group ====================

select pg_temp.as_member(1);
select lives_ok($$ select public.create_form('FT #1269', null, 'separate', 0, pg_temp.question(), pg_temp.g('Temp #1269')) $$,
  'BC writes a Form in a Group about to go');
select lives_ok($$ select public.create_resource(pg_temp.g('Temp #1269'), 'RT #1269', null, null, pg_temp.f('FT #1269')) $$,
  'placed on its Resource');
select lives_ok($$ select public.create_form('FTop #1269', null, 'single', 0, pg_temp.question(), pg_temp.g('Top #1269')) $$,
  'a Form of a top-level Group');
select lives_ok($$ select public.create_resource(pg_temp.g('Gol #1269'), 'RG #1269', null, null, pg_temp.f('FO #1269')) $$,
  'an Organization Group Form on a Resource of another Group about to go');
reset role;
select pg_temp.keep('T', pg_temp.loc('RT #1269'));
select pg_temp.keep('G', pg_temp.loc('RG #1269'));
select pg_temp.as_member(5);
select lives_ok($$ select public.send_form_response(pg_temp.k('T'), pg_temp.answers('FT #1269'), null, null) $$,
  'a member answers it');
select lives_ok($$ select public.send_form_response(pg_temp.k('G'), pg_temp.answers('FO #1269'), null, null) $$,
  'and the other');
select pg_temp.as_member(1);
select lives_ok($$ select public.delete_resource(pg_temp.r('RG #1269')) $$, 'that Resource goes, its loc closes');
select is(public.group_delete_preview(pg_temp.g('Temp #1269'))->'forms_move_to',
  jsonb_build_object('id', pg_temp.g('Dep #1269'), 'name', 'Dep #1269'),
  'the preview names where the Forms go: the Group above');
select is((public.group_delete_preview(pg_temp.g('Temp #1269'))->>'forms')::integer, 1, 'and how many');
select is(public.group_delete_preview(pg_temp.g('Top #1269'))->'forms_move_to'->'id', to_jsonb(pg_temp.org()),
  'for a top-level Group, the Organization Group');
select lives_ok($$ select public.delete_group(pg_temp.g('Temp #1269'), 'everything') $$,
  'a Group holding an answered Form is deleted');
select lives_ok($$ select public.delete_group(pg_temp.g('Gol #1269'), 'empty') $$,
  'an empty Group with a closed loc of another Group''s Form is deleted, never blocked');
select lives_ok($$ select public.delete_group(pg_temp.g('Top #1269'), 'empty') $$,
  'a Form is no content: an empty Group with a Form is deleted');
reset role;
select is((pg_temp.form('FT #1269')).group_id, pg_temp.g('Dep #1269'), 'its Form moved to the Group above');
select is(array[pg_temp.response_count(pg_temp.k('T')), pg_temp.response_count(pg_temp.k('G'))], array[1::bigint, 1::bigint],
  'with every Response');
select is(array[(pg_temp.instance(pg_temp.k('T'))).group_id, (pg_temp.instance(pg_temp.k('G'))).group_id],
  array[pg_temp.g('Dep #1269'), pg_temp.g('Dep #1269')],
  'the closed locuri name the Group above');
select ok((pg_temp.instance(pg_temp.k('T'))).closed_at is not null, 'the deleted item''s loc closed');
select is((pg_temp.form('FTop #1269')).group_id, pg_temp.org(), 'a top-level Group''s Form moved to the Organization Group');
select pg_temp.as_member(11);
select is(pg_temp.reads(pg_temp.k('T')), 1::bigint, 'the Group above''s writers read the moved Form''s Responses');

select * from finish();
rollback;
