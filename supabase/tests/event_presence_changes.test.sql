-- #1240 (ruling R67, spec 2026-11-16 section C, decisions 17, 18, 20 and 21):
-- Presence after the Form -- changing, adding and taking off the points for
-- everyone, opening the Form again, the 09:00 Reminder, taking one Member off
-- the list, and what deleting a Presence Task or the Event leaves.
--
-- Sections:
--   1. changing the points: the preview, every Task corrected on the same
--      Task with the ledger showing the reversal, rejudged against the new
--      setter, one Notification each;
--   2. adding and taking off the points;
--   3. who may change them, and malformed input;
--   4. after the Form closed: without and with p_reopen_form; reopen_presence_form;
--   5. the Reminder's hour and recipients;
--   6. taking one Member off the list, in each state, and everything that
--      skips them afterwards; R59;
--   7. the Tracker's delete of a Presence Task;
--   8. deleting the Event leaves the Tasks and their points;
--   9. approve_event after the first code.
--
-- Fixture prefix 12400100-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(83);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12400100-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 and 7 Group Responsibles of Grup, 4, 5 and 6 Voluntari
-- in Grup, 8 Group Manager of Grup, 9 a Voluntar with no Group.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1240c@test.local' from generate_series(1, 9) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1240c ' || n, 'member.' || n || '.1240c@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
  from generate_series(1, 9) n;

insert into public.groups (name, category, min_level) values ('Grup #1240c', 'department', 0);
create function pg_temp.g() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = 'Grup #1240c'
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g(), pg_temp.u(3), 'responsible'),
  (pg_temp.g(), pg_temp.u(4), 'member'),
  (pg_temp.g(), pg_temp.u(5), 'member'),
  (pg_temp.g(), pg_temp.u(6), 'member'),
  (pg_temp.g(), pg_temp.u(7), 'responsible'),
  (pg_temp.g(), pg_temp.u(8), 'manager');

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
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
create function pg_temp.entry(p_event bigint, n integer) returns public.event_presence_entries
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence_entries where event_id = p_event and member_id = pg_temp.u(n)
$$;
create function pg_temp.evaluation(p_task bigint) returns public.task_evaluations
language sql stable security definer set search_path = '' as $$
  select * from public.task_evaluations where task_id = p_task and reversed_at is null
$$;
create function pg_temp.ledger(n integer, p_task bigint) returns integer[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(ledger.delta order by ledger.id), '{}')
    from public.points_ledger as ledger
   where ledger.member_id = pg_temp.u(n) and ledger.task_id = p_task
$$;
-- What the ledger keeps of a deleted Task: its rows, by the Task's title.
create function pg_temp.ledger_deleted(n integer, p_title text) returns integer[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(ledger.delta order by ledger.id), '{}')
    from public.points_ledger as ledger
   where ledger.member_id = pg_temp.u(n) and ledger.task_id is null and ledger.deleted_task_title = p_title
$$;
create function pg_temp.notices(n integer, p_title text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(notification.body order by notification.id), '{}')
    from public.notifications as notification
   where notification.member_id = pg_temp.u(n) and notification.title = p_title
$$;
create function pg_temp.code(p_event bigint) returns text
language sql stable security definer set search_path = '' as $$
  select private.presence_code_at(secret.secret, p_event, floor(extract(epoch from now()) / 30)::bigint)
    from private.event_presence_secrets as secret
   where secret.event_id = p_event
$$;
create function pg_temp.answers(p_instance bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('question_id', question.id, 'option_ids', jsonb_build_array(option.id)))
    from public.form_instances as instance
    join public.form_questions as question on question.form_id = instance.form_id and question.position = 1
    join public.form_question_options as option on option.question_id = question.id and option.position = 1
   where instance.id = p_instance
$$;
create function pg_temp.give(p_event bigint) returns void language plpgsql as $$
begin
  perform public.give_presence_code(p_event, pg_temp.code(p_event));
end;
$$;
create function pg_temp.send(p_event bigint) returns void language plpgsql as $$
begin
  perform public.send_form_response((pg_temp.presence(p_event)).form_instance_id,
                                    pg_temp.answers((pg_temp.presence(p_event)).form_instance_id), null, null);
