-- seed.sql — local/staging demo data.
--
-- Runs automatically on `supabase db reset` and `supabase start`. It is NOT a
-- migration and `supabase db push` does not carry it, so a hosted project only
-- gets this data when someone applies the file deliberately: staging is seeded
-- by the manual "Seed staging demo data" workflow, which runs exactly this file
-- with psql. See docs/backend/seeding-staging.md.
--
-- Reference lookups (roles, departments, rating_guide, task_difficulty_levels,
-- role levels and scoring guides) are seeded by MIGRATIONS so they exist
-- in every environment, production included. Do not duplicate them here.
--
-- Everything below is demo data and it never reaches production — production
-- deploys migrations only, and the seed workflow refuses any project that is
-- not staging.
--
-- Passwords exist only because clicking through a demo with eight magic links
-- is miserable. Real onboarding is invite-only and passwordless (ADR-0003);
-- these accounts are @demo.osubb, an address nobody can receive mail at.
--
-- The repository is public, so the password a hosted project gets is NOT in
-- this file (security pass 2026-09-27, finding H3). It comes from the
-- `app.seed_password` setting the caller provides for this transaction;
-- seed-staging.yml sets it from the staging Environment's `SEED_PASSWORD`
-- secret. Only a LOCAL Supabase stack — recognised by the CLI's published
-- development JWT secret, which no hosted project has — may fall back to the
-- local default below. Anywhere else a missing or short password aborts the
-- seed before its first write.
--
-- ⚠️ Must be applied in a single transaction (`psql -1` / `--single-transaction`,
-- or `supabase db reset`, which already wraps it). The demo-cohort cleanup
-- below briefly disables the append-only guards on `task_evaluations` and
-- `task_activity` for a few statements each; that is safe only because a
-- mid-file failure rolls the whole file back with them, rather than leaving
-- a live database with those guards off. Every documented apply path
-- already runs this way — seed-staging.yml, scripts/check-seed-rerunnable.sh,
-- and `supabase db reset` — see docs/backend/seeding-staging.md.

-- ==================== Demo password ====================
-- Resolved before the first write, so a refusal touches nothing.
create or replace function pg_temp.seed_password()
returns text language plpgsql stable as $$
declare
  v_password text := nullif(current_setting('app.seed_password', true), '');
  -- The Supabase CLI's published local JWT secret. A hosted project has no
  -- such setting or its own random secret — never this one.
  v_local boolean := coalesce(current_setting('app.settings.jwt_secret', true), '')
    = 'super-secret-jwt-token-with-at-least-32-characters-long';
begin
  if v_password is null then
    if v_local then
      return 'parola123';  -- local default: valid on a local Docker stack only
    end if;
    raise exception using errcode = 'P0001',
      message = 'seed_password_required',
      detail = 'This is not a local Supabase stack, so the demo password must come from app.seed_password (seed-staging.yml sets it from the SEED_PASSWORD secret).';
  end if;
  -- bcrypt reads at most 72 bytes: a longer password would let a rotation that
  -- changes only its tail leave the old one valid.
  if not v_local and (char_length(v_password) < 16 or octet_length(v_password) > 72
                      or v_password = 'parola123') then
    raise exception using errcode = 'P0001',
      message = 'seed_password_too_weak',
      detail = 'Outside a local stack the demo password must be 16 characters to 72 bytes long and must not be the local default.';
  end if;
  return v_password;
end;
$$;
do $$ begin perform pg_temp.seed_password(); end $$;

-- ==================== Clear the previous demo data ====================
-- `db reset` drops the database before running this file, so locally these
-- deletes find nothing and cost nothing. They exist for staging, which is a
-- live database: applying the seed there must be safe to do twice, and the
-- second run must leave the same demo data behind rather than a duplicate of
-- it or an error.
--
-- Scope is exactly the demo cohort — the eight @demo.osubb accounts and the
-- rows they own. A real person invited to staging for testing keeps their
-- profile, their tasks and their points.
--
-- Order matters. `created_by`, `awarded_by`, Project `leader_id`,
-- `from_member` and
-- `decided_by` are plain references with no `on delete` clause, so Postgres
-- refuses to remove a member while any of them still points at that member:
-- the children go first. Everything else — Group memberships,
-- RSVPs, announcement reads, notifications, push tokens — cascades
-- from `profiles`, which itself cascades from the single `auth.users` delete
-- at the end.
--
-- #296 note on the order: the plan's cleanup order ended "… → tasks →
-- requests", which the schema does not allow.
-- `completed_work_requests_task_id_fkey` has no `on delete` clause, so a
-- request whose approval created a demo Task pins that Task; the requests go
-- BEFORE the Tasks. `campaigns` go after them for the mirror-image reason —
-- `tasks_campaign_id_fkey` pins a Campaign while any Task still carries it.
-- Final order (#901 put the Role Evaluation graph first; the live Promotion
-- Candidate put the demo Task Points before it): ledger → Candidate/Retention
-- Notifications → Promotion Candidates → Retention Signals → threshold changes
-- → Role Evaluations → settings authors → role_history → evaluations →
-- activity → candidates → assignments → requests → Presence (R67) → tasks →
-- campaigns → events → announcements → Form Responses → Resources → Form
-- Instances → Forms (R67) → Groups → auth.users.

-- Do not silently remove demo-held positions in a real Member's Group.
do $$
begin
  if exists (
    select 1 from groups g
    join profiles creator on creator.id=g.created_by
    join group_members gm on gm.group_id=g.id
    join profiles member on member.id=gm.member_id
    where creator.email not like '%@demo.osubb'
      and member.email like '%@demo.osubb'
  ) then
    raise exception using errcode='P0001',
      message='seed_refuses_cross_owned_demo_group',
      detail='Remove demo memberships from non-demo-owned Groups before re-seeding.';
  end if;
end;
$$;

