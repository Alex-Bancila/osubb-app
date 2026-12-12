-- #1268 (ruling R68 part 2): a BCE member runs every OSUBB-wide Event and
-- Announcement.
--
-- Spec: docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md,
-- points 10-15. Personas (prefix 6810): 1 BC; 2 Moderator; 3 BCE A, Group
-- Responsible of the Department; 4 BCE B, Group Responsible of the Department;
-- 5 Activ, Group Manager of the Department (below BCE: still asks); 6 Voluntar,
-- member of the Department; 7 Activ, Group Manager of another Department.
begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(60);

-- ==================== Fixtures ====================

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('68100000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
insert into auth.users (id, email)
select pg_temp.u(n), 'member.' || n || '.6810@test.local' from generate_series(1, 7) n;
insert into public.profiles (id, full_name, email, role, status)
select pg_temp.u(n), 'Member #6810 ' || n, 'member.' || n || '.6810@test.local',
  (case n when 1 then 'bc' when 2 then 'moderator' when 3 then 'bce' when 4 then 'bce'
          when 5 then 'activ' when 7 then 'activ' else 'voluntar' end)::public.member_role,
  'activ'::public.member_status
  from generate_series(1, 7) n;
insert into public.groups (name, category, min_level) values
  ('Departament #6810', 'department', 0),
  ('Alt departament #6810', 'department', 0);
create function pg_temp.g(p_name text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where name = p_name
$$;
create function pg_temp.org() returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.groups where is_organization
$$;
insert into public.group_members (group_id, member_id, group_role) values
  (pg_temp.g('Departament #6810'), pg_temp.u(3), 'responsible'),
  (pg_temp.g('Departament #6810'), pg_temp.u(4), 'responsible'),
  (pg_temp.g('Departament #6810'), pg_temp.u(5), 'manager'),
  (pg_temp.g('Departament #6810'), pg_temp.u(6), 'member'),
  (pg_temp.g('Alt departament #6810'), pg_temp.u(7), 'manager');

create function pg_temp.as_member(n integer) returns void language sql as $$
  select pg_temp.test_login_leadership(pg_temp.u(n)) $$;

-- Read as the owner, whatever the session may read.
create function pg_temp.ann(p_title text) returns public.announcements
language sql stable security definer set search_path = '' as $$
  select * from public.announcements where title = p_title
$$;
create function pg_temp.ev(p_title text) returns public.events
language sql stable security definer set search_path = '' as $$
  select * from public.events where title = p_title
$$;
create function pg_temp.f(p_title text) returns bigint language sql stable security definer set search_path = '' as $$
  select id from public.forms where title = p_title
$$;
create function pg_temp.presence(p_event bigint) returns public.event_presence
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence where event_id = p_event
$$;
create function pg_temp.entry(p_event bigint, n integer) returns public.event_presence_entries
language sql stable security definer set search_path = '' as $$
  select * from public.event_presence_entries where event_id = p_event and member_id = pg_temp.u(n)
$$;
-- Whether the session reads an instance's answers (private.form_instance_reader_ids).
create function pg_temp.reads(p_instance bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_instance = any (private.form_instance_reader_ids())
$$;
-- The Announcement an Event wrote for itself.
create function pg_temp.event_ann(p_event_title text) returns public.announcements
language sql stable security definer set search_path = '' as $$
  select announcement.* from public.announcements as announcement
    join public.events as event on event.id = announcement.event_id
   where event.title = p_event_title
$$;
-- The standing award on a present Member's Task.
create function pg_temp.award(p_event bigint, n integer) returns integer
language sql stable security definer set search_path = '' as $$
  select evaluation.points from public.task_evaluations as evaluation
   where evaluation.task_id = (select entry.task_id from public.event_presence_entries as entry
                                where entry.event_id = p_event
                                  and entry.member_id = ('68100000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid)
     and evaluation.reversed_at is null
$$;
-- A command's jsonb result, or its refusal as {"error": ...}, so a refusal
-- fails the named assertion rather than end the file.
create function pg_temp.result(p_sql text) returns jsonb
language plpgsql as $$
declare
  v_result jsonb;
begin
  execute p_sql into v_result;
  return v_result;
exception when others then
  return jsonb_build_object('error', sqlerrm);
end;
$$;
create function pg_temp.answers(p_instance bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('question_id', question.id, 'option_ids', jsonb_build_array(option.id)))
    from public.form_instances as instance
    join public.form_questions as question on question.form_id = instance.form_id and question.position = 1
    join public.form_question_options as option on option.question_id = question.id and option.position = 1
   where instance.id = p_instance
$$;
-- The current Member gives the code the manager reads and sends the Form.
create function pg_temp.attend(p_event bigint, p_code text) returns void language plpgsql as $$
begin
  perform public.give_presence_code(p_event, p_code);
  perform public.send_form_response((pg_temp.presence(p_event)).form_instance_id,
                                    pg_temp.answers((pg_temp.presence(p_event)).form_instance_id), null, null);
end;
$$;

-- BC's Forms, on the Organization Group (R69: BC's, placed anywhere).
select pg_temp.as_member(1);
select public.create_form('Separat #6810', null, 'separate', 0,
  '[{"type": "single_choice", "text": "Cum a fost?", "required": true,
     "options": [{"label": "Bine"}, {"label": "Rău"}]}]'::jsonb);
select public.create_form('Unic #6810', null, 'single', 0,
  '[{"type": "single_choice", "text": "Vii?", "required": true,
     "options": [{"label": "Da"}, {"label": "Nu"}]}]'::jsonb);
-- BC's OSUBB-wide items, published at once.
insert into public.announcements (title, body, group_id, audience)
values ('Anunț BC #6810', 'Text', pg_temp.org(), 'org'),
       ('De șters BC #6810', 'Text', pg_temp.org(), 'org');
insert into public.announcements (title, body, group_id, audience, form_id)
values ('Separat BC #6810', 'Text', pg_temp.org(), 'org', pg_temp.f('Separat #6810')),
       ('Unic BC #6810', 'Text', pg_temp.org(), 'org', pg_temp.f('Unic #6810'));
insert into public.announcements (title, body, group_id, audience, form_id, min_level)
values ('Doar BC #6810', 'Text', pg_temp.org(), 'org', pg_temp.f('Separat #6810'), 6);
select public.create_event('Eveniment BC #6810', 'activitate', pg_temp.org(), now() + interval '30 minutes');
select public.create_event('De anulat BC #6810', 'activitate', pg_temp.org(), now() + interval '2 days');
select public.create_event('De șters BC #6810', 'activitate', pg_temp.org(), now() + interval '3 days');
reset role;
-- Another Group's OSUBB-wide Announcement, approved as the owner.
select pg_temp.test_clear_jwt();
insert into public.announcements (title, body, group_id, audience, created_by)
values ('Alt grup larg #6810', 'Text', pg_temp.g('Alt departament #6810'), 'org', pg_temp.u(7));
insert into public.events (title, type, group_id, starts_at, min_level, created_by)
values ('Local alt #6810', 'activitate', pg_temp.g('Alt departament #6810'), now() + interval '2 days', 0, pg_temp.u(7));

-- ==================== 1 · grants ====================

select ok(has_function_privilege('authenticated', 'private.can_delete_announcement(bigint, text, uuid)', 'execute')
          and not has_function_privilege('anon', 'private.can_delete_announcement(bigint, text, uuid)', 'execute')
          and (select prosecdef and proconfig @> array['search_path=""']
                 from pg_proc where oid = 'private.can_delete_announcement(bigint, text, uuid)'::regprocedure),
  'can_delete_announcement: a security-definer predicate with an empty search_path, for authenticated only');

-- ==================== 2 · no approval (point 10) ====================

select pg_temp.as_member(3);
insert into public.announcements (title, body, group_id, audience)
values ('Anunț BCE #6810', 'Text', pg_temp.org(), 'org'),
       ('Larg din grup BCE #6810', 'Text', pg_temp.g('Departament #6810'), 'org');
select public.create_event('Eveniment BCE #6810', 'activitate', pg_temp.org(), now() + interval '4 days');
reset role;
select is((pg_temp.ann('Anunț BCE #6810')).approval_status, 'approved',
  'a BCE member publishes an Organization Group Announcement at once');
select is((pg_temp.ann('Larg din grup BCE #6810')).approval_status, 'approved',
  'and an organisation-Audience Announcement from their own Group (point 14)');
select is((pg_temp.ev('Eveniment BCE #6810')).approval_status, 'approved',
  'and an Organization Group Event');

select pg_temp.as_member(5);
insert into public.announcements (title, body, group_id, audience)
values ('Anunț Activ #6810', 'Text', pg_temp.org(), 'org');
reset role;
select is((pg_temp.ann('Anunț Activ #6810')).approval_status, 'pending',
  'below BCE an OSUBB-wide Announcement still waits for approval');

select pg_temp.as_member(3);
select throws_ok($$ select public.approve_announcement((pg_temp.ann('Anunț Activ #6810')).id) $$,
  '42501', 'approval_forbidden', 'deciding a request stays BC''s and the Moderator''s');

-- ==================== 3 · Organization Group Announcements (points 13, 15) ====================

select lives_ok($$ update public.announcements set body = 'Editat de BCE' where title = 'Anunț BC #6810' $$,
  'a BCE member''s edit of another author''s Organization Group Announcement is accepted');
reset role;
select is((pg_temp.ann('Anunț BC #6810')).body, 'Editat de BCE',
  'a BCE member edits another author''s Organization Group Announcement');
select is((pg_temp.ann('Anunț BC #6810')).approval_status, 'approved',
  'and the edit keeps it published');

select pg_temp.as_member(3);
select lives_ok($$ update public.announcements set pinned = true where title = 'Anunț BC #6810' $$,
  'a BCE member''s pin of an OSUBB-wide Announcement passes the pin guard');
reset role;
select is((pg_temp.ann('Anunț BC #6810')).pinned, true, 'a BCE member pins it (point 15)');
select pg_temp.as_member(4);
update public.announcements set pinned = false where title = 'Anunț BC #6810';
reset role;
select is((pg_temp.ann('Anunț BC #6810')).pinned, false, 'and another BCE member unpins it');

select pg_temp.as_member(5);
select throws_ok($$ update public.announcements set pinned = true where title = 'Anunț Activ #6810' $$,
  '42501', 'announcement_pin_forbidden', 'below BCE the author still cannot pin an OSUBB-wide Announcement');
update public.announcements set body = 'Editat de Activ' where title = 'Anunț BC #6810';
reset role;
select is((pg_temp.ann('Anunț BC #6810')).body, 'Editat de BCE',
  'below BCE a Group Manager edits nobody else''s Organization Group Announcement');

select pg_temp.as_member(3);
delete from public.announcements where title = 'De șters BC #6810';
reset role;
select is((select count(*)::integer from public.announcements where title = 'De șters BC #6810'), 1,
  'a BCE member does not delete another author''s Organization Group Announcement (point 13)');
select pg_temp.as_member(3);
delete from public.announcements where title = 'Anunț BCE #6810';
reset role;
select is((select count(*)::integer from public.announcements where title = 'Anunț BCE #6810'), 0,
  'but deletes their own');
select pg_temp.as_member(1);
delete from public.announcements where title = 'De șters BC #6810';
reset role;
select is((select count(*)::integer from public.announcements where title = 'De șters BC #6810'), 0,
  'BC still deletes it');

select pg_temp.as_member(3);
select ok(private.can_manage_announcement(pg_temp.org(), 'announcement', pg_temp.u(1))
          and not private.can_delete_announcement(pg_temp.org(), 'announcement', pg_temp.u(1))
          and private.can_delete_announcement(pg_temp.org(), 'announcement', pg_temp.u(3)),
  'the two predicates: a BCE member manages BC''s Announcement, deletes only their own');
reset role;
select pg_temp.as_member(1);
select ok(private.can_delete_announcement(pg_temp.org(), 'announcement', pg_temp.u(3)),
  'BC deletes anyone''s');
reset role;
select pg_temp.as_member(3);
select ok(private.can_delete_announcement(pg_temp.g('Departament #6810'), 'announcement', pg_temp.u(5)),
  'a local Announcement keeps its own rule: its Group''s Responsible deletes it');
reset role;

-- ==================== 4 · another Group's OSUBB-wide Announcement (point 14) ====================

select pg_temp.as_member(3);
update public.announcements set body = 'Editat de BCE' where title = 'Alt grup larg #6810';
update public.announcements set pinned = true where title = 'Alt grup larg #6810';
delete from public.announcements where title = 'Alt grup larg #6810';
reset role;
select is(array[(pg_temp.ann('Alt grup larg #6810')).body, (pg_temp.ann('Alt grup larg #6810')).pinned::text],
  array['Text', 'false'],
  'a BCE member neither edits, pins nor deletes an OSUBB-wide Announcement of a Group they do not lead');

-- ==================== 5 · Organization Group Events (point 11) ====================

select pg_temp.as_member(3);
select ok(private.can_manage_event((pg_temp.ev('Eveniment BC #6810')).id),
  'a BCE member manages another author''s Organization Group Event');
select ok(not private.can_manage_event((pg_temp.ev('Local alt #6810')).id),
  'but not a local Event of a Group they do not lead');
select lives_ok(
  $$ select public.update_event(e.id, e.title, e.type::text, e.group_id, e.starts_at, e.ends_at, 'Aula Magna',
                                 e.capacity, e.description, e.min_level, e.campaign_id)
       from pg_temp.ev('De anulat BC #6810') as e $$,
  'edits it in place');
select throws_ok(
  $$ select public.update_event(e.id, e.title, e.type::text, pg_temp.g('Departament #6810'), e.starts_at, e.ends_at,
                                 e.location, e.capacity, e.description, e.min_level, e.campaign_id)
       from pg_temp.ev('De anulat BC #6810') as e $$,
  '42501', 'event_move_forbidden',
  'but never moves it off the Organization Group, where deleting it would be theirs');
select lives_ok(
  $$ select public.set_event_presence((pg_temp.ev('De anulat BC #6810')).id, pg_temp.f('Separat #6810'), 2, 3) $$,
  'adds Presence to it');
select lives_ok(
  $$ select public.cancel_event((pg_temp.ev('De anulat BC #6810')).id, 'Nu mai are loc') $$,
  'and cancels it');
select throws_ok(
  $$ select public.preview_event_presence_points((pg_temp.ev('De anulat BC #6810')).id, 5, 4) $$,
  'PT409', 'event_cancelled', 'a cancelled Event previews no change of its points, as setting them refuses');
select throws_ok($$ select public.delete_event((pg_temp.ev('De șters BC #6810')).id) $$,
  '42501', 'event_delete_forbidden',
  'but does not delete it for good: another author''s Organization Event is BC''s');
select lives_ok($$ select public.delete_event((pg_temp.ev('Eveniment BCE #6810')).id) $$,
  'their own they delete');
reset role;
select is((pg_temp.ev('De anulat BC #6810')).cancelled_at is not null, true, 'the cancellation is kept');
select is((select count(*)::integer from public.events where title = 'Eveniment BCE #6810'), 0, 'their own Event is gone');
select pg_temp.as_member(1);
select lives_ok($$ select public.delete_event((pg_temp.ev('De șters BC #6810')).id) $$,
  'BC deletes their Organization Event');
reset role;

select pg_temp.as_member(5);
select ok(not private.can_manage_event((pg_temp.ev('Eveniment BC #6810')).id),
  'below BCE a Group Manager manages nobody else''s Organization Group Event');
reset role;

-- ==================== 6 · Presence on an Organization Event (point 11) ====================

select pg_temp.as_member(3);
select lives_ok(
  $$ select public.set_event_presence((pg_temp.ev('Eveniment BC #6810')).id, pg_temp.f('Separat #6810'), 3, 4) $$,
  'a BCE member adds Presence with points to BC''s Organization Event');
create temp table code_6810 as select public.presence_code((pg_temp.ev('Eveniment BC #6810')).id) ->> 'code' as code;
reset role;
select ok((select code from code_6810) ~ '^[0-9]{6}$', 'and shows its Presence Code');
select is((pg_temp.presence((pg_temp.ev('Eveniment BC #6810')).id)).points_set_by, pg_temp.u(3),
  'the points are theirs');

select pg_temp.as_member(6);
select lives_ok($$ select pg_temp.attend((pg_temp.ev('Eveniment BC #6810')).id, (select code from code_6810)) $$,
  'a Voluntar present sends the Form');
reset role;
select ok((pg_temp.entry((pg_temp.ev('Eveniment BC #6810')).id, 6)).task_id is not null
          and (pg_temp.entry((pg_temp.ev('Eveniment BC #6810')).id, 6)).no_points_reason is null,
  'and receives the points a BCE member set on an Organization Event');

select pg_temp.as_member(1);
select lives_ok($$ select pg_temp.attend((pg_temp.ev('Eveniment BC #6810')).id, (select code from code_6810)) $$,
  'BC present sends the Form too');
reset role;
select is((pg_temp.entry((pg_temp.ev('Eveniment BC #6810')).id, 1)).no_points_reason, 'bc_or_moderator',
  'and receives no points: BC and the Moderator never do');

select pg_temp.as_member(4);
select is(pg_temp.result($$ select public.preview_event_presence_points((pg_temp.ev('Eveniment BC #6810')).id, 5, 4) $$)
            - 'form_open_until' - 'current' - 'proposed',
  '{"members": 2, "added": 0, "changed": 1, "taken": 0, "without_points": 1, "form_closed": false, "owed": 0}'::jsonb,
  'another BCE member previews a change of the points on the Organization Event: the Voluntar''s changes, BC gets none');
select is(pg_temp.result($$ select public.set_event_presence_points((pg_temp.ev('Eveniment BC #6810')).id, 5, 4, 'Mai multe puncte') $$)
            - 'presence',
  '{"added": 0, "changed": 1, "taken": 0, "reopened": 0, "unchanged": 1}'::jsonb,
  'and changes them: one award changed, BC''s entry left without points');
reset role;
select is(pg_temp.award((pg_temp.ev('Eveniment BC #6810')).id, 6), 10,
  'the Voluntar now holds the new award (5 x rating_mult(4))');

select is(
  (select no_points_reason from private.presence_points_outcomes(pg_temp.org(), pg_temp.u(5), true, array[pg_temp.u(6)])),
  'not_awardable', 'below BCE a Group Manager gives no points on an Organization Event');
select is(
  (select no_points_reason from private.presence_points_outcomes(pg_temp.g('Alt departament #6810'), pg_temp.u(3), true, array[pg_temp.u(6)])),
  'not_awardable', 'nor does a BCE member in a Group they do not lead: the rank reaches only the Organization');

select pg_temp.as_member(5);
select throws_ok(
  $$ select public.set_event_presence((pg_temp.ev('Eveniment BC #6810')).id, pg_temp.f('Separat #6810')) $$,
  '42501', 'calendar_manage_forbidden', 'below BCE nobody sets up Presence on BC''s Organization Event');
reset role;

-- ==================== 7 · Form answers (point 12) ====================

select pg_temp.as_member(4);
select ok((public.form_instance_view((pg_temp.presence((pg_temp.ev('Eveniment BC #6810')).id)).form_instance_id) ->> 'can_read_responses')::boolean,
  'another BCE member reads the answers of the Organization Event''s Form');
select ok((public.form_instance_view((pg_temp.ann('Separat BC #6810')).form_instance_id) ->> 'can_read_responses')::boolean,
  'and of a separate Form on an Organization Group Announcement');
select ok(not (public.form_instance_view((pg_temp.ann('Unic BC #6810')).form_instance_id) ->> 'can_read_responses')::boolean,
  'but not a single set, which stays its Form''s writers'' and BC''s');
select ok(not pg_temp.reads((pg_temp.ann('Doar BC #6810')).form_instance_id),
  'nor a separate set on an Organization Announcement above their level');
reset role;
select pg_temp.as_member(5);
select ok(not (public.form_instance_view((pg_temp.ann('Separat BC #6810')).form_instance_id) ->> 'can_read_responses')::boolean,
  'below BCE nobody else reads an Organization Announcement''s answers');
reset role;

-- ==================== 8 · requests, rejected items and the Event's Announcement ====================

select pg_temp.as_member(5);
select public.create_event('Cerere Activ #6810', 'activitate', pg_temp.org(), now() + interval '5 days',
                           p_presence_form_id => pg_temp.f('Separat #6810'));
insert into public.announcements (title, body, group_id, audience, form_id)
values ('Cerere anunț Activ #6810', 'Text', pg_temp.org(), 'org', pg_temp.f('Separat #6810'));
reset role;
select pg_temp.as_member(3);
select ok(not private.can_manage_event((pg_temp.ev('Cerere Activ #6810')).id),
  'a BCE member manages no Cerere de aprobare: it stays its author''s, BC''s and the Moderator''s');
select ok(not pg_temp.reads((pg_temp.presence((pg_temp.ev('Cerere Activ #6810')).id)).form_instance_id),
  'nor reads the answers of its Presence Form');
select ok(not pg_temp.reads((pg_temp.ann('Cerere anunț Activ #6810')).form_instance_id),
  'nor those of a pending Announcement''s Form');
reset role;
select pg_temp.as_member(1);
select ok(private.can_manage_event((pg_temp.ev('Cerere Activ #6810')).id), 'BC still manages it, to decide it');
reset role;

-- An item of a BCE author rejected before R68.
select pg_temp.test_clear_jwt();
insert into public.announcements (title, body, group_id, audience, created_by)
values ('Respins BCE #6810', 'Text', pg_temp.org(), 'org', pg_temp.u(3));
select set_config('osubb.deciding_approval', 'on', true);
update public.announcements
   set approval_status = 'rejected', approval_decided_by = pg_temp.u(1), approval_decided_at = now(),
       rejection_reason = 'Lipsesc detaliile.'
 where title = 'Respins BCE #6810';
select set_config('osubb.deciding_approval', 'off', true);
select pg_temp.as_member(3);
update public.announcements set body = 'Cu detaliile' where title = 'Respins BCE #6810';
reset role;
select is(array[(pg_temp.ann('Respins BCE #6810')).approval_status, (pg_temp.ann('Respins BCE #6810')).rejection_reason],
  array['pending', null],
  'its BCE author''s correction asks again rather than stay rejected');

-- A level raised on an Event's own Announcement survives a title edit.
select pg_temp.as_member(1);
select public.create_event('Cu anunț #6810', 'activitate', pg_temp.org(), now() + interval '6 days', p_announce => true);
update public.announcements set min_level = 6 where event_id = (pg_temp.ev('Cu anunț #6810')).id;
reset role;
select pg_temp.as_member(3);
select public.update_event(e.id, 'Cu anunț nou #6810', e.type::text, e.group_id, e.starts_at, e.ends_at,
                           e.location, e.capacity, e.description, e.min_level, e.campaign_id)
  from pg_temp.ev('Cu anunț #6810') as e;
reset role;
select is(array[(pg_temp.event_ann('Cu anunț nou #6810')).title, (pg_temp.event_ann('Cu anunț nou #6810')).min_level::text],
  array['Cu anunț nou #6810', '6'],
  'a BCE member''s title edit renames the Event''s Announcement but keeps the level BC raised on it');
select pg_temp.as_member(1);
select public.update_event(e.id, e.title, e.type::text, e.group_id, e.starts_at, e.ends_at,
                           e.location, e.capacity, e.description, 3, e.campaign_id)
  from pg_temp.ev('Cu anunț nou #6810') as e;
reset role;
select is((pg_temp.event_ann('Cu anunț nou #6810')).min_level, 6,
  'nor does lowering the Event''s own Minimum Level lower the level raised on the Announcement alone');
select pg_temp.as_member(1);
select public.create_event('Urmează #6810', 'activitate', pg_temp.org(), now() + interval '7 days', p_announce => true);
select public.update_event(e.id, e.title, e.type::text, e.group_id, e.starts_at, e.ends_at,
                           e.location, e.capacity, e.description, 5, e.campaign_id)
  from pg_temp.ev('Urmează #6810') as e;
reset role;
select pg_temp.as_member(1);
select public.update_event(e.id, e.title, e.type::text, e.group_id, e.starts_at, e.ends_at,
                           e.location, e.capacity, e.description, 3, e.campaign_id)
  from pg_temp.ev('Urmează #6810') as e;
reset role;
select is((pg_temp.event_ann('Urmează #6810')).min_level, 3,
  'an Announcement that followed its Event takes the Event''s new Minimum Level, lower ones included');

select * from finish();
rollback;