end;
$$;
-- Members n give the code at an Event and, for those in p_send, send its Form.
create function pg_temp.attend(p_event bigint, p_give integer[], p_send integer[]) returns void
language plpgsql as $$
declare
  v_n integer;
begin
  foreach v_n in array p_give loop
    perform pg_temp.as_member(v_n);
    perform pg_temp.give(p_event);
    if v_n = any (p_send) then
      perform pg_temp.send(p_event);
    end if;
    execute 'reset role';
  end loop;
  perform pg_temp.test_clear_jwt();
end;
$$;
-- The end of the next day, Romania's time: the window a reopening gives.
create function pg_temp.end_of_tomorrow() returns timestamptz language sql stable as $$
  select ((((now() at time zone 'Europe/Bucharest')::date + 2)::timestamp) at time zone 'Europe/Bucharest')
$$;

select pg_temp.as_member(1);
select public.create_form('Separat #1240c', null, 'separate', 0,
  '[{"type": "single_choice", "text": "Cum a fost?", "required": true,
     "options": [{"label": "Bine"}, {"label": "Rău"}]}]'::jsonb);
reset role;
select pg_temp.test_clear_jwt();

-- Events written as the owner (approved), their codes on show now.
insert into public.events (title, type, group_id, starts_at, ends_at, min_level, created_by)
select title, 'activitate', pg_temp.g(), now() + interval '30 minutes', null, 0, pg_temp.u(3)
  from unnest(array['Schimb #1240c', 'Adaug #1240c', 'Scot #1240c', 'Închis #1240c', 'Memento #1240c',
                    'Redeschis #1240c', 'Elimin #1240c', 'Tracker #1240c', 'Șters #1240c', 'Aprobare #1240c',
                    'Fără prezență #1240c']) as title;
insert into public.events (title, type, group_id, starts_at, ends_at, min_level, created_by)
values ('Organizație #1240c', 'activitate', pg_temp.org(), now() + interval '30 minutes', null, 0, pg_temp.u(9));

select pg_temp.as_member(3);
select public.set_event_presence(pg_temp.ev('Schimb #1240c'),    pg_temp.f('Separat #1240c'), 5, 4);
select public.set_event_presence(pg_temp.ev('Adaug #1240c'),     pg_temp.f('Separat #1240c'));
select public.set_event_presence(pg_temp.ev('Scot #1240c'),      pg_temp.f('Separat #1240c'), 2, 3);
select public.set_event_presence(pg_temp.ev('Închis #1240c'),    pg_temp.f('Separat #1240c'), 1, 3);
select public.set_event_presence(pg_temp.ev('Memento #1240c'),   pg_temp.f('Separat #1240c'));
select public.set_event_presence(pg_temp.ev('Redeschis #1240c'), pg_temp.f('Separat #1240c'));
select public.set_event_presence(pg_temp.ev('Elimin #1240c'),    pg_temp.f('Separat #1240c'), 2, 4);
select public.set_event_presence(pg_temp.ev('Tracker #1240c'),   pg_temp.f('Separat #1240c'), 3, 3);
select public.set_event_presence(pg_temp.ev('Șters #1240c'),     pg_temp.f('Separat #1240c'), 2, 3);
select public.set_event_presence(pg_temp.ev('Aprobare #1240c'),  pg_temp.f('Separat #1240c'), 2, 3);
reset role;
select pg_temp.as_member(1);
select public.set_event_presence(pg_temp.ev('Organizație #1240c'), pg_temp.f('Separat #1240c'));
reset role;
select pg_temp.test_clear_jwt();