-- The demo cohort's Task Points go first, before the Candidates they list.
-- Between Role Evaluations private.refresh_promotion_candidates lists every
-- Voluntar whose Task Points reach the Voluntar Activ line once the Data
-- limită de intrare is set (#983, R35; R58), and statement triggers on
-- points_ledger, promotion_thresholds, evaluation_settings and profiles run
-- it -- on this cleanup's own writes too: the `updated_by` updates below fire
-- it even when they change no row. While a demo Voluntar still held their
-- Task Points, such a refresh listed them again after their Candidate and its
-- Notifications had gone, and the new row (no `on delete`) pinned the demo
-- profile. With the ledger gone a demo Member has no Task Points, so every
-- later refresh in this cleanup can only supersede them, never list them. The
-- live Universitate Signal needs no such step: only an update of
-- `profiles.university` or `profiles.status` opens one, and nothing here
-- updates a profile. No table references points_ledger.
--
-- The ledger has to go before the Tasks and their Evaluations anyway: neither
-- `task_id` nor `evaluation_id` cascades. Delete only history for demo-owned
-- Tasks, leaving independent tester-owned history for non-demo Members
-- untouched.
delete from points_ledger l
 where exists (select 1 from profiles p
                where p.email like '%@demo.osubb'
                  and p.id in (l.member_id, l.awarded_by))
    or exists (select 1 from tasks t
                 join profiles p on p.id = t.created_by
                where t.id = l.task_id and p.email like '%@demo.osubb');

-- #901: Role Evaluations and Role history before the demo profiles. None of
-- `role_evaluations.run_by`, `promotion_candidates.member_id`/`decided_by`,
-- `promotion_threshold_changes.changed_by`, `promotion_thresholds.updated_by`,
-- `org_settings.updated_by`, `evaluation_settings.updated_by` (R58),
-- `adherence_message.updated_by` (R66),
-- `retention_signals.role_evaluation_id`/`member_id` (R58) or
-- `role_history.member_id`/`changed_by` has an
-- `on delete` clause, so a demo persona who ran an Evaluation, edited a
-- threshold or a share, or was promoted (by BC; before R58 also by the daily
-- osubb-apply-promotions time rule) pins the demo cohort. Demo-owned here
-- means: a run a demo account ran, with its Candidates, threshold hand-overs
-- and Notifications; a Candidate or Role change of a demo Member or decided by
-- one (the ledger's `awarded_by` rule); a threshold or share change a demo
-- account made. The three settings tables are reference data: their rows keep
-- their values and only forget the demo author.
--
-- The Candidate and Retention Signal Notifications carry no foreign key:
-- their dedupe key `<kind>:<run>:<member>` names the run and the Member; a
-- Candidate listed between runs (#983) and the live Universitate Signal (R58)
-- carry `live` in place of the run.
delete from notifications notification
 where notification.dedupe_key ~ '^(promotion_candidate|retention_signal):([0-9]+|live):[0-9a-f-]{36}$'
   and (split_part(notification.dedupe_key, ':', 2) in (
          select evaluation.id::text
            from role_evaluations evaluation
            join profiles runner on runner.id = evaluation.run_by
           where runner.email like '%@demo.osubb')
        or split_part(notification.dedupe_key, ':', 3) in (
          select p.id::text from profiles p where p.email like '%@demo.osubb')
        -- A Candidate a demo account decided goes below, so its Notification
        -- goes with it.
        or (notification.dedupe_key like 'promotion_candidate:%'
            and exists (
              select 1
                from promotion_candidates candidate
                join profiles decider on decider.id = candidate.decided_by
               where decider.email like '%@demo.osubb'
                 and coalesce(candidate.role_evaluation_id::text, 'live') = split_part(notification.dedupe_key, ':', 2)
                 and candidate.member_id::text = split_part(notification.dedupe_key, ':', 3))));

delete from promotion_candidates candidate
 where exists (select 1
                 from role_evaluations evaluation
                 join profiles runner on runner.id = evaluation.run_by
                where evaluation.id = candidate.role_evaluation_id
                  and runner.email like '%@demo.osubb')
    or exists (select 1 from profiles p
                where p.email like '%@demo.osubb'
                  and p.id in (candidate.member_id, candidate.decided_by));

-- R58: a stored Retention Signal names its run and its Member, as a Candidate
-- does. A live Universitate Signal (no run) goes by its Member.
delete from retention_signals signal
 where exists (select 1
                 from role_evaluations evaluation
                 join profiles runner on runner.id = evaluation.run_by
                where evaluation.id = signal.role_evaluation_id
                  and runner.email like '%@demo.osubb')
    or exists (select 1 from profiles p
                where p.email like '%@demo.osubb' and p.id = signal.member_id);

delete from promotion_threshold_changes change
 where exists (select 1
                 from role_evaluations evaluation
                 join profiles runner on runner.id = evaluation.run_by
                where evaluation.id = change.role_evaluation_id
                  and runner.email like '%@demo.osubb')
    or exists (select 1 from profiles p
                where p.email like '%@demo.osubb' and p.id = change.changed_by);

delete from role_evaluations evaluation
 using profiles runner
 where runner.id = evaluation.run_by and runner.email like '%@demo.osubb';

update promotion_thresholds threshold
   set updated_by = null
  from profiles p
 where p.id = threshold.updated_by and p.email like '%@demo.osubb';

update org_settings setting
   set updated_by = null
  from profiles p
 where p.id = setting.updated_by and p.email like '%@demo.osubb';

update evaluation_settings setting
   set updated_by = null
  from profiles p
 where p.id = setting.updated_by and p.email like '%@demo.osubb';

-- R66: the Adherence Message is reference data like the settings above: it
-- keeps its words and forgets a demo author. A demo Member's answer
-- (adherence_message_reads) goes with their profile by cascade.
update adherence_message message
   set updated_by = null
  from profiles p
 where p.id = message.updated_by and p.email like '%@demo.osubb';

-- `private.guard_role_history()` rejects every DELETE, as the Task history
-- guards below do; the same owner-only window, re-enabled at once, and safe
-- for the same reason (one transaction).
alter table role_history disable trigger role_history_guard;

delete from role_history history
 where exists (select 1 from profiles p
                where p.email like '%@demo.osubb'
                  and p.id in (history.member_id, history.changed_by));

alter table role_history enable trigger role_history_guard;

-- #317/#292: `task_evaluations` and `task_activity` are append-only by
-- trigger, not merely by grants — `private.guard_task_evaluation_change()`
-- and `private.reject_task_activity_change()` reject every DELETE, including
-- one run by the table owner. Both tables reference the demo Tasks and
-- Assignments deleted just below, so re-seeding a live staging database
-- would fail on the foreign keys unless this demo-cohort history goes first.
-- The seed runs as the table owner (docs/backend/seeding-staging.md: "Connect
-- as postgres"), so it may disable those two triggers around its own
-- cleanup. It is done explicitly, for exactly these two statements, and
-- re-enabled immediately: nothing else in this file runs while history is
-- unguarded, and the scope is still only Tasks a demo account created. This
-- is safe only because the whole file runs in one transaction (see the
-- header) — a mid-file failure here rolls back with the triggers still
-- disabled, instead of leaving them off on a live database.
alter table task_evaluations disable trigger task_evaluations_guard_change;
alter table task_activity disable trigger task_activity_reject_change;

delete from task_evaluations evaluation
 where exists (
   select 1
     from tasks task
     join profiles creator on creator.id = task.created_by
    where task.id = evaluation.task_id
      and creator.email like '%@demo.osubb'
 );

delete from task_activity activity
 where exists (
   select 1
     from tasks task
     join profiles creator on creator.id = task.created_by
    where task.id = activity.task_id
      and creator.email like '%@demo.osubb'
 );

alter table task_activity enable trigger task_activity_reject_change;
alter table task_evaluations enable trigger task_evaluations_guard_change;

delete from task_candidates candidate
 where exists (
   select 1
     from tasks task
     join profiles creator on creator.id = task.created_by
    where task.id = candidate.task_id
      and creator.email like '%@demo.osubb'
 );

delete from task_assignments assignment
 where exists (
   select 1
     from tasks task
     join profiles creator on creator.id = task.created_by
    where task.id = assignment.task_id
      and creator.email like '%@demo.osubb'
 );

-- Completed-work requests before Tasks: an approved request names the Task
-- its approval created (`task_id`, no `on delete` clause). `decided_by` is
-- covered too, the way the ledger covers `awarded_by` — a demo decider on a
-- non-demo request would otherwise pin the demo profile.
delete from completed_work_requests request
 where exists (select 1 from profiles p
                where p.email like '%@demo.osubb'
                  and p.id in (request.requester_id, request.decided_by))
    or exists (select 1 from tasks t
                 join profiles p on p.id = t.created_by
                where t.id = request.task_id and p.email like '%@demo.osubb');

-- R67: Presence before the Tasks it paid. An entry names the Task its Form
-- gave (`event_presence_entries.task_id`, no `on delete`), so the Presence of
-- a demo Event goes here, before the Tasks below; its entries, code secret
-- and wrong-code record cascade from it, and its Form Instance is released
-- (closed while it has Responses, which go with the Forms further down). A
-- demo Member's entry at any other Event goes too: `member_id` pins the
-- profile.
delete from event_presence presence
 using events e, profiles p
 where presence.event_id = e.id and e.created_by = p.id and p.email like '%@demo.osubb';

delete from event_presence_entries entry
 using profiles p
 where p.id = entry.member_id and p.email like '%@demo.osubb';

-- One statement for the whole Task graph. Umbrella → Subtask
-- (`parent_task_id`) and source → clone (`duplicated_from_task_id`) are
-- self-references, and both sides are inside this delete: referential-integrity
-- triggers are AFTER ROW triggers that fire once the statement has finished,
-- so parent and child may go together.
delete from tasks t
 using profiles p where t.created_by = p.id and p.email like '%@demo.osubb';

-- Campaigns after the Tasks that label them. A non-demo Task carrying a demo
-- Campaign aborts here, the same way a non-demo Task on a demo Team does —
-- see docs/backend/seeding-staging.md's troubleshooting table.
delete from campaigns c
 using profiles p where c.created_by = p.id and p.email like '%@demo.osubb';

delete from events e
 using profiles p where e.created_by = p.id and p.email like '%@demo.osubb';

delete from announcements a
 using profiles p where a.created_by = p.id and p.email like '%@demo.osubb';

-- R67: Forms, their Responses and Resources, after the Announcements and
-- Events that carried their instances and before the Groups and profiles
-- they name. None of `form_responses.member_id`, `forms.created_by`,
-- `resources.created_by` or `form_instances.closed_by` has an `on delete`
-- clause, nor do `form_answers.question_id` and `form_instances.form_id`, so
-- the order is: Responses (their answers cascade) → Resources (a separate
-- instance they carry closes) → instances → Forms (questions and options
-- cascade). A demo Member's Response to a tester's Form goes too; a tester's
-- instance closed by a demo account only forgets who closed it.
delete from form_responses response
 where exists (select 1 from profiles p
                where p.id = response.member_id and p.email like '%@demo.osubb')
    or exists (select 1
                 from form_instances instance
                 join forms form on form.id = instance.form_id
                 join profiles author on author.id = form.created_by
                where instance.id = response.instance_id
                  and author.email like '%@demo.osubb');

delete from resources resource
 using profiles p where resource.created_by = p.id and p.email like '%@demo.osubb';

update form_instances instance
   set closed_by = null
  from profiles p
 where p.id = instance.closed_by and p.email like '%@demo.osubb';

delete from form_instances instance
 using forms form, profiles author
 where form.id = instance.form_id and author.id = form.created_by
   and author.email like '%@demo.osubb';

delete from forms form
 using profiles p where form.created_by = p.id and p.email like '%@demo.osubb';

-- #586: Group commands now master these demo Groups. Remove only Groups
-- created by the demo cohort after their work and Events have gone.
delete from groups g
 using profiles creator
 where g.created_by = creator.id and creator.email like '%@demo.osubb';

delete from auth.users where email like '%@demo.osubb';

-- ==================== One login per role ====================
-- Password for all of them: pg_temp.seed_password() — see the header.
--
-- ⚠️ Writing auth.users by hand has one non-obvious requirement: GoTrue reads
-- the token columns as NOT NULL strings, so they must be '' and not left null.
-- A null confirmation_token makes every login fail with a 500 and
-- "converting NULL to string is unsupported" — which looks like a broken app,
-- not a broken fixture.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', m.id, 'authenticated', 'authenticated',
       m.email, extensions.crypt(pg_temp.seed_password(), extensions.gen_salt('bf')), now(),
       now(), now(), '{"provider":"email","providers":["email"]}', '{}',
       '', '', '', '', '', '', '', ''
  from (values
    ('d0000000-0000-0000-0000-000000000001'::uuid, 'recrut@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000002'::uuid, 'voluntar@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000003'::uuid, 'activ@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000004'::uuid, 'vot@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000005'::uuid, 'responsabil@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000006'::uuid, 'bce@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000007'::uuid, 'bc@demo.osubb'),
    ('d0000000-0000-0000-0000-000000000008'::uuid, 'moderator@demo.osubb')
  ) as m (id, email);

-- Names are ordinary Romanian names on purpose: a demo full of "Test User 1"
-- reads as a prototype, and BC are looking at this on September 15.
-- #160: every demo profile joined on January 1 of its year (#936 dropped the
-- joined_year column that joined_at was first backfilled from).
insert into profiles (id, full_name, email, role, joined_at, avatar_color, university) values
  ('d0000000-0000-0000-0000-000000000001', 'Andrei Mureșan',   'recrut@demo.osubb',      'recrut',      '2026-01-01', '#ED2025', 'Universitatea Babeș-Bolyai'),
  ('d0000000-0000-0000-0000-000000000002', 'Ioana Popescu',    'voluntar@demo.osubb',    'voluntar',    '2025-01-01', '#284C93', 'Universitatea Tehnică din Cluj-Napoca'),
  ('d0000000-0000-0000-0000-000000000003', 'Vlad Constantin',  'activ@demo.osubb',       'activ',       '2025-01-01', '#7500A0', 'Universitatea Babeș-Bolyai'),
  ('d0000000-0000-0000-0000-000000000004', 'Maria Dobre',      'vot@demo.osubb',         'vot',         '2024-01-01', '#007F33', 'Universitatea Babeș-Bolyai'),
  ('d0000000-0000-0000-0000-000000000005', 'Raluca Ionescu',   'responsabil@demo.osubb', 'vot', '2024-01-01', '#F2A700', 'Universitatea Babeș-Bolyai'),
  ('d0000000-0000-0000-0000-000000000006', 'Alex Băncilă',     'bce@demo.osubb',         'bce',         '2023-01-01', '#ED2025', 'Universitatea Tehnică din Cluj-Napoca'),
  ('d0000000-0000-0000-0000-000000000007', 'Cristina Șerban',  'bc@demo.osubb',          'bc',          '2023-01-01', '#FF3B3B', 'Universitatea Babeș-Bolyai'),
  ('d0000000-0000-0000-0000-000000000008', 'Moderator OSUBB',  'moderator@demo.osubb',   'moderator',   '2023-01-01', '#241F1E', null);

-- Group commands own the demo directory and rosters. Claims are set only for
-- this transaction; the command implementations still verify the live BC role.
create or replace function pg_temp.seed_bc_claims()
returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub','d0000000-0000-0000-0000-000000000007',
      'role','authenticated',
      'app_metadata',jsonb_build_object('member_role','bc','member_level',6))::text,
    true)::void
$$;
create or replace function pg_temp.seed_group_id(p_name text)
returns bigint language sql stable as $$
  select id from public.groups
   where name = p_name
     and created_by = 'd0000000-0000-0000-0000-000000000007'
$$;
select pg_temp.seed_bc_claims();

-- The five established Department Groups are reference data. BCE manages
-- Diverse; everyone else is an ordinary Department member.
select public.set_group_role(
  (select id from groups where name='Diverse'),
  'd0000000-0000-0000-0000-000000000006','manager');
do $$
declare v_row record;
begin
  for v_row in
    select grp.id as group_id, fixture.member_id
      from (values
        ('edu', 'd0000000-0000-0000-0000-000000000001'::uuid),
        ('edu', 'd0000000-0000-0000-0000-000000000002'::uuid),
        ('pr', 'd0000000-0000-0000-0000-000000000003'::uuid),
        ('youth', 'd0000000-0000-0000-0000-000000000004'::uuid),
        ('edu', 'd0000000-0000-0000-0000-000000000005'::uuid),
        ('fin', 'd0000000-0000-0000-0000-000000000007'::uuid),
        ('hr', 'd0000000-0000-0000-0000-000000000005'::uuid),
        ('secretariat', 'd0000000-0000-0000-0000-000000000004'::uuid),
        ('diverse', 'd0000000-0000-0000-0000-000000000008'::uuid)
      ) as fixture(dept_id, member_id)
      join groups grp on grp.name = case fixture.dept_id when 'edu' then 'Educațional' when 'pr' then 'Imagine & PR' when 'hr' then 'Resurse Umane' when 'fin' then 'Financiar' when 'youth' then 'Tineret' when 'diverse' then 'Diverse' when 'secretariat' then 'Secretariat' when 'org' then 'OSUBB' end
  loop
    perform public.add_group_member(v_row.group_id, v_row.member_id);
  end loop;
end;
$$;

-- Three Teams and two Projects, created by BC. Group names are scoped to
-- the demo creator for every later lookup so another BC's same-name Group is
-- never changed by a staging rerun.
select public.create_group('Echipa Aplicație','team',
  (select id from groups where name='Diverse'));
select public.create_group('Echipa Recruți','team',
  (select id from groups where name='Educațional'));
select public.create_group('Echipa Logistică','team');
select public.create_group('Festivalul Studențesc 2026','project',
  p_manager_id => 'd0000000-0000-0000-0000-000000000005');
select public.create_group('Gala Voluntarilor 2025','project',
  p_manager_id => 'd0000000-0000-0000-0000-000000000004');

-- `it` (Echipa Interne) is a reference Team beneath Diverse.
do $$
declare v_row record;
begin
  for v_row in
    select ids.group_id, fixture.member_id, fixture.group_role, fixture.title
      from (values
        ('Echipa Aplicație', 'd0000000-0000-0000-0000-000000000006'::uuid, 'member', null::text),
        ('Echipa Aplicație', 'd0000000-0000-0000-0000-000000000008'::uuid, 'member', null),
        ('Echipa Recruți', 'd0000000-0000-0000-0000-000000000002'::uuid, 'member', null),
        ('Echipa Recruți', 'd0000000-0000-0000-0000-000000000005'::uuid, 'member', null),
        ('Echipa Logistică', 'd0000000-0000-0000-0000-000000000004'::uuid, 'responsible', 'Membru Logistică'),
        ('Echipa Logistică', 'd0000000-0000-0000-0000-000000000007'::uuid, 'responsible', 'Membru Logistică'),
        ('Festivalul Studențesc 2026', 'd0000000-0000-0000-0000-000000000003'::uuid, 'responsible', 'Responsabil proiect'),
        ('Festivalul Studențesc 2026', 'd0000000-0000-0000-0000-000000000002'::uuid, 'member', null),
        ('Gala Voluntarilor 2025', 'd0000000-0000-0000-0000-000000000006'::uuid, 'responsible', 'Responsabil proiect'),
        ('Gala Voluntarilor 2025', 'd0000000-0000-0000-0000-000000000001'::uuid, 'member', null)
      ) as fixture(group_name, member_id, group_role, title)
      cross join lateral (select pg_temp.seed_group_id(fixture.group_name) as group_id) as ids
  loop
    if v_row.group_role = 'responsible' then
      perform public.set_group_role(v_row.group_id, v_row.member_id, 'responsible', v_row.title);
    else
      perform public.add_group_member(v_row.group_id, v_row.member_id);
    end if;
  end loop;
  perform public.add_group_member(
    (select id from groups where name='Echipa IT'),
    'd0000000-0000-0000-0000-000000000006');
  perform public.add_group_member(
    (select id from groups where name='Echipa IT'),
    'd0000000-0000-0000-0000-000000000008');
end;
$$;

-- The General Assembly follows Level 3 automatically, with the Interne
-- roster appointed as its Responsibles. It accepts no applications or Cup.
select public.create_group('Adunarea Generală','team');
select public.update_group_structure(pg_temp.seed_group_id('Adunarea Generală'),
  'team', false, false, true, 3, null, null, false, false);
select public.set_group_role(pg_temp.seed_group_id('Adunarea Generală'),
  'd0000000-0000-0000-0000-000000000006','responsible','Responsabil Adunarea Generală');
select public.set_group_role(pg_temp.seed_group_id('Adunarea Generală'),
  'd0000000-0000-0000-0000-000000000008','responsible','Responsabil Adunarea Generală');
-- #512: name this Group as the Adunarea Generală, so its Responsibles read the
-- full Evaluation Period ranking. Written as the owner rather than through
-- set_org_setting so updated_by stays null: a demo actor there would pin the
-- demo cohort's profile against the cleanup above on the next run.
update public.org_settings
   set value = pg_temp.seed_group_id('Adunarea Generală')::text
 where key = 'adunarea_generala_group_id';
-- #824 (pages-pass decision D1): the board. A Private Group at Minimum Level
-- 5 whose Group Responsibles' display names are the BC/BCE board titles
-- Profil shows under "Funcția în OSUBB"; org_settings.board_group_id names
-- it, written as the owner for the same reason as above. No Task or Event
-- lives here, and nothing derives authority from the Group or the setting.
select public.create_group('Biroul de Conducere','team',
  p_min_level => 5, p_is_private => true);
select public.set_group_role(pg_temp.seed_group_id('Biroul de Conducere'),
  'd0000000-0000-0000-0000-000000000007','responsible','Președinte');
select public.set_group_role(pg_temp.seed_group_id('Biroul de Conducere'),
  'd0000000-0000-0000-0000-000000000006','responsible','Coordonator IT');
update public.org_settings
   set value = pg_temp.seed_group_id('Biroul de Conducere')::text
 where key = 'board_group_id';
select public.archive_group(pg_temp.seed_group_id('Gala Voluntarilor 2025'));
-- #843 (QA pass B28): one Group accepts Applications, so Grupuri has a Group
-- to join and Cereri de aderare an Application to decide. Echipa Logistică
-- takes them from level 1 with a form link; the Voluntar Activ persona has
-- already applied (a pending row for its Responsibles), and the Voluntar
-- persona can still apply from Grupuri.
select public.update_group(grp.id, grp.name, grp.manager_title, grp.responsible_title, true, 1,
         grp.shared_work_visibility, grp.min_level,
         'Formular de înscriere', 'https://forms.gle/exemplu-logistica')
  from public.groups as grp
 where grp.id = pg_temp.seed_group_id('Echipa Logistică');
select set_config('request.jwt.claims',
  jsonb_build_object('sub','d0000000-0000-0000-0000-000000000003',
    'role','authenticated',
    'app_metadata',jsonb_build_object('member_role','activ','member_level',2))::text,
  true);
select public.apply_to_group(pg_temp.seed_group_id('Echipa Logistică'),
  'Am ajutat la standul de recrutare și aș vrea să continui.');
select set_config('request.jwt.claims','',true);

-- ==================== Demo work: campaigns, Tasks, evaluations, points ====================
-- #296 rebuilds this section on the normalized Tracker model (ADR-0007).
--
-- The seed CANNOT call the Task commands: it runs as the table owner with no
-- `auth.uid()`, and every command reads its actor from there. So each scenario
-- below is written out row by row, in exactly the shape the command that owns
-- it would have produced — the same Assignment history, the same Candidate
-- Queue decisions, the same activity `kind`/`details`, the same Evaluation and
-- ledger pair. `supabase/tests/demo_seed.test.sql` asserts that shape back:
-- it is what makes this demo data provable rather than plausible.
--
-- Nothing here hard-codes a points number. Every Evaluation's `points` and
-- every ledger `delta` is the Difficulty level's `base_points` times
-- `public.rating_mult(rating)` (pg_temp.demo_points, #985), the one formula
-- `private.evaluate_task` uses, so the demo illustrates the scoring guide
-- instead of a snapshot of it.
--
-- Scenario matrix (one Task key per row unless noted):
--
--   direct, in progress ............ edu-in-progress
--   in progress, past its deadline . project-overdue       (#891: the Manager persona can
--                                                           mark it unfulfilled)
--   public, open queue, no Executor  pr-open-queue, hr-open-queue (both 0 candidates)
--   public, Executor + 2 pending ... edu-public-queue
--   in review, once returned ....... project-in-review
--   completed on time .............. it-completed          (Department Team)
--   completed late ................. edu-completed-late    (queue closed)
--   unfulfilled .................... pr-unfulfilled        (negative ledger row)
--   reopened then re-evaluated ..... edu-reopened          (reversal + 2nd Evaluation)
--   cancelled with reason .......... team-cancelled        (Independent Team)
--   umbrella with mixed Subtasks ... edu-umbrella + edu-subtask-{done,progress,cancelled}
--   duplicated from the unfulfilled  pr-duplicate
--   campaign-labelled .............. one active Campaign per real Department
--   completed-work requests ........ approved / pending / rejected
--   above the stars (#985) ......... edu-medal-completed (Argint), edu-coordonator-completed

-- Deadlines are relative to `now()` and land on Bucharest 23:59 of the target
-- day, the way a human picks one. Negative days are deadlines already past.
create or replace function pg_temp.demo_deadline(p_days integer)
returns timestamptz
language sql
stable
as $$
  select ((((now() at time zone 'Europe/Bucharest')::date + p_days)::timestamp
          + time '23:59') at time zone 'Europe/Bucharest')
$$;

-- #985: a Difficulty level's base points times the Rating multiplier -- what
-- private.evaluate_task awards, read from the same reference table.
create or replace function pg_temp.demo_points(p_difficulty integer, p_rating integer)
returns integer
language sql
stable
as $$
  select level.base_points * public.rating_mult(p_rating)
    from public.task_difficulty_levels as level
   where level.level = p_difficulty
$$;

-- Since #579 the Group is the only Origin a work row carries. The fixtures below
-- still NAME their Origin the way a reader recognises it (a Department id, a Team
-- id, or a demo Project's name); this resolves that name to its native Group
-- (or a reference Department Group). Exactly one argument is non-null per call.
create or replace function pg_temp.demo_group_id(p_dept text, p_team text, p_project_name text)
returns bigint
language sql
stable
as $$
  select grp.id
    from public.groups as grp
   where (p_dept is not null and grp.name = case p_dept when 'edu' then 'Educațional' when 'pr' then 'Imagine & PR' when 'hr' then 'Resurse Umane' when 'fin' then 'Financiar' when 'youth' then 'Tineret' when 'diverse' then 'Diverse' when 'secretariat' then 'Secretariat' when 'org' then 'OSUBB' end)
      or (p_team is not null and
        (grp.name = case p_team when 'it' then 'Echipa IT' when 'interne' then 'Echipa Interne' end or
         (grp.created_by = 'd0000000-0000-0000-0000-000000000007'
          and grp.name = case p_team
            when 't-app' then 'Echipa Aplicație'
            when 't-recruti' then 'Echipa Recruți'
            when 't-logistica' then 'Echipa Logistică' end)))
      or (p_project_name is not null and grp.name = p_project_name
        and grp.category = 'project'
        and grp.created_by = 'd0000000-0000-0000-0000-000000000007')
$$;

-- ---------------- Campaigns ----------------
-- One active Campaign per real Department (issue AC). `tasks_validate_campaign`
-- (#314) accepts a Campaign only on a Task of the same Department — or of a
-- Department Team whose parent Department matches — and only while it is
-- active, so these are created before any Task that carries one.
insert into campaigns (group_id, name, is_active, created_by, created_at)
select pg_temp.demo_group_id(fixture.dept, null, null), fixture.name, true,
       fixture.created_by, fixture.created_at
  from (values
    ('edu',   'Școala de Toamnă 2026',            'd0000000-0000-0000-0000-000000000007'::uuid, now() - interval '45 days'),
    ('pr',    'Campania de imagine — semestrul I', 'd0000000-0000-0000-0000-000000000007'::uuid, now() - interval '40 days'),
    ('youth', 'Tabăra de Toamnă 2026',            'd0000000-0000-0000-0000-000000000007'::uuid, now() - interval '38 days'),
    ('fin',   'Bugetare 2026–2027',               'd0000000-0000-0000-0000-000000000008'::uuid, now() - interval '30 days'),
    ('hr',    'Recrutarea de toamnă 2026',        'd0000000-0000-0000-0000-000000000008'::uuid, now() - interval '25 days')
  ) as fixture (dept, name, created_by, created_at);

create or replace function pg_temp.demo_campaign_id(p_dept text)
returns bigint
language sql
stable
as $$
  select campaign.id
    from public.campaigns as campaign
    join public.profiles as creator on creator.id = campaign.created_by
   where campaign.group_id = pg_temp.demo_group_id(p_dept, null, null)
     and creator.email like '%@demo.osubb'
$$;

-- ---------------- Completed-work requests, as submitted ----------------
-- Requests are written before the Tasks because an approval names the Task it
-- created (`task_id`), while the approved Task's own `created` activity row
-- names the request it came from (`details.from_request_id`). Both rows are
-- inserted pending here and decided further down, which is also the order the
-- commands (#344) run in.
insert into completed_work_requests
  (requester_id, group_id, description, status, created_at)
select fixture.requester_id,
       pg_temp.demo_group_id(fixture.dept_id, fixture.team_id, fixture.project_name),
       fixture.description, 'pending', fixture.created_at
  from (values
    ('d0000000-0000-0000-0000-000000000001'::uuid, 'edu', null::text, null::text,
     'Am pregătit standul OSUBB la târgul de voluntariat și am strâns formularele de înscriere.',
     now() - interval '5 days'),
    ('d0000000-0000-0000-0000-000000000003'::uuid, null, null, 'Festivalul Studențesc 2026',
     'Am realizat afișele pentru concertul de deschidere al festivalului.',
     now() - interval '2 days'),
    ('d0000000-0000-0000-0000-000000000004'::uuid, null, 't-logistica', null,
     'Am dus materialele echipei la depozit după eveniment.',
     now() - interval '6 days')
  ) as fixture (requester_id, dept_id, team_id, project_name, description, created_at);

-- ---------------- Tasks ----------------
-- Stage 1 inserts every Task in the shape `create_task` leaves it: `todo`, no
-- Difficulty, no Rating, `queue_opened_at` set exactly when the mode is
-- public. Stage 2 moves each one to its final state in a single UPDATE, so no
-- row ever sits in a shape `tasks_evaluation_inputs_ck`,
-- `tasks_queue_timestamp_state_ck` or `tasks_cancel_reason_ck` forbids.
--
-- Origins and creators are not decorative. `private.require_group_work_manager`
-- would have had to accept each `created_by` below: BC/Moderator for a
-- Department (no demo BCE sits in a delivery Department after the #296
-- remap), `bce@` for the Department Team `it` through its parent Department
-- Diverse, the Project lead for the Project, and any active member for the
-- Independent Team.
drop table if exists pg_temp.demo_task_seed;
create temp table demo_task_seed (
  key             text primary key,
  title           text not null,
  description     text,
  type            text,
  dept_id         text,
  team_id         text,
  project_name    text,
  kind            text not null,
  audience        text,
  assignment_mode text,
  campaign_dept   text,
  parent_key      text,
  deadline        timestamptz,
  created_by      uuid not null,
  created_at      timestamptz not null
);

insert into demo_task_seed values
  -- Direct, in progress. The notification block at the end of this file
  -- refers to this Task by title; keep the two in step.
  ('edu-in-progress', 'Contactare lectori',
   'Confirmări pentru semestrul viitor.', 'logistic', 'edu', null, null,
   'task', 'local', 'direct', 'edu', null,
   pg_temp.demo_deadline(5), 'd0000000-0000-0000-0000-000000000007', now() - interval '9 days'),

  -- Public, open queue, nobody in it: the emptiest state the "Deschise" tab has.
  ('pr-open-queue', 'Distribuie story-ul de recrutare',
   'Distribuie story-ul de recrutare pe conturile personale.', 'promo', 'pr', null, null,
   'task', 'org', 'public', null, null,
   pg_temp.demo_deadline(3), 'd0000000-0000-0000-0000-000000000007', now() - interval '2 days'),

  -- Public, open queue, nobody in it either: a second empty queue in a
  -- different Department, mirroring pr-open-queue. Since #682 interest only
  -- queues and the manager selects, so a pending Candidate with no Executor
  -- is an ordinary state -- edu-public-queue's history passes through it.
  ('hr-open-queue', 'Voluntari pentru standul de recrutare',
   'Două ore la stand, în campus.', 'logistic', 'hr', null, null,
   'task', 'org', 'public', null, null,
   pg_temp.demo_deadline(11), 'd0000000-0000-0000-0000-000000000008', now() - interval '4 days'),

  -- Public with a manager-selected Executor and two Members queued behind them.
  ('edu-public-queue', 'Ajutor la standul Educațional',
   'Program de tutoriat pentru boboci, două ture.', 'logistic', 'edu', null, null,
   'task', 'local', 'public', null, null,
   pg_temp.demo_deadline(9), 'd0000000-0000-0000-0000-000000000007', now() - interval '6 days'),

  -- Project origin, in review after one round of feedback.
  ('project-in-review', 'Raport parteneriate pentru festival',
   'Centralizarea partenerilor și a sumelor confirmate.', 'admin', null, null, 'Festivalul Studențesc 2026',
   'task', 'local', 'direct', null, null,
   pg_temp.demo_deadline(4), 'd0000000-0000-0000-0000-000000000005', now() - interval '14 days'),

  -- #891 (final QA audit F37): in progress with its deadline two days past,
  -- in the Project the Manager persona (responsabil@) manages, so
  -- "Marchează nerealizat" is reachable for her (and for BC/Moderator).
  ('project-overdue', 'Lista sponsorilor pentru afișul festivalului',
   'Logo-urile și numele complete ale sponsorilor confirmați.', 'admin', null, null, 'Festivalul Studențesc 2026',
   'task', 'local', 'direct', null, null,
   pg_temp.demo_deadline(-2), 'd0000000-0000-0000-0000-000000000005', now() - interval '6 days'),

  -- Department Team origin (`it` sits under Diverse), completed before its deadline.
  ('it-completed', 'Migrare bază de date',
   'Migrare completă cu teste automate.', 'tehnic', null, 'it', null,
   'task', 'local', 'direct', null, null,
   pg_temp.demo_deadline(-2), 'd0000000-0000-0000-0000-000000000006', now() - interval '20 days'),

  -- Completed after its deadline, with the Queue closed automatically by the
  -- Evaluation and the one waiting Candidate closed with it.
  ('edu-completed-late', 'Materiale curs Excel',
   'Slide-uri și exerciții pentru cursul de Excel.', 'content', 'edu', null, null,
   'task', 'local', 'public', null, null,
   pg_temp.demo_deadline(-12), 'd0000000-0000-0000-0000-000000000007', now() - interval '30 days'),

  -- Unfulfilled: Rating 1 is a penalty, not a zero. This is the row that
  -- proves the leaderboard can go down.
  ('pr-unfulfilled', 'Fotografii de la evenimentul de deschidere',
   'Poze de la evenimentul de deschidere.', 'content', 'pr', null, null,
   'task', 'local', 'direct', 'pr', null,
   pg_temp.demo_deadline(-10), 'd0000000-0000-0000-0000-000000000007', now() - interval '25 days'),

  -- Evaluated, reopened, re-evaluated: two Assignments, a reversed Evaluation,
  -- a `task_reversal` ledger row and a second Evaluation.
  ('edu-reopened', 'Workshop CV pentru boboci',
   'Sesiune practică de redactare CV.', 'proiect', 'edu', null, null,
   'task', 'local', 'direct', 'edu', null,
   pg_temp.demo_deadline(-20), 'd0000000-0000-0000-0000-000000000007', now() - interval '40 days'),

  -- Independent Team origin, cancelled with a reason.
  ('team-cancelled', 'Inventar materiale pentru depozit',
   'Inventarierea materialelor rămase după eveniment.', 'logistic', null, 't-logistica', null,
   'task', 'org', 'public', null, null,
   pg_temp.demo_deadline(2), 'd0000000-0000-0000-0000-000000000007', now() - interval '15 days'),

  -- Umbrella: no audience, no mode, no Executor, no Queue.
  ('edu-umbrella', 'Programul Educațional de toamnă',
   'Umbrelă pentru activitățile educaționale ale semestrului.', 'proiect', 'edu', null, null,
   'umbrella', null, null, null, null,
   pg_temp.demo_deadline(15), 'd0000000-0000-0000-0000-000000000007', now() - interval '35 days'),

  -- Campaign-labelled work in the remaining real Departments.
  ('youth-completed', 'Logistică Tabăra de Toamnă',
   'Transport, cazare, program.', 'logistic', 'youth', null, null,
   'task', 'local', 'direct', 'youth', null,
   pg_temp.demo_deadline(-20), 'd0000000-0000-0000-0000-000000000007', now() - interval '28 days'),
  ('fin-completed', 'Buget trimestrial',
   'Raport de buget pentru BC.', 'admin', 'fin', null, null,
   'task', 'local', 'direct', 'fin', null,
   pg_temp.demo_deadline(-5), 'd0000000-0000-0000-0000-000000000008', now() - interval '18 days'),
  ('hr-in-progress', 'Interviuri de recrutare',
   'Programare și susținere interviuri.', 'hr', 'hr', null, null,
   'task', 'local', 'direct', 'hr', null,
   pg_temp.demo_deadline(8), 'd0000000-0000-0000-0000-000000000008', now() - interval '10 days'),

  -- #985: the two Difficulty kinds above the stars, both evaluated -- a
  -- medal (Argint) and a Coordonator Task in Educațional, both for the Recrut
  -- persona, whose points move no Role Evaluation cohort or threshold.
  ('edu-medal-completed', 'Responsabil echipă TalkEdu',
   'Brigada TalkEdu: ture, materiale și voluntarii din campus.', 'logistic', 'edu', null, null,
   'task', 'local', 'direct', null, null,
   pg_temp.demo_deadline(-2), 'd0000000-0000-0000-0000-000000000007', now() - interval '16 days'),
  ('edu-coordonator-completed', 'Coordonare EDU Nights',
   'Program, facilitatori și logistică pentru seria EDU Nights de toamnă.', 'proiect', 'edu', null, null,
   'task', 'local', 'direct', null, null,
   pg_temp.demo_deadline(-5), 'd0000000-0000-0000-0000-000000000007', now() - interval '26 days'),

  -- The Task an approved completed-work request creates: born finished, with
  -- `deadline` and `created_at` at the approval instant (#344).
  ('edu-request-task', 'Am pregătit standul OSUBB la târgul de voluntariat și am strâns formularele de înscriere.',
   'Am pregătit standul OSUBB la târgul de voluntariat și am strâns formularele de înscriere.',
   null, 'edu', null, null,
   'task', 'local', 'direct', null, null,
   now() - interval '3 days', 'd0000000-0000-0000-0000-000000000008', now() - interval '3 days'),

  -- Subtasks. Their Origin is inherited from the Umbrella and immutable
  -- afterwards (`private.validate_task_hierarchy`, #315).
  ('edu-subtask-done', 'Rezervarea sălilor pentru cursuri',
   'Rezervări la FSEGA pentru tot semestrul.', 'logistic', 'edu', null, null,
   'task', 'local', 'direct', null, 'edu-umbrella',
   pg_temp.demo_deadline(-18), 'd0000000-0000-0000-0000-000000000007', now() - interval '34 days'),
  ('edu-subtask-progress', 'Promovarea cursurilor în campus',
   'Afișe și postări pentru cursurile deschise.', 'promo', 'edu', null, null,
   'task', 'local', 'direct', null, 'edu-umbrella',
   pg_temp.demo_deadline(7), 'd0000000-0000-0000-0000-000000000007', now() - interval '34 days'),
  ('edu-subtask-cancelled', 'Colaborare cu asociațiile studențești',
   'Curs comun cu o asociație parteneră.', 'extern', 'edu', null, null,
   'task', 'local', 'direct', null, 'edu-umbrella',
   pg_temp.demo_deadline(-5), 'd0000000-0000-0000-0000-000000000007', now() - interval '34 days');

insert into tasks
  (title, description, type, group_id, kind, audience,
   assignment_mode, campaign_id, status, deadline, created_by, created_at,
   queue_opened_at)
select fixture.title, fixture.description, fixture.type,
       pg_temp.demo_group_id(fixture.dept_id, fixture.team_id, fixture.project_name),
       fixture.kind, fixture.audience, fixture.assignment_mode,
       pg_temp.demo_campaign_id(fixture.campaign_dept),
       'todo'::public.task_status, fixture.deadline, fixture.created_by,
       fixture.created_at,
       case when fixture.assignment_mode = 'public' then fixture.created_at end
  from demo_task_seed fixture
 where fixture.parent_key is null
 order by fixture.created_at, fixture.key;

-- Titles are unique among the Tasks inserted so far, which is what lets the
-- key map be built from them. The duplicate further down deliberately shares
-- the title of its source (that is what `duplicate_task` writes), so it is
-- mapped from its own INSERT instead.
drop table if exists pg_temp.demo_task;
create temp table demo_task (key text primary key, id bigint not null unique);

insert into demo_task (key, id)
select fixture.key, task.id
  from demo_task_seed fixture
  join tasks task on task.title = fixture.title
  join profiles creator on creator.id = task.created_by
 where fixture.parent_key is null
   and creator.email like '%@demo.osubb';

create or replace function pg_temp.demo_task_id(p_key text)
returns bigint
language sql
stable
as $$ select id from pg_temp.demo_task where key = p_key $$;

insert into tasks
  (title, description, type, group_id, kind, audience,
   assignment_mode, status, deadline, created_by, created_at, parent_task_id)
select fixture.title, fixture.description, fixture.type,
       pg_temp.demo_group_id(fixture.dept_id, fixture.team_id, fixture.project_name),
       fixture.kind, fixture.audience,
       fixture.assignment_mode, 'todo'::public.task_status, fixture.deadline,
       fixture.created_by, fixture.created_at,
       pg_temp.demo_task_id(fixture.parent_key)
  from demo_task_seed fixture
 where fixture.parent_key is not null
 order by fixture.key;

insert into demo_task (key, id)
select fixture.key, task.id
  from demo_task_seed fixture
  join tasks task on task.title = fixture.title
  join profiles creator on creator.id = task.created_by
 where fixture.parent_key is not null
   and creator.email like '%@demo.osubb';

-- The duplicate. `duplicate_task` (#343) copies title, description, Origin,
-- audience, assignment mode and a still-active Campaign, takes a fresh
-- deadline, resets the status to `todo` and drops the Executor — so the clone
-- carries the source's title verbatim and `duplicated_from_task_id` is the
-- only thing that tells the two apart. `type` is null on the clone: no
-- command in the wave writes `tasks.type` at all, and `duplicate_task`'s own
-- column list does not carry it over.
with cloned as (
  insert into tasks
    (title, description, type, group_id, campaign_id, audience,
     assignment_mode, kind, status, deadline, created_by, created_at,
     duplicated_from_task_id)
  select source.title, source.description, null::text, source.group_id,
         source.campaign_id, source.audience,
         source.assignment_mode, 'task', 'todo'::public.task_status,
         pg_temp.demo_deadline(6), 'd0000000-0000-0000-0000-000000000007',
         now() - interval '7 days', source.id
    from tasks source
   where source.id = pg_temp.demo_task_id('pr-unfulfilled')
  returning id
)
insert into demo_task (key, id) select 'pr-duplicate', id from cloned;

-- ---------------- Stage 2: each Task's final lifecycle state ----------------
-- One statement per Task, each self-consistent: a terminal public Task closes
-- its Queue in the same UPDATE that makes it terminal, a completed or
-- unfulfilled Task gets its Difficulty and Rating in the same statement as its
-- status, and `cancel_reason` arrives with `cancelled`.
update tasks set status = 'in_progress', started_at = now() - interval '7 days'
 where id = pg_temp.demo_task_id('edu-in-progress');

update tasks set status = 'in_progress', started_at = now() - interval '5 days'
 where id = pg_temp.demo_task_id('edu-public-queue');

update tasks
   set status                  = 'in_review',
       started_at              = now() - interval '12 days',
       returned_to_progress_at = now() - interval '5 days',
       review_round            = 1,
       submitted_at            = now() - interval '2 days'
 where id = pg_temp.demo_task_id('project-in-review');

update tasks
   set status       = 'completed',
       started_at   = now() - interval '18 days',
       submitted_at = now() - interval '5 days',
       completed_at = now() - interval '4 days',
       difficulty   = 5,
       rating       = 4
 where id = pg_temp.demo_task_id('it-completed');

-- Completed late: `completed_at` is a full four days past the deadline.
update tasks
   set status         = 'completed',
       started_at     = now() - interval '25 days',
       submitted_at   = now() - interval '9 days',
       completed_at   = now() - interval '8 days',
       queue_closed_at = now() - interval '8 days',
       difficulty     = 2,
       rating         = 3
 where id = pg_temp.demo_task_id('edu-completed-late');

update tasks
   set status         = 'unfulfilled',
       started_at     = now() - interval '22 days',
       unfulfilled_at = now() - interval '8 days',
       difficulty     = 2,
       rating         = 1
 where id = pg_temp.demo_task_id('pr-unfulfilled');

-- Reopened: `reopen_task` nulls `submitted_at`, so the one on the row is the
-- SECOND submission and `completed_at` the second completion.
update tasks
   set status       = 'completed',
       started_at   = now() - interval '38 days',
       submitted_at = now() - interval '6 days',
       completed_at = now() - interval '5 days',
       difficulty   = 4,
       rating       = 5
 where id = pg_temp.demo_task_id('edu-reopened');

update tasks
   set status          = 'cancelled',
       started_at      = now() - interval '12 days',
       cancelled_at    = now() - interval '1 day',
       queue_closed_at = now() - interval '1 day',
       cancel_reason   = 'Evenimentul a fost anulat de organizatori.'
 where id = pg_temp.demo_task_id('team-cancelled');

update tasks
   set status       = 'completed',
       started_at   = now() - interval '33 days',
       submitted_at = now() - interval '20 days',
       completed_at = now() - interval '19 days',
       difficulty   = 3,
       rating       = 4
 where id = pg_temp.demo_task_id('edu-subtask-done');

update tasks set status = 'in_progress', started_at = now() - interval '30 days'
 where id = pg_temp.demo_task_id('edu-subtask-progress');

update tasks
   set status        = 'cancelled',
       cancelled_at  = now() - interval '15 days',
       cancel_reason = 'Asociația parteneră s-a retras din colaborare.'
 where id = pg_temp.demo_task_id('edu-subtask-cancelled');

update tasks
   set status       = 'completed',
       started_at   = now() - interval '27 days',
       submitted_at = now() - interval '21 days',
       completed_at = now() - interval '20 days',
       difficulty   = 5,
       rating       = 5
 where id = pg_temp.demo_task_id('youth-completed');

update tasks
   set status       = 'completed',
       started_at   = now() - interval '16 days',
       submitted_at = now() - interval '6 days',
       completed_at = now() - interval '5 days',
       difficulty   = 4,
       rating       = 4
 where id = pg_temp.demo_task_id('fin-completed');

update tasks set status = 'in_progress', started_at = now() - interval '8 days'
 where id = pg_temp.demo_task_id('hr-in-progress');

-- #985: a medal (Argint) and a Coordonator Difficulty, so the demo shows both.
update tasks
   set status       = 'completed',
       started_at   = now() - interval '15 days',
       submitted_at = now() - interval '4 days',
       completed_at = now() - interval '3 days',
       difficulty   = 7,
       rating       = 4
 where id = pg_temp.demo_task_id('edu-medal-completed');

update tasks
   set status       = 'completed',
       started_at   = now() - interval '25 days',
       submitted_at = now() - interval '7 days',
       completed_at = now() - interval '6 days',
       difficulty   = 10,
       rating       = 4
 where id = pg_temp.demo_task_id('edu-coordonator-completed');

update tasks set status = 'in_progress', started_at = now() - interval '5 days'
 where id = pg_temp.demo_task_id('project-overdue');

-- Approved completed-work: no `started_at`, no `submitted_at` — the work was
-- done outside the Tracker and the Task is created already finished.
update tasks
   set status       = 'completed',
       completed_at = now() - interval '3 days',
       difficulty   = 2,
       rating       = 3
 where id = pg_temp.demo_task_id('edu-request-task');

-- ---------------- Assignment history ----------------
-- One row per Assignment the commands would have opened. `ended_at` is taken
-- from the Task's own lifecycle timestamp wherever the Assignment ended with
-- it — `private.end_task_assignment` uses the same `now()` as the status
-- write, so the two are equal to the microsecond — and is given explicitly
-- only for the first Assignment of the reopened Task, which ended at a
-- completion the reopen later undid.
drop table if exists pg_temp.demo_assignment_seed;
create temp table demo_assignment_seed (
  key         text primary key,
  task_key    text not null,
  member_id   uuid not null,
  assigned_at timestamptz not null,
  assigned_by uuid,
  ended_at    timestamptz,
  end_reason  text,
  end_note    text
);

insert into demo_assignment_seed
select fixture.key, fixture.task_key, fixture.member_id, fixture.assigned_at,
       fixture.assigned_by,
       coalesce(fixture.ended_at,
                case fixture.end_reason
                  when 'completed'  then task.completed_at
                  when 'failed'     then task.unfulfilled_at
                  when 'cancelled'  then task.cancelled_at
                end),
       fixture.end_reason, fixture.end_note
  from (values
    -- key, task_key, member, assigned_at, assigned_by, ended_at, end_reason, end_note
    ('edu-in-progress', 'edu-in-progress', 'd0000000-0000-0000-0000-000000000002'::uuid,
     now() - interval '9 days', 'd0000000-0000-0000-0000-000000000007'::uuid,
     null::timestamptz, null::text, null::text),
    ('edu-public-queue', 'edu-public-queue', 'd0000000-0000-0000-0000-000000000002',
     now() - interval '5 days', 'd0000000-0000-0000-0000-000000000007', null, null, null),
    ('project-in-review', 'project-in-review', 'd0000000-0000-0000-0000-000000000002',
     now() - interval '14 days', 'd0000000-0000-0000-0000-000000000005', null, null, null),
    ('project-overdue', 'project-overdue', 'd0000000-0000-0000-0000-000000000002',
     now() - interval '6 days', 'd0000000-0000-0000-0000-000000000005', null, null, null),
    ('it-completed', 'it-completed', 'd0000000-0000-0000-0000-000000000008',
     now() - interval '20 days', 'd0000000-0000-0000-0000-000000000006', null, 'completed', null),
    ('edu-completed-late', 'edu-completed-late', 'd0000000-0000-0000-0000-000000000001',
     now() - interval '28 days', 'd0000000-0000-0000-0000-000000000007', null, 'completed', null),
    ('pr-unfulfilled', 'pr-unfulfilled', 'd0000000-0000-0000-0000-000000000003',
     now() - interval '25 days', 'd0000000-0000-0000-0000-000000000007', null, 'failed', null),
    ('edu-reopened-1', 'edu-reopened', 'd0000000-0000-0000-0000-000000000002',
     now() - interval '40 days', 'd0000000-0000-0000-0000-000000000007',
     now() - interval '24 days', 'completed', null),
    ('edu-reopened-2', 'edu-reopened', 'd0000000-0000-0000-0000-000000000002',
     now() - interval '12 days', 'd0000000-0000-0000-0000-000000000007', null, 'completed', null),
    ('team-cancelled', 'team-cancelled', 'd0000000-0000-0000-0000-000000000004',
     now() - interval '13 days', 'd0000000-0000-0000-0000-000000000007', null, 'cancelled',
     'Evenimentul a fost anulat de organizatori.'),
    ('edu-subtask-done', 'edu-subtask-done', 'd0000000-0000-0000-0000-000000000001',
     now() - interval '34 days', 'd0000000-0000-0000-0000-000000000007', null, 'completed', null),
    ('edu-subtask-progress', 'edu-subtask-progress', 'd0000000-0000-0000-0000-000000000002',
     now() - interval '34 days', 'd0000000-0000-0000-0000-000000000007', null, null, null),
    ('youth-completed', 'youth-completed', 'd0000000-0000-0000-0000-000000000004',
     now() - interval '28 days', 'd0000000-0000-0000-0000-000000000007', null, 'completed', null),
    ('fin-completed', 'fin-completed', 'd0000000-0000-0000-0000-000000000007',
     now() - interval '18 days', 'd0000000-0000-0000-0000-000000000008', null, 'completed', null),
    ('hr-in-progress', 'hr-in-progress', 'd0000000-0000-0000-0000-000000000005',
     now() - interval '10 days', 'd0000000-0000-0000-0000-000000000008', null, null, null),
    ('edu-request-task', 'edu-request-task', 'd0000000-0000-0000-0000-000000000001',
     now() - interval '3 days', 'd0000000-0000-0000-0000-000000000008', null, 'completed', null),
    ('edu-medal-completed', 'edu-medal-completed', 'd0000000-0000-0000-0000-000000000001',
     now() - interval '16 days', 'd0000000-0000-0000-0000-000000000007', null, 'completed', null),
    ('edu-coordonator-completed', 'edu-coordonator-completed', 'd0000000-0000-0000-0000-000000000001',
     now() - interval '26 days', 'd0000000-0000-0000-0000-000000000007', null, 'completed', null)
  ) as fixture (key, task_key, member_id, assigned_at, assigned_by, ended_at,
                end_reason, end_note)
  join tasks task on task.id = pg_temp.demo_task_id(fixture.task_key);

insert into task_assignments
  (task_id, member_id, assigned_at, assigned_by, ended_at, end_reason, end_note)
select pg_temp.demo_task_id(fixture.task_key), fixture.member_id,
       fixture.assigned_at, fixture.assigned_by, fixture.ended_at,
       fixture.end_reason, fixture.end_note
  from demo_assignment_seed fixture
 order by fixture.assigned_at, fixture.key;

drop table if exists pg_temp.demo_assignment;
create temp table demo_assignment as
select fixture.key, assignment.id
  from demo_assignment_seed fixture
  join task_assignments assignment
    on assignment.task_id = pg_temp.demo_task_id(fixture.task_key)
   and assignment.member_id = fixture.member_id
   and assignment.assigned_at = fixture.assigned_at;

create or replace function pg_temp.demo_assignment_id(p_key text)
returns bigint
language sql
stable
as $$ select id from pg_temp.demo_assignment where key = p_key $$;

-- ---------------- Candidate Queues ----------------
-- `task_candidates_decision_shape_ck` is what each status here has to satisfy:
-- `pending` carries no decision at all, `selected` names the manager who chose
-- and the Assignment that followed, and `closed` carries a decision time with
-- a decider only when a person closed the queue — an automatic close at
-- Evaluation time leaves `decided_by` null (`private.close_task_queue`).
-- No Member is both the active Executor and a pending Candidate of the same
-- Task; nothing in the command set may produce that shape.
insert into task_candidates
  (task_id, member_id, status, joined_at, decided_at, decided_by, assignment_id)
select pg_temp.demo_task_id(fixture.task_key), fixture.member_id, fixture.status,
       fixture.joined_at, fixture.decided_at, fixture.decided_by,
       case when fixture.assignment_key is null
            then null else pg_temp.demo_assignment_id(fixture.assignment_key) end
  from (values
    -- #682: nobody becomes Executor by arriving first. The first Member
    -- queued and the manager selected them, leaving the queue open…
    ('edu-public-queue', 'd0000000-0000-0000-0000-000000000002'::uuid, 'selected',
     now() - interval '5 days 6 hours', now() - interval '5 days',
     'd0000000-0000-0000-0000-000000000007'::uuid, 'edu-public-queue'::text),
    -- …and two Members queued behind the selected Executor.
    ('edu-public-queue', 'd0000000-0000-0000-0000-000000000001', 'pending',
     now() - interval '4 days', null::timestamptz, null::uuid, null::text),
    ('edu-public-queue', 'd0000000-0000-0000-0000-000000000005', 'pending',
     now() - interval '3 days', null, null, null),
    -- hr-open-queue carries no Candidate at all (#296 fix round 1): it stays
    -- a second empty queue, mirroring pr-open-queue.
    -- edu-completed-late: the manager selected the first Member to queue…
    ('edu-completed-late', 'd0000000-0000-0000-0000-000000000001', 'selected',
     now() - interval '28 days 6 hours', now() - interval '28 days',
     'd0000000-0000-0000-0000-000000000007', 'edu-completed-late'),
    -- …and the later one was closed automatically when the Evaluation made the
    -- Task terminal: decided_at, no decider.
    ('edu-completed-late', 'd0000000-0000-0000-0000-000000000002', 'closed',
     now() - interval '26 days', now() - interval '8 days', null, null),
    -- Chosen by the manager, who left the rest of the queue open…
    ('team-cancelled', 'd0000000-0000-0000-0000-000000000004', 'selected',
     now() - interval '14 days', now() - interval '13 days',
     'd0000000-0000-0000-0000-000000000007', 'team-cancelled'),
    -- …until the cancellation closed it, this time with the canceller named.
    ('team-cancelled', 'd0000000-0000-0000-0000-000000000003', 'closed',
     now() - interval '13 days 12 hours', now() - interval '1 day',
     'd0000000-0000-0000-0000-000000000007', null)
  ) as fixture (task_key, member_id, status, joined_at, decided_at, decided_by,
                assignment_key);

-- ---------------- Evaluations ----------------
-- `source = 'command'` for every one of them: #345 retired the legacy write
-- paths and #317's trigger refuses `legacy_migration` outright, so the demo no
-- longer carries a multi-credit Task. Each Evaluation names the Assignment it
-- credits, and the evaluator is someone `private.can_evaluate_task` would have
-- accepted — BC/Moderator for a Department, the local BCE of Diverse for the
-- Department Team `it`.
--
-- The reopened Task's first Evaluation is inserted already reversed. The
-- reversal trio is the only UPDATE `private.guard_task_evaluation_change`
-- permits, and writing it at INSERT time keeps this file from needing that
-- exception at all.
insert into task_evaluations
  (task_id, assignment_id, source, evaluated_by, outcome, difficulty, rating,
   points, note, evaluated_at, reversed_at, reversed_by, reversal_reason)
select pg_temp.demo_task_id(fixture.task_key),
       pg_temp.demo_assignment_id(fixture.assignment_key),
       'command', fixture.evaluated_by, fixture.outcome,
       fixture.difficulty, fixture.rating,
       pg_temp.demo_points(fixture.difficulty, fixture.rating),
       fixture.note, fixture.evaluated_at,
       fixture.reversed_at, fixture.reversed_by, fixture.reversal_reason
  from (values
    ('it-completed', 'it-completed', 'd0000000-0000-0000-0000-000000000006'::uuid,
     'completed', 5, 4, 'Migrare curată, cu teste automate și fără downtime.',
     now() - interval '4 days', null::timestamptz, null::uuid, null::text),
    ('edu-completed-late', 'edu-completed-late', 'd0000000-0000-0000-0000-000000000007',
     'completed', 2, 3, 'Materiale bune, predate cu întârziere față de deadline.',
     now() - interval '8 days', null, null, null),
    ('pr-unfulfilled', 'pr-unfulfilled', 'd0000000-0000-0000-0000-000000000007',
     'unfulfilled', 2, 1, 'Pozele nu au fost livrate până la termen.',
     now() - interval '8 days', null, null, null),
    ('edu-reopened', 'edu-reopened-1', 'd0000000-0000-0000-0000-000000000007',
     'completed', 4, 4, 'Workshop bun, materialele de sprijin lipsesc.',
     now() - interval '24 days', now() - interval '12 days',
     'd0000000-0000-0000-0000-000000000007',
     'Au apărut materialele complete; reluăm evaluarea.'),
    ('edu-reopened', 'edu-reopened-2', 'd0000000-0000-0000-0000-000000000007',
     'completed', 4, 5, 'Materialele complete schimbă nota: workshop exemplar.',
     now() - interval '5 days', null, null, null),
    ('edu-subtask-done', 'edu-subtask-done', 'd0000000-0000-0000-0000-000000000007',
     'completed', 3, 4, 'Toate sălile rezervate pentru întreg semestrul.',
     now() - interval '19 days', null, null, null),
    ('youth-completed', 'youth-completed', 'd0000000-0000-0000-0000-000000000007',
     'completed', 5, 5, 'Tabără organizată impecabil, de la transport la program.',
     now() - interval '20 days', null, null, null),
    ('fin-completed', 'fin-completed', 'd0000000-0000-0000-0000-000000000008',
     'completed', 4, 4, 'Raport complet, cu toate capitolele de buget acoperite.',
     now() - interval '5 days', null, null, null),
    ('edu-request-task', 'edu-request-task', 'd0000000-0000-0000-0000-000000000008',
     'completed', 2, 3, 'Muncă reală, confirmată de coordonatorul standului.',
     now() - interval '3 days', null, null, null),
    -- #985: Argint (7 base points) and Coordonator (20), both rated 4.
    ('edu-medal-completed', 'edu-medal-completed', 'd0000000-0000-0000-0000-000000000007',
     'completed', 7, 4, 'Brigada a ieșit la fiecare tură; voluntarii au fost urmăriți constant.',
     now() - interval '3 days', null, null, null),
    ('edu-coordonator-completed', 'edu-coordonator-completed', 'd0000000-0000-0000-0000-000000000007',
     'completed', 10, 4, 'Seria EDU Nights a fost coordonată de la program la ultima seară.',
     now() - interval '6 days', null, null, null)
  ) as fixture (task_key, assignment_key, evaluated_by, outcome, difficulty,
                rating, note, evaluated_at, reversed_at, reversed_by,
                reversal_reason);

create or replace function pg_temp.demo_evaluation_id(p_assignment_key text)
returns bigint
language sql
stable
as $$
  select evaluation.id
    from public.task_evaluations as evaluation
   where evaluation.assignment_id = pg_temp.demo_assignment_id(p_assignment_key)
$$;

-- ---------------- The ledger ----------------
-- One `task` row per Evaluation, crediting that Evaluation's own Assignment
-- member, and one `task_reversal` row for the Evaluation the reopen undid.
-- `awarded_by` stays null: the Evaluation names the evaluator now.
insert into points_ledger (member_id, delta, reason, task_id, evaluation_id, created_at)
select assignment.member_id, evaluation.points, 'task', evaluation.task_id,
       evaluation.id, evaluation.evaluated_at
  from task_evaluations evaluation
  join task_assignments assignment on assignment.id = evaluation.assignment_id
  join tasks task on task.id = evaluation.task_id
  join profiles creator on creator.id = task.created_by
 where creator.email like '%@demo.osubb'
 order by evaluation.id;

insert into points_ledger (member_id, delta, reason, task_id, evaluation_id, created_at)
select assignment.member_id, -evaluation.points, 'task_reversal', evaluation.task_id,
       evaluation.id, evaluation.reversed_at
  from task_evaluations evaluation
  join task_assignments assignment on assignment.id = evaluation.assignment_id
  join tasks task on task.id = evaluation.task_id
  join profiles creator on creator.id = task.created_by
 where creator.email like '%@demo.osubb'
   and evaluation.reversed_at is not null
 order by evaluation.id;

-- A BC sanction is separate from task points and is signed by its author.
insert into points_ledger (member_id, delta, reason, awarded_by, note) values
  ('d0000000-0000-0000-0000-000000000003', -5, 'sanction',
   'd0000000-0000-0000-0000-000000000007', 'Întârziere repetată la ședințe.');

-- ---------------- Deciding the completed-work requests ----------------
-- Approved: the requester's Task exists and the request points at it. Only
-- BC/Moderator can decide an edu request (no BCE sits in a delivery
-- Department) or an Independent Team one (ADR-0007 gives an Independent Team's
-- evaluation to BC/Moderator, never to its members).
update completed_work_requests
   set status        = 'approved',
       decided_by    = 'd0000000-0000-0000-0000-000000000008',
       decided_at    = now() - interval '3 days',
       decision_note = 'Muncă reală, confirmată de coordonatorul standului.',
       task_id       = pg_temp.demo_task_id('edu-request-task')
 where requester_id = 'd0000000-0000-0000-0000-000000000001'
   and group_id = pg_temp.demo_group_id('edu', null, null);

update completed_work_requests
   set status        = 'rejected',
       decided_by    = 'd0000000-0000-0000-0000-000000000007',
       decided_at    = now() - interval '4 days',
       decision_note = 'Munca aceasta face deja parte dintr-un task evaluat.'
 where requester_id = 'd0000000-0000-0000-0000-000000000004'
   and group_id = pg_temp.demo_group_id(null, 't-logistica', null);

-- ---------------- Activity timeline ----------------
-- `private.log_task_activity` is the only writer of this table in production,
-- and `task_activity_reject_change` makes it append-only. These rows carry the
-- kinds, actors and `details` keys that helper would have written, including
-- the rule that decides `assignment_id`: it is stamped on rows about the
-- Executor's own work (executor_assigned, candidate_selected, started,
-- submitted, returned_to_progress, evaluated, unfulfilled, reopened) and left
-- null on Task- and queue-level rows (created, interest_expressed, cancelled,
-- duplicated, subtask_completed) — `task_activity_read`'s own-assignment
-- branch depends on it.
insert into task_activity
  (task_id, kind, actor_id, assignment_id, from_status, to_status, note, details, occurred_at)
select pg_temp.demo_task_id(fixture.task_key), fixture.kind, fixture.actor_id,
       case when fixture.assignment_key is null
            then null else pg_temp.demo_assignment_id(fixture.assignment_key) end,
       fixture.from_status::public.task_status,
       fixture.to_status::public.task_status,
       fixture.note, fixture.details, now() - fixture.ago
  from (values
    -- ---- edu-in-progress: direct, in progress
    ('edu-in-progress', 'created', 'd0000000-0000-0000-0000-000000000007'::uuid, null::text,
     null::text, 'todo'::text, null::text,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', pg_temp.demo_campaign_id('edu'), 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '9 days'),
    ('edu-in-progress', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-in-progress',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '9 days' - interval '2 seconds'),
    ('edu-in-progress', 'started', 'd0000000-0000-0000-0000-000000000002', 'edu-in-progress',
     'todo', 'in_progress', null, '{}'::jsonb, interval '7 days'),

    -- ---- project-overdue (#891, F37): direct, in progress, deadline past
    ('project-overdue', 'created', 'd0000000-0000-0000-0000-000000000005', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '6 days'),
    ('project-overdue', 'executor_assigned', 'd0000000-0000-0000-0000-000000000005', 'project-overdue',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '6 days' - interval '2 seconds'),
    ('project-overdue', 'started', 'd0000000-0000-0000-0000-000000000002', 'project-overdue',
     'todo', 'in_progress', null, '{}'::jsonb, interval '5 days'),

    -- ---- pr-open-queue: public, open, no Candidate and no Executor
    ('pr-open-queue', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'org', 'assignment_mode', 'public',
                        'campaign_id', null, 'parent_task_id', null, 'executor_id', null),
     interval '2 days'),

    -- ---- hr-open-queue: public, open, second empty queue (no Candidate)
    ('hr-open-queue', 'created', 'd0000000-0000-0000-0000-000000000008', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'org', 'assignment_mode', 'public',
                        'campaign_id', null, 'parent_task_id', null, 'executor_id', null),
     interval '4 days'),

    -- ---- edu-public-queue: the manager selected the first Candidate, two Members queued behind
    ('edu-public-queue', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'public',
                        'campaign_id', null, 'parent_task_id', null, 'executor_id', null),
     interval '6 days'),
    ('edu-public-queue', 'interest_expressed', 'd0000000-0000-0000-0000-000000000002', null,
     null, null, null,
     jsonb_build_object('position', 1,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-public-queue')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000002')),
     interval '5 days 6 hours'),
    ('edu-public-queue', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-public-queue',
     null, null, null,
     jsonb_build_object('via', 'select', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '5 days'),
    ('edu-public-queue', 'candidate_selected', 'd0000000-0000-0000-0000-000000000007', 'edu-public-queue',
     null, null, null,
     jsonb_build_object('candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-public-queue')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000002'),
                        'replaced_assignment_id', null, 'closed_remaining', false,
                        'closed_candidates', 0),
     interval '5 days' - interval '1 second'),
    ('edu-public-queue', 'started', 'd0000000-0000-0000-0000-000000000002', 'edu-public-queue',
     'todo', 'in_progress', null, '{}'::jsonb, interval '5 days' - interval '2 seconds'),
    ('edu-public-queue', 'interest_expressed', 'd0000000-0000-0000-0000-000000000001', null,
     null, null, null,
     jsonb_build_object('position', 1,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-public-queue')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000001')),
     interval '4 days'),
    ('edu-public-queue', 'interest_expressed', 'd0000000-0000-0000-0000-000000000005', null,
     null, null, null,
     jsonb_build_object('position', 2,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-public-queue')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000005')),
     interval '3 days'),

    -- ---- project-in-review: submitted, returned once, submitted again
    ('project-in-review', 'created', 'd0000000-0000-0000-0000-000000000005', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '14 days'),
    ('project-in-review', 'executor_assigned', 'd0000000-0000-0000-0000-000000000005', 'project-in-review',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '14 days' - interval '2 seconds'),
    ('project-in-review', 'started', 'd0000000-0000-0000-0000-000000000002', 'project-in-review',
     'todo', 'in_progress', null, '{}'::jsonb, interval '12 days'),
    ('project-in-review', 'submitted', 'd0000000-0000-0000-0000-000000000002', 'project-in-review',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '7 days'),
    ('project-in-review', 'returned_to_progress', 'd0000000-0000-0000-0000-000000000005', 'project-in-review',
     'in_review', 'in_progress', 'Adaugă sumele confirmate și persoana de contact pentru fiecare partener.',
     jsonb_build_object('review_round', 1), interval '5 days'),
    ('project-in-review', 'submitted', 'd0000000-0000-0000-0000-000000000002', 'project-in-review',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '2 days'),

    -- ---- it-completed: Department Team work, completed before the deadline
    ('it-completed', 'created', 'd0000000-0000-0000-0000-000000000006', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000008'),
     interval '20 days'),
    ('it-completed', 'executor_assigned', 'd0000000-0000-0000-0000-000000000006', 'it-completed',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000008'),
     interval '20 days' - interval '2 seconds'),
    ('it-completed', 'started', 'd0000000-0000-0000-0000-000000000008', 'it-completed',
     'todo', 'in_progress', null, '{}'::jsonb, interval '18 days'),
    ('it-completed', 'submitted', 'd0000000-0000-0000-0000-000000000008', 'it-completed',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '5 days'),
    ('it-completed', 'evaluated', 'd0000000-0000-0000-0000-000000000006', 'it-completed',
     'in_review', 'completed', 'Migrare curată, cu teste automate și fără downtime.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('it-completed'),
                        'difficulty', 5, 'rating', 4, 'points', 5 * rating_mult(4)),
     interval '4 days'),

    -- ---- edu-completed-late: manager-selected Executor, one Candidate closed with the Evaluation
    ('edu-completed-late', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'public',
                        'campaign_id', null, 'parent_task_id', null, 'executor_id', null),
     interval '30 days'),
    ('edu-completed-late', 'interest_expressed', 'd0000000-0000-0000-0000-000000000001', null,
     null, null, null,
     jsonb_build_object('position', 1,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-completed-late')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000001')),
     interval '28 days 6 hours'),
    ('edu-completed-late', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-completed-late',
     null, null, null,
     jsonb_build_object('via', 'select', 'member_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '28 days'),
    ('edu-completed-late', 'candidate_selected', 'd0000000-0000-0000-0000-000000000007', 'edu-completed-late',
     null, null, null,
     jsonb_build_object('candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-completed-late')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000001'),
                        'replaced_assignment_id', null, 'closed_remaining', false,
                        'closed_candidates', 0),
     interval '28 days' - interval '1 second'),
    ('edu-completed-late', 'interest_expressed', 'd0000000-0000-0000-0000-000000000002', null,
     null, null, null,
     jsonb_build_object('position', 1,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('edu-completed-late')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000002')),
     interval '26 days'),
    ('edu-completed-late', 'started', 'd0000000-0000-0000-0000-000000000001', 'edu-completed-late',
     'todo', 'in_progress', null, '{}'::jsonb, interval '25 days'),
    ('edu-completed-late', 'submitted', 'd0000000-0000-0000-0000-000000000001', 'edu-completed-late',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '9 days'),
    ('edu-completed-late', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'edu-completed-late',
     'in_review', 'completed', 'Materiale bune, predate cu întârziere față de deadline.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-completed-late'),
                        'difficulty', 2, 'rating', 3, 'points', 2 * rating_mult(3)),
     interval '8 days'),

    -- ---- pr-unfulfilled: the penalty, and the source of the duplicate
    ('pr-unfulfilled', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', pg_temp.demo_campaign_id('pr'), 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000003'),
     interval '25 days'),
    ('pr-unfulfilled', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'pr-unfulfilled',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000003'),
     interval '25 days' - interval '2 seconds'),
    ('pr-unfulfilled', 'started', 'd0000000-0000-0000-0000-000000000003', 'pr-unfulfilled',
     'todo', 'in_progress', null, '{}'::jsonb, interval '22 days'),
    ('pr-unfulfilled', 'unfulfilled', 'd0000000-0000-0000-0000-000000000007', 'pr-unfulfilled',
     'in_progress', 'unfulfilled', 'Pozele nu au fost livrate până la termen.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('pr-unfulfilled'),
                        'difficulty', 2, 'rating', 1, 'points', 2 * rating_mult(1)),
     interval '8 days'),
    ('pr-unfulfilled', 'duplicated', 'd0000000-0000-0000-0000-000000000007', null,
     null, null, null,
     jsonb_build_object('clone_task_id', pg_temp.demo_task_id('pr-duplicate')),
     interval '7 days'),

    -- ---- edu-reopened: evaluated, reopened, re-evaluated
    ('edu-reopened', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', pg_temp.demo_campaign_id('edu'), 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '40 days'),
    ('edu-reopened', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-reopened-1',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '40 days' - interval '2 seconds'),
    ('edu-reopened', 'started', 'd0000000-0000-0000-0000-000000000002', 'edu-reopened-1',
     'todo', 'in_progress', null, '{}'::jsonb, interval '38 days'),
    ('edu-reopened', 'submitted', 'd0000000-0000-0000-0000-000000000002', 'edu-reopened-1',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '26 days'),
    ('edu-reopened', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'edu-reopened-1',
     'in_review', 'completed', 'Workshop bun, materialele de sprijin lipsesc.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-reopened-1'),
                        'difficulty', 4, 'rating', 4, 'points', 4 * rating_mult(4)),
     interval '24 days'),
    -- private.open_task_assignment (via = 'reopen') writes its
    -- executor_assigned row unconditionally -- only the notification is
    -- suppressed for a reopen -- and reopen_task_impl calls it BEFORE
    -- logging its own `reopened` row, so this occurs a moment earlier.
    ('edu-reopened', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-reopened-2',
     null, null, null,
     jsonb_build_object('via', 'reopen', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '12 days' + interval '2 seconds'),
    ('edu-reopened', 'reopened', 'd0000000-0000-0000-0000-000000000007', 'edu-reopened-2',
     'completed', 'in_progress', 'Au apărut materialele complete; reluăm evaluarea.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-reopened-1'),
                        'reversal_ledger_id', (select ledger.id from points_ledger ledger
                                                where ledger.reason = 'task_reversal'
                                                  and ledger.evaluation_id = pg_temp.demo_evaluation_id('edu-reopened-1')),
                        'new_assignment_id', pg_temp.demo_assignment_id('edu-reopened-2')),
     interval '12 days'),
    ('edu-reopened', 'submitted', 'd0000000-0000-0000-0000-000000000002', 'edu-reopened-2',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '6 days'),
    ('edu-reopened', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'edu-reopened-2',
     'in_review', 'completed', 'Materialele complete schimbă nota: workshop exemplar.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-reopened-2'),
                        'difficulty', 4, 'rating', 5, 'points', 4 * rating_mult(5)),
     interval '5 days'),

    -- ---- team-cancelled: Independent Team, selected from the queue, then cancelled
    ('team-cancelled', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'org', 'assignment_mode', 'public',
                        'campaign_id', null, 'parent_task_id', null, 'executor_id', null),
     interval '15 days'),
    ('team-cancelled', 'interest_expressed', 'd0000000-0000-0000-0000-000000000004', null,
     null, null, null,
     jsonb_build_object('position', 1,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('team-cancelled')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000004')),
     interval '14 days'),
    ('team-cancelled', 'interest_expressed', 'd0000000-0000-0000-0000-000000000003', null,
     null, null, null,
     jsonb_build_object('position', 2,
                        'candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('team-cancelled')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000003')),
     interval '13 days 12 hours'),
    ('team-cancelled', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'team-cancelled',
     null, null, null,
     jsonb_build_object('via', 'select', 'member_id', 'd0000000-0000-0000-0000-000000000004'),
     interval '13 days'),
    ('team-cancelled', 'candidate_selected', 'd0000000-0000-0000-0000-000000000007', 'team-cancelled',
     null, null, null,
     jsonb_build_object('candidate_id', (select candidate.id from task_candidates candidate
                                          where candidate.task_id = pg_temp.demo_task_id('team-cancelled')
                                            and candidate.member_id = 'd0000000-0000-0000-0000-000000000004'),
                        'replaced_assignment_id', null, 'closed_remaining', false,
                        'closed_candidates', 0),
     interval '13 days' - interval '2 seconds'),
    ('team-cancelled', 'started', 'd0000000-0000-0000-0000-000000000004', 'team-cancelled',
     'todo', 'in_progress', null, '{}'::jsonb, interval '12 days'),
    ('team-cancelled', 'cancelled', 'd0000000-0000-0000-0000-000000000007', null,
     'in_progress', 'cancelled', 'Evenimentul a fost anulat de organizatori.',
     jsonb_build_object('ended_assignment_id', pg_temp.demo_assignment_id('team-cancelled'),
                        'closed_candidates', 1),
     interval '1 day'),

    -- ---- edu-umbrella: two Subtasks became terminal under it
    ('edu-umbrella', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'umbrella', 'audience', null, 'assignment_mode', null,
                        'campaign_id', null, 'parent_task_id', null, 'executor_id', null),
     interval '35 days'),
    ('edu-umbrella', 'subtask_completed', 'd0000000-0000-0000-0000-000000000007', null,
     null, null, null,
     jsonb_build_object('subtask_id', pg_temp.demo_task_id('edu-subtask-done'),
                        'outcome', 'completed', 'terminal_count', 1, 'subtask_count', 3),
     interval '19 days'),
    ('edu-umbrella', 'subtask_completed', 'd0000000-0000-0000-0000-000000000007', null,
     null, null, null,
     jsonb_build_object('subtask_id', pg_temp.demo_task_id('edu-subtask-cancelled'),
                        'outcome', 'cancelled', 'terminal_count', 2, 'subtask_count', 3),
     interval '15 days'),

    -- ---- the three Subtasks
    ('edu-subtask-done', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', pg_temp.demo_task_id('edu-umbrella'),
                        'executor_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '34 days'),
    ('edu-subtask-done', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-subtask-done',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '34 days' - interval '2 seconds'),
    ('edu-subtask-done', 'started', 'd0000000-0000-0000-0000-000000000001', 'edu-subtask-done',
     'todo', 'in_progress', null, '{}'::jsonb, interval '33 days'),
    ('edu-subtask-done', 'submitted', 'd0000000-0000-0000-0000-000000000001', 'edu-subtask-done',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '20 days'),
    ('edu-subtask-done', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'edu-subtask-done',
     'in_review', 'completed', 'Toate sălile rezervate pentru întreg semestrul.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-subtask-done'),
                        'difficulty', 3, 'rating', 4, 'points', 3 * rating_mult(4)),
     interval '19 days'),

    ('edu-subtask-progress', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', pg_temp.demo_task_id('edu-umbrella'),
                        'executor_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '34 days'),
    ('edu-subtask-progress', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-subtask-progress',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000002'),
     interval '34 days' - interval '2 seconds'),
    ('edu-subtask-progress', 'started', 'd0000000-0000-0000-0000-000000000002', 'edu-subtask-progress',
     'todo', 'in_progress', null, '{}'::jsonb, interval '30 days'),

    ('edu-subtask-cancelled', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', pg_temp.demo_task_id('edu-umbrella'),
                        'executor_id', null),
     interval '34 days'),
    ('edu-subtask-cancelled', 'cancelled', 'd0000000-0000-0000-0000-000000000007', null,
     'todo', 'cancelled', 'Asociația parteneră s-a retras din colaborare.',
     jsonb_build_object('ended_assignment_id', null, 'closed_candidates', 0),
     interval '15 days'),

    -- ---- pr-duplicate: the clone keeps the source's title
    ('pr-duplicate', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('duplicated_from_task_id', pg_temp.demo_task_id('pr-unfulfilled')),
     interval '7 days'),

    -- ---- campaign-labelled work in the other real Departments
    ('youth-completed', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', pg_temp.demo_campaign_id('youth'), 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000004'),
     interval '28 days'),
    ('youth-completed', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'youth-completed',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000004'),
     interval '28 days' - interval '2 seconds'),
    ('youth-completed', 'started', 'd0000000-0000-0000-0000-000000000004', 'youth-completed',
     'todo', 'in_progress', null, '{}'::jsonb, interval '27 days'),
    ('youth-completed', 'submitted', 'd0000000-0000-0000-0000-000000000004', 'youth-completed',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '21 days'),
    ('youth-completed', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'youth-completed',
     'in_review', 'completed', 'Tabără organizată impecabil, de la transport la program.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('youth-completed'),
                        'difficulty', 5, 'rating', 5, 'points', 5 * rating_mult(5)),
     interval '20 days'),

    ('fin-completed', 'created', 'd0000000-0000-0000-0000-000000000008', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', pg_temp.demo_campaign_id('fin'), 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000007'),
     interval '18 days'),
    ('fin-completed', 'executor_assigned', 'd0000000-0000-0000-0000-000000000008', 'fin-completed',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000007'),
     interval '18 days' - interval '2 seconds'),
    ('fin-completed', 'started', 'd0000000-0000-0000-0000-000000000007', 'fin-completed',
     'todo', 'in_progress', null, '{}'::jsonb, interval '16 days'),
    ('fin-completed', 'submitted', 'd0000000-0000-0000-0000-000000000007', 'fin-completed',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '6 days'),
    ('fin-completed', 'evaluated', 'd0000000-0000-0000-0000-000000000008', 'fin-completed',
     'in_review', 'completed', 'Raport complet, cu toate capitolele de buget acoperite.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('fin-completed'),
                        'difficulty', 4, 'rating', 4, 'points', 4 * rating_mult(4)),
     interval '5 days'),

    ('hr-in-progress', 'created', 'd0000000-0000-0000-0000-000000000008', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', pg_temp.demo_campaign_id('hr'), 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000005'),
     interval '10 days'),
    ('hr-in-progress', 'executor_assigned', 'd0000000-0000-0000-0000-000000000008', 'hr-in-progress',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000005'),
     interval '10 days' - interval '2 seconds'),
    ('hr-in-progress', 'started', 'd0000000-0000-0000-0000-000000000005', 'hr-in-progress',
     'todo', 'in_progress', null, '{}'::jsonb, interval '8 days'),

    -- ---- #985: a medal Task and a Coordonator Task, both evaluated
    ('edu-medal-completed', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '16 days'),
    ('edu-medal-completed', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-medal-completed',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '16 days' - interval '2 seconds'),
    ('edu-medal-completed', 'started', 'd0000000-0000-0000-0000-000000000001', 'edu-medal-completed',
     'todo', 'in_progress', null, '{}'::jsonb, interval '15 days'),
    ('edu-medal-completed', 'submitted', 'd0000000-0000-0000-0000-000000000001', 'edu-medal-completed',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '4 days'),
    ('edu-medal-completed', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'edu-medal-completed',
     'in_review', 'completed', 'Brigada a ieșit la fiecare tură; voluntarii au fost urmăriți constant.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-medal-completed'),
                        'difficulty', 7, 'rating', 4, 'points', pg_temp.demo_points(7, 4)),
     interval '3 days'),

    ('edu-coordonator-completed', 'created', 'd0000000-0000-0000-0000-000000000007', null,
     null, 'todo', null,
     jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                        'campaign_id', null, 'parent_task_id', null,
                        'executor_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '26 days'),
    ('edu-coordonator-completed', 'executor_assigned', 'd0000000-0000-0000-0000-000000000007', 'edu-coordonator-completed',
     null, null, null,
     jsonb_build_object('via', 'create', 'member_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '26 days' - interval '2 seconds'),
    ('edu-coordonator-completed', 'started', 'd0000000-0000-0000-0000-000000000001', 'edu-coordonator-completed',
     'todo', 'in_progress', null, '{}'::jsonb, interval '25 days'),
    ('edu-coordonator-completed', 'submitted', 'd0000000-0000-0000-0000-000000000001', 'edu-coordonator-completed',
     'in_progress', 'in_review', null, '{}'::jsonb, interval '7 days'),
    ('edu-coordonator-completed', 'evaluated', 'd0000000-0000-0000-0000-000000000007', 'edu-coordonator-completed',
     'in_review', 'completed', 'Seria EDU Nights a fost coordonată de la program la ultima seară.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-coordonator-completed'),
                        'difficulty', 10, 'rating', 4, 'points', pg_temp.demo_points(10, 4)),
     interval '6 days'),

    -- ---- edu-request-task: created, assigned and evaluated in one command
    ('edu-request-task', 'created', 'd0000000-0000-0000-0000-000000000008', null,
     null, 'todo', null,
     jsonb_build_object('from_request_id',
                        (select request.id from completed_work_requests request
                          where request.task_id = pg_temp.demo_task_id('edu-request-task'))),
     interval '3 days'),
    ('edu-request-task', 'executor_assigned', 'd0000000-0000-0000-0000-000000000008', 'edu-request-task',
     null, null, null,
     jsonb_build_object('via', 'request_approval', 'member_id', 'd0000000-0000-0000-0000-000000000001'),
     interval '3 days' - interval '2 seconds'),
    ('edu-request-task', 'evaluated', 'd0000000-0000-0000-0000-000000000008', 'edu-request-task',
     'todo', 'completed', 'Muncă reală, confirmată de coordonatorul standului.',
     jsonb_build_object('evaluation_id', pg_temp.demo_evaluation_id('edu-request-task'),
                        'difficulty', 2, 'rating', 3, 'points', 2 * rating_mult(3)),
     interval '3 days' - interval '4 seconds')
  ) as fixture (task_key, kind, actor_id, assignment_key, from_status, to_status,
                note, details, ago);

