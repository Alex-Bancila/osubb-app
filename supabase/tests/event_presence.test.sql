-- #1239 (ruling R67, spec 2026-11-16 section C, decisions 15-20): Presence on
-- the server -- adding it to an Event, the Presence Code, giving the code.
--
-- Sections:
--   1. adding Presence: who, which Form, the points, changing and removing it
--      before the first code, create_event's arguments;
--   2. a Cerere de aprobare: the setup waits, approve_event sets the points;
--   3. the code's window: with an end, with none, all-day;
--   4. giving the code: the current and the previous number, an older one,
--      a second call, a reader only;
--   5. the wrong-code limit and its record;
--   6. the Event's Form: present only, until form_open_until;
--   7. after the first code: the Form, the Group and the Campaign fixed, no
--      cancelling; stopping;
--   8. who reads;
--   9. Member Deletion (R59);
--  10. deleting the Event; its instance closed never before it was made
--      (#1255);
--  11. the loc list dates an Event's loc by the Event and runs newest first
--      by that date (2026-12-04).
--
-- Fixture prefix 12390000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(96);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12390000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 Group Responsible of Grup, 4 and 6 Voluntari in Grup,
-- 5 a BCE with no position, 7 Group Responsible of Grup Doi, 8 a Voluntar
-- with no Group.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1239@test.local' from generate_series(1, 8) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1239 ' || n, 'member.' || n || '.1239@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 5 then 'bce' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
from generate_series(1, 8) n;

insert into public.groups (name, category, min_level) values
  ('Grup #1239', 'department', 0),
  ('Grup Doi #1239', 'department', 0);
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g('Grup #1239'),     pg_temp.u(3), 'responsible'),
  (pg_temp.g('Grup #1239'),     pg_temp.u(4), 'member'),
  (pg_temp.g('Grup #1239'),     pg_temp.u(6), 'member'),
  (pg_temp.g('Grup Doi #1239'), pg_temp.u(7), 'responsible');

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
create function pg_temp.ev(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.events where title = p_title
$$;
create function pg_temp.presence(p_event bigint) returns public.event_presence
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence where event_id = p_event
$$;
create function pg_temp.instance(p_id bigint) returns public.form_instances
language sql stable security definer set search_path = '' as $$
  select * from public.form_instances where id = p_id
$$;
create function pg_temp.instance_count(p_form text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.form_instances where form_id = pg_temp.f(p_form)
$$;
create function pg_temp.entry(p_event bigint, n integer) returns public.event_presence_entries
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence_entries where event_id = p_event and member_id = pg_temp.u(n)
$$;
create function pg_temp.misses(p_event bigint, n integer) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from private.presence_code_misses where event_id = p_event and member_id = pg_temp.u(n)
$$;
-- The number on show p_offset steps from now (0 the current one).
create function pg_temp.code(p_event bigint, p_offset integer) returns text
language sql stable security definer set search_path = '' as $$
  select private.presence_code_at(secret.secret, p_event, floor(extract(epoch from now()) / 30)::bigint + p_offset)
    from private.event_presence_secrets as secret
   where secret.event_id = p_event
$$;
-- A number that is neither the current nor the previous one.
create function pg_temp.wrong(p_event bigint) returns text language sql stable as $$
  select candidate
    from unnest(array['000000', '111111', '222222']) as candidate
   where candidate not in (pg_temp.code(p_event, 0), pg_temp.code(p_event, -1))
   limit 1
$$;
create function pg_temp.answers(p_instance bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('question_id', question.id, 'option_ids', jsonb_build_array(option.id)))
    from public.form_instances as instance
    join public.form_questions as question on question.form_id = instance.form_id and question.position = 1
    join public.form_question_options as option on option.question_id = question.id and option.position = 1
   where instance.id = p_instance
$$;

create function pg_temp.question() returns jsonb language sql immutable as $$
  select '[{"type": "single_choice", "text": "Cum a fost?", "required": true,
            "options": [{"label": "Bine"}, {"label": "Rău"}]}]'::jsonb
