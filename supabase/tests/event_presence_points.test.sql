-- #1240 (ruling R67, spec 2026-11-16 section C, decisions 15, 17 and 20):
-- sending an Event's Form gives the completed Task of its points, or keeps on
-- the entry the reason there is none.
--
-- Sections:
--   1. the Task: its Group, Campaign (kept once closed), title, actor, points,
--      deadline, its 'created' row and its one Notification;
--   2. the four reasons, each returned and kept, the first that applies
--      winning; no points set;
--   3. the title cut to 240;
--   4. private.presence_points_outcomes against private.is_work_decider;
--   5. a 150-Member Event: every Task written, nobody's task_create cap
--      touched, and one change of the points for all of them.
--
-- Fixture prefix 12400000-0000-0000-0000-0000000000NN.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(29);

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('12400000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- ==================== Fixtures ====================
-- 1 BC, 2 Moderator, 3 and 7 Group Responsibles of Grup, 4 and 5 Voluntari
-- in Grup, 6 Group Manager of Grup, 8 a BCE with no position in Grup, 9 an Activ with
-- no position in Grup (the Manager of Nivel, whose Minimum Level is 2, where 8
-- is Responsible); 1000-1149 Voluntari with no Group.
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.1240@test.local'
  from (select generate_series(1, 9) as n union all select generate_series(1000, 1149)) as members;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #1240 ' || n, 'member.' || n || '.1240@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 8 then 'bce' when 9 then 'activ' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
  from (select generate_series(1, 9) as n union all select generate_series(1000, 1149)) as members;

insert into public.groups (name, category, min_level, status) values
  ('Grup #1240',    'department', 0, 'active'),
  ('Nivel #1240',   'department', 2, 'active'),
  ('Arhivat #1240', 'department', 0, 'archived');
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g('Grup #1240'),    pg_temp.u(3), 'responsible'),
  (pg_temp.g('Grup #1240'),    pg_temp.u(4), 'member'),
  (pg_temp.g('Grup #1240'),    pg_temp.u(5), 'member'),
  (pg_temp.g('Grup #1240'),    pg_temp.u(6), 'manager'),
  (pg_temp.g('Grup #1240'),    pg_temp.u(7), 'responsible'),
  (pg_temp.g('Nivel #1240'),   pg_temp.u(9), 'manager'),
  (pg_temp.g('Nivel #1240'),   pg_temp.u(8), 'responsible'),
  (pg_temp.g('Arhivat #1240'), pg_temp.u(6), 'manager');

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login(pg_temp.u(n), case n
    when 1 then '{"member_role":"bc","member_level":6}'
    when 2 then '{"member_role":"moderator","member_level":9}'
    when 8 then '{"member_role":"bce","member_level":5}'
    when 9 then '{"member_role":"activ","member_level":2}'
    else '{"member_role":"voluntar","member_level":1}' end::jsonb)
$$;

-- Looked up as the owner, whatever the session may read.
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
create function pg_temp.ev(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.events where title = p_title
$$;
create function pg_temp.campaign() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.campaigns where name = 'Campanie #1240'
$$;
create function pg_temp.presence(p_event bigint) returns public.event_presence
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence where event_id = p_event
$$;
create function pg_temp.entry(p_event bigint, n integer) returns public.event_presence_entries
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence_entries where event_id = p_event and member_id = pg_temp.u(n)
$$;
create function pg_temp.task(p_event bigint, n integer) returns public.tasks
language sql stable security definer set search_path = '' as $$
  select task.* from public.tasks as task
   where task.id = (select entry.task_id from public.event_presence_entries as entry
                     where entry.event_id = p_event and entry.member_id = pg_temp.u(n))
$$;
create function pg_temp.evaluation(p_task bigint) returns public.task_evaluations
language sql stable security definer set search_path = '' as $$
  select * from public.task_evaluations where task_id = p_task and reversed_at is null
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
-- The current Member gives the code and sends the Form, through the wrappers.
create function pg_temp.attend(p_event bigint) returns void language plpgsql as $$
begin
  perform public.give_presence_code(p_event, pg_temp.code(p_event));
  perform public.send_form_response((pg_temp.presence(p_event)).form_instance_id,
                                    pg_temp.answers((pg_temp.presence(p_event)).form_instance_id), null, null);
end;
$$;

select pg_temp.as_member(1);
select public.create_form('Separat #1240', null, 'separate', 0,
  '[{"type": "single_choice", "text": "Cum a fost?", "required": true,
     "options": [{"label": "Bine"}, {"label": "Rău"}]}]'::jsonb);