-- ==================== Calendar ====================
-- One event per scope (org/dept/team/etc.), so switching demo accounts
-- visibly changes the calendar (relevance grouping, ADR-0008) even though
-- Minimum Level — not scope membership — now decides what is readable at
-- all. The AG is the one gated Event: min_level 3 (AG / Voting Member+)
-- demonstrates a Recrut being turned away from something org-wide. Every
-- other Event, including the recruits' own Training, stays at the default
-- min_level 0 so the demo still shows a calendar recruits can read in full.
insert into events (title, type, group_id, min_level, starts_at, ends_at, location, capacity, description, created_by)
select fixture.title, fixture.type::public.event_type,
       pg_temp.demo_group_id(case when fixture.team is null then fixture.dept end, fixture.team, null),
       fixture.min_level, fixture.starts_at, fixture.ends_at, fixture.location, fixture.capacity,
       fixture.description, fixture.created_by
  from (values
  ('Adunarea Generală de toamnă', 'sedinta',   'org',  null::text, 3,
   now() + interval '9 days',  now() + interval '9 days 3 hours',  'Aula Magna',        200,
   'Raport de activitate și vot.',                    'd0000000-0000-0000-0000-000000000007'::uuid),
  ('Ședință Educational',        'sedinta',   'edu',  null,       0,
   now() + interval '2 days',  now() + interval '2 days 2 hours',  'Sala 305',           25,
   'Planificarea activităților lunii.',               'd0000000-0000-0000-0000-000000000005'),
  ('Brainstorming campanie PR',  'activitate','pr',   null,       0,
   now() + interval '4 days',  now() + interval '4 days 2 hours',  'Sediu OSUBB',        15,
   'Idei pentru campania de iarnă.',                  'd0000000-0000-0000-0000-000000000006'),
  ('Sprint review Echipa Aplicație', 'sedinta','diverse','t-app', 0,
   now() + interval '1 day',   now() + interval '1 day 1 hour',    'Online',             10,
   'Demo intern al aplicației.',                      'd0000000-0000-0000-0000-000000000006'),
  ('Training pentru recruți',    'activitate','edu',  't-recruti', 0,
   now() + interval '6 days',  now() + interval '6 days 3 hours',  'Sala 210',           40,
   'Prima întâlnire cu echipa.',                      'd0000000-0000-0000-0000-000000000005'),
  ('Recrutare de toamnă — stand','recrutare', 'hr',   null,       0,
   now() + interval '3 days',  now() + interval '3 days 6 hours',  'Campus FSEGA',      null,
   'Stand de promovare, două ture.',                  'd0000000-0000-0000-0000-000000000005'),
  ('Termen: raport trimestrial',  'deadline', 'fin',  null,       0,
   now() + interval '7 days',  null::timestamptz,                   null,               null,
   'Trimiterea raportului către BC.',                 'd0000000-0000-0000-0000-000000000007')
  ) as fixture (title, type, dept, team, min_level, starts_at, ends_at, location, capacity, description, created_by);