$$;
select pg_temp.as_member(1);
select public.create_form('Separat #1239', null, 'separate', 0, pg_temp.question());
select public.create_form('Altul #1239',   null, 'separate', 0, pg_temp.question());
select public.create_form('Unic #1239',    null, 'single',   0, pg_temp.question());
select public.create_form('Nivel #1239',   null, 'separate', 2, pg_temp.question());
select public.create_form('Arhivat #1239', null, 'separate', 0, pg_temp.question());
select public.archive_form(pg_temp.f('Arhivat #1239'));
select public.create_campaign(pg_temp.g('Grup #1239'), 'Campanie #1239');
reset role;
select pg_temp.test_clear_jwt();

-- Events written as the owner, so their times may sit anywhere around now.
insert into public.events (title, type, group_id, starts_at, ends_at, min_level, created_by) values
  ('Ev #1239',          'activitate', pg_temp.g('Grup #1239'), now() + interval '30 minutes',  now() + interval '90 minutes', 0, pg_temp.u(3)),
  ('Scos #1239',        'activitate', pg_temp.g('Grup #1239'), now() + interval '1 day',       null,                          0, pg_temp.u(3)),
  ('Departe #1239',     'activitate', pg_temp.g('Grup #1239'), now() + interval '61 minutes',  null,                          0, pg_temp.u(3)),
  ('Aproape #1239',     'activitate', pg_temp.g('Grup #1239'), now() + interval '59 minutes',  null,                          0, pg_temp.u(3)),
  ('Trecut #1239',      'activitate', pg_temp.g('Grup #1239'), now() - interval '5 hours',     now() - interval '121 minutes', 0, pg_temp.u(3)),
  ('Abia trecut #1239', 'activitate', pg_temp.g('Grup #1239'), now() - interval '5 hours',     now() - interval '119 minutes', 0, pg_temp.u(3)),
  ('Grație #1239',      'activitate', pg_temp.g('Grup #1239'), now() - interval '5 hours',     now() - interval '2 hours 15 seconds', 0, pg_temp.u(3)),
  ('Ascuns #1239',      'activitate', pg_temp.g('Grup #1239'), now() + interval '30 minutes',  null,                          5, pg_temp.u(1));

-- ==================== 1. Adding Presence ====================

select pg_temp.as_member(3);
select lives_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Separat #1239')) $$,
  'a Group Responsible adds Presence with a Form and no points');
reset role;
select is(array[(pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)).form_id::text,
                (pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)).group_id::text,
                (pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)).label,
                (pg_temp.presence(pg_temp.ev('Ev #1239'))).difficulty::text],
  array[pg_temp.f('Separat #1239')::text, pg_temp.g('Grup #1239')::text, 'Ev #1239', null],
  'it gets a new instance of that Form, with the Event''s Group and title, and no points');
select is((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_open_until,
  ((((now() + interval '90 minutes' - interval '1 microsecond') at time zone 'Europe/Bucharest')::date + 2)::timestamp)
    at time zone 'Europe/Bucharest',
  'the Form stays open until the end of the day after the Event''s last day');

select pg_temp.as_member(3);
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Unic #1239')) $$,
  'PT400', 'single_form_not_allowed_for_event',
  'a Form made as a single instance is refused');
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Nivel #1239')) $$,
  'PT404', 'form_not_found',
  'a Form above the caller''s Level is not found');
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Separat #1239'), 5, null) $$,
  'PT400', 'presence_points_incomplete',
  'a Dificultate without a Nota is malformed');
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Separat #1239'), 11, 3) $$,
  'PT400', 'invalid_difficulty',
  'a Dificultate above 10 is malformed');
reset role;

select pg_temp.as_member(1);
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Arhivat #1239')) $$,
  'PT409', 'form_archived',
  'an archived Form is refused');
reset role;

select pg_temp.as_member(4);
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Separat #1239')) $$,
  '42501', 'calendar_manage_forbidden',
  'a Member who does not manage the Event cannot add Presence');
reset role;

select pg_temp.as_member(3);
select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Separat #1239'), 5, 4);
reset role;
select is(array[(pg_temp.presence(pg_temp.ev('Ev #1239'))).difficulty, (pg_temp.presence(pg_temp.ev('Ev #1239'))).rating],
  array[5, 4], 'a manager who may add a completed Task in the Group sets the points');
