-- #1233 (ruling R67, spec 2026-11-16 section A, decisions 4, 6, 11, 22):
-- placing a Form on an Announcement.
--
-- Sections:
--   1. placing: form_instance_id always follows form_id; an open separate
--      instance follows its Announcement's title and Group; another Form
--      closes the one taken off;
--   2. what may be placed, and by whom;
--   3. a Cerere de aprobare: its Form takes answers only once approved, and
--      placing a Form on an approved OSUBB-wide Announcement sends it back;
--   4. the edit notice names the Form;
--   5. delete_form while a Form is placed;
--   6. who reads an open separate instance is who manages its Announcement.
--
-- Fixture prefix 12333000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(40);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12333000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 Group Manager of Grup and Grup Doi, 4 a Voluntar in
-- Grup, 5 a BCE with no position, 6 Group Manager of Grup Trei.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1233a@test.local' from generate_series(1, 6) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1233a ' || n, 'member.' || n || '.1233a@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 5 then 'bce' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
from generate_series(1, 6) n;

insert into public.groups (name, category, min_level) values
  ('Grup #1233a', 'department', 0),
  ('Grup Doi #1233a', 'department', 0),
  ('Grup Trei #1233a', 'department', 0);
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g('Grup #1233a'),      pg_temp.u(3), 'manager'),
  (pg_temp.g('Grup Doi #1233a'),  pg_temp.u(3), 'manager'),
  (pg_temp.g('Grup #1233a'),      pg_temp.u(4), 'member'),
  (pg_temp.g('Grup Trei #1233a'), pg_temp.u(6), 'manager');

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 5 then '{"member_role":"bce","member_level":5}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
create function pg_temp.ann(p_title text) returns public.announcements
language sql stable security definer set search_path = '' as $$
  select * from public.announcements where title = p_title
$$;
create function pg_temp.instance(p_id bigint) returns public.form_instances
language sql stable security definer set search_path = '' as $$
  select * from public.form_instances where id = p_id
$$;
create function pg_temp.instance_count(p_form text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.form_instances where form_id = pg_temp.f(p_form)
$$;
create function pg_temp.answers(p_form text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('question_id', question.id, 'option_ids', jsonb_build_array(option.id)))
    from public.form_questions as question
    join public.form_question_options as option on option.question_id = question.id and option.position = 1
   where question.form_id = pg_temp.f(p_form) and question.position = 1
$$;
-- This suite's own instances, looked up as the owner: a seeded database's
-- Forms (seed.sql's R67 demo, on Resources and Events too) stay outside the
-- reader sets compared below.
create function pg_temp.suite_instance_ids() returns bigint[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(instance.id), '{}'::bigint[])
    from public.form_instances as instance
    join public.forms as form on form.id = instance.form_id
   where form.title like '%#1233a'
$$;
-- The open separate instances on Announcements the caller manages, by the
-- Announcements' own manage rule; read as the owner with the caller's claims.
create function pg_temp.managed_instances() returns bigint[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(instance.id order by instance.id), '{}'::bigint[])
    from public.announcements as announcement
    join public.form_instances as instance on instance.id = announcement.form_instance_id
   where announcement.kind = 'announcement'
     and instance.group_id is not null
     and instance.closed_at is null
     and private.can_manage_announcement(announcement.group_id, announcement.kind, announcement.created_by)
     and instance.id = any (pg_temp.suite_instance_ids())
$$;
create function pg_temp.readers() returns bigint[] language sql stable as $$
  select coalesce(array_agg(id order by id), '{}'::bigint[]) from unnest(private.form_instance_reader_ids()) as id
   where id = any (pg_temp.suite_instance_ids())
$$;

create function pg_temp.question() returns jsonb language sql immutable as $$
  select '[{"type": "single_choice", "text": "Ai venit?", "required": true,
            "options": [{"label": "Da"}, {"label": "Nu"}]}]'::jsonb