-- RSVPs, including one declined — a calendar where everyone always attends
-- does not show that the toggle has two states.
insert into event_attendance (event_id, member_id, status)
select e.id, a.member_id, a.status
  from (values
    ('Adunarea Generală de toamnă', 'd0000000-0000-0000-0000-000000000002'::uuid, 'going'),
    ('Adunarea Generală de toamnă', 'd0000000-0000-0000-0000-000000000003'::uuid, 'going'),
    ('Adunarea Generală de toamnă', 'd0000000-0000-0000-0000-000000000004'::uuid, 'declined'),
    ('Ședință Educational',         'd0000000-0000-0000-0000-000000000002'::uuid, 'going'),
    ('Ședință Educational',         'd0000000-0000-0000-0000-000000000001'::uuid, 'going'),
    ('Training pentru recruți',     'd0000000-0000-0000-0000-000000000001'::uuid, 'going'),
    ('Sprint review Echipa Aplicație','d0000000-0000-0000-0000-000000000006'::uuid, 'going')
  ) as a (title, member_id, status)
  join events e on e.title = a.title;

-- ==================== Announcements ====================
-- One critical + pinned (the feed's loudest state), one with a form link
-- (the v1 forms story — a Google Form, not a native engine), one scoped to a
-- single department, and ordinary ones underneath.
-- #909: three carry a Termen -- one within 48 h, one later, one expired -- so
-- every state of the card's Termen shows on a fresh database.
-- #68: demo announcements are fixtures, not live broadcasts. Staging reapplies
-- this seed on a live database with real Members; keep its fan-out disabled only
-- for these inserts so reruns never notify anyone outside the demo cohort.
-- The documented seed entrypoints run as postgres in one transaction, so an
-- error rolls the trigger state back with the inserts.
alter table announcements disable trigger announcements_fan_out;
insert into announcements (title, body, priority, pinned, form_label, form_url, published_at, created_by, group_id, audience, deadline) values
  ('Ședință extraordinară BC — vineri',
   'Vineri, ora 18:00, Aula Magna. Prezența tuturor coordonatorilor este obligatorie.',
   'critical', true, null, null,
   now() - interval '1 day',  'd0000000-0000-0000-0000-000000000007', (select id from groups where is_organization), 'org', now() + interval '2 days'),
  ('Feedback eveniment de deschidere',
   'Spune-ne cum ți s-a părut. Durează două minute și chiar ne ajută.',
   'important', false,
   'Completează formularul', 'https://forms.gle/exemplu-osubb',
   now() - interval '3 days', 'd0000000-0000-0000-0000-000000000006', (select id from groups where is_organization), 'org', now() + interval '30 hours'),
  ('Materiale de la cursul de Excel',
   'Slide-urile și exercițiile sunt în drive-ul departamentului.',
   'normal', false, null, null,
   now() - interval '5 days', 'd0000000-0000-0000-0000-000000000005', (select id from groups where name='Educațional'), 'local', now() - interval '2 days'),
  ('Recrutarea de toamnă începe luni',
   'Standul din campus are nevoie de voluntari pentru două ture pe zi.',
   'important', true, null, null,
   now() - interval '2 days', 'd0000000-0000-0000-0000-000000000005', (select id from groups where is_organization), 'org', now() + interval '6 days'),
  ('Noul ghid de punctaj',
   'Dificultatea și nota se înmulțesc — detaliile sunt în aplicație, la Ghid.',
   'normal', false, null, null,
   now() - interval '8 days', 'd0000000-0000-0000-0000-000000000007', (select id from groups where is_organization), 'org', now() - interval '1 day');

-- ==================== OSUBB Deals (R44, R45, R47) ====================
-- Nobody holds an Atribuție (R47): the demo BCE member is Coordonator and the
-- demo Voluntar Responsabil, set by the demo BC member. On a staging database
-- where a real team already sits in either place, the demo adds no team at
-- all (never a demo member beside a real one). The rows go with the demo
-- profiles on the next run (on delete cascade). Two Deals: an active one with
-- a code and two Attached Links, and an expired one only the team, BC and the
-- Moderator still see.
insert into assignment_team (assignment, team_role, member_id, set_by)
select 'osubb_deals', team.team_role, team.member_id, 'd0000000-0000-0000-0000-000000000007'
  from (values ('coordinator', 'd0000000-0000-0000-0000-000000000006'::uuid),
               ('responsible', 'd0000000-0000-0000-0000-000000000002'::uuid)) as team (team_role, member_id)
 where not exists (select 1 from assignment_team where assignment = 'osubb_deals')
on conflict do nothing;

insert into announcements (kind, title, body, code, links, published_at, created_by, group_id, audience, deadline) values
  ('deal', '20% reducere la Librăria Universității',
   'Arată codul la casă sau folosește-l pe site. Valabil pentru cărți și papetărie.',
   'OSUBB20',
   '[{"label": "Site-ul librăriei", "url": "https://example.com/librarie"},
     {"label": "Condiții", "url": "https://example.com/librarie/conditii"}]'::jsonb,
   now() - interval '1 day', 'd0000000-0000-0000-0000-000000000002', (select id from groups where is_organization), 'org',
   now() + interval '20 days'),
  ('deal', 'Intrare gratuită la Muzeul de Artă',
   'Pentru membrii OSUBB, în weekendul porților deschise.',
   'MUZEU-OSUBB',
   '[]'::jsonb,
   now() - interval '20 days', 'd0000000-0000-0000-0000-000000000006', (select id from groups where is_organization), 'org',
   now() - interval '3 days');