select public.create_campaign(pg_temp.g('Grup #1240'), 'Campanie #1240');
reset role;
select pg_temp.test_clear_jwt();

-- Events written as the owner (approved), their codes on show now.
insert into public.events (title, type, group_id, starts_at, ends_at, min_level, campaign_id, created_by) values
  ('Ev #1240',          'activitate', pg_temp.g('Grup #1240'), now() + interval '30 minutes', now() + interval '90 minutes', 0, pg_temp.campaign(), pg_temp.u(3)),
  ('Fără puncte #1240', 'activitate', pg_temp.g('Grup #1240'), now() + interval '30 minutes', null, 0, null, pg_temp.u(3)),
  ('Setat de BC #1240', 'activitate', pg_temp.g('Grup #1240'), now() + interval '30 minutes', null, 0, null, pg_temp.u(1)),
  (repeat('x', 240),    'activitate', pg_temp.g('Grup #1240'), now() + interval '30 minutes', null, 0, null, pg_temp.u(3)),
  ('Mulți #1240',       'activitate', pg_temp.g('Grup #1240'), now() + interval '30 minutes', null, 0, null, pg_temp.u(3));

select pg_temp.as_member(3);
select public.set_event_presence(pg_temp.ev('Ev #1240'), pg_temp.f('Separat #1240'), 5, 4);
select public.set_event_presence(pg_temp.ev('Fără puncte #1240'), pg_temp.f('Separat #1240'));
select public.set_event_presence(pg_temp.ev(repeat('x', 240)), pg_temp.f('Separat #1240'), 1, 5);
select public.set_event_presence(pg_temp.ev('Mulți #1240'), pg_temp.f('Separat #1240'), 2, 3);
reset role;
select pg_temp.as_member(1);
select public.set_event_presence(pg_temp.ev('Setat de BC #1240'), pg_temp.f('Separat #1240'), 3, 3);
reset role;

-- The Event's Campaign closes before anyone sends the Form.
update public.campaigns set is_active = false where id = pg_temp.campaign();

-- ==================== 1. The Task ====================

select pg_temp.as_member(4);
select lives_ok($$ select pg_temp.attend(pg_temp.ev('Ev #1240')) $$,
  'a Member present sends the Event''s Form');
reset role;
select isnt((pg_temp.entry(pg_temp.ev('Ev #1240'), 4)).task_id, null,
  'and receives a completed Task, kept on the entry');
select is((pg_temp.entry(pg_temp.ev('Ev #1240'), 4)).no_points_reason, null, 'with no reason beside it');
select is(array[(pg_temp.task(pg_temp.ev('Ev #1240'), 4)).group_id, (pg_temp.task(pg_temp.ev('Ev #1240'), 4)).campaign_id],
  array[pg_temp.g('Grup #1240'), pg_temp.campaign()],
  'in the Event''s Group and Campaign -- the Campaign kept although it has closed since');
select is((pg_temp.task(pg_temp.ev('Ev #1240'), 4)).title, 'Prezență: Ev #1240', 'titled after the Event');
select is(array[(pg_temp.task(pg_temp.ev('Ev #1240'), 4)).created_by,
                (pg_temp.evaluation((pg_temp.task(pg_temp.ev('Ev #1240'), 4)).id)).evaluated_by],
  array[pg_temp.u(3), pg_temp.u(3)],
  'written and evaluated as points_set_by, not as the Member who sent the Form');
select is(array[(pg_temp.task(pg_temp.ev('Ev #1240'), 4)).status::text,
                (pg_temp.evaluation((pg_temp.task(pg_temp.ev('Ev #1240'), 4)).id)).difficulty::text,
                (pg_temp.evaluation((pg_temp.task(pg_temp.ev('Ev #1240'), 4)).id)).rating::text,
                (pg_temp.evaluation((pg_temp.task(pg_temp.ev('Ev #1240'), 4)).id)).points::text,
                (pg_temp.task(pg_temp.ev('Ev #1240'), 4)).deadline::text],
  array['completed', '5', '4', '10', now()::text],
  'completed with the points set in advance (5 x rating_mult(4) = 10), deadline now');