select pg_temp.attend(pg_temp.ev('Schimb #1240c'),    array[3, 4, 5, 7, 9], array[3, 4, 5, 7]);
select pg_temp.attend(pg_temp.ev('Adaug #1240c'),     array[4, 5],          array[4, 5]);
select pg_temp.attend(pg_temp.ev('Scot #1240c'),      array[4, 5],          array[4, 5]);
select pg_temp.attend(pg_temp.ev('Închis #1240c'),    array[4, 5, 6, 9],    array[4]);
select pg_temp.attend(pg_temp.ev('Memento #1240c'),   array[4, 5, 6, 9],    array[4]);
select pg_temp.attend(pg_temp.ev('Redeschis #1240c'), array[5],             array[]::integer[]);
select pg_temp.attend(pg_temp.ev('Elimin #1240c'),    array[4, 7, 9],       array[4, 7]);
select pg_temp.attend(pg_temp.ev('Tracker #1240c'),   array[5],             array[5]);
select pg_temp.attend(pg_temp.ev('Șters #1240c'),     array[4],             array[4]);
select pg_temp.attend(pg_temp.ev('Aprobare #1240c'),  array[4],             array[]::integer[]);
select pg_temp.attend(pg_temp.ev('Organizație #1240c'), array[4],           array[4]);

create temp table before_change as
select (pg_temp.entry(pg_temp.ev('Schimb #1240c'), 4)).task_id as task_4,
       (pg_temp.evaluation((pg_temp.entry(pg_temp.ev('Schimb #1240c'), 4)).task_id)).id as evaluation_4;

-- ==================== 1. Changing the points ====================

select pg_temp.as_member(8);
select is(public.preview_event_presence_points(pg_temp.ev('Schimb #1240c'), 6, 4)
            - 'form_open_until' - 'current' - 'proposed',
  '{"members": 4, "added": 2, "changed": 2, "taken": 0, "without_points": 0, "form_closed": false, "owed": 1}'::jsonb,
  'the preview counts the Forms sent, what the new setter adds and changes, and who still owes the Form');
select is(public.preview_event_presence_points(pg_temp.ev('Schimb #1240c'), 6, 4)->'current',
  jsonb_build_object('difficulty', 5, 'rating', 4, 'points_set_by', pg_temp.u(3)),
  'and names the points now standing and their setter');
select is(public.set_event_presence_points(pg_temp.ev('Schimb #1240c'), 6, 4, 'Mai multe puncte') - 'presence',
  '{"added": 2, "changed": 2, "taken": 0, "unchanged": 0, "reopened": 0}'::jsonb,
  'the Group''s Manager changes the points: exactly what the preview said');
reset role;
select is(array[(pg_temp.presence(pg_temp.ev('Schimb #1240c'))).difficulty::text,
                (pg_temp.presence(pg_temp.ev('Schimb #1240c'))).points_set_by::text],
  array['6', pg_temp.u(8)::text], 'and becomes points_set_by');
select is((pg_temp.entry(pg_temp.ev('Schimb #1240c'), 4)).task_id, (select task_4 from before_change),
  'a Task already given is corrected in place, not replaced');
select is(array[(pg_temp.evaluation((select task_4 from before_change))).points::text,
                (pg_temp.evaluation((select task_4 from before_change))).evaluated_by::text,
                (pg_temp.evaluation((select task_4 from before_change))).note,
                (select status::text from public.tasks where id = (select task_4 from before_change))],
  array['12', pg_temp.u(8)::text, 'Mai multe puncte', 'completed'],
  'a new Evaluation with the new points, by the new setter, with the reason, the Task never returned to work');
select is((select array[reversed_by::text, reversal_reason] from public.task_evaluations
            where id = (select evaluation_4 from before_change)),
  array[pg_temp.u(8)::text, 'Mai multe puncte'], 'the old Evaluation is reversed as reopen_task reverses one');
select is(pg_temp.ledger(4, (select task_4 from before_change)), array[10, -10, 12],
  'the ledger shows the award, its reversal and the new award');