alter table announcements enable trigger announcements_fan_out;

-- The demo Activ member has already revealed the active Deal's code.
insert into deal_code_reveals (announcement_id, member_id)
select a.id, 'd0000000-0000-0000-0000-000000000003'
  from announcements a
 where a.kind = 'deal' and a.title = '20% reducere la Librăria Universității'
   and a.created_by = 'd0000000-0000-0000-0000-000000000002';

-- A few members have already read things, so the unread badge shows a real
-- number instead of "everything" or "nothing".
insert into announcement_reads (announcement_id, member_id)
select a.id, r.member_id
  from (values
    ('Noul ghid de punctaj',              'd0000000-0000-0000-0000-000000000002'::uuid),
    ('Noul ghid de punctaj',              'd0000000-0000-0000-0000-000000000003'::uuid),
    ('Materiale de la cursul de Excel',   'd0000000-0000-0000-0000-000000000002'::uuid),
    ('Recrutarea de toamnă începe luni',  'd0000000-0000-0000-0000-000000000003'::uuid)
  ) as r (title, member_id)
  join announcements a on a.title = r.title;

-- ==================== Notifications ====================
-- Curated demo Notifications remain explicit while demo Announcement fan-out
-- is suppressed above: staging may already contain real Members.
-- Note the suppression rule at work: BC and BCE get the announcement, never
-- the task/deadline broadcasts.
-- #843: the links are the ones the commands write -- an Announcement opens at
-- /anunturi?anunt=<id>, an Event at /calendar?event=<id> -- resolved to the
-- demo cohort's own rows by title.
insert into notifications (member_id, kind, icon, title, body, critical, read, link, created_at)
select fixture.member_id, fixture.kind, fixture.icon, fixture.title, fixture.body,
       fixture.critical, fixture.read,
       case fixture.kind
         when 'announce' then '/anunturi?anunt=' || (
           select announcement.id from announcements as announcement
             join profiles as author on author.id = announcement.created_by
            where announcement.title = fixture.title and author.email like '%@demo.osubb'
            order by announcement.id desc limit 1)::text
         when 'event' then '/calendar?event=' || (
           select event.id from events as event
             join profiles as author on author.id = event.created_by
            where event.title = fixture.title and author.email like '%@demo.osubb'
            order by event.id desc limit 1)::text
         else fixture.link
       end,
       fixture.created_at
  from (values
  ('d0000000-0000-0000-0000-000000000002'::uuid, 'announce'::public.noti_kind, '📢', 'Ședință extraordinară BC — vineri', 'Aula Magna, ora 18:00.', true,  false, null::text, now() - interval '1 day'),
  ('d0000000-0000-0000-0000-000000000002', 'event',    '📅', 'Ședință Educational',               'Poimâine, sala 305.',     false, true,  null, now() - interval '3 days'),
  ('d0000000-0000-0000-0000-000000000001', 'announce', '📢', 'Ședință extraordinară BC — vineri', 'Aula Magna, ora 18:00.', true,  false, null, now() - interval '1 day'),
  ('d0000000-0000-0000-0000-000000000001', 'event',    '📅', 'Training pentru recruți',           'Peste 6 zile, sala 210.', false, false, null, now() - interval '1 day'),
  ('d0000000-0000-0000-0000-000000000003', 'system',   '⚠️', 'Ai primit o sancțiune',             'Contactează BC pentru detalii.', true, false, '/profil', now() - interval '4 days'),
  ('d0000000-0000-0000-0000-000000000007', 'announce', '📢', 'Recrutarea de toamnă începe luni',  'Standul are nevoie de voluntari.', false, false, null, now() - interval '2 days')
  ) as fixture (member_id, kind, icon, title, body, critical, read, link, created_at);