$$;
select pg_temp.as_member(1);
select public.create_form('Separat #1233a',  null, 'separate', 0, pg_temp.question());
select public.create_form('Altul #1233a',    null, 'separate', 0, pg_temp.question());
select public.create_form('Unic #1233a',     null, 'single',   0, pg_temp.question());
select public.create_form('Nivel #1233a',    null, 'separate', 2, pg_temp.question());
select public.create_form('Arhivat #1233a',  null, 'separate', 0, pg_temp.question());
select public.create_form('De șters #1233a', null, 'separate', 0, pg_temp.question());
select public.archive_form(pg_temp.f('Arhivat #1233a'));
reset role;

-- ==================== 1. Placing ====================

select pg_temp.as_member(3);
select lives_ok(
  $$ insert into public.announcements (title, body, group_id, form_id, form_instance_id)
     values ('Anunț #1233a', 'Text', pg_temp.g('Grup #1233a'), pg_temp.f('Separat #1233a'), 999999999) $$,
  'a Group Manager places a Form on their Announcement');
reset role;
select is(array[(pg_temp.instance((pg_temp.ann('Anunț #1233a')).form_instance_id)).form_id::text,
                (pg_temp.instance((pg_temp.ann('Anunț #1233a')).form_instance_id)).group_id::text,
                (pg_temp.instance((pg_temp.ann('Anunț #1233a')).form_instance_id)).label],
  array[pg_temp.f('Separat #1233a')::text, pg_temp.g('Grup #1233a')::text, 'Anunț #1233a'],
  'it gets a new instance of that Form, with its Group and its title, whatever instance the writer sent');

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_instance_id)
select 'Fără #1233a', 'Text', pg_temp.g('Grup #1233a'), (pg_temp.ann('Anunț #1233a')).form_instance_id;
reset role;
select is((pg_temp.ann('Fără #1233a')).form_instance_id, null,
  'an instance with no Form is never taken from the writer');

create temp table first_instance as select (pg_temp.ann('Anunț #1233a')).form_instance_id as id;
select pg_temp.as_member(3);
update public.announcements set title = 'Anunț nou #1233a' where title = 'Anunț #1233a';
update public.announcements set form_instance_id = null where title = 'Anunț nou #1233a';
reset role;
select is((pg_temp.ann('Anunț nou #1233a')).form_instance_id, (select id from first_instance),
  'the same Form keeps its instance, whatever the writer sends for it');
select is((pg_temp.instance((select id from first_instance))).label, 'Anunț nou #1233a',
  'an open separate instance takes its Announcement''s new title');

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_id)
values ('Mutat #1233a', 'Text', pg_temp.g('Grup #1233a'), pg_temp.f('Altul #1233a'));
reset role;
select pg_temp.test_clear_jwt();
update public.announcements set group_id = pg_temp.g('Grup Doi #1233a') where title = 'Mutat #1233a';
select is((pg_temp.instance((pg_temp.ann('Mutat #1233a')).form_instance_id)).group_id, pg_temp.g('Grup Doi #1233a'),
  'and its new Group, when an Event moves its Announcement');

update public.notifications set read = true where member_id = pg_temp.u(4);
select pg_temp.as_member(3);
update public.announcements set form_id = pg_temp.f('Altul #1233a') where title = 'Anunț nou #1233a';
reset role;
select is(array[(pg_temp.instance((select id from first_instance))).closed_at is not null,
                (pg_temp.instance((select id from first_instance))).closed_by = pg_temp.u(3)],
  array[true, true],
  'swapping the Form closes the instance taken off, naming who did it');
select is(array[(pg_temp.instance((pg_temp.ann('Anunț nou #1233a')).form_instance_id)).form_id::text,
                ((pg_temp.ann('Anunț nou #1233a')).form_instance_id <> (select id from first_instance))::text],
  array[pg_temp.f('Altul #1233a')::text, 'true'],
  'and the Announcement gets a new instance of the other Form');

-- ==================== 4. The edit notice ====================

select ok(exists (select 1 from public.notifications
                   where member_id = pg_temp.u(4)
                     and title = 'Anunț actualizat: Anunț nou #1233a'
                     -- R71: every Announcement has a Termen, which the notice carries.
                     and body like 'Modificat: formular. Termen: %'),
  'a Form placed, swapped or taken off tells the readers the formular changed');