select is((select sum(ledger.delta)::integer from public.points_ledger as ledger
            where ledger.member_id = pg_temp.u(4) and ledger.task_id = (pg_temp.task(pg_temp.ev('Ev #1240'), 4)).id),
  10, 'the ledger credits the Member');
select is((select activity.details->>'presence_event_id' from public.task_activity as activity
            where activity.task_id = (pg_temp.task(pg_temp.ev('Ev #1240'), 4)).id and activity.kind = 'created'),
  pg_temp.ev('Ev #1240')::text, 'its created row names the Event');
select is((select count(*)::integer from public.notifications as notification
            where notification.member_id = pg_temp.u(4) and notification.title = 'Task evaluat: Prezență: Ev #1240'),
  1, 'the Member hears "Task evaluat" once');

select pg_temp.as_member(3);
select throws_ok(
  $$ select public.create_completed_task(pg_temp.u(5), pg_temp.g('Grup #1240'), 'Task #1240', null, null, null,
       pg_temp.campaign(), 3, 3, 'Notă') $$,
  'PT400', 'invalid_campaign',
  'an ordinary completed Task still refuses the closed Campaign');
reset role;

-- ==================== 2. The four reasons ====================

select pg_temp.as_member(3);
select pg_temp.attend(pg_temp.ev('Ev #1240'));
select pg_temp.attend(pg_temp.ev('Fără puncte #1240'));
reset role;
select pg_temp.as_member(1);
select pg_temp.attend(pg_temp.ev('Ev #1240'));
select pg_temp.attend(pg_temp.ev('Fără puncte #1240'));
select pg_temp.attend(pg_temp.ev('Setat de BC #1240'));
reset role;
select pg_temp.as_member(2);
select pg_temp.attend(pg_temp.ev('Ev #1240'));
reset role;
select pg_temp.as_member(7);
select pg_temp.attend(pg_temp.ev('Ev #1240'));
select pg_temp.attend(pg_temp.ev('Setat de BC #1240'));
reset role;
select pg_temp.as_member(8);
select pg_temp.attend(pg_temp.ev('Ev #1240'));
reset role;
select pg_temp.as_member(4);
select pg_temp.attend(pg_temp.ev('Fără puncte #1240'));
reset role;