-- The Task-kind notifications are rebuilt from their command source rather
-- than hand-written (#296 fix round 1). `edu-in-progress` and
-- `project-overdue` were created with an Executor, so
-- `private.create_task_impl` calls `private.open_task_assignment(..., 'create')`,
-- which sends exactly this body — copied verbatim from the migration (#891:
-- "Termen:", not "Deadline:") — with no dedupe_key and link/task_id derived
-- the way `private.notify` derives them.
insert into notifications (member_id, kind, icon, title, body, critical, read, link, task_id, created_at)
select 'd0000000-0000-0000-0000-000000000002'::uuid, 'task'::public.noti_kind, '✅',
       'Task nou: ' || task.title,
       'Ți-a fost atribuit acest task. Termen: ' ||
         coalesce(to_char(task.deadline at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI'), '—') || '.',
       false, fixture.read, '/tracker?task=' || task.id::text, task.id,
       now() - fixture.ago
  from (values
    ('edu-in-progress', false, interval '9 days' - interval '2 seconds'),
    ('project-overdue', true,  interval '6 days' - interval '2 seconds')
  ) as fixture (task_key, read, ago)
  join tasks task on task.id = pg_temp.demo_task_id(fixture.task_key);

-- #891 (final QA audit F66): Notificări pages 20 rows at a time
-- (app/src/queries/notifications.ts), so one persona needs more than a page
-- for "Încarcă mai multe" to show. The Voluntar gets an older, already-read
-- run of edit notifications on the Tasks she is the active Executor of: four
-- per Task, spread evenly between her Assignment and yesterday, each in the
-- exact text `private.update_task_impl` sends ("Task actualizat: <title>",
-- "Modificat: <Romanian field labels>.") with the link and task_id
-- `private.notify` derives. With the rows above and the Group commands'
-- own notifications she has more than 25.
insert into notifications (member_id, kind, icon, title, body, critical, read, link, task_id, created_at)
select assignment.member_id, 'task'::public.noti_kind, '✅',
       'Task actualizat: ' || task.title,
       case edit.n when 1 then 'Modificat: descriere.'
                   when 2 then 'Modificat: termen.'
                   when 3 then 'Modificat: titlu, termen.'
                   else 'Modificat: etichetă link, adresă link.' end,
       false, true, '/tracker?task=' || task.id::text, task.id,
       assignment.assigned_at
         + (now() - interval '1 day' - assignment.assigned_at) * edit.n / 5
  from task_assignments as assignment
  join tasks as task on task.id = assignment.task_id
  join profiles as creator on creator.id = task.created_by
  cross join generate_series(1, 4) as edit (n)
 where assignment.member_id = 'd0000000-0000-0000-0000-000000000002'
   and assignment.ended_at is null
   and task.kind = 'task'
   and creator.email like '%@demo.osubb';

-- ==================== Forms, Resurse and Presence (R67) ====================
-- Enough of R67 to click through on a fresh database: three Forms written by
-- BC in Formulare, placed on Announcements, Resources and Events; Responses
-- from most of the cohort, so Răspunsuri has something in every view (by
-- question, by person, the summary, and per loc and per Group for the single
-- set); and four Events with Presence, in every state a manager meets:
--
--   (a) happening now -- began 30 minutes ago, ends in 90; its code shows.
--       Three Members gave the code and sent the Form (paid), one gave only
--       the code, and the Voluntar, BC and the Moderator are not present, so
--       those logins can give the code live.
--   (b) earlier today, ended; its Form open until the end of tomorrow. One
--       Member sent it (paid), two still owe it. Seeded before 05:00 Romania
--       time it falls on yesterday instead.
--   (c) a week ago, with points; its Form closed. Two Members paid, the
--       Moderator sent it and got no points (bc_or_moderator), one Member was
--       taken off the list, one was present and never sent it.
--   (d) twelve days ago, a Form but no points: everyone who sent it holds
--       no_points_set; one gave only the code.
--
-- Everything goes through the app's commands as the person who would act
-- (request.jwt.claims for this transaction only), the points included:
-- send_form_response pays through private.evaluate_task, so nothing here
-- writes points_ledger. Two things the commands cannot do, and the seed does
-- directly, each commented where it happens:
--   * Announcements have no command; they are inserted with their fan-out off,
--     as the Announcements above are. announcements_place_form turns form_id
--     into the instance.
--   * Nothing can create an Event that has begun (create_event refuses a past
--     start) or give a code outside its window, so every Event is inserted
--     with its code window open now, run through the commands, and only then
--     moved to its real day together with every timestamp the commands wrote
--     (Presence, entries, Responses, and the paid Tasks with their
--     Assignment, Evaluation, activity, ledger row and Notification), so each
--     Presence Task looks as the command writes it on the day it was sent.

-- Claims for one demo Member, from their live Profile, for this transaction.
create or replace function pg_temp.seed_claims(p_member uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
    (select jsonb_build_object('sub', profile.id, 'role', 'authenticated',
              'app_metadata', jsonb_build_object('member_role', profile.role,
                                                 'member_level', role.level))::text
       from profiles profile join roles role on role.id = profile.role
      where profile.id = p_member),
    true)::void
$$;

-- A time of day, p_days from today, in Romania's time.
create or replace function pg_temp.seed_local(p_days integer, p_time time)
returns timestamptz language sql stable as $$
  select (((now() at time zone 'Europe/Bucharest')::date + p_days) + p_time)
           at time zone 'Europe/Bucharest'
$$;

-- The answers to a Form, one entry per question in its order: a number for a
-- scale, the 1-based positions of the options chosen, a text, or null for a
-- question left unanswered.
create or replace function pg_temp.seed_answers(p_form_id bigint, p_spec jsonb)
returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(
           case
             when question.type = 'scale' then
               jsonb_build_object('question_id', question.id, 'scale', (given.value #>> '{}')::integer)
             when question.type in ('single_choice', 'multiple_choice') then
               jsonb_build_object('question_id', question.id, 'option_ids',
                 (select jsonb_agg(option.id order by pick.place)
                    from jsonb_array_elements_text(given.value) with ordinality as pick (position, place)
                    join form_question_options option
                      on option.question_id = question.id and option.position = pick.position::integer))
             else jsonb_build_object('question_id', question.id, 'text', given.value #>> '{}')
           end order by question.position), '[]'::jsonb)
    from form_questions question
    join jsonb_array_elements(p_spec) with ordinality as given (value, place)
      on given.place = question.position
   where question.form_id = p_form_id
     and jsonb_typeof(given.value) <> 'null'
$$;

-- ---- Forms, written by BC in Formulare ----
drop table if exists pg_temp.demo_form;
create temp table demo_form (key text primary key, id bigint not null, created_at timestamptz not null);

select pg_temp.seed_bc_claims();

insert into pg_temp.demo_form (key, id, created_at)
select 'feedback', form.id, now() - interval '30 days'
  from public.create_form(
    'Feedback după eveniment',
    'Spune-ne cum a fost. Durează un minut și ne ajută să facem următorul eveniment mai bun.',
    'separate', 0,
    '[{"type": "scale", "text": "Cât de mulțumit ești de eveniment?", "required": true,
       "scale_min_label": "Deloc", "scale_max_label": "Foarte mulțumit"},
      {"type": "single_choice", "text": "Ai participa din nou la un eveniment de acest fel?", "required": true,
       "options": [{"label": "Da"}, {"label": "Poate"}, {"label": "Nu"}]},
      {"type": "multiple_choice", "text": "Ce ți-a plăcut cel mai mult?",
       "options": [{"label": "Organizarea"}, {"label": "Oamenii"}, {"label": "Locația"},
                   {"label": "Activitățile"}, {"label": "Informațiile primite"}]},
      {"type": "long_text", "text": "Ce am putea face mai bine data viitoare?"},
      {"type": "short_text", "text": "Un cuvânt care descrie evenimentul"}]'::jsonb) as form;

insert into pg_temp.demo_form (key, id, created_at)
select 'festival', form.id, now() - interval '20 days'
  from public.create_form(
    'Înscriere voluntari — Festivalul Studențesc',
    'Alege ziua și rolurile în care vrei să ajuți la festival. Te contactăm înainte cu programul turelor.',
    'separate', 0,
    '[{"type": "single_choice", "text": "În ce zi poți ajuta cel mai mult?", "required": true,
       "options": [{"label": "Vineri"}, {"label": "Sâmbătă"}, {"label": "Duminică"}]},
      {"type": "multiple_choice", "text": "Ce roluri ți-ar plăcea?", "required": true,
       "options": [{"label": "Logistică"}, {"label": "Promovare"}, {"label": "Primirea invitaților"},
                   {"label": "Fotografie"}]},
      {"type": "short_text", "text": "Mărimea tricoului", "required": true},
      {"type": "scale", "text": "Câtă experiență ai la evenimente mari?",
       "scale_min_label": "Deloc", "scale_max_label": "Multă"},
      {"type": "long_text", "text": "Altceva ce ar trebui să știm?"}]'::jsonb) as form;

-- A single Form: one set of answers, read only by BC and the Moderator,
-- carried below by an Announcement and a Resource.
insert into pg_temp.demo_form (key, id, created_at)
select 'satisfaction', form.id, now() - interval '9 days'
  from public.create_form(
    'Chestionar de satisfacție OSUBB — 2026',
    'Răspunsurile le citesc doar BC și Moderatorul. Ne ajută să planificăm anul următor.',
    'single', 0,
    '[{"type": "scale", "text": "Cât de mulțumit ești de activitatea ta în OSUBB?", "required": true,
       "scale_min_label": "Deloc", "scale_max_label": "Foarte mulțumit"},
      {"type": "single_choice", "text": "Cât de des folosești aplicația?", "required": true,
       "options": [{"label": "Zilnic"}, {"label": "Săptămânal"}, {"label": "Rar"}]},
      {"type": "multiple_choice", "text": "Ce ți-ar plăcea să facem mai des?",
       "options": [{"label": "Traininguri"}, {"label": "Evenimente sociale"},
                   {"label": "Proiecte cu alte organizații"}, {"label": "Ședințe de departament"}]},
      {"type": "long_text", "text": "Ce ai schimba la OSUBB?"}]'::jsonb) as form;

-- ---- Two Announcements carrying Forms ----
-- No command writes an Announcement, so these are inserted directly as the
-- Announcements above are: claims cleared (so the approval stamp approves
-- them) and the fan-out off, so a re-seed on staging notifies nobody.
-- announcements_place_form gives the separate Form its own instance and
-- points the single one at its set.
drop table if exists pg_temp.demo_form_item;
create temp table demo_form_item (key text primary key, kind text not null, id bigint not null,
                                  instance_id bigint, created_at timestamptz not null);

select set_config('request.jwt.claims', '', true);
alter table announcements disable trigger announcements_fan_out;
with placed as (
  insert into announcements (title, body, priority, pinned, published_at, created_by, group_id, audience, deadline, form_id)
  values
    ('Feedback: Ziua porților deschise',
     'Mulțumim tuturor celor care au fost la **Ziua porților deschise**! Spune-ne în formularul de mai jos ce a mers și ce nu.',
     'normal', false, now() - interval '4 days', 'd0000000-0000-0000-0000-000000000007',
     (select id from groups where name = 'Educațional'), 'local', now() + interval '3 days',
     (select id from pg_temp.demo_form where key = 'feedback')),
    ('Chestionarul anual de satisfacție',
     'Avem nevoie de părerea ta despre anul acesta în OSUBB. Răspunsurile le citesc doar BC și Moderatorul.',
     'important', false, now() - interval '7 days', 'd0000000-0000-0000-0000-000000000007',
     (select id from groups where is_organization), 'org', now() + interval '10 days',
     (select id from pg_temp.demo_form where key = 'satisfaction'))
  returning id, title, form_instance_id, published_at
)
insert into pg_temp.demo_form_item (key, kind, id, instance_id, created_at)
select case placed.title when 'Feedback: Ziua porților deschise' then 'a1' else 'a2' end,
       'announcement', placed.id, placed.form_instance_id, placed.published_at
  from placed;
alter table announcements enable trigger announcements_fan_out;

-- ---- Resurse: lasting addresses and two Forms ----
-- Each written by whoever may: BC on the Organization Group and Educațional,
-- the Festival's Manager and the Logistics Team's Responsible on theirs.
select pg_temp.seed_claims('d0000000-0000-0000-0000-000000000005');
insert into pg_temp.demo_form_item (key, kind, id, instance_id, created_at)
select 'r1', 'resource', resource.id, resource.form_instance_id, now() - interval '15 days'
  from public.create_resource(pg_temp.seed_group_id('Festivalul Studențesc 2026'),
         'Înscriere voluntari la festival',
         'Completează formularul ca să intri în turele de voluntariat.',
         null, (select id from pg_temp.demo_form where key = 'festival'), 0) as resource;

select pg_temp.seed_claims('d0000000-0000-0000-0000-000000000004');
insert into pg_temp.demo_form_item (key, kind, id, instance_id, created_at)
select 'stand', 'resource', resource.id, null, now() - interval '12 days'
  from public.create_resource(pg_temp.seed_group_id('Echipa Logistică'),
         'Materiale pentru standul de recrutare',
         'Lista de materiale, fluturașii și roll-up-ul, gata de printat.',
         'https://example.com/osubb/stand-recrutare', null, 0) as resource;

select pg_temp.seed_bc_claims();
insert into pg_temp.demo_form_item (key, kind, id, instance_id, created_at)
select 'r2', 'resource', resource.id, resource.form_instance_id, now() - interval '7 days'
  from public.create_resource((select id from groups where is_organization),
         'Chestionarul anual de satisfacție',
         'Același chestionar ca în anunț: un singur set de răspunsuri.',
         null, (select id from pg_temp.demo_form where key = 'satisfaction'), 0) as resource;
insert into pg_temp.demo_form_item (key, kind, id, instance_id, created_at)
select 'guide', 'resource', resource.id, null, now() - interval '25 days'
  from public.create_resource((select id from groups where is_organization),
         'Ghidul voluntarului OSUBB',
         'Tot ce trebuie să știi în prima lună: cine ce face, cum se dau punctele, unde găsești oamenii.',
         'https://example.com/osubb/ghidul-voluntarului', null, 0) as resource;
-- Minimum Level 1: a Recrut does not see this one.
insert into pg_temp.demo_form_item (key, kind, id, instance_id, created_at)
select 'drive', 'resource', resource.id, null, now() - interval '18 days'
  from public.create_resource((select id from groups where name = 'Educațional'),
         'Drive-ul Educațional',
         'Prezentări, exerciții și materialele de la traininguri.',
         'https://example.com/osubb/drive-educational', null, 1) as resource;

-- ---- Responses to the Announcements and Resources ----
-- p_via names the item a single Form is answered through, so the set shows
-- where each Response came from; a separate Form's instance is its item's.
drop table if exists pg_temp.demo_form_response;
create temp table demo_form_response (
  item_key  text not null,
  form_key  text not null,
  member_id uuid not null,
  ago       interval not null,
  answers   jsonb not null
);
insert into pg_temp.demo_form_response (item_key, form_key, member_id, ago, answers) values
  ('a1', 'feedback', 'd0000000-0000-0000-0000-000000000001', interval '3 days 20 hours',
   '[5, [1], [2, 4], "Mai multe pauze între ateliere.", "Energic"]'),
  ('a1', 'feedback', 'd0000000-0000-0000-0000-000000000002', interval '3 days 5 hours',
   '[4, [1], [1, 2], null, "Util"]'),
  ('a1', 'feedback', 'd0000000-0000-0000-0000-000000000005', interval '2 days 22 hours',
   '[3, [2], [3], "Sala a fost prea mică pentru câți am venit.", null]'),
  ('r1', 'festival', 'd0000000-0000-0000-0000-000000000002', interval '13 days',
   '[[2], [1, 3], "M", 2, "Pot aduce și o prelungitoare."]'),
  ('r1', 'festival', 'd0000000-0000-0000-0000-000000000003', interval '11 days 4 hours',
   '[[1], [2, 4], "L", 4, null]'),
  ('r1', 'festival', 'd0000000-0000-0000-0000-000000000006', interval '9 days 2 hours',
   '[[3], [1], "XL", 5, "Pot coordona tura de duminică."]'),
  ('a2', 'satisfaction', 'd0000000-0000-0000-0000-000000000001', interval '6 days 3 hours',
   '[4, [1], [1, 2], "Mai multe activități pentru recruți."]'),
  ('a2', 'satisfaction', 'd0000000-0000-0000-0000-000000000002', interval '5 days 20 hours',
   '[5, [2], [2], null]'),
  ('a2', 'satisfaction', 'd0000000-0000-0000-0000-000000000003', interval '4 days 1 hour',
   '[3, [2], [1, 3], "Ședințe mai scurte."]'),
  ('a2', 'satisfaction', 'd0000000-0000-0000-0000-000000000004', interval '2 days 6 hours',
   '[4, [1], [3, 4], null]'),
  ('r2', 'satisfaction', 'd0000000-0000-0000-0000-000000000005', interval '5 days 2 hours',
   '[4, [1], [1, 2, 3], "Un calendar comun cu celelalte organizații."]'),
  ('r2', 'satisfaction', 'd0000000-0000-0000-0000-000000000006', interval '3 days 8 hours',
   '[5, [1], [3], null]'),
  ('r2', 'satisfaction', 'd0000000-0000-0000-0000-000000000008', interval '1 day 2 hours',
   '[2, [3], [4], "Prea multe mesaje pe grupuri; aplicația ajută."]');

do $$
declare
  v_row      record;
  v_response public.form_responses%rowtype;
begin
  for v_row in
    select response.*, item.kind, item.id as item_id, item.instance_id, form.id as form_id,
           form.key = 'satisfaction' as single
      from pg_temp.demo_form_response response
      join pg_temp.demo_form_item item on item.key = response.item_key
      join pg_temp.demo_form form on form.key = response.form_key
     order by response.ago desc
  loop
    perform pg_temp.seed_claims(v_row.member_id);
    v_response := public.send_form_response(
      v_row.instance_id, pg_temp.seed_answers(v_row.form_id, v_row.answers),
      case when v_row.single then v_row.kind end,
      case when v_row.single then v_row.item_id end);
    -- The command stamps now(); the demo spreads the Responses over the days
    -- their item has stood. Claims are cleared first: nothing these two
    -- tables run reads them, but no direct write here runs as a Member.
    perform set_config('request.jwt.claims', '', true);
    update form_responses set sent_at = now() - v_row.ago, created_at = now() - v_row.ago
     where id = v_response.id;
    update form_answers set created_at = now() - v_row.ago
     where response_id = v_response.id;
  end loop;
end;
$$;

-- ---- Four Events with Presence ----
drop table if exists pg_temp.demo_presence_event;
create temp table demo_presence_event (
  key            text primary key,
  title          text not null,
  type           public.event_type not null,
  group_id       bigint not null,
  manager_id     uuid not null,
  location       text,
  description    text,
  difficulty     integer,
  rating         integer,
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  created_before interval not null,
  id             bigint
);
insert into pg_temp.demo_presence_event
  (key, title, type, group_id, manager_id, location, description, difficulty, rating,
   starts_at, ends_at, created_before)
values
  -- (a) Now. Dificultate 2, Nota 4: 4 points.
  ('a', 'Ședința de pregătire a festivalului', 'sedinta',
   pg_temp.seed_group_id('Festivalul Studențesc 2026'), 'd0000000-0000-0000-0000-000000000005',
   'Sala 305', 'Împărțim turele și verificăm lista de materiale.', 2, 4,
   now() - interval '30 minutes', now() + interval '90 minutes', interval '5 days'),
  -- (b) Earlier today, ended. Dificultate 2, Nota 3: 2 points.
  ('b', 'Inventarul depozitului după târg', 'activitate',
   pg_temp.seed_group_id('Echipa Logistică'), 'd0000000-0000-0000-0000-000000000004',
   'Depozitul OSUBB', 'Numărăm ce a rămas după târg și notăm ce lipsește.', 2, 3,
   now() - interval '5 hours', now() - interval '3 hours', interval '4 days'),
  -- (c) A week ago, 17:00-19:00. Dificultate 3, Nota 5: 9 points.
  ('c', 'Training de prim ajutor', 'activitate',
   (select id from groups where name = 'Diverse'), 'd0000000-0000-0000-0000-000000000006',
   'Sala 210', 'Training practic cu un instructor de prim ajutor.', 3, 5,
   pg_temp.seed_local(-7, '17:00'), pg_temp.seed_local(-7, '19:00'), interval '10 days'),
  -- (d) Twelve days ago, 18:00-20:00. A Form, no points.
  ('d', 'Seara de cunoaștere a voluntarilor festivalului', 'eveniment',
   pg_temp.seed_group_id('Festivalul Studențesc 2026'), 'd0000000-0000-0000-0000-000000000005',
   'Cafeneaua din campus', 'Ne cunoaștem înainte de festival, la o seară de jocuri.', null, null,
   pg_temp.seed_local(-12, '18:00'), pg_temp.seed_local(-12, '20:00'), interval '9 days');

-- Who gave the code, and when after the start; who sent the Form, and when;
-- who was taken off the list. Paid Members send it on the Event's day, so
-- every Presence Task is dated on it.
drop table if exists pg_temp.demo_presence_entry;
create temp table demo_presence_entry (
  event_key     text not null,
  member_id     uuid not null,
  code_after    interval not null,
  sent_after    interval,
  removed_after interval,
  answers       jsonb
);
insert into pg_temp.demo_presence_entry (event_key, member_id, code_after, sent_after, removed_after, answers) values
  -- (a) Activ, Recrut and BCE paid; Vot present without the Form.
  ('a', 'd0000000-0000-0000-0000-000000000003', interval '2 minutes',  interval '5 minutes',  null,
   '[5, [1], [2, 4], null, "Productiv"]'),
  ('a', 'd0000000-0000-0000-0000-000000000001', interval '3 minutes',  interval '12 minutes', null,
   '[4, [1], [1], "Să primim agenda înainte.", null]'),
  ('a', 'd0000000-0000-0000-0000-000000000006', interval '4 minutes',  interval '20 minutes', null,
   '[4, [2], [1, 5], null, null]'),
  ('a', 'd0000000-0000-0000-0000-000000000004', interval '6 minutes',  null, null, null),
  -- (b) Recrut paid; Activ and Voluntar owe the Form.
  ('b', 'd0000000-0000-0000-0000-000000000001', interval '5 minutes',  interval '2 hours 20 minutes', null,
   '[3, [2], [4], "A durat mai mult decât era anunțat.", "Obositor"]'),
  ('b', 'd0000000-0000-0000-0000-000000000003', interval '7 minutes',  null, null, null),
  ('b', 'd0000000-0000-0000-0000-000000000002', interval '10 minutes', null, null, null),
  -- (c) Recrut and Activ paid; the Moderator sent it (bc_or_moderator); Vot
  -- taken off the next morning; Raluca present, never sent it.
  ('c', 'd0000000-0000-0000-0000-000000000001', interval '3 minutes',  interval '2 hours 25 minutes', null,
   '[5, [1], [4, 5], null, "Necesar"]'),
  ('c', 'd0000000-0000-0000-0000-000000000003', interval '5 minutes',  interval '5 hours 30 minutes', null,
   '[5, [1], [1, 4, 5], "Încă o sesiune practică.", null]'),
  ('c', 'd0000000-0000-0000-0000-000000000008', interval '8 minutes',  interval '2 hours 10 minutes', null,
   '[4, [1], [5], null, null]'),
  ('c', 'd0000000-0000-0000-0000-000000000004', interval '10 minutes', null, interval '17 hours', null),
  ('c', 'd0000000-0000-0000-0000-000000000005', interval '12 minutes', null, null, null),
  -- (d) Voluntar, Activ (the next morning) and BCE sent it; Recrut only gave
  -- the code.
  ('d', 'd0000000-0000-0000-0000-000000000002', interval '4 minutes',  interval '2 hours 15 minutes', null,
   '[5, [1], [2], null, "Prietenos"]'),
  ('d', 'd0000000-0000-0000-0000-000000000003', interval '6 minutes',  interval '16 hours 30 minutes', null,
   '[4, [2], [2, 3], "Muzica a fost prea tare.", null]'),
  ('d', 'd0000000-0000-0000-0000-000000000006', interval '9 minutes',  interval '3 hours', null,
   '[4, [1], [2], null, null]'),
  ('d', 'd0000000-0000-0000-0000-000000000001', interval '11 minutes', null, null, null);

do $$
declare
  v_event    record;
  v_entry    record;
  v_event_id bigint;
  v_form_id  bigint := (select id from pg_temp.demo_form where key = 'feedback');
  v_instance bigint;
  v_code     text;
  v_result   jsonb;
begin
  for v_event in select * from pg_temp.demo_presence_event order by key loop
    -- No command creates an Event that has begun, so each is inserted with
    -- its code window open now and moved to its day below. Claims cleared:
    -- the approval stamp approves a write that names no Member.
    perform set_config('request.jwt.claims', '', true);
    insert into events (title, type, group_id, min_level, starts_at, ends_at, location, description, created_by)
    values (v_event.title, v_event.type, v_event.group_id, 0,
            now() - interval '30 minutes', now() + interval '90 minutes',
            v_event.location, v_event.description, v_event.manager_id)
    returning id into v_event_id;
    update pg_temp.demo_presence_event set id = v_event_id where key = v_event.key;

    -- The manager sets Presence with the Form and the points, and shows the code.
    perform pg_temp.seed_claims(v_event.manager_id);
    perform public.set_event_presence(v_event_id, v_form_id, v_event.difficulty, v_event.rating);
    v_code := public.presence_code(v_event_id)->>'code';
    select form_instance_id into v_instance from event_presence where event_id = v_event_id;

    -- Each Member gives it. A wrong code is returned, not raised.
    for v_entry in
      select * from pg_temp.demo_presence_entry where event_key = v_event.key order by code_after
    loop
      perform pg_temp.seed_claims(v_entry.member_id);
      v_result := public.give_presence_code(v_event_id, v_code);
      if not (v_result ? 'already_present') then
        raise exception 'seed: presence code refused at %: %', v_event.title, v_result;
      end if;
    end loop;

    -- Those who send the Form; the command pays them, or keeps the reason.
    for v_entry in
      select * from pg_temp.demo_presence_entry
       where event_key = v_event.key and sent_after is not null
       order by sent_after
    loop
      perform pg_temp.seed_claims(v_entry.member_id);
      perform public.send_form_response(v_instance, pg_temp.seed_answers(v_form_id, v_entry.answers), null, null);
    end loop;

    -- The manager takes one off the list.
    for v_entry in
      select * from pg_temp.demo_presence_entry
       where event_key = v_event.key and removed_after is not null
    loop
      perform pg_temp.seed_claims(v_event.manager_id);
      perform public.remove_event_presence(v_event_id, v_entry.member_id);
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Now each Event moves to its day, and every timestamp the commands stamped
-- with now() moves with it. These are direct writes because no command
-- dates anything in the past; claims are cleared above, so the approval
-- stamp keeps each Event approved.
update events event
   set starts_at  = fixture.starts_at,
       ends_at    = fixture.ends_at,
       created_at = fixture.starts_at - fixture.created_before
  from pg_temp.demo_presence_event fixture
 where event.id = fixture.id;

update event_presence_entries entry
   set code_given_at = fixture.starts_at + presence.code_after,
       created_at    = fixture.starts_at + presence.code_after,
       form_sent_at  = case when entry.form_sent_at is not null then fixture.starts_at + presence.sent_after end,
       removed_at    = case when entry.removed_at is not null then fixture.starts_at + presence.removed_after end
  from pg_temp.demo_presence_entry presence
  join pg_temp.demo_presence_event fixture on fixture.key = presence.event_key
 where entry.event_id = fixture.id and entry.member_id = presence.member_id;

-- The first code given, and the Form open until the end of the day after
-- the Event's real day (closed for (c) and (d)), as the commands compute it.
update event_presence presence
   set started_at      = (select min(entry.code_given_at) from event_presence_entries entry
                           where entry.event_id = presence.event_id),
       form_open_until = private.presence_form_open_until(fixture.starts_at, fixture.ends_at),
       created_at      = fixture.starts_at - fixture.created_before + interval '10 minutes'
  from pg_temp.demo_presence_event fixture
 where presence.event_id = fixture.id;

update form_instances instance
   set created_at = presence.created_at
  from event_presence presence
  join pg_temp.demo_presence_event fixture on fixture.id = presence.event_id
 where instance.id = presence.form_instance_id;

update form_responses response
   set sent_at = entry.form_sent_at, created_at = entry.form_sent_at
  from event_presence presence
  join pg_temp.demo_presence_event fixture on fixture.id = presence.event_id
  join event_presence_entries entry on entry.event_id = presence.event_id
 where response.instance_id = presence.form_instance_id
   and response.member_id = entry.member_id;

update form_answers answer
   set created_at = response.sent_at
  from form_responses response
  join event_presence presence on presence.form_instance_id = response.instance_id
  join pg_temp.demo_presence_event fixture on fixture.id = presence.event_id
 where answer.response_id = response.id;

-- The Tasks the Forms paid, dated when their Form was sent: the Task, its
-- Assignment (ended when completed, as every completed demo Task's is), its
-- Evaluation and activity, its ledger row and its "Task evaluat"
-- Notification. Only the dates move; the points stay as evaluate_task wrote
-- them.
drop table if exists pg_temp.demo_presence_task;
create temp table demo_presence_task as
select entry.task_id, entry.form_sent_at as at
  from event_presence_entries entry
  join pg_temp.demo_presence_event fixture on fixture.id = entry.event_id
 where entry.task_id is not null;

update tasks task
   set created_at = paid.at, deadline = paid.at, completed_at = paid.at
  from pg_temp.demo_presence_task paid
 where task.id = paid.task_id;

update task_assignments assignment
   set assigned_at = paid.at, ended_at = paid.at
  from pg_temp.demo_presence_task paid
 where assignment.task_id = paid.task_id;

-- Evaluations and activity are append-only: their guards refuse every
-- update. They are off for these two statements only, inside this file's one
-- transaction (see the header), to move the dates and nothing else.
alter table task_evaluations disable trigger task_evaluations_guard_change;
alter table task_activity disable trigger task_activity_reject_change;
update task_evaluations evaluation
   set evaluated_at = paid.at, created_at = paid.at
  from pg_temp.demo_presence_task paid
 where evaluation.task_id = paid.task_id;
update task_activity activity
   set occurred_at = paid.at, created_at = paid.at
  from pg_temp.demo_presence_task paid
 where activity.task_id = paid.task_id;
alter table task_activity enable trigger task_activity_reject_change;
alter table task_evaluations enable trigger task_evaluations_guard_change;

-- Only the ledger row's date: points_ledger_guard_award_instant checks
-- inserts alone, and the row stays the one evaluate_task wrote.
update points_ledger ledger
   set created_at = paid.at
  from pg_temp.demo_presence_task paid
 where ledger.task_id = paid.task_id;

update notifications notification
   set created_at = paid.at
  from pg_temp.demo_presence_task paid
 where notification.task_id = paid.task_id;

-- The "Prezență retrasă" Notification remove_event_presence sent.
update notifications notification
   set created_at = entry.removed_at
  from event_presence_entries entry
  join pg_temp.demo_presence_event fixture on fixture.id = entry.event_id
 where entry.removed_at is not null
   and notification.member_id = entry.member_id
   and notification.dedupe_key = 'event:' || entry.event_id::text || ':presence_removed';

-- ---- The Forms' own dates ----
-- create_form and create_resource stamp now() as well; the demo's Forms and
-- Resources have stood for weeks.
update forms form
   set created_at = fixture.created_at
  from pg_temp.demo_form fixture
 where form.id = fixture.id;

update resources resource
   set created_at = fixture.created_at
  from pg_temp.demo_form_item fixture
 where fixture.kind = 'resource' and resource.id = fixture.id;

-- Each item's own instance from the day it was placed; the single set from
-- the day its Form was written.
update form_instances instance
   set created_at = fixture.created_at
  from pg_temp.demo_form_item fixture
 where instance.id = fixture.instance_id
   and instance.group_id is not null;

update form_instances instance
   set created_at = fixture.created_at
  from pg_temp.demo_form fixture
 where instance.form_id = fixture.id
   and instance.group_id is null;

-- ---- Release Notes (R73): every demo Member at the 7 December 2026 Release ----
-- The release_notes migration gives every Member who exists when it runs a
-- record at that Release (decision 13), but on a fresh database it runs
-- before this file adds anyone. The demo Members get the same record here,
-- so a local or staging demo session shows the first notes as production
-- Members will. Only demo Members: anyone else on staging without a record
-- is a newcomer the app marks on their first sign-in (decision 4).
-- Re-runnable: a record a demo session already moved stays.
insert into public.release_note_reads (member_id, seen_through)
select profile.id, '2026-12-04T17:22:22+02:00'::timestamptz
  from public.profiles as profile
 where profile.email like '%@demo.osubb'
on conflict (member_id) do nothing;