-- ==================== 2. What may be placed, and by whom ====================

select pg_temp.as_member(3);
select throws_ok(
  $$ insert into public.announcements (title, body, group_id, form_id)
     values ('Nivel #1233a', 'Text', pg_temp.g('Grup #1233a'), pg_temp.f('Nivel #1233a')) $$,
  'PT404', 'form_not_found', 'a Form above the writer''s Level is not found');
select throws_ok(
  $$ insert into public.announcements (title, body, group_id, form_id)
     values ('Arhivat #1233a', 'Text', pg_temp.g('Grup #1233a'), pg_temp.f('Arhivat #1233a')) $$,
  'PT404', 'form_not_found', 'nor is an archived Form, below BC');
select throws_ok(
  $$ update public.announcements set form_id = pg_temp.f('Nivel #1233a') where title = 'Fără #1233a' $$,
  'PT404', 'form_not_found', 'placing it on an Announcement already published is refused the same way');
reset role;
select pg_temp.as_member(1);
select throws_ok(
  $$ insert into public.announcements (title, body, group_id, form_id)
     values ('Arhivat BC #1233a', 'Text', pg_temp.g('Grup #1233a'), pg_temp.f('Arhivat #1233a')) $$,
  'PT409', 'form_archived', 'BC sees an archived Form but places it nowhere');
select throws_ok(
  $$ insert into public.announcements (kind, title, body, group_id, audience, form_id)
     values ('deal', 'Deal #1233a', 'Text', pg_temp.org(), 'org', pg_temp.f('Separat #1233a')) $$,
  'PT400', 'form_not_allowed_for_deal', 'a Deal carries no Form');
reset role;
select is(array[pg_temp.instance_count('Nivel #1233a'), pg_temp.instance_count('Arhivat #1233a')], array[0, 0],
  'a refused placing leaves no instance');

create temp table altul_instance as select (pg_temp.ann('Anunț nou #1233a')).form_instance_id as id;
select pg_temp.as_member(4);
update public.announcements set form_id = null where title = 'Anunț nou #1233a';
reset role;
select is(array[(pg_temp.ann('Anunț nou #1233a')).form_instance_id,
                (select id from altul_instance where (pg_temp.instance(id)).closed_at is null)],
  array[(select id from altul_instance), (select id from altul_instance)],
  'a Member who does not manage the Announcement cannot take its Form off');
select pg_temp.as_member(4);
delete from public.announcements where title = 'Anunț nou #1233a';
reset role;
select is(array[(pg_temp.ann('Anunț nou #1233a')).form_instance_id,
                (select id from altul_instance where (pg_temp.instance(id)).closed_at is null)],
  array[(select id from altul_instance), (select id from altul_instance)],
  'nor delete it');

-- ==================== 3. A Cerere de aprobare ====================

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, audience, form_id)
values ('Cerere #1233a', 'Text', pg_temp.org(), 'org', pg_temp.f('Separat #1233a'));
reset role;
select is(array[(pg_temp.ann('Cerere #1233a')).approval_status, ((pg_temp.ann('Cerere #1233a')).form_instance_id is not null)::text],
  array['pending', 'true'],
  'a Group Manager''s Announcement to the whole organization waits for BC, its Form already placed');
select is((pg_temp.instance((pg_temp.ann('Cerere #1233a')).form_instance_id)).group_id, pg_temp.org(),
  'its instance is the Organization Group''s');

select pg_temp.as_member(3);
select throws_ok($$ select public.send_form_response((pg_temp.ann('Cerere #1233a')).form_instance_id,
                                                     pg_temp.answers('Separat #1233a'), null, null) $$,
  'PT409', 'form_closed', 'its Form refuses answers until BC approves it, even its author''s');
select is(public.form_instance_view((pg_temp.ann('Cerere #1233a')).form_instance_id)->'can_answer', 'false'::jsonb,
  'and the author is told so');
reset role;
select pg_temp.as_member(4);
select throws_ok($$ select public.send_form_response((pg_temp.ann('Cerere #1233a')).form_instance_id,
                                                     pg_temp.answers('Separat #1233a'), null, null) $$,
  'PT404', 'form_instance_not_found', 'a Member who cannot read the pending Announcement does not find its Form');