select is((pg_temp.presence(pg_temp.ev('Ev #1239'))).points_set_by, pg_temp.u(3),
  'and becomes points_set_by');

create temp table first_instance as select (pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id as id;
select pg_temp.as_member(3);
select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Altul #1239'), 5, 4);
reset role;
select is((pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)).form_id,
  pg_temp.f('Altul #1239'), 'before the first code the Form is swapped for a new instance');
select is(pg_temp.instance_count('Separat #1239'), 0,
  'and the old instance, which has no Response, goes');

select pg_temp.as_member(3);
select public.set_event_presence(pg_temp.ev('Scos #1239'), pg_temp.f('Separat #1239'));
select lives_ok(
  $$ select public.set_event_presence(pg_temp.ev('Scos #1239'), null) $$,
  'before the first code Presence is removed');
reset role;
select is(array[(select count(*)::integer from public.event_presence where event_id = pg_temp.ev('Scos #1239')),
                pg_temp.instance_count('Separat #1239')],
  array[0, 0], 'removing it removes its row and its instance');

select pg_temp.as_member(3);
select lives_ok(
  $$ select public.create_event(p_title => 'Creat #1239', p_type => 'activitate',
       p_group_id => pg_temp.g('Grup #1239'), p_starts_at => now() + interval '2 days',
       p_presence_form_id => pg_temp.f('Separat #1239'), p_presence_difficulty => 3, p_presence_rating => 5) $$,
  'create_event adds Presence in the same call');
reset role;
select is(array[(pg_temp.presence(pg_temp.ev('Creat #1239'))).difficulty, (pg_temp.presence(pg_temp.ev('Creat #1239'))).rating],
  array[3, 5], 'with its points');

-- ==================== 2. A Cerere de aprobare ====================

select pg_temp.as_member(7);
select throws_ok(
  $$ select public.create_event(p_title => 'Org #1239', p_type => 'activitate',
       p_group_id => pg_temp.org(), p_starts_at => now() + interval '30 minutes',
       p_presence_form_id => pg_temp.f('Separat #1239'), p_presence_difficulty => 3, p_presence_rating => 3) $$,
  '42501', 'presence_points_forbidden',
  'points need the right to add a completed Task in the Event''s Group');
select public.create_event(p_title => 'Org #1239', p_type => 'activitate',
  p_group_id => pg_temp.org(), p_starts_at => now() + interval '30 minutes',
  p_presence_form_id => pg_temp.f('Separat #1239'));
select throws_ok(
  $$ select public.presence_code(pg_temp.ev('Org #1239')) $$,
  'PT409', 'event_not_approved',
  'a Cerere de aprobare shows no code: its Presence waits with it');
reset role;

select pg_temp.as_member(1);
select lives_ok(
  $$ select public.approve_event(pg_temp.ev('Org #1239'), 6, 3) $$,
  'approve_event sets the points of the Presence it approves');
reset role;
select is(array[(pg_temp.presence(pg_temp.ev('Org #1239'))).difficulty::text,
                (pg_temp.presence(pg_temp.ev('Org #1239'))).rating::text,
                (pg_temp.presence(pg_temp.ev('Org #1239'))).points_set_by::text],
  array['6', '3', pg_temp.u(1)::text], 'and the approver becomes points_set_by');

-- Its creator manages it but awards nothing on the Organization Group, so
-- they may not take the points off by removing Presence either.
select pg_temp.as_member(7);
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Org #1239'), null) $$,
  '42501', 'presence_points_forbidden',
  'removing Presence that has points needs the right to set them');
reset role;

-- ==================== 3. The code's window ====================

select pg_temp.as_member(3);
select public.set_event_presence(pg_temp.ev(title), pg_temp.f('Separat #1239'))
  from (values ('Departe #1239'), ('Aproape #1239'), ('Trecut #1239'), ('Abia trecut #1239'), ('Grație #1239')) as t(title);
select ok((public.presence_code(pg_temp.ev('Ev #1239'))->>'code') ~ '^[0-9]{6}$',
  'presence_code gives the Event''s managers six digits');
