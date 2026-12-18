-- tracker_grants.test.sql — #295: grants and default privileges across the
-- Task surface. Pure ACL assertions (has_table_privilege /
-- has_sequence_privilege / has_function_privilege): no session, no JWT, no
-- fixture rows needed -- these checks are role-level, not row-level, so they
-- hold with an empty database.
--
-- How a *new* object is caught:
--   - Tables/sequences/views: `pg_temp.task_surface_objects()` is a fixed
--     array. It intentionally does NOT self-discover new Task tables --
--     that is #295's own object list from the issue, and a new Task table
--     needs its own audited entry in `expected_table_privs` /
--     `expected_sequence_privs` before it ships (silence here is not
--     coverage). What this suite *does* self-discover is drift on the
--     objects already listed.
--   - `private` functions: `pinned_private_functions` is a closed roster
--     (one row per current `pg_proc` row in `private` -- no fixed count is
--     quoted here, because every later branch that adds a function adds a
--     row and bumps the count assertion below). Two assertions
--     below diff the roster against live `pg_proc` in both directions, so
--     adding, renaming, or dropping any function in `private` fails the
--     suite until the roster is updated -- there is no naming-pattern
--     escape hatch a new function could slip through unnoticed. A third
--     assertion then checks every *pinned* function's actual grant against
--     its recorded category (impl/predicate/authenticated_only all reduce
--     to "authenticated only"; require/trigger/none all reduce to "nobody,
--     not even service_role" -- kept as separate labels because the reason
--     differs even though the grant outcome doesn't: a `require_*` helper
--     raises or returns the actor for a command that calls it as owner, a
--     trigger function never wants a direct caller, and `notify`/
--     `task_managers` simply have no caller yet ahead of #330-#345).
--
-- Known follow-up (E2, #295 review): the closed roster is a dated break
-- someone must own, not a one-time count to get right and forget. It goes
-- red the instant `private` gains a function this file doesn't know about --
-- dobrerares' #368 (`private.set_updated_at()`) did exactly that when it
-- merged to main -- it is pinned in the roster below now. Any later addition
-- to `private` does the same. The remedy is
-- always the one line the assertions already point at: add the new
-- function's `(proname, args, category)` row to `pinned_private_functions`
-- above (and adjust the plan(N)/count(*) pins next to it) -- there is no
-- broader redesign needed, just upkeep every time `private` grows.

begin;
\set osubb_test_suite true
\ir _helpers.sql
set local search_path = public, extensions;
create extension if not exists pgtap with schema extensions;

select plan(16);

-- ==================== Fixed object list (#295's own surface) ====================

create function pg_temp.task_surface_objects() returns text[]
language sql as $$
  -- #345 dropped task_assignees and task_requests; both are gone from this
  -- roster with their tables, and rls_deny_by_default.test.sql asserts they
  -- no longer exist at all.
  select array[
    'tasks', 'task_assignments', 'task_candidates',
    'task_activity', 'task_evaluations', 'campaigns',
    'completed_work_requests', 'points_ledger',
    'task_queue_summary'
  ]
$$;

create function pg_temp.task_surface_sequences() returns text[]
language sql as $$
  -- #345: task_requests_id_seq went with its table.
  select array[
    'tasks_id_seq', 'task_assignments_id_seq', 'task_candidates_id_seq',
    'task_activity_id_seq', 'task_evaluations_id_seq', 'campaigns_id_seq',
    'completed_work_requests_id_seq',
    'points_ledger_id_seq'
  ]
$$;

-- ==================== 1. anon: zero privileges anywhere ====================

create function pg_temp.anon_grants_on_task_surface() returns text[]
language sql as $$
  select coalesce(array_agg(distinct table_name order by table_name), '{}')
    from information_schema.role_table_grants
   where grantee = 'anon'
     and table_schema = 'public'
     and table_name = any (pg_temp.task_surface_objects())
$$;

select is(pg_temp.anon_grants_on_task_surface(), '{}'::text[],
  'anon holds zero privileges on every Task table/view (AC: anon has no Task data privileges)');

create function pg_temp.anon_sequence_grants_on_task_surface() returns text[]
language sql as $$
  select coalesce(array_agg(distinct seq order by seq), '{}')
    from unnest(pg_temp.task_surface_sequences()) as seq
   where has_sequence_privilege('anon', 'public.' || seq, 'usage')
      or has_sequence_privilege('anon', 'public.' || seq, 'select')
      or has_sequence_privilege('anon', 'public.' || seq, 'update')
$$;

select is(pg_temp.anon_sequence_grants_on_task_surface(), '{}'::text[],
  'anon holds zero privileges on every Task sequence');

-- ==================== 2. TRUNCATE / REFERENCES / TRIGGER: nobody ====================

create function pg_temp.ddl_adjacent_grants(p_role text) returns text[]
language sql as $$
  select coalesce(array_agg(distinct table_name order by table_name), '{}')
    from information_schema.role_table_grants
   where grantee = p_role
     and table_schema = 'public'
     and table_name = any (pg_temp.task_surface_objects())
     and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')
$$;

select is(pg_temp.ddl_adjacent_grants('authenticated'), '{}'::text[],
  'authenticated cannot truncate, reference, or trigger any Task table/view');

select is(pg_temp.ddl_adjacent_grants('service_role'), '{}'::text[],
  'service_role cannot truncate, reference, or trigger any Task table/view either');

-- ==================== 3. DML matrix (authenticated / service_role) ====================
-- Every command-owned table (tasks, campaigns, task_assignments,
-- task_candidates, task_activity, task_evaluations, completed_work_requests)
-- is select-only for authenticated, since #327-#345's commands own their
-- writes -- #345 closed the last of them, `tasks`, along with the two legacy
-- tables that used to appear here with full DML.
-- points_ledger lost INSERT for authenticated in #1182: no client writes the
-- ledger until #104 builds a Sanction command, and its id sequence went with it.
-- service_role is untouched by #345 -- narrowing it further is #295's audit.

create temporary table expected_table_privs (
  object_name text not null,
  role_name   text not null,
  expected    text not null,
  primary key (object_name, role_name)
) on commit drop;

insert into expected_table_privs (object_name, role_name, expected) values
  ('tasks',                    'authenticated', 'SELECT'),
  ('tasks',                    'service_role',  'DELETE,INSERT,SELECT,UPDATE'),
  ('points_ledger',            'authenticated', 'SELECT'),
  ('points_ledger',            'service_role',  'SELECT'),
  ('task_activity',            'authenticated', 'SELECT'),
  ('task_activity',            'service_role',  'INSERT,SELECT'),
  ('task_assignments',         'authenticated', 'SELECT'),
  ('task_assignments',         'service_role',  'SELECT'),
  ('task_candidates',          'authenticated', 'SELECT'),
  ('task_candidates',          'service_role',  'SELECT'),
  ('task_evaluations',         'authenticated', 'SELECT'),
  ('task_evaluations',         'service_role',  'SELECT'),
  ('campaigns',                'authenticated', 'SELECT'),
  ('campaigns',                'service_role',  'SELECT'),
  ('completed_work_requests',  'authenticated', 'SELECT'),
  ('completed_work_requests',  'service_role',  'SELECT'),
  ('task_queue_summary',       'authenticated', 'SELECT'),
  ('task_queue_summary',       'service_role',  'SELECT');

create function pg_temp.dml_mismatches(p_role text) returns text[]
language sql as $$
  select coalesce(array_agg(e.object_name order by e.object_name), '{}')
    from expected_table_privs e
   where e.role_name = p_role
     and e.expected <> coalesce((
       select string_agg(g.privilege_type, ',' order by g.privilege_type)
         from information_schema.role_table_grants g
        where g.grantee = p_role
          and g.table_schema = 'public'
          and g.table_name = e.object_name
          and g.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
     ), '')
$$;

select is(pg_temp.dml_mismatches('authenticated'), '{}'::text[],
  'authenticated''s DML on every Task table/view matches the audited posture exactly (select-only where a command owns writes, unchanged legacy write paths otherwise)');

select is(pg_temp.dml_mismatches('service_role'), '{}'::text[],
  'service_role''s DML on every Task table/view is narrowed to what it actually needs (select, or select+insert for task_activity) -- #295 closes the campaigns/task_assignments/points_ledger over-grants');

-- ==================== 4. Sequence USAGE/SELECT/UPDATE matrix ====================
-- UPDATE (setval) is never granted to any role on any Task sequence: no
-- insert path needs it, and it isn't governed by RLS.

create temporary table expected_sequence_privs (
  object_name text not null,
  role_name   text not null,
  expected    text not null,
  primary key (object_name, role_name)
) on commit drop;

insert into expected_sequence_privs (object_name, role_name, expected) values
  ('tasks_id_seq',                    'authenticated', 'SELECT,USAGE'),
  ('tasks_id_seq',                    'service_role',  'SELECT,USAGE'),
  ('points_ledger_id_seq',            'authenticated', ''),
  ('points_ledger_id_seq',            'service_role',  ''),
  ('task_activity_id_seq',            'authenticated', ''),
  ('task_activity_id_seq',            'service_role',  'SELECT,USAGE'),
  ('task_assignments_id_seq',         'authenticated', ''),
  ('task_assignments_id_seq',         'service_role',  ''),
  ('task_candidates_id_seq',          'authenticated', ''),
  ('task_candidates_id_seq',          'service_role',  ''),
  ('task_evaluations_id_seq',         'authenticated', ''),
  ('task_evaluations_id_seq',         'service_role',  ''),
  ('campaigns_id_seq',                'authenticated', ''),
  ('campaigns_id_seq',                'service_role',  ''),
  ('completed_work_requests_id_seq',  'authenticated', ''),
  ('completed_work_requests_id_seq',  'service_role',  '');

create function pg_temp.seq_privs(p_role text, p_seq text) returns text
language sql as $$
  select coalesce(string_agg(p, ',' order by p), '')
    from (
      select 'SELECT' as p where has_sequence_privilege(p_role, 'public.' || p_seq, 'select')
      union all
      select 'UPDATE' where has_sequence_privilege(p_role, 'public.' || p_seq, 'update')
      union all
      select 'USAGE' where has_sequence_privilege(p_role, 'public.' || p_seq, 'usage')
    ) x
$$;

create function pg_temp.sequence_mismatches() returns text[]
language sql as $$
  select coalesce(array_agg(e.object_name || ':' || e.role_name order by 1), '{}')
    from expected_sequence_privs e
   where e.expected <> pg_temp.seq_privs(e.role_name, e.object_name)
$$;

select is(pg_temp.sequence_mismatches(), '{}'::text[],
  'every Task sequence''s usage/select/update for authenticated and service_role matches the audited posture -- no role can rewrite an id counter via setval, and every over-broad grant #295 found is gone');

-- ==================== 5. Views stay security_invoker ====================

create function pg_temp.non_invoker_task_views() returns text[]
language sql as $$
  select coalesce(array_agg(c.relname order by c.relname), '{}')
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
   where c.relname in ('task_queue_summary')
     and coalesce(c.reloptions::text, '') not like '%security_invoker=on%'
$$;

select is(pg_temp.non_invoker_task_views(), '{}'::text[],
  'the Task view (task_queue_summary; #936 dropped tasks_with_overdue) stays security_invoker=on -- never run as the view owner, bypassing RLS');

-- ==================== 6. Public Task-related functions ====================

create temporary table expected_function_privs (
  proname text not null,
  args    text not null,
  anon    boolean not null,
  auth_ex boolean not null,
  svc     boolean not null,
  pub     boolean not null,
  primary key (proname, args)
) on commit drop;

insert into expected_function_privs (proname, args, anon, auth_ex, svc, pub) values
  ('update_event', 'p_event_id bigint, p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_capacity integer, p_description text, p_min_level integer, p_campaign_id bigint, p_all_day boolean', false, true, false, false),
  ('cancel_event', 'p_event_id bigint, p_reason text', false, true, false, false),
  -- #345 dropped public.claim_open_task; its row went with it.
  ('create_event', 'p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_capacity integer, p_description text, p_min_level integer, p_campaign_id bigint, p_announce boolean, p_all_day boolean, p_presence_form_id bigint, p_presence_difficulty integer, p_presence_rating integer', false, true, false, false),
  ('rating_mult',        'r integer',                                false, true,  true,  false),
  ('auth_level',         '',                                         false, true,  true,  false),
  ('auth_role',          '',                                         false, true,  true,  false),
  ('auth_is_member',     '',                                         false, true,  true,  false),
  -- #510: the Group Wave 1 JWT helper, same grant shape as auth_in_team.
  ('auth_in_group',      'g bigint',                                 false, true,  true,  false),
  ('create_campaign',    'p_group_id bigint, p_name text', false, true, false, false),
  ('update_campaign',    'p_campaign_id bigint, p_name text',        false, true,  false, false),
  ('set_campaign_active','p_campaign_id bigint, p_active boolean',   false, true,  false, false),
  -- #580: the two Member command wrappers. Same grant shape as every other
  -- wrapper -- authenticated only, never anon, service_role or PUBLIC -- even
  -- though only BC and the Moderator can get past their gate.
  ('set_member_role',    'p_member_id uuid, p_role member_role, p_reason text, p_replacement_id uuid', false, true,  false, false),
  ('set_member_status',  'p_member_id uuid, p_status member_status, p_reason text, p_replacement_id uuid', false, true,  false, false),
  -- #327: the first Task command wrapper. Every later wrapper (#328-#345)
  -- adds its own row here the same way.
  ('create_task',        'p_title text, p_description text, p_deadline timestamp with time zone, p_audience text, p_assignment_mode text, p_executor_id uuid, p_campaign_id bigint, p_parent_task_id bigint, p_kind text, p_group_id bigint, p_link_label text, p_link_url text, p_links jsonb, p_min_level integer',
                                                                     false, true,  false, false),
  -- Task copies (spec 2026-10-11): n copies in one transaction, same wrapper shape.
  ('create_tasks',       'p_title text, p_description text, p_deadline timestamp with time zone, p_audience text, p_assignment_mode text, p_executor_ids uuid[], p_campaign_id bigint, p_parent_task_id bigint, p_kind text, p_group_id bigint, p_links jsonb, p_copies integer, p_min_level integer',
                                                                     false, true,  false, false),
  -- #328 (update_task_content) and #329 (convert_task_mode) were retired by #936.
  -- #330: the Candidate Queue pair, added the same way.
  ('express_task_interest',  'p_task_id bigint',                     false, true,  false, false),
  ('withdraw_task_interest', 'p_task_id bigint',                     false, true,  false, false),
  -- #331: the fourth Task command wrapper, added the same way.
  ('set_task_queue',         'p_task_id bigint, p_open boolean',     false, true,  false, false),
  -- #342: the fifth Task command wrapper, added the same way.
  ('assign_task_executor',   'p_task_id bigint, p_member_id uuid',   false, true,  false, false),
  -- #332: the sixth Task command wrapper, added the same way.
  ('give_up_task',           'p_task_id bigint, p_reason text',      false, true,  false, false),
  -- #333: the seventh Task command wrapper, added the same way.
  ('select_task_candidate',  'p_task_id bigint, p_candidate_id bigint, p_close_remaining boolean',
                                                                     false, true,  false, false),
  -- #334: the eighth and ninth Task command wrappers, added the same way.
  ('start_task',              'p_task_id bigint',                    false, true,  false, false),
  ('submit_task_for_review',  'p_task_id bigint, p_note text, p_link_label text, p_link_url text', false, true,  false, false),
  -- #335: the tenth Task command wrapper, added the same way.
  ('return_task_to_progress', 'p_task_id bigint, p_note text',       false, true,  false, false),
  -- #336: the eleventh Task command wrapper, added the same way.
  ('complete_task_review',   'p_task_id bigint, p_difficulty integer, p_rating integer, p_note text',
                                                                     false, true,  false, false),
  -- #337: the twelfth Task command wrapper, added the same way.
  ('mark_task_unfulfilled',  'p_task_id bigint, p_difficulty integer, p_rating integer, p_note text',
                                                                     false, true,  false, false),
  -- #338: the thirteenth Task command wrapper, added the same way.
  ('reopen_task',            'p_task_id bigint, p_reason text',      false, true,  false, false),
  -- #339: the fourteenth Task command wrapper, added the same way.
  ('cancel_task',            'p_task_id bigint, p_reason text',      false, true,  false, false),
  -- #340: the fifteenth Task command wrapper, added the same way.
  ('complete_umbrella_task', 'p_task_id bigint',                     false, true,  false, false),
  -- #341: the sixteenth Task command wrapper, added the same way.
  ('duplicate_task',         'p_task_id bigint, p_deadline timestamp with time zone', false, true, false, false),
  -- #344: the three Completed-work Request wrappers, added the same way.
  ('create_completed_work_request',  'p_description text, p_group_id bigint',
                                                                     false, true,  false, false),
  ('approve_completed_work_request', 'p_request_id bigint, p_difficulty integer, p_rating integer, p_note text, p_title text, p_description text, p_group_id bigint, p_link_label text, p_link_url text, p_campaign_id bigint, p_links jsonb',
                                                                     false, true,  false, false),
  -- #915: adding a completed Task directly, and the two picker reads over
  -- the same predicate. Same wrapper shape.
  ('create_completed_task',          'p_executor_id uuid, p_group_id bigint, p_title text, p_description text, p_link_label text, p_link_url text, p_campaign_id bigint, p_difficulty integer, p_rating integer, p_note text, p_links jsonb',
                                                                     false, true,  false, false),
  ('create_completed_tasks',         'p_executor_ids uuid[], p_group_id bigint, p_title text, p_description text, p_campaign_id bigint, p_difficulty integer, p_rating integer, p_note text, p_links jsonb, p_copies integer',
                                                                     false, true,  false, false),
  ('completed_task_groups',          'p_executor_id uuid',           false, true,  false, false),
  ('completed_task_executors',       'p_group_id bigint',            false, true,  false, false),
  -- R64 (#1099): the Cereri Group picker, over the command's own rule.
  ('request_origins',                '',                             false, true,  false, false),
  ('reject_completed_work_request',  'p_request_id bigint, p_note text',
                                                                     false, true,  false, false),
  -- #259: the Campaign-filtered Department Cup read wrapper. Same grant shape
  -- as every command wrapper -- authenticated only -- even though it writes
  -- nothing: the BCE+ gate lives inside the function, not in the grant.
  ('department_cup',                 'p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone',         false, true,  false, false),
  -- #260: the leadership drill-down over one Member's Assignment history.
  ('leadership_member_tasks',        'p_member_id uuid, p_from timestamp with time zone, p_to timestamp with time zone',             false, true,  false, false),
  -- #258: the Task-Points Leaderboard, filterable by Origin and Campaign;
  -- R43 adds p_preferred (Clasament on the caller's Grupuri preferate).
  ('leadership_leaderboard',         'p_group_id bigint, p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone, p_preferred boolean',
                                                                     false, true,  false, false),
  -- #499: a deliberately narrow batch read for the current Executor of Tasks
  -- the caller may already read. Assignment history remains behind its RLS.
  ('visible_task_executors',          'p_task_ids bigint[]',          false, true,  false, false),
  -- #625: the Campaign reporting reads -- per-volunteer report and
  -- whole-Campaign totals. Same grant shape as every read wrapper --
  -- authenticated only, gated inside the function (private.can_manage_group_work).
  ('campaign_report',                'p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone',         false, true,  false, false),
  ('campaign_totals',                'p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone',         false, true,  false, false),
  -- #626: the full-state Task edit and its read-only consequence preview.
  ('update_task',            'p_task_id bigint, p_group_id bigint, p_title text, p_description text, p_deadline timestamp with time zone, p_campaign_id bigint, p_assignment_mode text, p_audience text, p_link_label text, p_link_url text, p_accept_consequences boolean, p_links jsonb, p_min_level integer, p_updated_at timestamp with time zone',
                                                                     false, true,  false, false),
  ('preview_task_update',    'p_task_id bigint, p_group_id bigint, p_title text, p_description text, p_deadline timestamp with time zone, p_campaign_id bigint, p_assignment_mode text, p_audience text, p_link_label text, p_link_url text, p_links jsonb, p_min_level integer, p_updated_at timestamp with time zone',
                                                                     false, true,  false, false),
  -- #576: the capability row and the caller's effective Groups. Read-only
  -- wrappers with the same grant shape as every other wrapper.
  ('my_capabilities',        '',                                     false, true,  false, false),
  ('my_groups',              '',                                     false, true,  false, false),
  -- #582: the four Group structure command wrappers. Same grant shape as
  -- every other wrapper -- authenticated only -- even though only BC, the
  -- Moderator and a Group's own Managers get past their gates.
  ('create_group',
   'p_name text, p_category text, p_parent_id bigint, p_min_level integer, p_manager_id uuid, p_color text, p_short text, p_is_private boolean',
                                                                     false, true,  false, false),
  ('update_group',
   'p_group_id bigint, p_name text, p_manager_title text, p_responsible_title text, p_accepts_applications boolean, p_application_level integer, p_shared_work_visibility boolean, p_min_level integer, p_application_form_label text, p_application_form_url text, p_confirm_removals boolean',
                                                                     false, true,  false, false),
  ('update_group_structure',
   'p_group_id bigint, p_category text, p_competes_in_cup boolean, p_counts_toward_parent_cup boolean, p_automatic_membership boolean, p_min_level integer, p_color text, p_short text, p_is_organization boolean, p_is_private boolean, p_confirm_removals boolean',
                                                                     false, true,  false, false),
  ('archive_group',          'p_group_id bigint',                    false, true,  false, false),
  -- #583: the three Group roster command wrappers. Same grant shape again --
  -- authenticated only -- even though set_group_role's manager branch is
  -- decided one level up, by the parent's Group Managers or by level >= 6.
  ('set_group_role',
   'p_group_id bigint, p_member_id uuid, p_group_role text, p_position_title text',
                                                                     false, true,  false, false),
  ('add_group_member',       'p_group_id bigint, p_member_id uuid',  false, true,  false, false),
  ('remove_group_member',    'p_group_id bigint, p_member_id uuid',  false, true,  false, false),
  -- #584: the three Application command wrappers. Same grant shape again --
  -- authenticated only -- even though apply_to_group is the one Group command
  -- an ordinary Member without any position may actually get past.
  ('apply_to_group',         'p_group_id bigint, p_note text',       false, true,  false, false),
  ('withdraw_group_application', 'p_application_id bigint',          false, true,  false, false),
  ('decide_group_application',
   'p_application_id bigint, p_accept boolean, p_note text',         false, true,  false, false),
  -- #693: the Announcement readers list and the unread badge count.
  ('announcement_readers',          'p_announcement_id bigint',      false, true,  false, false),
  ('my_unread_announcements_count', 'p_kind text',                    false, true,  false, false),
  ('approve_announcement',          'p_id bigint',                   false, true,  false, false),
  ('reject_announcement',           'p_id bigint, p_reason text',    false, true,  false, false),
  ('approve_event',                 'p_id bigint, p_presence_difficulty integer, p_presence_rating integer',
                                                                     false, true,  false, false),
  ('reject_event',                  'p_id bigint, p_reason text',    false, true,  false, false),
  ('approval_requests',             '',                              false, true,  false, false),
  -- #681: the organization settings command. Same wrapper shape -- only BC
  -- and the Moderator get past its gate.
  ('set_org_setting',               'p_key text, p_value text',      false, true,  false, false),
  -- #826 (ruling R28): the Role Evaluation reads and commands. Same wrapper
  -- shape -- the own-row / full-read rule and the BC/Moderator gates live
  -- inside the bodies. promotion_threshold_in_force(p_kind) is a
  -- security-invoker read over a table every live active Member reads, so no
  -- wrapper/_impl pair.
  -- R58: the ranking of a recorded run, by its id.
  ('role_evaluation_ranking',       'p_role_evaluation_id bigint', false, true, false, false),
  ('promotion_threshold_in_force',  'p_kind text',                   false, true,  false, false),
  ('my_role_evaluation_standing',   'p_kind text',                   false, true,  false, false),
  -- R58: the finalised run takes the values a Simulation showed.
  ('run_role_evaluation',           'p_kind text, p_from date, p_to date, p_name text, p_floor integer, p_percent integer, p_cutoff date', false, true, false, false),
  -- R58: the Simulation (Simulare) -- the run's gate inside its body, no write.
  ('simulate_role_evaluation',      'p_kind text, p_from date, p_to date, p_floor integer, p_percent integer, p_cutoff date', false, true, false, false),
  ('set_promotion_threshold',       'p_kind text, p_threshold integer', false, true, false, false),
  ('reject_promotion_candidate',    'p_candidate_id bigint, p_reason text', false, true, false, false),
  -- #866 (ruling R30): the share command. Same wrapper shape. Its Praguri
  -- read, evaluation_percents(), was dropped by #1206.
  ('set_evaluation_percent',        'p_kind text, p_percent integer', false, true, false, false),
  -- #771: the Privacy Acknowledgement command and BC's status read. Same
  -- wrapper shape -- the status read's level >= 6 gate lives in the body.
  ('acknowledge_privacy_notice',    'p_version text',                false, true,  false, false),
  ('privacy_acknowledgement_status', '',                             false, true,  false, false),
  -- #1017 (ruling R38): delete for good. Same wrapper shape -- each kind's
  -- existing manager gate lives inside the body; the two previews read with the
  -- same gate.
  ('delete_task',                   'p_task_id bigint, p_with_points boolean', false, true, false, false),
  ('task_delete_preview',           'p_task_id bigint',              false, true,  false, false),
  ('delete_event',                  'p_event_id bigint',             false, true,  false, false),
  ('delete_campaign',               'p_campaign_id bigint',          false, true,  false, false),
  ('group_delete_preview',          'p_group_id bigint',             false, true,  false, false),
  ('delete_group',                  'p_group_id bigint, p_mode text', false, true, false, false),
  -- #1149: the archive confirmation's preview, archive_group's authority.
  ('group_archive_preview',         'p_group_id bigint',             false, true,  false, false),
  -- R59 (#1087): Member Deletion and its preview. Same wrapper shape; the
  -- level >= 6 gate lives inside the bodies.
  ('member_delete_preview',         'p_member_id uuid',              false, true,  false, false),
  ('delete_member',                 'p_member_id uuid',              false, true,  false, false),
  -- R43: Grupuri preferate -- the save command and the read. Same wrapper shape;
  -- the level >= 5 gate lives inside the bodies.
  ('set_unselected_groups',         'p_group_ids bigint[]',         false, true,  false, false),
  ('my_group_preferences',          '',                             false, true,  false, false),
  -- R44/R47: the team command. Same wrapper shape; the BC / Moderator /
  -- Coordonator gates live in the body.
  ('set_assignment_team_member',    'p_assignment text, p_team_role text, p_member_id uuid', false, true, false, false),
  -- R45: the Deal Code reveal and the team's reveal count. Same wrapper shape.
  ('reveal_deal_code',              'p_announcement_id bigint',     false, true,  false, false),
  ('deal_code_reveal_count',        'p_announcement_id bigint',     false, true,  false, false),
  -- #1152: the edit sheets' read of a Deal Code. Same wrapper shape; the Deal
  -- edit rule (private.can_manage_deal) lives in the body.
  ('deal_code_for_edit',            'p_announcement_id bigint',     false, true,  false, false),
  -- R58 (2026-10-18): the three evaluation-settings commands (Prag minim, Data
  -- limită de intrare, Data de început a punctajului). Same wrapper shape; the
  -- level >= 6 gate lives in the bodies.
  ('set_eligibility_floor',      'p_points integer',              false, true,  false, false),
  ('set_membership_cutoff',      'p_date date',                   false, true,  false, false),
  ('set_points_start_date',      'p_date date',                   false, true,  false, false),
  -- R65 (#1110): unarchiving a Group. Same wrapper shape; archive_group's
  -- authority lives inside the body.
  ('unarchive_group',               'p_group_id bigint',             false, true,  false, false),
  -- R68 (#1267): privacy alone. Same wrapper shape; level 6 or the BCE Reach
  -- lives in the body.
  ('set_group_private',             'p_group_id bigint, p_is_private boolean', false, true, false, false),
  -- R66: the Adherence Message -- the Member's read and answer, BC's command
  -- and counts. Same wrapper shape; eligibility and the level >= 6 gate live
  -- in the bodies.
  ('my_adherence_message',          '',                              false, true,  false, false),
  ('answer_adherence_message',      'p_version integer',             false, true,  false, false),
  ('set_adherence_message',         'p_title text, p_body text, p_link_url text, p_link_label text, p_ask_again boolean',
                                                                     false, true,  false, false),
  ('adherence_message_status',      '',                              false, true,  false, false),
  -- #1232 (R67 part 1): the six Form commands and BC's state read. Same
  -- wrapper shape; the writer gate lives in the bodies. R69 (#1269): a
  -- trailing Group (default null) on create_form, update_form and
  -- duplicate_form.
  ('create_form',                   'p_title text, p_description text, p_instance_mode text, p_min_level integer, p_questions jsonb, p_group_id bigint',
                                                                     false, true,  false, false),
  -- #1231: p_instance_mode (default null), the kind until the Form is placed.
  ('update_form',                   'p_form_id bigint, p_title text, p_description text, p_min_level integer, p_questions jsonb, p_instance_mode text, p_group_id bigint',
                                                                     false, true,  false, false),
  ('duplicate_form',                'p_form_id bigint, p_group_id bigint', false, true,  false, false),
  ('archive_form',                  'p_form_id bigint',              false, true,  false, false),
  ('unarchive_form',                'p_form_id bigint',              false, true,  false, false),
  ('delete_form',                   'p_form_id bigint',              false, true,  false, false),
  ('form_states',                   '',                              false, true,  false, false),
  -- #1233 (R67 part 1): answering a Form, stopping and resuming its answers,
  -- BC deleting a closed instance's Responses, and the three page reads.
  ('send_form_response',            'p_instance_id bigint, p_answers jsonb, p_via_kind text, p_via_id bigint',
                                                                     false, true,  false, false),
  ('stop_form_answers',             'p_instance_id bigint',          false, true,  false, false),
  ('resume_form_answers',           'p_instance_id bigint',          false, true,  false, false),
  ('delete_form_instance_responses', 'p_instance_id bigint',         false, true,  false, false),
  ('form_instance_list',            'p_group_id bigint, p_form_id bigint',
                                                                     false, true,  false, false),
  ('form_instance_view',            'p_instance_id bigint',          false, true,  false, false),
  ('form_instance_results',         'p_instance_id bigint',          false, true,  false, false),
  -- #1278 (R70): the download of a Form's Responses.
  ('form_responses_export',         'p_form_id bigint, p_instance_id bigint',
                                                                     false, true,  false, false),
  -- #1239 (R67 part 3): Presence on an Event -- adding it, showing and
  -- giving the code, stopping it.
  ('set_event_presence',            'p_event_id bigint, p_form_id bigint, p_difficulty integer, p_rating integer',
                                                                     false, true,  false, false),
  ('presence_code',                 'p_event_id bigint',             false, true,  false, false),
  ('give_presence_code',            'p_event_id bigint, p_code text', false, true,  false, false),
  ('stop_event_presence',           'p_event_id bigint',             false, true,  false, false),
  -- #1240 (R67 part 3): the points after the first code, the Form opened
  -- again, one Member taken off the list.
  ('set_event_presence_points',     'p_event_id bigint, p_difficulty integer, p_rating integer, p_reason text, p_reopen_form boolean',
                                                                     false, true,  false, false),
  ('preview_event_presence_points', 'p_event_id bigint, p_difficulty integer, p_rating integer',
                                                                     false, true,  false, false),
  ('reopen_presence_form',          'p_event_id bigint',             false, true,  false, false),
  ('remove_event_presence',         'p_event_id bigint, p_member_id uuid', false, true, false, false),
  -- #1237 (R67 part 2): a Group's Resources -- the three commands and the
  -- page read.
  ('create_resource',               'p_group_id bigint, p_title text, p_description text, p_url text, p_form_id bigint, p_min_level integer',
                                                                     false, true,  false, false),
  ('update_resource',               'p_resource_id bigint, p_group_id bigint, p_title text, p_description text, p_url text, p_form_id bigint, p_min_level integer',
                                                                     false, true,  false, false),
  ('delete_resource',               'p_resource_id bigint',          false, true,  false, false),
  ('resource_list',                 'p_group_id bigint, p_preferred boolean',
                                                                     false, true,  false, false),
  -- R73: the Member marks the Release Notes seen. Same wrapper shape; the
  -- active-Member gate lives in the body.
  ('mark_release_notes_seen',       'p_through timestamp with time zone', false, true, false, false);

create function pg_temp.public_function_mismatches() returns text[]
language plpgsql as $$
declare
  f record; fn_oid oid; leaks text[] := '{}';
begin
  for f in select * from expected_function_privs loop
    select p.oid into fn_oid
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
     where p.proname = f.proname
       and pg_get_function_identity_arguments(p.oid) = f.args;

    if fn_oid is null then
      leaks := leaks || (f.proname || ': not found');
      continue;
    end if;

    if has_function_privilege('anon', fn_oid, 'execute') is distinct from f.anon
       or has_function_privilege('authenticated', fn_oid, 'execute') is distinct from f.auth_ex
       or has_function_privilege('service_role', fn_oid, 'execute') is distinct from f.svc
       or has_function_privilege('public', fn_oid, 'execute') is distinct from f.pub
    then
      leaks := leaks || f.proname;
    end if;
  end loop;
  return leaks;
end
$$;

select is(pg_temp.public_function_mismatches(), '{}'::text[],
  'every public Task-related command/helper (rating_mult, the auth_* JWT helpers incl. #510''s auth_in_group, the three Campaign wrappers, every #327-#344 Task command wrapper, the three leadership read wrappers, and #499''s narrow visible Executor read) has exactly its audited execute grants -- authenticated only, never anon, service_role or PUBLIC');

-- ==================== 7. private schema: pinned function roster ====================

create temporary table pinned_private_functions (
  proname  text not null,
  args     text not null,
  category text not null check (category in ('impl', 'predicate', 'authenticated_only', 'authenticated_and_service', 'require', 'trigger', 'none')),
  primary key (proname, args)
) on commit drop;

insert into pinned_private_functions (proname, args, category) values
  -- #344: approving a Completed-work Request mints the completed Task, its
  -- Evaluation and its ledger credit in one transaction.
  ('approve_completed_work_request_impl',         'p_request_id bigint, p_difficulty integer, p_rating integer, p_note text, p_title text, p_description text, p_group_id bigint, p_link_label text, p_link_url text, p_campaign_id bigint, p_links jsonb', 'impl'),
  -- #915: adding a completed Task for a Group member, the one decider rule it
  -- shares with the Requests (and its set), who may be credited, the pickers'
  -- predicate and the Group gate both completed-Task writes pass.
  ('create_completed_task_impl',                  'p_executor_id uuid, p_group_id bigint, p_title text, p_description text, p_link_label text, p_link_url text, p_campaign_id bigint, p_difficulty integer, p_rating integer, p_note text, p_links jsonb', 'impl'),
  ('create_completed_tasks_impl',                 'p_executor_ids uuid[], p_group_id bigint, p_title text, p_description text, p_campaign_id bigint, p_difficulty integer, p_rating integer, p_note text, p_links jsonb, p_copies integer', 'impl'),
  ('is_work_decider',                             'p_group_id bigint, p_executor uuid, p_actor uuid',                                                                   'none'),
  ('work_deciders',                               'p_group_id bigint, p_executor uuid',                                                                                 'none'),
  ('meets_group_min_level',                       'p_group_id bigint, p_member uuid',                                                                                   'none'),
  ('can_award_in_group',                          'p_group_id bigint',                                                                                                  'none'),
  ('completed_work_executors',                    'p_group_id bigint',                                                                                                  'predicate'),
  ('can_award_completed_work',                    'p_group_id bigint, p_executor uuid',                                                                                 'predicate'),
  ('require_completed_work_group',                'p_group_id bigint, p_executor uuid, p_manage_forbidden text, p_decide_forbidden text, p_exclude_leadership boolean', 'require'),
  -- R64 (#1099): which Groups a Member may file a Completed-work Request for;
  -- read by the command and the picker.
  ('is_request_origin',                           'p_group_id bigint, p_member uuid',                                                                                   'predicate'),
  ('assign_task_executor_impl',                   'p_task_id bigint, p_member_id uuid',                                                                                 'impl'),
  ('actor_level',                                 'p_actor uuid',                                                                                                      'none'),
  -- #339: cancelling a Task with a recorded reason, plus its Umbrella cascade.
  ('cancel_task_impl',                            'p_task_id bigint, p_reason text',                                                                                    'impl'),
  -- #507: rewrites every descendant's ancestor prefix when a Group moves.
  ('cascade_group_path',                          '',                                                                                                                   'trigger'),
  ('caller_level',                                 '',                                                                                                                   'predicate'),
  -- #625: the Campaign reporting reads -- points earned and volunteers who
  -- worked on it. Same grant shape as every other read body ('impl'):
  -- authenticated only, gated inside the function itself
  -- (private.can_manage_group_work), never a silent empty result.
  ('campaign_report_impl',                        'p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone',                                                                                               'impl'),
  ('campaign_totals_impl',                        'p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone',                                                                                               'impl'),
  -- #507: the Group roster predicate behind group_members_read. It walks
  -- groups.path, so a Group Manager or Responsible of an ancestor reads every
  -- Group below it.
  ('can_read_group_roster',                       'p_group_id bigint',                                                                                                  'predicate'),
  ('can_evaluate_task',                           'p_task_id bigint',                                                                                                   'predicate'),
  ('can_manage_task',                             'p_task_id bigint',                                                                                                   'predicate'),
  ('can_read_task',                               'p_task_id bigint',                                                                                                   'predicate'),
  ('close_task_queue',                            'p_task_id bigint, p_decided_by uuid',                                                                                'none'),
  ('complete_task_review_impl',                   'p_task_id bigint, p_difficulty integer, p_rating integer, p_note text',                                             'impl'),
  -- #340: the Umbrella rollup -- completes it once every Subtask is terminal.
  ('complete_umbrella_task_impl',                 'p_task_id bigint',                                                                                                   'impl'),
  ('create_campaign_impl',                        'p_group_id bigint, p_name text',                                                                                  'impl'),
  -- #344: filing a Completed-work Request -- membership, not management.
  ('create_completed_work_request_impl',          'p_description text, p_group_id bigint',                                            'impl'),
  ('create_task_impl',                            'p_title text, p_description text, p_deadline timestamp with time zone, p_audience text, p_assignment_mode text, p_executor_id uuid, p_campaign_id bigint, p_parent_task_id bigint, p_kind text, p_group_id bigint, p_link_label text, p_link_url text, p_links jsonb, p_min_level integer', 'impl'),
  ('create_tasks_impl',                           'p_title text, p_description text, p_deadline timestamp with time zone, p_audience text, p_assignment_mode text, p_executor_ids uuid[], p_campaign_id bigint, p_parent_task_id bigint, p_kind text, p_group_id bigint, p_links jsonb, p_copies integer, p_min_level integer', 'impl'),
  -- #259: the Department Cup body (#936 dropped the legacy `dept_cup` view) behind
  -- the filtered `public.department_cup(p_campaign_id)` wrapper.
  ('department_cup_rows',                         'p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone',                                                                                               'authenticated_only'),
  -- #341: clone a Task into a brand-new todo Task with a fresh deadline.
  ('duplicate_task_impl',                         'p_task_id bigint, p_deadline timestamp with time zone',                                                             'impl'),
  ('end_task_assignment',                         'p_assignment_id bigint, p_reason text, p_note text',                                                                 'none'),
  -- #336: the shared Evaluation core -- the one place points are computed
  -- and written. `none`: it trusts its caller to hold the tasks row lock and
  -- to have authorized, so no role may ever reach it directly.
  ('evaluate_task',                               'p_task_id bigint, p_outcome text, p_difficulty integer, p_rating integer, p_note text, p_actor uuid',               'none'),
  ('express_task_interest_impl',                  'p_task_id bigint',                                                                                                   'impl'),
  ('give_up_task_impl',                           'p_task_id bigint, p_reason text',                                                                                    'impl'),
  -- #519: the resolver behind the four group_id/legacy-Origin sync triggers below --
  -- the Group that masters a legacy Origin (project, else team, else department).
  -- `none`: called only by those four triggers and by the migration's own backfill.
  ('guard_task_evaluation_change',                '',                                                                                                                   'trigger'),
  ('guard_task_duplicate_provenance',             '',                                                                                                                   'trigger'),
  ('is_global_task_reader',                       '',                                                                                                                   'predicate'),
  ('is_own_assignment',                           'p_assignment_id bigint',                                                                                             'predicate'),
  ('is_task_candidate',                           'p_task_id bigint',                                                                                                   'predicate'),
  ('is_task_executor',                            'p_task_id bigint',                                                                                                   'predicate'),
  ('is_task_team_member',                         'p_task_id bigint',                                                                                                   'predicate'),
  -- #258: the Task-Points Leaderboard body behind
  -- `public.leadership_leaderboard(group, campaign)`.
  ('leadership_leaderboard_impl',                 'p_group_id bigint, p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone, p_preferred boolean',                                   'authenticated_only'),
  ('leadership_member_tasks_impl',                'p_member_id uuid, p_from timestamp with time zone, p_to timestamp with time zone',                                                                                                  'impl'),
  ('log_task_activity',                           'p_task_id bigint, p_kind text, p_actor uuid, p_assignment_id bigint, p_from task_status, p_to task_status, p_note text, p_details jsonb', 'none'),
  -- #337: the second command over the shared evaluate_task core (#336) --
  -- the `unfulfilled` outcome for overdue, undelivered work.
  ('mark_task_unfulfilled_impl',                  'p_task_id bigint, p_difficulty integer, p_rating integer, p_note text',                                             'impl'),
  -- #509: the seven mirror trigger functions (ADR-0009 Wave 1). Category
  -- `trigger`: nothing may call one directly. They are `security definer`
  -- because the legacy writes they observe arrive from `authenticated`
  -- sessions (member_departments_manage, teams_create, profiles_update_self)
  -- that hold no write grant on `groups`/`group_members` at all.
  -- #50: internal trigger function; no client execution.
  ('guard_role_history', '', 'trigger'),
  -- #69: scheduler-only job.
  ('notify',                                      'p_recipients uuid[], p_kind noti_kind, p_title text, p_body text, p_task_id bigint, p_dedupe_key text, p_actor uuid, p_link text, p_critical boolean', 'none'),
  ('open_task_assignment',                        'p_task_id bigint, p_member_id uuid, p_actor uuid, p_via text',                                                       'none'),
  ('pending_candidate_count',                     'p_task_id bigint',                                                                                                   'authenticated_only'),
  ('queue_position',                              'p_task_id bigint, p_member_id uuid',                                                                                 'authenticated_only'),
  -- #509: rank BCE *is* a Department Group's Group Manager, so a promotion or
  -- demotion re-derives that Group Role. Same `trigger` category and the same
  -- definer reasoning as the six mirrors above.
  -- #344: rejecting a Completed-work Request -- a reason, and no Task.
  ('reject_completed_work_request_impl',          'p_request_id bigint, p_note text',                                                                                   'impl'),
  ('reject_legacy_evaluation_source',             '',                                                                                                                   'trigger'),
  ('reject_task_activity_change',                 '',                                                                                                                   'trigger'),
  -- #338: the undo of an Evaluation -- the one command that reverses points.
  ('reopen_task_impl',                            'p_task_id bigint, p_reason text',                                                                                    'impl'),
  ('require_active_member',                       '',                                                                                                                   'require'),
  ('request_deciders', 'p_request_id bigint', 'none'),
  ('can_decide_request', 'p_request_id bigint', 'predicate'),
  ('require_campaign_manager',                    'p_group_id bigint',                                                                                               'require'),
  -- #625 fix round 1: the shared preamble both Campaign reporting bodies
  -- call with `perform`, never an assignment (Sec4's unused-variable trap).
  ('require_campaign_report_access',              'p_campaign_id bigint',                                                                                               'require'),
  -- #344: who may DECIDE a Completed-work Request -- narrower than
  -- private.can_manage_group_work (no Project Responsible, no Independent-Team
  -- member) and, like every require_*, granted to nobody.
  ('require_request_decider',                     'p_request_id bigint',                                                                                                'require'),
  ('require_task_evaluator',                      'p_task_id bigint',                                                                                                   'require'),
  ('require_task_executor',                       'p_task_id bigint',                                                                                                   'require'),
  ('require_task_manager',                        'p_task_id bigint',                                                                                                   'require'),
  ('require_task_visible',                        'p_task_id bigint',                                                                                                   'require'),
  ('return_task_to_progress_impl',                'p_task_id bigint, p_note text',                                                                                      'impl'),
  -- #603: deletes a deactivated Member's GoTrue session rows. `none`, the
  -- strictest category: private.set_member_status_impl is its only caller and
  -- runs it as the function owner, and a client that could reach it directly
  -- would hold an unaudited sign-out for any Member in OSUBB.
  ('revoke_member_sessions',                      'p_member_id uuid',                                                                                                   'none'),
  ('select_task_candidate_impl',                  'p_task_id bigint, p_candidate_id bigint, p_close_remaining boolean',                                                 'impl'),
  ('set_campaign_active_impl',                    'p_campaign_id bigint, p_active boolean',                                                                             'impl'),
  -- #580: the two audited Member commands. `impl` like every other command
  -- body -- the level-6 gate, the last-holder guard (#905, #917) and the
  -- self-target refusal live inside the function, not in the grant.
  ('set_member_role_impl',                        'p_member_id uuid, p_role member_role, p_reason text, p_replacement_id uuid',                                                                               'impl'),
  ('set_member_status_impl',                      'p_member_id uuid, p_status member_status, p_reason text, p_replacement_id uuid',                                                         'impl'),
  ('set_task_queue_impl',                         'p_task_id bigint, p_open boolean',                                                                                   'impl'),
  ('set_updated_at',                               '',                                                                                                                   'trigger'), -- #368, merged to main
  ('start_task_impl',                             'p_task_id bigint',                                                                                                   'impl'),
  ('submit_task_for_review_impl',                 'p_task_id bigint, p_note text, p_link_label text, p_link_url text',                                                  'impl'),
  -- #519: the four two-way group_id/legacy-Origin sync triggers (ADR-0009 Wave 2 bridge).
  -- A legacy write derives group_id; a Group write derives the legacy Origin; both sides
  -- set inconsistently is refused. `trigger`: nothing may call one directly.
  -- #508: the Group mirror family (ADR-0009 Wave 1). Category `none`: the
  -- backfill statement at the end of its own migration and #509's row triggers
  -- are the only callers, and both run as the table owner. Granting any of
  -- these back would hand a client a write path into `groups`/`group_members`,
  -- which #507 deliberately left read-only for every role.
  -- #345 dropped private.task_is_unassigned with the legacy task table it
  -- queried and the claim command that was its last caller.
  ('task_managers',                               'p_task_id bigint, p_actor uuid',                                                                                     'none'),
  ('update_campaign_impl',                        'p_campaign_id bigint, p_name text',                                                                                  'impl'),
  -- #626: the full-state Task edit body, its preview body, and the two shared
  -- helpers both bodies read (validation/diff and the one consequence
  -- definition) -- callable only from inside those definer bodies.
  ('update_task_impl',                            'p_task_id bigint, p_group_id bigint, p_title text, p_description text, p_deadline timestamp with time zone, p_campaign_id bigint, p_assignment_mode text, p_audience text, p_link_label text, p_link_url text, p_accept_consequences boolean, p_links jsonb, p_min_level integer, p_updated_at timestamp with time zone', 'impl'),
  ('preview_task_update_impl',                    'p_task_id bigint, p_group_id bigint, p_title text, p_description text, p_deadline timestamp with time zone, p_campaign_id bigint, p_assignment_mode text, p_audience text, p_link_label text, p_link_url text, p_links jsonb, p_min_level integer, p_updated_at timestamp with time zone', 'impl'),
  ('plan_task_update',                            'p_task tasks, p_group_id bigint, p_title text, p_description text, p_deadline timestamp with time zone, p_campaign_id bigint, p_assignment_mode text, p_audience text, p_links jsonb, p_min_level integer', 'none'),
  ('task_update_consequences',                    'p_task_id bigint, p_group_id bigint, p_campaign_id bigint, p_assignment_mode text, p_audience text, p_min_level integer', 'none'),
  -- #936 retired update_task_content_impl and convert_task_mode_impl. It made
  -- set_event_rsvp a command (this body) and froze an Announcement's Group and
  -- Audience with a row guard (granted to nobody).
  ('set_event_rsvp_impl',                         'p_event_id bigint, p_status text',                                                                                  'impl'),
  ('guard_announcement_origin',                   '',                                                                                                                   'trigger'),
  -- #891: the changed-field label map the edit body (update_task_impl) reads for the
  -- Executor's "Modificat: ..." notification. Pure; granted to nobody.
  ('task_field_labels',                           'p_fields text[]',                                                                                                    'none'),
  -- #507: the two Group invariant triggers — the hierarchy/path/Minimum Level
  -- rules on `groups`, and the immutable-identity rule on `group_members`.
  ('validate_group_hierarchy',                    '',                                                                                                                   'trigger'),
  ('validate_group_member',                       '',                                                                                                                   'trigger'),
  ('validate_task_campaign',                      '',                                                                                                                   'trigger'),
  -- #691: the Event mirror of validate_task_campaign; a trigger body, granted to nobody.
  ('validate_event_campaign',                     '',                                                                                                                   'trigger'),
  ('validate_task_hierarchy',                     '',                                                                                                                   'trigger'),
  -- #499: the body behind public.visible_task_executors(bigint[]). It reveals
  -- only the current Executor for Tasks private.can_read_task authorizes.
  ('visible_task_executors',                      'p_task_ids bigint[]',                                                                                                'authenticated_only'),
  -- #520: shared Group authority, three policy predicates and five internal helpers.
  ('group_role_of', 'p_group_id bigint, p_member uuid', 'none'),
  ('is_group_member', 'p_group_id bigint, p_member uuid', 'none'),
  ('has_group_manager', 'p_group_id bigint', 'none'),
  ('is_group_manager', 'p_group_id bigint', 'predicate'),
  ('is_group_responsible', 'p_group_id bigint', 'predicate'),
  ('can_manage_group_work', 'p_group_id bigint', 'predicate'),
  ('require_group_work_manager', 'p_group_id bigint', 'require'),
  ('group_managers', 'p_group_id bigint', 'none'),
  ('cancel_event_impl', 'p_event_id bigint, p_reason text', 'impl'),
  ('update_event_impl', 'p_event_id bigint, p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_capacity integer, p_description text, p_min_level integer, p_campaign_id bigint, p_all_day boolean', 'impl'),
  ('event_notification_recipients', 'p_event_id bigint', 'none'),
  ('create_event_impl', 'p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_capacity integer, p_description text, p_min_level integer, p_campaign_id bigint, p_announce boolean, p_all_day boolean, p_presence_form_id bigint, p_presence_difficulty integer, p_presence_rating integer', 'impl'),
  ('withdraw_task_interest_impl',                 'p_task_id bigint',                                                                                                   'impl'),
  -- #576: the live "holds a Group Role anywhere" policy helper (T8's
  -- Organization-Group compose arm), and the two read bodies behind
  -- public.my_capabilities() / public.my_groups().
  ('holds_any_group_role', '', 'predicate'),
  ('my_capabilities_impl', '', 'impl'),
  ('my_groups_impl',       '', 'impl'),
  -- #601: the Group Audience (roster rows below the Group plus Automatic
  -- Membership) behind Event and announcement fan-out. Internal only: no
  -- client role executes it, event_notification_recipients and the
  -- announcement fan-out call it as definer.
  ('group_audience', 'p_group_id bigint', 'none'),
  -- #929 (R32): the one member set of a Group (roster, membri de drept, Automatic
  -- Membership) and the Group Audience Notifications reach (minus BC and the
  -- Moderator) -- internal, called as definer only -- and the body of
  -- public.group_roster, which authenticated executes through the wrapper.
  ('group_member_set', 'p_group_id bigint, p_with_board boolean', 'none'),
  ('group_notification_audience', 'p_group_id bigint', 'none'),
  -- R42: the live BC members whose Manager or Responsible position reaches a Group,
  -- added to the audience Notifications reach -- internal, called as definer only.
  ('board_position_holders', 'p_group_id bigint', 'none'),
  -- R43: Grupuri preferate. The lock reason and the muting rule are internal
  -- (called as definer only); is_group_muted is the caller-only predicate the
  -- invoker badge reads; the R42 audience before preferences, for a critical
  -- Announcement; and the two bodies behind the save command and the read.
  ('group_preference_lock', 'p_group_id bigint, p_member uuid', 'none'),
  ('group_muted_for', 'p_group_id bigint, p_member uuid', 'none'),
  ('is_group_muted', 'p_group_id bigint', 'predicate'),
  ('group_notification_audience_unmuted', 'p_group_id bigint', 'none'),
  ('set_unselected_groups_impl', 'p_group_ids bigint[]', 'impl'),
  ('my_group_preferences_impl', '', 'impl'),
  ('group_roster_impl', 'p_group_id bigint', 'impl'),
  -- #601: the Event visibility rule, one definition read by the events_read
  -- policy (for the caller) and by event_notification_recipients (per recipient).
  ('can_read_event', 'p_group_id bigint, p_min_level integer, p_member uuid', 'predicate'),
  -- #581: the live announcement visibility predicate called by announcements_read.
  ('can_read_announcement', 'p_group_id bigint, p_audience text, p_min_level integer, p_created_by uuid, p_kind text, p_deadline timestamp with time zone', 'predicate'),
  -- #68: the trigger body has no client execute grant; it fans out through
  -- private.group_audience and private.notify.
  ('fan_out_announcement', '', 'trigger'),
  ('fan_out_announcement_row', 'p_row announcements, p_actor uuid', 'none'),
  ('approve_announcement_impl', 'p_id bigint', 'impl'),
  ('reject_announcement_impl', 'p_id bigint, p_reason text', 'impl'),
  ('approve_event_impl', 'p_id bigint, p_presence_difficulty integer, p_presence_rating integer', 'impl'),
  ('reject_event_impl', 'p_id bigint, p_reason text', 'impl'),
  ('approval_decider', '', 'none'),
  ('require_rejection_reason', 'p_reason text', 'require'),
  ('require_approval_decider_locked', 'p_actor uuid', 'require'),
  ('guard_announcement_pin', '', 'trigger'),
  ('notify_event_created', 'p_event events, p_actor uuid', 'none'),
  -- R53 (spec 2026-10-14): who already holds a notice about an item, the
  -- Announcement audience, the two "new or changed" notifiers and the
  -- Announcement edit trigger body. Granted to nobody.
  ('told_of', 'p_members uuid[], p_key text', 'none'),
  ('announcement_recipients', 'p_row announcements', 'none'),
  ('notify_announcement', 'p_row announcements, p_actor uuid, p_changed text', 'none'),
  ('notify_announcement_change', '', 'trigger'),
  ('notify_event', 'p_event events, p_actor uuid, p_members uuid[], p_changed text', 'none'),
  -- R53: the hourly reminder job (replacing #69's remind_deadlines) and the
  -- trigger body that keeps an Announcement's Event link the command's.
  ('send_reminders', 'p_now timestamp with time zone', 'none'),
  ('guard_announcement_event', '', 'trigger'),
  ('stamp_approval', '', 'trigger'),
  ('request_approval', '', 'trigger'),
  -- #861 (Audit D-20): the after-insert trigger on announcement_reads that
  -- marks the reader's own "Anunț nou" Notification read. Granted to nobody.
  ('mark_announcement_notification_read', '', 'trigger'),
  -- #582: the Manager tier of the Group authority kit (ruling R19) -- a
  -- require_* helper, so nobody may execute it directly -- and the four Group
  -- structure command bodies behind public.create_group / update_group /
  -- update_group_structure / archive_group.
  ('require_group_manager', 'p_group_id bigint', 'require'),
  ('create_group_impl',
   'p_name text, p_category text, p_parent_id bigint, p_min_level integer, p_manager_id uuid, p_color text, p_short text, p_is_private boolean',
   'impl'),
  ('update_group_impl',
   'p_group_id bigint, p_name text, p_manager_title text, p_responsible_title text, p_accepts_applications boolean, p_application_level integer, p_shared_work_visibility boolean, p_min_level integer, p_application_form_label text, p_application_form_url text, p_confirm_removals boolean',
   'impl'),
  ('update_group_structure_impl',
   'p_group_id bigint, p_category text, p_competes_in_cup boolean, p_counts_toward_parent_cup boolean, p_automatic_membership boolean, p_min_level integer, p_color text, p_short text, p_is_organization boolean, p_is_private boolean, p_confirm_removals boolean',
   'impl'),
  ('archive_group_impl', 'p_group_id bigint', 'impl'),
  -- #582: the Event cancellation EFFECT, with no gate of its own. Two definer
  -- callers bring their own authority (cancel_event_impl the actor's,
  -- archive_group_impl the Group's), so no client role may execute it.
  ('cancel_event_effect', 'p_event_id bigint, p_reason text, p_actor uuid', 'none'),
  -- #583: the three Group roster command bodies, plus the shared Appointment
  -- core. The core carries no gate of its own -- every caller brings its own
  -- authority and #602's provisioning will too -- so, like
  -- cancel_event_effect, no client role may execute it.
  -- #861: p_notify (default true) -- the Application accept path passes false.
  ('appoint_group_member',
   'p_group_id bigint, p_member_id uuid, p_actor uuid, p_group_role text, p_position_title text, p_notify boolean',
   'none'),
  ('set_group_role_impl',
   'p_group_id bigint, p_member_id uuid, p_group_role text, p_position_title text',
   'impl'),
  ('add_group_member_impl',    'p_group_id bigint, p_member_id uuid', 'impl'),
  ('remove_group_member_impl', 'p_group_id bigint, p_member_id uuid', 'impl'),
  -- #584: the three Application command bodies, the shared recipient set (no
  -- client role may reach it -- it decides no authority and answers to no
  -- caller) and the groups_read limb predicate, which must stay callable by
  -- authenticated because it runs inside the policy.
  ('apply_to_group_impl',               'p_group_id bigint, p_note text', 'impl'),
  ('withdraw_group_application_impl',   'p_application_id bigint',        'impl'),
  ('decide_group_application_impl',
   'p_application_id bigint, p_accept boolean, p_note text',              'impl'),
  ('group_application_recipients',      'p_application_id bigint',        'none'),
  ('has_pending_group_application',     'p_group_id bigint',              'predicate'),
  -- #675: the Nickname fold (the unique index's key, called as the caller by
  -- the invoker nickname guard, so authenticated keeps execute), the guard's
  -- trigger body, and the Member Card projection body behind public.member_card.
  ('fold_nickname',          'p_nickname text',  'authenticated_and_service'),
  ('guard_profile_nickname', '',                 'trigger'),
  ('member_card_impl',       'p_member_id uuid', 'impl'),
  ('group_coordination_impl', 'p_group_id bigint', 'impl'),
  -- #673: the constraints kit -- the step-1 length check every command calls
  -- from its security-definer body, the two pure helpers (called only by the
  -- security-definer row guards), and the two row-guard trigger bodies. None
  -- is granted to anybody.
  ('require_text_length',     'p_field text, p_value text, p_min integer, p_max integer', 'require'),
  ('is_http_url',             'p_value text', 'none'),
  ('normalize_phone',         'p_phone text', 'none'),
  ('guard_announcement_text', '',             'trigger'),
  ('normalize_profile_phone', '',             'trigger'),
  -- #684: the step-1 rule for one Attached Link (create_task, update_task,
  -- preview_task_update, submit_task_for_review). Granted to nobody.
  ('require_attached_link',   'p_label text, p_url text', 'require'),
  -- #677: the Work Filter's step-1 range check, called only from the five
  -- security-definer reader bodies. Granted to nobody.
  ('require_date_range',      'p_from timestamp with time zone, p_to timestamp with time zone', 'require'),
  -- #693: the Announcement readers list body behind public.announcement_readers.
  -- Same read-body shape as member_card_impl: gated inside (PT404 for
  -- anyone the author / BC-Moderator / local Origin Role rule excludes).
  ('announcement_readers_impl', 'p_announcement_id bigint', 'impl'),
  -- #681: the organization settings command body behind public.set_org_setting,
  -- gated inside (BC/Moderator only).
  ('set_org_setting_impl',      'p_key text, p_value text', 'impl'),
  -- #703: the Web Push enqueue trigger body on notifications. Granted to
  -- nobody; the claim/settle commands send-push calls live in public.
  ('enqueue_push_deliveries',   '',                         'trigger'),
  -- #756: the Private Group visibility rule, read by groups_read,
  -- group_members_read, can_read_task, can_read_event and the Announcement
  -- predicate inside policies, so authenticated keeps execute.
  ('can_see_group',             'p_group_id bigint, p_member uuid', 'predicate'),
  -- #769: the hourly Web Push health job body (osubb-push-health). Like
  -- remind_deadlines, only the scheduler runs it: granted to nobody.
  ('check_push_health',         '',                         'none'),
  -- #1151: the daily read-Notification purge job body
  -- (osubb-purge-notifications). Like check_push_health, only the scheduler
  -- runs it: granted to nobody.
  ('purge_read_notifications',  'p_batch_size integer',     'none'),
  -- #826 (ruling R28): Role Evaluations. The ranking core over a range and
  -- the kind's full ranking are granted to nobody -- only security-definer
  -- bodies read them; the ranking read, the standing read and the three
  -- command bodies are called by their invoker wrappers as the caller and
  -- gated inside; the candidate-closing trigger body on role_history is
  -- granted to nobody.
  ('task_points_in_range',           'p_from timestamp with time zone, p_to timestamp with time zone', 'none'),
  -- R58: one ranking of the eligible, with the run's values; the ranking of a
  -- recorded run by its id.
  ('role_evaluation_rows',           'p_kind text, p_from date, p_to date, p_floor integer, p_percent integer, p_cutoff date', 'none'),
  ('role_evaluation_ranking_impl',   'p_role_evaluation_id bigint', 'impl'),
  ('my_role_evaluation_standing_impl', 'p_kind text',                  'impl'),
  ('run_role_evaluation_impl',       'p_kind text, p_from date, p_to date, p_name text, p_floor integer, p_percent integer, p_cutoff date', 'impl'),
  -- R58: the Simulation's body, called by its invoker wrapper as the caller
  -- and gated inside.
  ('simulate_role_evaluation_impl',  'p_kind text, p_from date, p_to date, p_floor integer, p_percent integer, p_cutoff date', 'impl'),
  ('set_promotion_threshold_impl',   'p_kind text, p_threshold integer', 'impl'),
  ('reject_promotion_candidate_impl', 'p_candidate_id bigint, p_reason text', 'impl'),
  -- #866 (ruling R30): the share command body, called by its invoker
  -- wrapper as the caller and gated inside.
  ('set_evaluation_percent_impl',    'p_kind text, p_percent integer', 'impl'),
  ('close_promotion_candidates',     '',                            'trigger'),
  -- #512: who reads the Adunarea Generală's eligibility data in full. Read
  -- only from security-definer bodies (#826's role_evaluation_ranking_impl),
  -- never from a policy, so granted to nobody.
  ('can_read_evaluation_rankings',   '',                            'none'),
  -- #794: the groups_read limb (ruling R26) -- a Group reads for every
  -- Member while it owns an open org Opportunity, so authenticated keeps
  -- execute (it runs inside the policy).
  ('has_open_org_opportunity',  'p_group_id bigint',          'predicate'),
  ('sync_profile_email',        '',                           'trigger'),
  -- #771: the Privacy Acknowledgement command body and BC's status read body,
  -- called by their invoker wrappers as the caller and gated inside.
  ('acknowledge_privacy_notice_impl',     'p_version text', 'impl'),
  ('privacy_acknowledgement_status_impl', '',               'impl'),
  -- #776: the Resend delivery-problem body behind
  -- public.notify_email_delivery_problem. Its wrapper is security definer
  -- and granted to service_role alone (the resend-webhook function), so the
  -- body runs as the wrapper's owner and is granted to nobody.
  ('notify_email_delivery_problem_impl', 'p_delivery_id text, p_email text, p_event text, p_reason text', 'none'),
  -- Security pass 2026-09-27 (M3, L1): the profile text guard's trigger body
  -- (avatar colour and full-name length on the app's direct profile writes).
  ('guard_profile_text',                 '',                  'trigger'),
  -- Security pass 2026-09-27 (M1): the Announcement authorship stamp trigger
  -- body (created_by, published_at and the byline are the server's).
  ('stamp_announcement_authorship',      '',                  'trigger'),
  -- Security pass 2026-09-27 (M2): the Web Push registration guard's trigger
  -- body (subscription shape, vendor push service, five devices per Member).
  ('guard_push_token',                   '',                  'trigger'),
  -- Security pass 2026-09-27 (L3): the per-Member daily cap every notifying
  -- command calls from its security-definer body, and the Announcement cap
  -- trigger body. Granted to nobody.
  ('require_daily_cap',                  'p_cap text, p_actor uuid', 'require'),
  ('guard_announcement_daily_cap',       '',                  'trigger'),
  -- #775: the Email Digest -- the quota read, the selection, and the hourly
  -- job body (osubb-email-digest). Like check_push_health, only the
  -- scheduler and the security-definer claim run them: granted to nobody.
  ('email_digest_quota_remaining',       'p_now timestamp with time zone', 'none'),
  ('enqueue_email_digests',              'p_now timestamp with time zone', 'none'),
  ('prepare_email_digests',              'p_now timestamp with time zone', 'none'),
  -- #905 (ruling R31): the effect of one audited rank change, lifted out of
  -- set_member_role_impl so a named replacement and the target each get
  -- their own. No gate of its own, so granted to nobody.
  ('apply_member_role',                  'p_member_id uuid, p_role member_role, p_actor uuid, p_reason text', 'none'),
  -- #909: the Termen and Minimum Level row guard (granted to nobody), the compose predicate
  -- announcements_create and create_event(p_announce) both read, and the
  -- Event Announcement body only create_event_impl calls as definer.
  ('guard_announcement_settings',        '',                  'trigger'),
  ('can_publish_announcement',           'p_group_id bigint, p_kind text', 'predicate'),
  ('event_announcement_body',            'p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_description text, p_all_day boolean', 'none'),
  -- #934: who manages an Event -- one rule for update_event, cancel_event and
  -- the event_attendance_read policy, so authenticated keeps execute.
  ('can_manage_event',                   'p_event_id bigint', 'predicate'),
  -- #963: a BC/BCE member's Board Title, read past the Private board Group's
  -- roster gate. The security_invoker profiles_directory view calls it as
  -- the reader, so authenticated keeps execute (a view helper).
  ('board_title',                        'p_member uuid',     'authenticated_only'),
  -- #961: the live change broadcast -- the statement-level trigger body
  -- every domain table runs to publish {table, op} on org:changes. Definer
  -- (the insert into realtime.messages is not open to clients), granted to
  -- nobody.
  ('broadcast_change',                   '',                  'trigger'),
  -- #968: the invitation re-send verdict behind
  -- public.request_invitation_allowed. Its wrapper is security definer and
  -- granted to service_role alone (the request-invitation function), so the
  -- body runs as the wrapper's owner and is granted to nobody -- the same
  -- shape as #776's notify_email_delivery_problem_impl.
  ('request_invitation_allowed_impl',    'p_email text, p_ip_hash text', 'none'),
  -- #983 (R35): the Promotion Candidate list between Role Evaluations --
  -- the refresh (called by the statement triggers and last by the run; R58
  -- dropped the daily tenure job) and the statement-trigger body that calls
  -- it. Both definer, both granted to nobody.
  ('refresh_promotion_candidates',       '',                  'none'),
  ('refresh_promotion_candidates_on_write', '',               'trigger'),
  ('flag_promotion_refresh',                '',               'trigger'), -- #1142
  ('refresh_promotion_candidates_deferred', '',               'trigger'), -- #1142
  -- #991: the "De invitat" grid's read body behind public.uninvited_members
  -- (level 6, gated inside), granted to authenticated like every _impl.
  ('uninvited_members_impl',             '',                  'impl'),
  -- #1006: the contact read body behind public.member_contacts (it replaced
  -- the owner-rights profiles_contact view; SELF or live level >= 5, gated
  -- inside), granted to authenticated like every _impl.
  ('member_contacts_impl',               'p_ids uuid[]',      'impl'),
  -- #1012 (R37): Notification subjects and read rules. The subject rule and
  -- its before-insert trigger body; the shared own-rows write; the two
  -- command bodies (read-for and level >= 5 mark-all), granted to
  -- authenticated like every _impl; and the five act-on trigger bodies
  -- (Task activity, Application, Request and Promotion Candidate decisions,
  -- RSVP). The rule and the shared write are called only by definer code.
  ('notification_subject',               'p_task_id bigint, p_dedupe_key text, p_link text', 'none'),
  ('derive_notification_subject',        '',                  'trigger'),
  ('mark_own_notifications_read',        'p_member_id uuid, p_subject text', 'none'),
  ('mark_notifications_read_for_impl',   'p_subject text',    'impl'),
  ('mark_all_notifications_read_impl',   '',                  'impl'),
  ('mark_task_notifications_read_on_activity', '',            'trigger'),
  ('mark_application_notifications_read_on_decision', '',     'trigger'),
  ('mark_request_notifications_read_on_decision', '',         'trigger'),
  ('mark_candidate_notifications_read_on_decision', '',       'trigger'),
  ('mark_event_notifications_read_on_rsvp', '',               'trigger'),
  -- #1017 (R38): delete for good. Six command/read bodies granted to
  -- authenticated like every _impl; the gate (archive_group's archiver), the
  -- shared Task deletion effect, the points-at-stake read and the Group
  -- summary are called only by definer code.
  ('delete_task_impl',                   'p_task_id bigint, p_with_points boolean', 'impl'),
  ('task_delete_preview_impl',           'p_task_id bigint',  'impl'),
  ('delete_event_impl',                  'p_event_id bigint', 'impl'),
  ('delete_campaign_impl',               'p_campaign_id bigint', 'impl'),
  ('group_delete_preview_impl',          'p_group_id bigint', 'impl'),
  ('delete_group_impl',                  'p_group_id bigint, p_mode text', 'impl'),
  ('require_group_remover',              'p_group_id bigint', 'require'),
  ('delete_tasks_effect',                'p_task_ids bigint[], p_actor uuid, p_reason text', 'none'),
  ('task_points_at_stake',               'p_task_ids bigint[]', 'none'),
  ('group_delete_summary',               'p_group_id bigint', 'none'),
  -- #1129: the protected set archive_group and delete_group both refuse.
  ('is_protected_group',                 'p_group_id bigint', 'none'),
  -- #1149: the archive preview body (archive_group's gate, then the counts).
  ('group_archive_preview_impl',         'p_group_id bigint', 'impl'),
  -- R59 (#1087): Member Deletion -- the two bodies, the gate, the one
  -- authority rule, what holds an account (read from the catalog), what goes
  -- with it, and the last-holder read.
  ('member_delete_preview_impl',         'p_member_id uuid', 'impl'),
  ('delete_member_impl',                 'p_member_id uuid', 'impl'),
  ('require_member_deleter',             'p_member_id uuid', 'require'),
  ('can_delete_member',                  'p_actor uuid, p_member uuid', 'none'),
  ('member_deletion_holds',              'p_member_id uuid', 'none'),
  ('member_deletion_goes',               'p_member_id uuid', 'none'),
  ('member_last_holder',                 'p_member_id uuid', 'none'),
  -- R46: the Attached Links list rule (called by the definer Task commands and
  -- announcements_guard_text) and the tasks mirror trigger body.
  ('require_attached_links',             'p_links jsonb, p_label text, p_url text', 'require'),
  ('mirror_task_links',                  '',                  'trigger'),
  -- R44/R47: the one live team-place definition (definer callers only), the
  -- caller-only policy predicate over it, the Atribuție label, and the team
  -- command body, granted to authenticated like every _impl.
  ('assignment_team_role',               'p_assignment text, p_member uuid', 'none'),
  ('deals_team_role',                    '',                  'predicate'),
  ('assignment_label',                   'p_assignment text', 'none'),
  ('set_assignment_team_member_impl',    'p_assignment text, p_team_role text, p_member_id uuid', 'impl'),
  -- R45: the Deal edit/delete predicate, the reveal body and the count body.
  ('can_manage_deal',                    'p_created_by uuid', 'predicate'),
  ('reveal_deal_code_impl',              'p_announcement_id bigint', 'impl'),
  ('deal_code_reveal_count_impl',        'p_announcement_id bigint', 'impl'),
  -- #1152: the body of the edit sheets' read of a Deal Code.
  ('deal_code_for_edit_impl',            'p_announcement_id bigint', 'impl'),
  -- Task lists that stay fast (spec 2026-10-14): the list scope and the
  -- search key are read only by the definer bodies; the argument check is a
  -- require_* helper; the three reader bodies are called by their invoker
  -- wrappers as the caller, like every _impl.
  ('fold_search',                        'p_text text',       'none'),
  ('task_list_scope',                    'p_list text',       'none'),
  ('require_task_list_args',             'p_list text, p_finished boolean, p_state text, p_sort text, p_limit integer, p_offset integer', 'require'),
  ('task_list_impl',                     'p_list text, p_finished boolean, p_group_id bigint, p_campaign_id bigint, p_from timestamp with time zone, p_to timestamp with time zone, p_state text, p_search text, p_preferred boolean, p_sort text, p_limit integer, p_offset integer', 'impl'),
  ('task_list_summary_impl',             'p_list text',       'impl'),
  ('leadership_filter_work_impl',        '',                  'impl'),
  -- Fast reads part 1 (spec 2026-10-14 member reads): the Task read rule's
  -- caller-scoped sets, read by tasks_read as the caller.
  ('own_task_ids',                       '',                  'predicate'),
  ('task_read_groups',                   'p_kind text',       'predicate'),
  -- Fast reads part 4 (spec 2026-10-14 member reads, R56): the Anunțuri feed's
  -- one rule (read only by the two definer bodies), its page check, and the two
  -- bodies the invoker wrappers call as the caller.
  ('announcement_feed_base',             'p_group_id bigint', 'none'),
  ('announcement_feed_rows',             'p_group_id bigint, p_preferred boolean', 'none'),
  ('require_announcement_feed_page',     'p_limit integer, p_offset integer', 'require'),
  ('announcement_feed_impl',             'p_group_id bigint, p_preferred boolean, p_limit integer, p_offset integer, p_as_of timestamp with time zone', 'impl'),
  ('announcement_feed_summary_impl',     'p_group_id bigint, p_preferred boolean', 'impl'),
  ('unread_announcements_count',         '', 'impl'),
  -- R58 (2026-10-18): the canonical UBB value, and the trigger body that refuses
  -- a Role change into vot without it.
  ('ubb_university',                     '', 'none'),
  ('guard_vote_university',              '', 'trigger'),
  -- R58 (2026-10-18): the live Universitate Retention Signal -- the refresh
  -- (called by its statement trigger on profiles and once by the migration)
  -- and that trigger's body. Both definer, both granted to nobody.
  ('refresh_university_signals',          '', 'none'),
  ('refresh_university_signals_on_write', '', 'trigger'),
  -- R58 (2026-10-18): the evaluation-settings command bodies, called by their
  -- invoker wrappers as the caller and gated inside, and the instant the Points
  -- Start Date begins, read only from security-definer bodies.
  ('set_eligibility_floor_impl',    'p_points integer',           'impl'),
  ('set_membership_cutoff_impl',    'p_date date',                'impl'),
  ('set_points_start_date_impl',    'p_date date',                'impl'),
  ('points_floor',                  '',                         'none'),
  -- R58 ruling 18: the trigger body that dates a task ledger row by its
  -- Evaluation.
  ('guard_ledger_award_instant',    '',                         'trigger'),
  -- R60 (Formatted Text): the stripper that turns restricted Markdown into
  -- plain words; the visible-length limits and the Notification bodies call it
  -- from security-definer bodies, never a client role.
  ('formatted_text_plain',          'p_text text',              'none'),
  -- R60: the visible-length limit of Formatted Text (2000 visible, 4000
  -- stored), called from the announcements row guard and the security-definer
  -- Task and Event commands. Granted to nobody.
  ('require_formatted_text_length', 'p_field text, p_value text', 'require'),
  -- R65 (#1110): the body behind public.unarchive_group, called by its
  -- invoker wrapper as the caller like every _impl.
  ('unarchive_group_impl',          'p_group_id bigint',        'impl'),
  -- R66: who receives the Adherence Message (called from definer bodies,
  -- granted to nobody), and the four bodies behind its wrappers.
  ('adherence_message_eligible',    'p_member uuid',            'none'),
  ('my_adherence_message_impl',     '',                         'impl'),
  ('answer_adherence_message_impl', 'p_version integer',        'impl'),
  ('set_adherence_message_impl',    'p_title text, p_body text, p_link_url text, p_link_label text, p_ask_again boolean', 'impl'),
  ('adherence_message_status_impl', '',                         'impl'),
  -- #1150 (audit M8): the follow of an Event's own Announcement, called by
  -- update_event_impl as definer. Granted to nobody.
  ('sync_event_announcement',       'p_before events, p_after events', 'none'),
  -- #1232 (R67 part 1): Forms. The lock and in-use reads, the question
  -- list's shape check, read-back and replace (called from definer bodies,
  -- granted to nobody), the level >= 6 gate, and the seven bodies behind
  -- the wrappers.
  ('form_has_responses',            'p_form_id bigint',         'none'),
  ('form_in_use',                   'p_form_id bigint',         'none'),
  ('normalize_form_questions',      'p_questions jsonb, p_allow_ids boolean', 'none'),
  ('form_questions_snapshot',       'p_form_id bigint, p_with_ids boolean',   'none'),
  ('replace_form_questions',        'p_form_id bigint, p_questions jsonb',    'none'),
  ('require_form_writer',           '',                         'require'),
  ('create_form_impl',              'p_title text, p_description text, p_instance_mode text, p_min_level integer, p_questions jsonb, p_group_id bigint', 'impl'),
  -- #1231: the kind, until the Form is placed.
  ('update_form_impl',              'p_form_id bigint, p_title text, p_description text, p_min_level integer, p_questions jsonb, p_instance_mode text, p_group_id bigint', 'impl'),
  ('duplicate_form_impl',           'p_form_id bigint, p_group_id bigint', 'impl'),
  -- R69 (#1269): Group Forms. The two once-per-statement Group sets that
  -- forms_read and the reader set read as the caller; forms_read's rule for
  -- one held Form, the reach check, the live-member and Group-writer gates,
  -- the three item move guard trigger bodies and delete_group's Form move
  -- (called from definer bodies, granted to nobody).
  ('form_writer_group_ids',         '',                         'predicate'),
  ('form_placer_group_ids',         '',                         'predicate'),
  ('caller_sees_form',              'p_group_id bigint, p_min_level integer, p_archived_at timestamp with time zone', 'none'),
  ('require_form_reach',            'p_form_id bigint, p_item_group_id bigint', 'require'),
  ('require_form_member',           '',                         'require'),
  ('require_form_group_writer',     'p_group_id bigint',         'require'),
  ('guard_event_form_reach',        '',                         'trigger'),
  ('guard_resource_form_reach',     '',                         'trigger'),
  ('guard_announcement_form_reach', '',                         'trigger'),
  ('move_group_forms',              'p_group_id bigint, p_heir bigint', 'none'),
  ('archive_form_impl',             'p_form_id bigint',         'impl'),
  ('unarchive_form_impl',           'p_form_id bigint',         'impl'),
  ('delete_form_impl',              'p_form_id bigint',         'impl'),
  ('form_states_impl',              '',                         'impl'),
  -- #1233 (R67 part 1): a Form on an Announcement. The Announcement manage
  -- rule (its update and delete policies' predicate) and the open separate
  -- instances it lets the caller read (form_instances / form_responses
  -- policies), the placing and closing trigger bodies, the read rule, the
  -- answer list's shape check and the Groups read (called from definer
  -- bodies, granted to nobody), the stop/resume core, and the seven bodies
  -- behind the wrappers.
  ('can_manage_announcement',       'p_group_id bigint, p_kind text, p_created_by uuid', 'predicate'),
  ('form_instance_reader_ids',      '',                         'predicate'),
  ('place_announcement_form',       '',                         'trigger'),
  ('close_announcement_form',       '',                         'trigger'),
  ('can_read_form_responses',       'p_instance_id bigint',     'none'),
  ('normalize_form_answers',        'p_answers jsonb',          'none'),
  ('form_response_groups',          'p_member uuid',            'none'),
  ('switch_form_answers',           'p_instance_id bigint, p_stop boolean', 'none'),
  ('send_form_response_impl',       'p_instance_id bigint, p_answers jsonb, p_via_kind text, p_via_id bigint', 'impl'),
  ('stop_form_answers_impl',        'p_instance_id bigint',     'impl'),
  ('resume_form_answers_impl',      'p_instance_id bigint',     'impl'),
  ('delete_form_instance_responses_impl', 'p_instance_id bigint', 'impl'),
  ('form_instance_list_impl',       'p_group_id bigint, p_form_id bigint', 'impl'),
  ('form_instance_view_impl',       'p_instance_id bigint',     'impl'),
  ('form_instance_results_impl',    'p_instance_id bigint',     'impl'),
  ('form_responses_export_impl',    'p_form_id bigint, p_instance_id bigint', 'impl'),
  -- #1239 (R67 part 3): Presence. The Event's times and the code (pure
  -- reads granted to nobody), the managers' locked gate and the points' and
  -- Form window's step checks, the instance release and its after-delete
  -- trigger body, the setup effect create_event shares, the edit follow, the
  -- purge job body, and the four command bodies.
  ('event_presence_end',            'p_starts_at timestamp with time zone, p_ends_at timestamp with time zone', 'none'),
  ('presence_form_open_until',      'p_starts_at timestamp with time zone, p_ends_at timestamp with time zone', 'none'),
  ('presence_code_window',          'p_starts_at timestamp with time zone, p_ends_at timestamp with time zone', 'none'),
  ('presence_code_at',              'p_secret bytea, p_event_id bigint, p_step bigint', 'none'),
  ('event_presence_started',        'p_event_id bigint',        'none'),
  ('require_event_manager_locked',  'p_event_id bigint',        'require'),
  ('require_presence_points',       'p_form_id bigint, p_difficulty integer, p_rating integer', 'require'),
  ('require_presence_form_open',    'p_event_id bigint, p_instance_id bigint, p_actor uuid', 'require'),
  ('release_presence_instance',     'p_instance_id bigint',     'none'),
  ('release_event_presence_form',   '',                         'trigger'),
  ('apply_event_presence',          'p_event events, p_actor uuid, p_form_id bigint, p_difficulty integer, p_rating integer', 'none'),
  ('sync_event_presence',           'p_old events, p_new events', 'none'),
  ('purge_presence_code_misses',    '',                         'none'),
  ('set_event_presence_impl',       'p_event_id bigint, p_form_id bigint, p_difficulty integer, p_rating integer', 'impl'),
  ('presence_code_impl',            'p_event_id bigint',        'impl'),
  ('give_presence_code_impl',       'p_event_id bigint, p_code text', 'impl'),
  ('stop_event_presence_impl',      'p_event_id bigint',        'impl'),
  -- #1240 (R67 part 3): Presence's points. create_completed_task's core (the
  -- Presence Task shares it), who receives points decided once per Group,
  -- who owes the Form, the Presence Task, the settling of the sent Forms and
  -- the reopening effect (all called from definer bodies, granted to nobody),
  -- and the four command and read bodies.
  ('create_completed_task_effect',  'p_actor uuid, p_executor_id uuid, p_group_id bigint, p_title text, p_description text, p_campaign_id bigint, p_links jsonb, p_difficulty integer, p_rating integer, p_note text, p_details jsonb', 'none'),
  ('presence_points_outcomes',      'p_group_id bigint, p_setter uuid, p_has_points boolean, p_members uuid[]', 'none'),
  ('presence_form_owed',            'p_event_id bigint',        'none'),
  ('create_presence_task',          'p_event events, p_setter uuid, p_member uuid, p_difficulty integer, p_rating integer', 'none'),
  ('settle_event_presence',         'p_event events, p_difficulty integer, p_rating integer, p_setter uuid, p_members uuid[], p_reason text, p_actor uuid, p_on_send boolean', 'none'),
  ('reopen_presence_form_effect',   'p_event events, p_actor uuid', 'none'),
  ('reopen_presence_form_impl',     'p_event_id bigint',        'impl'),
  ('set_event_presence_points_impl', 'p_event_id bigint, p_difficulty integer, p_rating integer, p_reason text, p_reopen_form boolean', 'impl'),
  ('preview_event_presence_points_impl', 'p_event_id bigint, p_difficulty integer, p_rating integer', 'impl'),
  ('remove_event_presence_impl',    'p_event_id bigint, p_member_id uuid', 'impl'),
  -- #1237 (R67 part 2): a Group's Resources. The Groups whose Resources the
  -- caller reads (resources_read's predicate), the one-Group and one-row read
  -- rules and the manage rule (called from definer bodies, granted to
  -- nobody), the writer gate, the closing trigger body, the input check and
  -- the Form placing core, and the four bodies behind the wrappers.
  ('resource_reader_group_ids',     '',                         'predicate'),
  ('can_read_resource_group',       'p_group_id bigint, p_member uuid', 'none'),
  ('can_read_resource',             'p_group_id bigint, p_min_level integer, p_member uuid', 'none'),
  ('can_manage_resource',           'p_group_id bigint, p_min_level integer', 'none'),
  ('require_resource_manager',      'p_group_id bigint',        'require'),
  ('close_resource_form',           '',                         'trigger'),
  ('normalize_resource_input',      'p_group_id bigint, p_title text, p_description text, p_url text, p_form_id bigint, p_min_level integer, OUT title text, OUT description text, OUT url text', 'none'),
  ('place_resource_form',           'p_form_id bigint, p_group_id bigint, p_title text', 'none'),
  ('create_resource_impl',          'p_group_id bigint, p_title text, p_description text, p_url text, p_form_id bigint, p_min_level integer', 'impl'),
  ('update_resource_impl',          'p_resource_id bigint, p_group_id bigint, p_title text, p_description text, p_url text, p_form_id bigint, p_min_level integer', 'impl'),
  ('delete_resource_impl',          'p_resource_id bigint',     'impl'),
  ('resource_list_impl',            'p_group_id bigint, p_preferred boolean', 'impl'),
  -- R68 (#1267): the BCE Reach predicate (called from definer bodies, granted
  -- to nobody), its locking gate, the senior-leader protection of archive and
  -- delete, and the body behind public.set_group_private.
  ('in_bce_reach',                  'p_group_id bigint, p_actor uuid, p_include_self boolean', 'none'),
  ('require_bce_reach',             'p_group_id bigint, p_include_self boolean', 'require'),
  ('require_no_senior_leaders',     'p_group_id bigint, p_actor uuid', 'require'),
  ('set_group_private_impl',        'p_group_id bigint, p_is_private boolean', 'impl'),
  -- R68 part 2 (#1268): who deletes an Announcement for good (read by
  -- announcements_delete) and who sets an Event's presence points (called
  -- from definer bodies, granted to nobody).
  ('can_delete_announcement',       'p_group_id bigint, p_kind text, p_created_by uuid', 'predicate'),
  ('can_award_presence',            'p_group_id bigint', 'none'),
  -- R73: the body behind public.mark_release_notes_seen.
  ('mark_release_notes_seen_impl',  'p_through timestamp with time zone', 'impl');


select is(
  (select count(*) from pinned_private_functions)::int, 366,
  'the audited roster includes R73''s Release Notes (the body behind mark_release_notes_seen), R70''s Form Responses download (#1278: the read body), R68''s OSUBB-wide items (#1268: the Announcement delete rule and the presence points rule), R68''s BCE Reach (#1267: the Reach predicate, its gate, the senior-leader protection and the privacy command body), R69''s Group Forms (#1269: the writer and placer Group sets, the one-Form sight rule, the reach check, the member and Group-writer gates, three item move guard trigger bodies and the Group delete Form move), R67''s Presence points (#1240: create_completed_task''s core, the once-per-Group points rule, who owes the Form, the Presence Task, the settling of sent Forms, the reopening effect and four command and read bodies), R67''s Presence (#1239: the Event''s end, the Form''s window, the code''s window and six digits, the first-code read, the managers'' locked gate, the points'' and the Form window''s step checks, the instance release and its trigger body, the setup effect, the edit follow, the purge job body and four command bodies), R67''s Resources (#1237: the Resource reader Groups, the one-Group, one-row and manage rules, the writer gate, the closing trigger body, the input check, the Form placing core and four command and read bodies), R67''s Form answers (#1233: the Announcement manage rule and the instances it lets a manager read, the placing and closing trigger bodies, the Response read rule, the answer list''s shape check and Groups read, the stop/resume core and seven command and read bodies), R67''s Forms (#1232: the lock and in-use reads, the question list''s shape check, read-back and replace, the writer gate and seven command and state bodies), R66''s Adherence Message (its eligibility rule and four bodies: the Member''s read and answer, BC''s command and counts), #1152''s Deal Code edit read body, #1150''s Event Announcement follow, the #1151 read-Notification purge job body, the #1149 archive preview body, #1142''s two ledger refresh trigger bodies (the pending flag and the once-per-transaction refresh), the #1129 protected-Group rule (the set archive_group and delete_group both refuse), R65''s unarchive_group body, R64''s Request Group rule, R60''s Formatted Text stripper and its visible-length check, R59''s Member Deletion (its command and preview bodies, the gate, the authority rule, the catalog read of what holds an account, what goes with it and the last-holder read), R58''s ledger award-instant guard, the live Universitate Signal refresh and its statement-trigger body, R58''s Simulation body (the ranking core, the run body and the ranking read body re-signed in place), R58''s canonical UBB value, Drept de Vot university guard trigger body, three evaluation-settings command bodies and Points Start Date instant, the Anunțuri feed''s base set, rule, page check and two bodies and the badge''s count, the Task read rule''s two caller-scoped sets (spec 2026-10-14 member reads), R53''s five edit-notice functions, its reminder job and Announcement Event-link guard trigger body less #69''s deadline job they replace (spec 2026-10-14), the Task list readers'' scope, search key, argument check and three bodies (spec 2026-10-14), the approval flow''s two trigger bodies, two notice helpers, four decision bodies, gate and reason check (spec 2026-10-11), Part E''s finished-Tasks-x-n command body (spec 2026-10-11), R46''s Attached Links list rule and tasks mirror trigger body, R44''s team-place definition, its policy predicate, the Atribuție label and the two command and directory bodies, R45''s Deal edit predicate and reveal and count bodies, R43''s six Grupuri preferate functions (the lock reason, the muting rule, the caller-only muted predicate, the unmuted audience and the save and read bodies), R42''s BC position holders, #1017''s six delete-for-good command and preview bodies, Group remover gate, Task deletion effect, points-at-stake read and Group delete summary, #1012''s Notification subject rule, subject trigger body, own-rows read write, read-for and mark-all command bodies and five act-on trigger bodies, #1006''s contact read body, #991''s "De invitat" read body, #983''s live Promotion Candidate refresh and its statement-trigger body, #968''s invitation re-send verdict body, #963''s Board Title view helper, #961''s live change broadcast trigger body, #936''s RSVP command body and Announcement Group/Audience guard trigger body (less its two retired Task command bodies, update_task_content_impl and convert_task_mode_impl), #934''s Event manager predicate, #929''s Group member set, notification audience and roster read body, #915''s completed-Task command body, decider rule and set, Minimum Level check, caller standing, award predicate and set, and Group gate, #909''s Announcement Termen and Minimum Level guard trigger body, compose predicate and Event Announcement body, #905''s rank-change effect, #891''s changed-field label map, #861''s Announcement-read Notification trigger body, #866''s share command body, #775''s Email Digest quota read, selection and job body, the security pass''s daily cap and Announcement cap trigger body, the Web Push registration guard trigger body, Announcement authorship stamp trigger body and profile text guard trigger body, #776''s Resend delivery-problem body, #771''s Privacy Acknowledgement command body and status read body, #632''s profile email sync trigger body, #589''s Group coordination reader body, #794''s groups_read org-Opportunity limb predicate, #826''s Role Evaluation core over a range, full ranking and ranking read body, standing read body, three command bodies (run, threshold, reject) and candidate-closing trigger body, #512''s eligibility-data read predicate, #769''s Web Push health job body, #756''s Private Group visibility predicate, #703''s Web Push enqueue trigger body, #681''s organization settings command body, #693''s Announcement readers body, #691''s Event Campaign trigger body, #677''s Work Filter range check, #684''s Attached Link rule, #673''s constraints kit (the step-1 length check, the http(s) and phone helpers, and the two row-guard trigger bodies), #675''s Nickname fold, its guard trigger body and the Member Card body, #68''s Announcement fan-out trigger body, #581''s live announcement visibility predicate, #584''s three Application command bodies with the shared recipient set and the groups_read limb predicate, #583''s three roster command bodies and the shared Appointment core, #582''s Manager tier, four Group structure command bodies and the shared Event cancellation effect, Groups Wave 2 authority and commands, the #50 Role history guard, the #69 deadline job, #580''s two Member command bodies, #603''s session-revoke helper, #626''s update_task / preview_task_update bodies with their two shared helpers, #625''s two Campaign reporting bodies plus their shared require_* preamble, #370''s Event creation implementation, #248''s three Event edit/cancellation functions (the two implementations and the Notification recipient set), and #576''s holds_any_group_role predicate with the my_capabilities / my_groups bodies, and #601''s group_audience helper with the shared can_read_event predicate -- less #579''s seven bridge functions (the four *_sync_group_origin triggers, group_id_for_legacy_origin, can_manage_origin, require_origin_manager), less #585''s twenty-three private helpers and gate functions behind the retired legacy Department Team / Independent Team / Project structure commands (the ten command impl bodies, eight require_*/predicate gates, and five project-manager trigger functions), and less #586''s fourteen forward-mirror sync/rederive functions (the three mirror-on-insert bodies, three mirror-on-membership bodies, the Role rederivation body, and the seven sync/repair bodies), and less #590''s three legacy structure predicates (can_read_team, is_active_project_member, can_manage_department_memberships), and less R58''s four retired Promotion Rule functions (#935''s command body update_promotion_rule_impl, #52''s tenure-rule job body apply_promotions and its one-row core apply_promotion, #51''s detection detect_promotions)');

create function pg_temp.unpinned_private_functions() returns text[]
language sql as $$
  select coalesce(array_agg(p.proname order by p.proname), '{}')
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'private'
   where not exists (
     select 1 from pinned_private_functions pin
      where pin.proname = p.proname
        and pin.args = pg_get_function_identity_arguments(p.oid)
   )
$$;

select is(pg_temp.unpinned_private_functions(), '{}'::text[],
  'no function exists in private beyond this suite''s pinned roster -- a new one must be added here, with a reasoned category, before it can ship (this is the enforcement dobrerares asked for: schema membership alone never decides a grant)');

create function pg_temp.missing_pinned_functions() returns text[]
language sql as $$
  select coalesce(array_agg(pin.proname order by pin.proname), '{}')
    from pinned_private_functions pin
   where not exists (
     select 1 from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'private'
      where p.proname = pin.proname
        and pg_get_function_identity_arguments(p.oid) = pin.args
   )
$$;

select is(pg_temp.missing_pinned_functions(), '{}'::text[],
  'every pinned private function still exists with its recorded signature (catches a silent rename or drop)');

create function pg_temp.private_category_violations() returns text[]
language sql as $$
  select coalesce(array_agg(pin.proname order by pin.proname), '{}')
    from pinned_private_functions pin
    join pg_proc p on p.proname = pin.proname
      and pg_get_function_identity_arguments(p.oid) = pin.args
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'private'
   where not (
     case
       -- impl / predicate / authenticated_only all mean the same grant:
       -- authenticated only, nobody else -- they differ in *why* (command
       -- body, RLS policy predicate, or a view/policy helper respectively),
       -- not in the grant itself.
       when pin.category in ('impl', 'predicate', 'authenticated_only') then
             not has_function_privilege('anon', p.oid, 'execute')
         and     has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('service_role', p.oid, 'execute')
         and not has_function_privilege('public', p.oid, 'execute')
       -- require_* / trigger / none (no caller yet) all mean nobody at
       -- all, not even service_role -- only the command or trigger that
       -- runs as the table owner may call these.
       -- authenticated_and_service (audit 2026-10-30, H4): the Nickname fold, which
       -- the unique index profiles_nickname_fold_uidx evaluates as the writing
       -- role -- so the secret key (reinvite-member, the invitation stamp, the
       -- R58 backfill) executes it too. EXECUTE on an index expression needs no
       -- schema usage: service_role still has none on private.
       when pin.category = 'authenticated_and_service' then
             not has_function_privilege('anon', p.oid, 'execute')
         and     has_function_privilege('authenticated', p.oid, 'execute')
         and     has_function_privilege('service_role', p.oid, 'execute')
         and not has_function_privilege('public', p.oid, 'execute')
       when pin.category in ('require', 'trigger', 'none') then
             not has_function_privilege('anon', p.oid, 'execute')
         and not has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('service_role', p.oid, 'execute')
         and not has_function_privilege('public', p.oid, 'execute')
       else false
     end
   )
$$;

select is(pg_temp.private_category_violations(), '{}'::text[],
  'every pinned private function''s execute grant matches its category exactly -- authenticated cannot execute a require_*/trigger/not-yet-wired helper, and nothing in private is ever executable by anon or service_role');

-- ==================== 8. usage on schema private ====================

select is(has_schema_privilege('authenticated', 'private', 'usage'), true,
  'authenticated holds usage on private -- it evaluates policy predicates and calls _impl functions as itself');

select is(has_schema_privilege('anon', 'private', 'usage'), false,
  'anon has no usage on private (private is never exposed to PostgREST either way, but this is the second line of defense)');

select is(has_schema_privilege('service_role', 'private', 'usage'), false,
  'service_role has no usage on private -- every command runs as the table owner, not as service_role');

select * from finish();
rollback;