reset role;
select pg_temp.as_member(1);
select throws_ok($$ select public.send_form_response((pg_temp.ann('Cerere #1233a')).form_instance_id,
                                                     pg_temp.answers('Separat #1233a'), null, null) $$,
  'PT409', 'form_closed', 'nor does BC answer it before approving');
select lives_ok($$ select public.approve_announcement((pg_temp.ann('Cerere #1233a')).id) $$,
  'BC approves it');
reset role;
select pg_temp.as_member(4);
select lives_ok($$ select public.send_form_response((pg_temp.ann('Cerere #1233a')).form_instance_id,
                                                    pg_temp.answers('Separat #1233a'), null, null) $$,
  'once approved, its Form takes answers');
reset role;
select pg_temp.as_member(3);
select is((select count(*) from public.form_responses
            where instance_id = (pg_temp.ann('Cerere #1233a')).form_instance_id)::integer, 1,
  'the author of an Announcement on the Organization Group reads its Responses');
reset role;
select pg_temp.as_member(6);
select is((select count(*) from public.form_responses
            where instance_id = (pg_temp.ann('Cerere #1233a')).form_instance_id)::integer, 0,
  'another Group''s manager does not');
reset role;

select pg_temp.as_member(3);
update public.announcements set form_id = pg_temp.f('Unic #1233a') where title = 'Cerere #1233a';
reset role;
select is((pg_temp.ann('Cerere #1233a')).approval_status, 'pending',
  'placing another Form on the approved OSUBB-wide Announcement sends it back to BC');
select pg_temp.as_member(4);
select throws_ok($$ select public.send_form_response((pg_temp.ann('Cerere #1233a')).form_instance_id,
                                                     pg_temp.answers('Unic #1233a'), 'announcement',
                                                     (pg_temp.ann('Cerere #1233a')).id) $$,
  'PT404', 'form_instance_not_found', 'and until BC approves it again, its new Form is out of reach');
reset role;

-- ==================== 5. delete_form while placed ====================

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, form_id)
values ('Șters #1233a', 'Text', pg_temp.g('Grup #1233a'), pg_temp.f('De șters #1233a'));
reset role;
select pg_temp.as_member(1);
select throws_ok($$ select public.delete_form(pg_temp.f('De șters #1233a')) $$,
  'PT409', 'form_in_use', 'a Form placed on an Announcement is not deleted');
reset role;
select pg_temp.as_member(3);
update public.announcements set form_id = null where title = 'Șters #1233a';
reset role;
select pg_temp.as_member(1);
select lives_ok($$ select public.delete_form(pg_temp.f('De șters #1233a')) $$,
  'once taken off, with nobody having answered, it is deleted');
reset role;
select is(pg_temp.instance_count('De șters #1233a'), 0, 'with its closed instance');

-- ==================== 6. Who reads an open separate instance ====================

select pg_temp.as_member(3);
select ok(cardinality(pg_temp.readers()) >= 2,
  'a Group Manager reads the instances on the Announcements they manage');
select is(pg_temp.readers(), pg_temp.managed_instances(),
  'exactly those the Announcements'' manage rule lets them manage (Group Manager)');
reset role;
select pg_temp.as_member(4);
select is(pg_temp.readers(), '{}'::bigint[], 'a Member who manages nothing reads none');
reset role;
select pg_temp.as_member(5);
select is(pg_temp.readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (BCE)');
reset role;
select pg_temp.as_member(6);
select is(pg_temp.readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (another Group''s manager)');
reset role;
select pg_temp.as_member(1);
select is(pg_temp.readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (BC)');
reset role;
select pg_temp.as_member(2);
select is(pg_temp.readers(), pg_temp.managed_instances(), 'the reader set follows the manage rule (Moderator)');
reset role;
select pg_temp.test_login(pg_temp.u(3), '{}'::jsonb);
select is(pg_temp.readers(), '{}'::bigint[], 'a caller without organization claims reads none');
reset role;

select * from finish();
rollback;