select is((public.presence_code(pg_temp.ev('Ev #1239'))->>'expires_at')::timestamptz,
  to_timestamp((floor(extract(epoch from now()) / 30) + 1) * 30),
  'and the instant they change');
select is(public.presence_code(pg_temp.ev('Ev #1239'))->>'code', pg_temp.code(pg_temp.ev('Ev #1239'), 0),
  'the number on show is the current step''s');
select throws_ok(
  $$ select public.presence_code(pg_temp.ev('Departe #1239')) $$,
  'PT409', 'presence_not_open',
  'no code 61 minutes before the start');
select lives_ok(
  $$ select public.presence_code(pg_temp.ev('Aproape #1239')) $$,
  'a code 59 minutes before the start');
select throws_ok(
  $$ select public.presence_code(pg_temp.ev('Trecut #1239')) $$,
  'PT409', 'presence_not_open',
  'no code 121 minutes after the end');
select lives_ok(
  $$ select public.presence_code(pg_temp.ev('Abia trecut #1239')) $$,
  'a code 119 minutes after the end');
reset role;

select pg_temp.as_member(4);
select throws_ok(
  $$ select public.presence_code(pg_temp.ev('Ev #1239')) $$,
  '42501', 'calendar_manage_forbidden',
  'a Member who does not manage the Event is never shown the code');
reset role;

-- An Event at 18:00 with no end ends at midnight; its code closes at 02:00.
select ok(private.presence_code_window('2026-12-10 18:00+02', null) @> '2026-12-11 01:59+02'::timestamptz,
  'an Event at 18:00 with no end takes a code at 01:59 the next day');
select ok(not private.presence_code_window('2026-12-10 18:00+02', null) @> '2026-12-11 02:01+02'::timestamptz,
  'and none at 02:01');
-- An all-day Event of 10-11 December ends at midnight after the 11th.
select ok(private.presence_code_window('2026-12-10 00:00+02', '2026-12-12 00:00+02') @> '2026-12-12 01:59+02'::timestamptz,
  'an all-day Event takes a code at 01:59 after its last day');
select ok(not private.presence_code_window('2026-12-10 00:00+02', '2026-12-12 00:00+02') @> '2026-12-12 02:01+02'::timestamptz,
  'and none at 02:01');
select is(array[private.presence_form_open_until('2026-12-10 18:00+02', null),
                private.presence_form_open_until('2026-12-10 00:00+02', '2026-12-12 00:00+02')],
  array['2026-12-12 00:00+02'::timestamptz, '2026-12-13 00:00+02'::timestamptz],
  'the Form closes at the end of the day after the Event''s last day, with no end or all-day');

-- ==================== 4. Giving the code ====================

select is((pg_temp.presence(pg_temp.ev('Ev #1239'))).started_at, null, 'no code given yet');

select pg_temp.as_member(4);
select is(public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.code(pg_temp.ev('Ev #1239'), 0))->>'already_present',
  'false', 'a Member who reads the Event gives the current code');
reset role;
select isnt(pg_temp.entry(pg_temp.ev('Ev #1239'), 4), null, 'and is present');
select is((pg_temp.presence(pg_temp.ev('Ev #1239'))).started_at, (pg_temp.entry(pg_temp.ev('Ev #1239'), 4)).code_given_at,
  'the first code starts Presence');

select pg_temp.as_member(4);
select is(public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.wrong(pg_temp.ev('Ev #1239')))->>'already_present',
  'true', 'a second call changes nothing and says so');
reset role;
select is(pg_temp.misses(pg_temp.ev('Ev #1239'), 4), 0, 'not even as a wrong code');

select pg_temp.as_member(6);
select lives_ok(
  $$ select public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.code(pg_temp.ev('Ev #1239'), -1)) $$,
  'the previous code is accepted');
reset role;
select isnt(pg_temp.entry(pg_temp.ev('Ev #1239'), 6), null, 'and records the Member present');

select pg_temp.as_member(5);
select is(public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.code(pg_temp.ev('Ev #1239'), -2))->>'message',
  'presence_code_invalid', 'a code two steps old is refused');