select is(array[(pg_temp.entry(pg_temp.ev('Ev #1240'), 3)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Ev #1240'), 1)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Ev #1240'), 2)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Ev #1240'), 7)).no_points_reason],
  array['set_by_you', 'bc_or_moderator', 'bc_or_moderator', 'not_awardable'],
  'whoever set the points, BC, the Moderator and a Responsible under a Responsible''s points keep their reason');
select is((select count(*)::integer from public.event_presence_entries as entry
            where entry.event_id = pg_temp.ev('Ev #1240')
              and entry.member_id in (pg_temp.u(1), pg_temp.u(2), pg_temp.u(3), pg_temp.u(7))
              and (entry.task_id is not null or entry.form_sent_at is null)),
  0, 'and none of them receives a Task, though each sent the Form');
select isnt((pg_temp.entry(pg_temp.ev('Ev #1240'), 8)).task_id, null,
  'a BCE with no position in the Group receives one from a Group Responsible');
select is(array[(pg_temp.entry(pg_temp.ev('Fără puncte #1240'), 4)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Fără puncte #1240'), 3)).no_points_reason,
                (pg_temp.entry(pg_temp.ev('Fără puncte #1240'), 1)).no_points_reason],
  array['no_points_set', 'no_points_set', 'no_points_set'],
  'no points set comes first, before every other reason');
select is((select count(*)::integer from public.tasks where title = 'Prezență: Fără puncte #1240'),
  0, 'and an Event without points gives nobody a Task');
select is((pg_temp.entry(pg_temp.ev('Setat de BC #1240'), 1)).no_points_reason, 'set_by_you',
  'set_by_you comes before bc_or_moderator');
select is((pg_temp.evaluation((pg_temp.task(pg_temp.ev('Setat de BC #1240'), 7)).id)).evaluated_by, pg_temp.u(1),
  'the Responsible refused a Responsible''s points receives BC''s');

-- ==================== 3. The title cut ====================

select pg_temp.as_member(4);
select pg_temp.attend(pg_temp.ev(repeat('x', 240)));
reset role;
select is((pg_temp.task(pg_temp.ev(repeat('x', 240)), 4)).title, 'Prezență: ' || repeat('x', 229) || '…',
  'a long title is cut after "Prezență: " as "Anulat: " is');
select is(char_length((pg_temp.task(pg_temp.ev(repeat('x', 240)), 4)).title), 240, 'to the Task title''s 240');

-- ==================== 4. Who receives points: one read per Group ====================

create temp table decided as
select grp.id as group_id, setter.n as setter, member.n as member,
       outcome.no_points_reason as reason,
       private.is_work_decider(grp.id, pg_temp.u(member.n), pg_temp.u(setter.n)) as decider,
       private.meets_group_min_level(grp.id, pg_temp.u(member.n)) as meets,
       grp.status = 'active' as active
  from public.groups as grp
  cross join generate_series(1, 9) as setter (n)
  cross join generate_series(1, 9) as member (n)
  cross join lateral private.presence_points_outcomes(grp.id, pg_temp.u(setter.n), true, array[pg_temp.u(member.n)]) as outcome
 where grp.name in ('Grup #1240', 'Nivel #1240', 'Arhivat #1240');

select is((select count(*)::integer from decided
            where setter <> member and member not in (1, 2)
              and (reason is null) is distinct from (decider and meets and active)),
  0, 'a Member receives points exactly when private.is_work_decider, the Minimum Level and an active Group allow it');
select ok((select count(*) filter (where reason is null) > 0 and count(*) filter (where reason = 'not_awardable') > 0
             from decided where setter <> member and member not in (1, 2)),
  'and both outcomes occur among the pairs compared');
select is((select array_agg(distinct reason) from decided where setter = member), array['set_by_you'],
  'every Member is set_by_you under their own points');
select is((select array_agg(distinct reason order by reason) from decided where member in (1, 2) and setter <> member),
  array['bc_or_moderator'], 'and BC and the Moderator are bc_or_moderator under anyone else''s');

-- ==================== 5. A 150-Member Event ====================

-- The setter has already written 200 Tasks today: Presence counted, 150 more
-- would take them past the cap of 300.
insert into public.tasks (title, group_id, created_by) values ('Umplutură #1240', pg_temp.g('Grup #1240'), pg_temp.u(3));
select count(private.log_task_activity((select id from public.tasks where title = 'Umplutură #1240'),
                                       'created', pg_temp.u(3), null, null, 'todo', null, '{}'::jsonb))
  from generate_series(1, 200);

do $$
declare
  v_n integer;
begin
  for v_n in 1000..1149 loop
    perform pg_temp.as_member(v_n);
    perform pg_temp.attend(pg_temp.ev('Mulți #1240'));
    execute 'reset role';
  end loop;
end;
$$;
select pg_temp.test_clear_jwt();

select is((select count(*)::integer from public.tasks as task
            join public.task_evaluations as evaluation on evaluation.task_id = task.id and evaluation.reversed_at is null
           where task.title = 'Prezență: Mulți #1240' and task.created_by = pg_temp.u(3)
             and evaluation.points = 2),
  150, '150 Members each receive their Task, written as the setter');
select ok((select count(*) from public.task_activity
            where actor_id = pg_temp.u(3) and kind = 'created' and created_at > clock_timestamp() - interval '24 hours') >= 350,
  'each with a created row naming the setter');
select lives_ok($$ select private.require_daily_cap('task_create', pg_temp.u(3)) $$,
  'and none of them counts toward the setter''s task_create cap');

select pg_temp.as_member(3);
create temp table changed_all as
select public.set_event_presence_points(pg_temp.ev('Mulți #1240'), 3, 3, 'Corectare #1240') as result;
reset role;
select is(((select result from changed_all)->>'changed')::integer, 150,
  'one change of the points corrects all 150 Tasks');
select is((select count(*)::integer from public.tasks as task
            join public.task_evaluations as evaluation on evaluation.task_id = task.id and evaluation.reversed_at is null
           where task.title = 'Prezență: Mulți #1240' and evaluation.points = 3 and evaluation.difficulty = 3),
  150, 'each now standing on the new points');

select * from finish();
rollback;