select is(array[(pg_temp.entry(pg_temp.ev('Schimb #1240c'), 3)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Schimb #1240c'), 7)).no_points_reason],
  array[null, null]::text[], 'judged again against the Manager, the two Responsibles now receive points');
select is(array[(pg_temp.evaluation((pg_temp.entry(pg_temp.ev('Schimb #1240c'), 7)).task_id)).points,
                (pg_temp.evaluation((pg_temp.entry(pg_temp.ev('Schimb #1240c'), 3)).task_id)).points],
  array[12, 12], 'a Task each, with the new points');
select is(pg_temp.notices(4, 'Punctaj de prezență schimbat: Schimb #1240c'),
  array['Acum ai 12 puncte (dificultate 6, calificativ 4). Motiv: Mai multe puncte'],
  'a Member whose points changed hears it once, with the reason');
select is(pg_temp.notices(7, 'Punctaj de prezență schimbat: Schimb #1240c'),
  array['Ai primit 12 puncte (dificultate 6, calificativ 4). Motiv: Mai multe puncte'],
  'so does one who now receives them');
select is(array[cardinality(pg_temp.notices(4, 'Task evaluat: Prezență: Schimb #1240c')),
                cardinality(pg_temp.notices(7, 'Task evaluat: Prezență: Schimb #1240c'))],
  array[1, 0], 'and no "Task evaluat" beside it: only the one the Form gave');
select is(pg_temp.entry(pg_temp.ev('Schimb #1240c'), 9),
  (select entry from public.event_presence_entries as entry
    where entry.event_id = pg_temp.ev('Schimb #1240c') and entry.member_id = pg_temp.u(9)
      and entry.task_id is null and entry.no_points_reason is null and entry.form_sent_at is null),
  'a Member who has not sent the Form is left as they were');

select pg_temp.as_member(3);
select is(public.set_event_presence_points(pg_temp.ev('Schimb #1240c'), 5, 4, 'Înapoi') - 'presence',
  '{"added": 0, "changed": 2, "taken": 2, "unchanged": 0, "reopened": 0}'::jsonb,
  'back with the Responsible as setter: two corrected, two taken off');
reset role;
select is(array[(pg_temp.entry(pg_temp.ev('Schimb #1240c'), 3)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Schimb #1240c'), 7)).no_points_reason],
  array['set_by_you', 'not_awardable'], 'each no_points_reason is written again against the new setter');
select is(array[(pg_temp.entry(pg_temp.ev('Schimb #1240c'), 7)).task_id::text,
                (pg_temp.entry(pg_temp.ev('Schimb #1240c'), 7)).removed_at::text],
  array[null, null]::text[], 'their Task goes, and they stay on the list');
select is(pg_temp.ledger_deleted(7, 'Prezență: Schimb #1240c'), array[12, -12],
  'the ledger keeps the award and its reversal, by the deleted Task''s title');
select is(pg_temp.notices(7, 'Punctaj de prezență schimbat: Schimb #1240c'),
  array['Punctele tale au fost retrase. Motiv: Înapoi'],
  'the Member hears that the points were taken back (the unread notice replaced)');

-- ==================== 2. Adding and taking off the points ====================

select pg_temp.as_member(3);
select is((public.set_event_presence_points(pg_temp.ev('Adaug #1240c'), 2, 3, 'Adăugate')->>'added')::integer, 2,
  'points added later give everyone who sent the Form a Task');
reset role;
select is(array[(pg_temp.evaluation((pg_temp.entry(pg_temp.ev('Adaug #1240c'), 4)).task_id)).points,
                (pg_temp.evaluation((pg_temp.entry(pg_temp.ev('Adaug #1240c'), 5)).task_id)).points],
  array[2, 2], 'with the points added');
select is((select created_by from public.tasks where id = (pg_temp.entry(pg_temp.ev('Adaug #1240c'), 4)).task_id),
  pg_temp.u(3), 'written as whoever added them');
select is((pg_temp.entry(pg_temp.ev('Adaug #1240c'), 4)).no_points_reason, null, 'no_points_set gives way');

create temp table before_take as
select (pg_temp.entry(pg_temp.ev('Scot #1240c'), 4)).task_id as task_4;
select pg_temp.as_member(3);
select is((public.set_event_presence_points(pg_temp.ev('Scot #1240c'), null, null, 'Fără puncte')->>'taken')::integer, 2,
  'points taken off delete every Task given');
reset role;
select is((pg_temp.presence(pg_temp.ev('Scot #1240c'))).points_set_by, null, 'and nobody stands as their setter');
select is((select count(*)::integer from public.tasks where id = (select task_4 from before_take)), 0,
  'the Task is gone');
select is(pg_temp.ledger_deleted(4, 'Prezență: Scot #1240c'), array[2, -2], 'with its points');
select is(array[(pg_temp.entry(pg_temp.ev('Scot #1240c'), 4)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Scot #1240c'), 4)).removed_at::text],
  array['no_points_set', null], 'the Member stays present, without points');

-- ==================== 3. Who may change them ====================

select pg_temp.as_member(3);
select throws_ok($$ select public.set_event_presence_points(pg_temp.ev('Schimb #1240c'), 5, null, 'x') $$,
  'PT400', 'presence_points_incomplete', 'a Dificultate without a Nota is malformed');
select throws_ok($$ select public.set_event_presence_points(pg_temp.ev('Schimb #1240c'), 5, 4, '   ') $$,
  'PT400', 'reason_required', 'a change needs a reason');
select throws_ok($$ select public.set_event_presence_points(pg_temp.ev('Schimb #1240c'), 5, 4, repeat('x', 2001)) $$,
  'PT400', 'reason_too_long', 'of at most 2000 characters');
select throws_ok($$ select public.set_event_presence_points(pg_temp.ev('Fără prezență #1240c'), 5, 4, 'x') $$,
  'PT404', 'event_presence_not_found', 'an Event without Presence has no points to change');
reset role;
select pg_temp.as_member(9);
select throws_ok($$ select public.set_event_presence_points(pg_temp.ev('Schimb #1240c'), 5, 4, 'x') $$,
  '42501', 'calendar_manage_forbidden', 'a Member who does not manage the Event cannot');
select throws_ok($$ select public.preview_event_presence_points(pg_temp.ev('Schimb #1240c'), 5, 4) $$,
  '42501', 'calendar_manage_forbidden', 'nor read the preview');
select throws_ok($$ select public.set_event_presence_points(pg_temp.ev('Organizație #1240c'), 5, 4, 'x') $$,
  '42501', 'presence_points_forbidden',
  'the creator of an Organization Event manages it but may not add a completed Task there');
reset role;

-- ==================== 4. After the Form closed ====================

select pg_temp.as_member(3);
select throws_ok($$ select public.reopen_presence_form(pg_temp.ev('Închis #1240c')) $$,
  'PT409', 'presence_form_open', 'the Form cannot be opened again while it is open');
reset role;

update public.event_presence set form_open_until = now() - interval '1 hour'
 where event_id = pg_temp.ev('Închis #1240c');
create temp table closed_until as
select (pg_temp.presence(pg_temp.ev('Închis #1240c'))).form_open_until as until;

select pg_temp.as_member(5);
select throws_ok($$ select pg_temp.send(pg_temp.ev('Închis #1240c')) $$,
  'PT409', 'form_closed', 'once the window has passed, a Member present no longer sends the Form');
reset role;

select pg_temp.as_member(3);
select is(public.preview_event_presence_points(pg_temp.ev('Închis #1240c'), 2, 3)->'owed', '3'::jsonb,
  'the preview names how many still owe it');
select is(public.preview_event_presence_points(pg_temp.ev('Închis #1240c'), 2, 3)->'form_closed', 'true'::jsonb,
  'now that it has closed');
select is((public.set_event_presence_points(pg_temp.ev('Închis #1240c'), 2, 3, 'Fără redeschidere')->>'reopened')::integer,
  0, 'a change without p_reopen_form opens nothing');
reset role;
select is((pg_temp.presence(pg_temp.ev('Închis #1240c'))).form_open_until, (select until from closed_until),
  'and leaves those who owe the Form as they were');

select pg_temp.as_member(3);
select is((public.set_event_presence_points(pg_temp.ev('Închis #1240c'), 2, 3, 'Cu redeschidere', true)->>'reopened')::integer,
  3, 'with p_reopen_form the same change opens the Form again for the three');
reset role;
select is(array[(pg_temp.presence(pg_temp.ev('Închis #1240c'))).form_open_until::text,
                ((pg_temp.presence(pg_temp.ev('Închis #1240c'))).form_reopened_at is not null)::text],
  array[pg_temp.end_of_tomorrow()::text, 'true'], 'until the end of the next day');
select is(array[cardinality(pg_temp.notices(5, 'Formular redeschis: Închis #1240c')),
                cardinality(pg_temp.notices(6, 'Formular redeschis: Închis #1240c')),
                cardinality(pg_temp.notices(9, 'Formular redeschis: Închis #1240c')),
                cardinality(pg_temp.notices(4, 'Formular redeschis: Închis #1240c'))],
  array[1, 1, 1, 0], 'one Notification to each who owes it, none to whoever sent it');

select pg_temp.as_member(5);
select lives_ok($$ select pg_temp.send(pg_temp.ev('Închis #1240c')) $$, 'the Member sends it now');
reset role;
select is((pg_temp.evaluation((pg_temp.entry(pg_temp.ev('Închis #1240c'), 5)).task_id)).points, 2,
  'and receives the points standing then');

update public.event_presence set form_open_until = now() - interval '1 hour'
 where event_id = pg_temp.ev('Închis #1240c');
select pg_temp.as_member(3);
select lives_ok($$ select public.reopen_presence_form(pg_temp.ev('Închis #1240c')) $$,
  'the Event''s managers open it again, as often as needed');
reset role;
select is((pg_temp.presence(pg_temp.ev('Închis #1240c'))).form_open_until, pg_temp.end_of_tomorrow(),
  'until the end of the next day');

select pg_temp.as_member(6);
select pg_temp.send(pg_temp.ev('Închis #1240c'));
reset role;
select pg_temp.as_member(9);
select pg_temp.send(pg_temp.ev('Închis #1240c'));
reset role;
update public.event_presence set form_open_until = now() - interval '1 hour'
 where event_id = pg_temp.ev('Închis #1240c');
select pg_temp.as_member(3);
select throws_ok($$ select public.reopen_presence_form(pg_temp.ev('Închis #1240c')) $$,
  'PT409', 'presence_form_not_owed', 'nor once everyone present has sent it');
reset role;
select pg_temp.as_member(4);
select throws_ok($$ select public.reopen_presence_form(pg_temp.ev('Închis #1240c')) $$,
  '42501', 'calendar_manage_forbidden', 'and only the Event''s managers may');
reset role;

-- ==================== 5. The Reminder ====================

-- Taken off before the Reminder, 6 owes nothing any more.
select pg_temp.as_member(3);
select public.remove_event_presence(pg_temp.ev('Memento #1240c'), pg_temp.u(6));
reset role;
-- Redeschis was opened again by hand: the Reminder is the first window's.
update public.event_presence set form_reopened_at = now() where event_id = pg_temp.ev('Redeschis #1240c');

-- The Form's last day: form_open_until is the midnight that ends it.
create temp table last_day as
select (((pg_temp.presence(pg_temp.ev('Memento #1240c'))).form_open_until - interval '1 microsecond')
          at time zone 'Europe/Bucharest')::date as day;
create function pg_temp.reminded(p_event text, n integer) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.notifications
   where member_id = pg_temp.u(n)
     and dedupe_key = 'event:' || pg_temp.ev(p_event)::text || ':presence_form:reminder'
$$;
create function pg_temp.at(p_day date, p_hour integer) returns timestamptz language sql immutable as $$
  select ((p_day::timestamp + make_interval(hours => p_hour)) at time zone 'Europe/Bucharest')
$$;

select private.send_reminders(pg_temp.at((select day from last_day) - 1, 9));
select is(pg_temp.reminded('Memento #1240c', 5), 0, 'no Reminder the day before the Form''s last day');
select private.send_reminders(pg_temp.at((select day from last_day), 10));
select is(pg_temp.reminded('Memento #1240c', 5), 0, 'nor on that day at any hour but 09:00');
select private.send_reminders(pg_temp.at((select day from last_day), 9));
select is(array[pg_temp.reminded('Memento #1240c', 5), pg_temp.reminded('Memento #1240c', 9)], array[1, 1],
  'at 09:00 on its last day, every Member present who has not sent the Form is reminded');
select is(array[pg_temp.reminded('Memento #1240c', 4), pg_temp.reminded('Memento #1240c', 6)], array[0, 0],
  'not one who sent it, nor one taken off the list');
select is((select title || ' / ' || body from public.notifications
            where member_id = pg_temp.u(5)
              and dedupe_key = 'event:' || pg_temp.ev('Memento #1240c')::text || ':presence_form:reminder'),
  'Completează formularul: Memento #1240c / Formularul de prezență se închide la sfârșitul zilei de azi.',
  'the Reminder names the Event and the day''s end');
select is(pg_temp.reminded('Redeschis #1240c', 5), 0, 'a reopened Form gets no Reminder: its reopening told them');
select private.send_reminders(pg_temp.at((select day from last_day), 9));
select is(pg_temp.reminded('Memento #1240c', 5), 1, 'a second run that hour repeats nothing');

-- ==================== 6. Taking one Member off the list ====================

create temp table before_removal as
select (pg_temp.entry(pg_temp.ev('Elimin #1240c'), 4)).task_id as task_4,
       (pg_temp.presence(pg_temp.ev('Elimin #1240c'))).form_instance_id as instance;
grant select on before_removal to authenticated;

select pg_temp.as_member(9);
select throws_ok($$ select public.remove_event_presence(pg_temp.ev('Elimin #1240c'), pg_temp.u(4)) $$,
  '42501', 'calendar_manage_forbidden', 'only the Event''s managers take a Member off the list');
reset role;
select pg_temp.as_member(3);
select throws_ok($$ select public.remove_event_presence(pg_temp.ev('Elimin #1240c'), null) $$,
  'PT400', 'invalid_member', 'a Member must be named');
select throws_ok($$ select public.remove_event_presence(pg_temp.ev('Elimin #1240c'), pg_temp.u(5)) $$,
  'PT404', 'presence_entry_not_found', 'a Member who never gave the code is not on the list');
select is(public.remove_event_presence(pg_temp.ev('Elimin #1240c'), pg_temp.u(4)),
  jsonb_build_object('member_id', pg_temp.u(4), 'task_deleted', true, 'points_reversed', -4),
  'a Member with a Task is taken off, the Task''s points taken back');
reset role;
select is(array[((pg_temp.entry(pg_temp.ev('Elimin #1240c'), 4)).removed_at is not null)::text,
                (pg_temp.entry(pg_temp.ev('Elimin #1240c'), 4)).removed_by::text,
                (pg_temp.entry(pg_temp.ev('Elimin #1240c'), 4)).task_id::text],
  array['true', pg_temp.u(3)::text, null], 'the entry records who removed them and keeps no Task');
select is(array[(select count(*)::integer from public.tasks where id = (select task_4 from before_removal))],
  array[0], 'the Task is deleted');
select is(pg_temp.ledger_deleted(4, 'Prezență: Elimin #1240c'), array[4, -4], 'with its points');
select is((select count(*)::integer from public.form_responses
            where instance_id = (select instance from before_removal) and member_id = pg_temp.u(4)),
  1, 'their Response stays');
select is(array[array_to_string(pg_temp.notices(4, 'Prezență retrasă: Elimin #1240c'), ' | '),
                cardinality(pg_temp.notices(4, 'Task șters: Prezență: Elimin #1240c'))::text,
                cardinality(pg_temp.notices(4, 'Task evaluat: Prezență: Elimin #1240c'))::text],
  array['Prezența ta la acest eveniment a fost retrasă, împreună cu taskul și punctele lui.', '0', '0'],
  'one Notification naming the Event, in place of the delete''s own, and the Task''s own gone with it');

select pg_temp.as_member(3);
select is(public.remove_event_presence(pg_temp.ev('Elimin #1240c'), pg_temp.u(7))->'task_deleted', 'false'::jsonb,
  'a Member who sent the Form without points is taken off');
reset role;
select is(pg_temp.notices(7, 'Prezență retrasă: Elimin #1240c'),
  array['Prezența ta la acest eveniment a fost retrasă.'], 'and told so');
select pg_temp.as_member(1);
select lives_ok($$ select public.remove_event_presence(pg_temp.ev('Elimin #1240c'), pg_temp.u(9)) $$,
  'BC takes off a Member who only gave the code');
reset role;
select pg_temp.as_member(3);
select throws_ok($$ select public.remove_event_presence(pg_temp.ev('Elimin #1240c'), pg_temp.u(4)) $$,
  'PT409', 'presence_removed', 'a Member taken off is not taken off twice');
reset role;

select pg_temp.as_member(4);
select throws_ok($$ select public.give_presence_code(pg_temp.ev('Elimin #1240c'), pg_temp.code(pg_temp.ev('Elimin #1240c'))) $$,
  'PT409', 'presence_removed', 'nor gives the code again at that Event');
select is((select item->>'present' from jsonb_array_elements(
             public.form_instance_view((select instance from before_removal))->'items') as item
            where item->>'kind' = 'event'),
  'false', 'their view of the Form no longer counts them present');
reset role;
select pg_temp.as_member(9);
select throws_ok($$ select pg_temp.send(pg_temp.ev('Elimin #1240c')) $$,
  'PT409', 'presence_required', 'the Form treats a removed entry as no entry');
reset role;

select pg_temp.as_member(3);
select is(public.preview_event_presence_points(pg_temp.ev('Elimin #1240c'), 3, 3) - 'form_open_until' - 'current' - 'proposed',
  '{"members": 0, "added": 0, "changed": 0, "taken": 0, "without_points": 0, "form_closed": false, "owed": 0}'::jsonb,
  'a change of the points and a reopening count nobody taken off');
select is(public.set_event_presence_points(pg_temp.ev('Elimin #1240c'), 3, 3, 'După eliminare') - 'presence',
  '{"added": 0, "changed": 0, "taken": 0, "unchanged": 0, "reopened": 0}'::jsonb,
  'and the change gives them nothing');
reset role;

select ok(private.member_deletion_holds(pg_temp.u(3)) ? 'event_presence_entries.removed_by',
  'taking a Member off the list holds the remover''s account (R59)');

-- ==================== 7. The Tracker's delete ====================

create temp table tracker_task as
select (pg_temp.entry(pg_temp.ev('Tracker #1240c'), 5)).task_id as id;
grant select on tracker_task to authenticated;
select pg_temp.as_member(3);
select lives_ok($$ select public.delete_task((select id from tracker_task), true) $$,
  'a Presence Task is deleted from the Tracker with its points');
reset role;
select is(array[((pg_temp.entry(pg_temp.ev('Tracker #1240c'), 5)).removed_at is not null)::text,
                (pg_temp.entry(pg_temp.ev('Tracker #1240c'), 5)).removed_by::text,
                (pg_temp.entry(pg_temp.ev('Tracker #1240c'), 5)).task_id::text],
  array['true', pg_temp.u(3)::text, null],
  'and its Member is taken off the Event''s list the same way, so the list and the points agree');

-- ==================== 8. Deleting the Event ====================

create temp table kept_task as
select (pg_temp.entry(pg_temp.ev('Șters #1240c'), 4)).task_id as id;
select pg_temp.as_member(3);
select lives_ok($$ select public.delete_event(pg_temp.ev('Șters #1240c')) $$, 'the Event is deleted');
reset role;
select is(array[(select count(*)::integer from public.tasks where id = (select id from kept_task)),
                (select sum(delta)::integer from public.points_ledger
                  where member_id = pg_temp.u(4) and task_id = (select id from kept_task))],
  array[1, 2], 'every Task it gave stays, with its points');

-- ==================== 9. approve_event after the first code ====================

select set_config('osubb.deciding_approval', 'on', true);
update public.events set approval_status = 'pending' where id = pg_temp.ev('Aprobare #1240c');
select set_config('osubb.deciding_approval', 'off', true);
select pg_temp.as_member(1);
select throws_ok($$ select public.approve_event(pg_temp.ev('Aprobare #1240c'), 4, 4) $$,
  'PT409', 'event_presence_started', 'once the first code was given, approve_event no longer sets the points');
select lives_ok($$ select public.approve_event(pg_temp.ev('Aprobare #1240c')) $$, 'it approves the Event alone');
reset role;
select is((pg_temp.presence(pg_temp.ev('Aprobare #1240c'))).points_set_by, pg_temp.u(3),
  'and the points keep the setter the Tasks were written by');

select * from finish();
rollback;