select is(current_setting('response.status', true), '409', 'with HTTP 409, as a raised refusal');
reset role;
select is(array[(pg_temp.entry(pg_temp.ev('Ev #1239'), 5)).member_id::text, pg_temp.misses(pg_temp.ev('Ev #1239'), 5)::text],
  array[null, '1'], 'nobody is recorded present, and the miss is kept');

select pg_temp.as_member(4);
select throws_ok(
  $$ select public.give_presence_code(pg_temp.ev('Ascuns #1239'), '123456') $$,
  'PT404', 'event_not_found',
  'a Member who cannot read the Event cannot give its code');
select throws_ok(
  $$ select public.give_presence_code(pg_temp.ev('Ev #1239'), '12a456') $$,
  'PT400', 'invalid_presence_code',
  'a code that is not six digits is malformed');
select throws_ok(
  $$ select public.give_presence_code(pg_temp.ev('Trecut #1239'), pg_temp.code(pg_temp.ev('Trecut #1239'), 0)) $$,
  'PT409', 'presence_not_open',
  'no code is taken outside its window');
select lives_ok(
  $$ select public.give_presence_code(pg_temp.ev('Grație #1239'), pg_temp.code(pg_temp.ev('Grație #1239'), -1)) $$,
  'the last number shown is still taken for one step after the window');
reset role;

-- ==================== 5. The wrong-code limit ====================

select pg_temp.as_member(5);
select is((select count(*)::integer
             from (select public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.wrong(pg_temp.ev('Ev #1239'))) as answer
                     from generate_series(1, 9) as attempt) as attempts
            where attempts.answer->>'message' = 'presence_code_invalid'),
  9, 'nine more wrong codes are each refused');
select throws_ok(
  $$ select public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.code(pg_temp.ev('Ev #1239'), 0)) $$,
  'PT409', 'rate_limited',
  'after ten wrong codes in an hour even the right one is refused');
reset role;
select is(pg_temp.misses(pg_temp.ev('Ev #1239'), 5), 10, 'and no more than ten are kept');
select is(private.member_deletion_goes(pg_temp.u(5))->>'presence_code_misses', '10',
  'a wrong-code record is the account''s own and goes with it (R59)');

update private.presence_code_misses set missed_at = missed_at - interval '61 minutes'
 where event_id = pg_temp.ev('Ev #1239') and member_id = pg_temp.u(5);
select is(private.purge_presence_code_misses(), 10, 'the purge deletes every record an hour old');
select ok(exists (select 1 from cron.job
                   where jobname = 'osubb-purge-presence-code-misses' and schedule = '* * * * *'),
  'and runs every minute');

select pg_temp.as_member(5);
select public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.wrong(pg_temp.ev('Ev #1239')));
select lives_ok(
  $$ select public.give_presence_code(pg_temp.ev('Ev #1239'), pg_temp.code(pg_temp.ev('Ev #1239'), 0)) $$,
  'an hour on, the right code is taken');
reset role;
select is(pg_temp.misses(pg_temp.ev('Ev #1239'), 5), 0, 'and the Member''s misses go with it');

select pg_temp.as_member(4);
select throws_ok('select * from private.presence_code_misses', '42501', null,
  'no client role reads the wrong-code record');
select throws_ok('select * from private.event_presence_secrets', '42501', null,
  'nor the Event''s secret');
reset role;

-- ==================== 6. The Event's Form ====================

select pg_temp.as_member(8);
select throws_ok(
  $$ select public.send_form_response((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id,
       pg_temp.answers((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id), null, null) $$,
  'PT409', 'presence_required',
  'a Member who reads the Event but gave no code cannot send its Form');
reset role;

select pg_temp.as_member(4);
select is((public.form_instance_view((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)->>'can_answer')::boolean,
  true, 'a Member present is offered the Form');
select lives_ok(
  $$ select public.send_form_response((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id,
       pg_temp.answers((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id), null, null) $$,
  'and sends it');
reset role;
select isnt((pg_temp.entry(pg_temp.ev('Ev #1239'), 4)).form_sent_at, null, 'the entry records the Form sent');

select pg_temp.as_member(3);
select ok((public.presence_code(pg_temp.ev('Ev #1239'))->>'code') is not null, 'the code is still shown');
select ok((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id = any (private.form_instance_reader_ids()),
  'the Event''s managers read its instance''s Responses');
reset role;
-- An archived Form's Responses are in the archive, BC's alone, and its loc
-- takes no answer, until it comes back (2026-12-04).
select pg_temp.as_member(1);
select public.archive_form((pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)).form_id);
reset role;
select pg_temp.as_member(3);
select ok(not (pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id = any (private.form_instance_reader_ids()),
  'the Event''s managers no longer read them once its Form is archived');
reset role;
select pg_temp.as_member(1);
select public.unarchive_form((pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id)).form_id);
reset role;
select pg_temp.as_member(3);
select ok((pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id = any (private.form_instance_reader_ids()),
  'and read them again once it is unarchived');
reset role;
select pg_temp.as_member(4);
select ok(not (pg_temp.presence(pg_temp.ev('Ev #1239'))).form_instance_id = any (private.form_instance_reader_ids()),
  'a Member present does not');
reset role;

-- ==================== 7. After the first code ====================

select pg_temp.as_member(3);
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Separat #1239'), 5, 4) $$,
  'PT409', 'event_presence_started',
  'after the first code the Form is not swapped');
select throws_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), null) $$,
  'PT409', 'event_presence_started',
  'nor taken off');
select lives_ok(
  $$ select public.set_event_presence(pg_temp.ev('Ev #1239'), pg_temp.f('Altul #1239'), 5, 4) $$,
  'the same setup again is accepted and changes nothing');
select throws_ok(
  $$ select public.cancel_event(pg_temp.ev('Ev #1239'), 'Motiv #1239') $$,
  'PT409', 'event_presence_started',
  'the Event is not cancelled');
reset role;

select pg_temp.as_member(1);
select throws_ok(
  $$ select public.update_event(pg_temp.ev('Ev #1239'), 'Ev #1239', 'activitate', pg_temp.g('Grup Doi #1239'),
       now() + interval '30 minutes', now() + interval '90 minutes', null, null, null, 0, null, false) $$,
  'PT409', 'event_presence_started',
  'its Group does not change');
select throws_ok(
  $$ select public.update_event(pg_temp.ev('Ev #1239'), 'Ev #1239', 'activitate', pg_temp.g('Grup #1239'),
       now() + interval '30 minutes', now() + interval '90 minutes', null, null, null, 0,
       (select id from public.campaigns where name = 'Campanie #1239'), false) $$,
  'PT409', 'event_presence_started',
  'nor its Campaign');
select lives_ok(
  $$ select public.update_event(pg_temp.ev('Ev #1239'), 'Ev nou #1239', 'activitate', pg_temp.g('Grup #1239'),
       now() + interval '30 minutes', now() + interval '90 minutes', null, null, null, 0, null, false) $$,
  'its title still does');
reset role;
select is((pg_temp.instance((pg_temp.presence(pg_temp.ev('Ev nou #1239'))).form_instance_id)).label, 'Ev nou #1239',
  'and the instance follows it');

select pg_temp.as_member(3);
select lives_ok($$ select public.stop_event_presence(pg_temp.ev('Ev nou #1239')) $$,
  'its managers stop Presence');
select throws_ok(
  $$ select public.presence_code(pg_temp.ev('Ev nou #1239')) $$,
  'PT409', 'presence_stopped',
  'no code is shown afterwards');
select throws_ok(
  $$ select public.stop_event_presence(pg_temp.ev('Ev nou #1239')) $$,
  'PT409', 'presence_stopped',
  'stopping twice is refused');
reset role;
select pg_temp.as_member(8);
select throws_ok(
  $$ select public.give_presence_code(pg_temp.ev('Ev nou #1239'), pg_temp.code(pg_temp.ev('Ev nou #1239'), 0)) $$,
  'PT409', 'presence_stopped',
  'nor taken');
reset role;
select pg_temp.as_member(6);
select lives_ok(
  $$ select public.send_form_response((pg_temp.presence(pg_temp.ev('Ev nou #1239'))).form_instance_id,
       pg_temp.answers((pg_temp.presence(pg_temp.ev('Ev nou #1239'))).form_instance_id), null, null) $$,
  'a Member present keeps the Form after Presence stops');
reset role;

update public.event_presence set form_open_until = now() - interval '1 second'
 where event_id = pg_temp.ev('Ev nou #1239');
select pg_temp.as_member(5);
select throws_ok(
  $$ select public.send_form_response((pg_temp.presence(pg_temp.ev('Ev nou #1239'))).form_instance_id,
       pg_temp.answers((pg_temp.presence(pg_temp.ev('Ev nou #1239'))).form_instance_id), null, null) $$,
  'PT409', 'form_closed',
  'after form_open_until the Form is closed, even to a Member present');
reset role;

-- ==================== 8. Who reads ====================

select pg_temp.as_member(5);
select is((select count(*)::integer from public.event_presence_entries where event_id = pg_temp.ev('Ev nou #1239')),
  3, 'a BCE reads who was present at an Event they read');
reset role;
select pg_temp.as_member(3);
select is((select count(*)::integer from public.event_presence_entries where event_id = pg_temp.ev('Ev nou #1239')),
  3, 'so do the Event''s managers');
reset role;
select pg_temp.as_member(4);
select is((select array_agg(member_id) from public.event_presence_entries where event_id = pg_temp.ev('Ev nou #1239')),
  array[pg_temp.u(4)], 'a Voluntar reads only their own entry');
select is((select count(*)::integer from public.event_presence where event_id = pg_temp.ev('Ev nou #1239')),
  1, 'and the Event''s Presence, as they read the Event');
reset role;

-- ==================== 9. Member Deletion (R59) ====================

select ok(private.member_deletion_holds(pg_temp.u(4)) ? 'event_presence_entries.member_id',
  'a Presence holds the account');
select ok(private.member_deletion_holds(pg_temp.u(3)) ? 'event_presence.points_set_by',
  'so do Presence points someone set');

-- ==================== 10. Deleting the Event ====================

create temp table kept_instance as
select (pg_temp.presence(pg_temp.ev('Ev nou #1239'))).form_instance_id as id, pg_temp.ev('Ev nou #1239') as event_id;
-- #1255: the instance as if another transaction made it after the deleting
-- one began. created_at moves to the wall clock: later than this
-- transaction's now() (a closed_at of now() would break
-- form_instances_closed_at_ck), never later than the closing update's
-- updated_at (clock_timestamp()).
update public.form_instances set created_at = clock_timestamp() where id = (select id from kept_instance);
select ok((pg_temp.instance((select id from kept_instance))).created_at > now(),
  'its instance, with Responses, made after this transaction began');
select pg_temp.as_member(3);
select lives_ok($$ select public.delete_event(pg_temp.ev('Ev nou #1239')) $$,
  'an Event with Presence given is deleted');
reset role;
select is(array[(select count(*)::integer from public.event_presence where event_id = (select event_id from kept_instance)),
                (select count(*)::integer from public.event_presence_entries where event_id = (select event_id from kept_instance)),
                (select count(*)::integer from public.form_responses where instance_id = (select id from kept_instance))],
  array[0, 0, 2], 'its Presence and the entries go; the Responses stay');
select isnt((pg_temp.instance((select id from kept_instance))).closed_at, null, 'on its instance, closed');
select is((pg_temp.instance((select id from kept_instance))).closed_at,
          (pg_temp.instance((select id from kept_instance))).created_at,
  'when it was made, never before');

-- ==================== 11. The loc list, dated ====================
-- Every instance here was made in this transaction, so created_at alone
-- would leave the Events in id order; their starts lie hours apart.

select pg_temp.as_member(1);
select is((select l.dated_at from public.form_instance_list() as l
            where l.item_kind = 'event' and l.item_id = pg_temp.ev('Trecut #1239')),
          now() - interval '5 hours',
  'an Event''s loc is dated by the Event''s start, not when its Form was placed');
select is((select array_agg(l.item_id order by l.ordinality)
             from public.form_instance_list() with ordinality as l
            where l.item_kind = 'event'),
          (select array_agg(presence.event_id order by event.starts_at desc, presence.form_instance_id desc)
             from public.event_presence as presence
             join public.events as event on event.id = presence.event_id),
  'the Events'' locuri run newest first by the Event''s start');
reset role;

select * from finish();
rollback;
