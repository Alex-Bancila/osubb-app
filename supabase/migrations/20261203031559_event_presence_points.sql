-- #1240: Presence on the server -- the Form, the completed Task and the points (R67, part 3).
--
-- Ruling R67 (spec docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md,
-- section C, decisions 15, 17, 18, 20 and 21), on #1239's names
-- (20261203011827_event_presence.sql), none of them renamed:
--
--   * Sending an Event's Form writes, in the same transaction, a completed
--     Task through the core of create_completed_task, with points_set_by as
--     its actor (private.create_completed_task_effect), in the Event's Group
--     and Campaign, titled "Prezență: <the Event's title>" cut to 240, and
--     counted toward nobody's task_create cap -- or keeps on the entry the
--     reason there is none (no_points_set, set_by_you, bc_or_moderator,
--     not_awardable, the first that applies).
--   * public.set_event_presence_points changes, adds or takes off the points
--     for everyone, with a reason (public.preview_event_presence_points gives
--     its confirmation the numbers), optionally opening the Form again.
--   * public.reopen_presence_form opens the Form again for those who owe it.
--   * private.send_reminders gains the 09:00 Reminder on the Form's last day.
--   * public.remove_event_presence takes one Member off the list, with their
--     Task and its points; the Tracker's delete of a Presence Task does the
--     same to its entry; give_presence_code refuses them afterwards
--     (PT409 presence_removed).
--
-- Points are still computed and written only by private.evaluate_task and
-- taken back only by the ledger's reversal path (reopen_task's trio, or
-- private.delete_tasks_effect). Who may receive points is decided once per
-- Group (private.presence_points_outcomes, R54's rule), never per entry.
--
-- Lock order, #1239's extended: the Event row first, then its Presence row,
-- then the Presence Tasks (FOR NO KEY UPDATE, id order) before their entries
-- (FOR UPDATE) -- a Task before its entry, as the Tracker's delete_task does.
--
-- Every rebuilt body is the latest definition on main (named at each), with
-- its changes in blocks marked #1240.

-- ---------------------------------------------------------------------------
-- 1. Schema.
-- ---------------------------------------------------------------------------

-- 1a. A reopened Form: the Reminder belongs to the first window only.
alter table public.event_presence
  add column form_reopened_at timestamptz;

alter table public.event_presence
  add constraint event_presence_form_reopened_ck
    check (form_reopened_at is null or started_at is not null);

comment on column public.event_presence.form_reopened_at is
  'R67 decision 21 (#1240): when its managers last opened the Form again (public.reopen_presence_form, or set_event_presence_points with p_reopen_form); null while the first window stands. The 09:00 Reminder (private.send_reminders) is sent in the first window only, and private.sync_event_presence no longer moves form_open_until once it was moved by hand.';

-- 1b. The Task, the reason there is none, and removal.
alter table public.event_presence_entries
  add column task_id          bigint references public.tasks (id),
  add column no_points_reason text,
  add column removed_at       timestamptz,
  add column removed_by       uuid references public.profiles (id);

alter table public.event_presence_entries
  -- The four reasons, in the order they are judged (decision 15).
  add constraint event_presence_entries_no_points_reason_ck
    check (no_points_reason is null
           or no_points_reason in ('no_points_set', 'set_by_you', 'bc_or_moderator', 'not_awardable')),
  -- A Task or a reason, never both, and either only once the Form is sent.
  add constraint event_presence_entries_points_shape_ck
    check ((task_id is null or no_points_reason is null)
           and (form_sent_at is not null or (task_id is null and no_points_reason is null))),
  -- Removal names who removed, and leaves no Task behind (decision 21).
  add constraint event_presence_entries_removal_shape_ck
    check ((removed_at is null) = (removed_by is null)
           and (removed_at is null or task_id is null));

-- One entry per Task, and the key the Tracker's delete looks the entry up by.
create unique index event_presence_entries_task_key
  on public.event_presence_entries (task_id) where task_id is not null;
create index event_presence_entries_removed_by_idx
  on public.event_presence_entries (removed_by) where removed_by is not null;

comment on column public.event_presence_entries.task_id is
  'R67 decision 15 (#1240): the completed Task the Member received when they sent the Form (private.settle_event_presence), null without points or for a Member who cannot receive them. Cleared when the Member is taken off the list (public.remove_event_presence, or the Tracker''s delete of that Task) or the points are taken off.';
comment on column public.event_presence_entries.no_points_reason is
  'R67 decision 15 (#1240): why a Member who sent the Form received no Task -- no_points_set (the Presence has no Dificultate and Nota), set_by_you (they are points_set_by), bc_or_moderator (they are BC or the Moderator), not_awardable (points_set_by cannot give them a completed Task in the Event''s Group: private.is_work_decider''s rule, an archived Group, the Group''s Minimum Level or a setter no longer active), the first that applies. Written when the Form is sent and again by every change of the points; null while a Task stands or the Form is not sent.';
comment on column public.event_presence_entries.removed_at is
  'R67 decision 21 (#1240): when the Member was taken off the list (public.remove_event_presence, or the Tracker''s delete of their Presence Task). A removed entry counts nowhere -- not among those present, in the Reminder, a reopening or a change of the points -- the Form refuses them as having no entry, and the code refuses them with PT409 presence_removed. Their Response stays.';
comment on column public.event_presence_entries.removed_by is
  'R67 decision 21 (#1240): who took the Member off the list, null while present. Holds the account (R59).';

comment on table public.event_presence_entries is
  'R67 (#1239): one row per Member who gave an Event''s Presence Code -- their Presence, which stands whether or not the Form follows (decision 17). code_given_at when they gave it; form_sent_at when they sent the Event''s Form (send_form_response). member_id holds the account (R59). Written by give_presence_code and send_form_response; read (event_presence_entries_read) by the Member (own row), the Event''s managers and live level >= 5, event_attendance_read''s rule. #1240: task_id (the completed Task the Form gave), no_points_reason (why none), removed_at and removed_by (taken off the list; removed_by holds the account), written by send_form_response, set_event_presence_points, remove_event_presence and the Tracker''s delete of a Presence Task.';

comment on table public.event_presence is
  'R67 (#1239): Presence on an Event, one row per Event that records it. form_instance_id is the Event''s Form Instance (a Form made for separate instances, its own instance); difficulty and rating the points set in advance for everyone, both null for none (decision 20), points_set_by who set them (R59: holds the account); started_at the first Presence Code given, after which the Form, the Group and the Campaign are fixed and the Event is only deleted; stopped_at when its managers stopped the code; form_open_until the end of the day after the Event''s last day (Romania''s time), until which a present Member sends the Form. Written only by set_event_presence, create_event, approve_event, give_presence_code, stop_event_presence and send_form_response; read (event_presence_read) by whoever reads the Event. #1240: set_event_presence_points changes the points after the first code, and reopen_presence_form (or set_event_presence_points'' p_reopen_form) moves form_open_until and sets form_reopened_at.';

-- ---------------------------------------------------------------------------
-- 2. The core of create_completed_task, shared with the Presence Task.
-- ---------------------------------------------------------------------------

-- 2a. The effect: create_completed_task's step 5, unchanged, with the actor
-- and the 'created' row's extra facts as arguments. A Presence Task is
-- written with points_set_by as its actor, not the caller (decision 15).
create function private.create_completed_task_effect(
  p_actor       uuid,
  p_executor_id uuid,
  p_group_id    bigint,
  p_title       text,
  p_description text,
  p_campaign_id bigint,
  p_links       jsonb,
  p_difficulty  integer,
  p_rating      integer,
  p_note        text,
  p_details     jsonb
)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task       public.tasks%rowtype;
  v_constraint text;
begin
  -- The Task, then the Assignment and the Evaluation through the shared
  -- cores -- evaluate_task writes the points, nothing here does.
  begin
    insert into public.tasks
      (title, description, deadline, group_id, campaign_id,
       audience, assignment_mode, kind, status, created_by, links)
    values (p_title, p_description, now(), p_group_id, p_campaign_id,
            'local', 'direct', 'task', 'todo', p_actor, p_links)
    returning * into v_task;
  exception
    when foreign_key_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'tasks_campaign_id_fkey' then
        raise sqlstate 'PT400' using message = 'invalid_campaign';
      end if;
      raise;
    when check_violation then
      if sqlerrm in ('task_campaign_origin_mismatch', 'task_campaign_inactive') then
        raise sqlstate 'PT400' using message = 'invalid_campaign';
      end if;
      raise;
  end;
  perform private.log_task_activity(v_task.id, 'created', p_actor, null, null, 'todo', null,
    jsonb_build_object('kind', 'task', 'audience', 'local', 'assignment_mode', 'direct',
                       'campaign_id', p_campaign_id, 'executor_id', p_executor_id,
                       'completed_task', true)
      || coalesce(p_details, '{}'::jsonb));
  perform private.open_task_assignment(v_task.id, p_executor_id, p_actor, 'completed_task');
  perform private.evaluate_task(v_task.id, 'completed', p_difficulty, p_rating, p_note, p_actor);
  select * into v_task from public.tasks where id = v_task.id;
  return v_task;
end;
$$;

comment on function private.create_completed_task_effect(uuid, uuid, bigint, text, text, bigint, jsonb, integer, integer, text, jsonb) is
  'R67 (#1240): the core of public.create_completed_task, after its checks and gate -- the direct, local Task (deadline now, created_by p_actor; PT400 invalid_campaign for an unknown, closed or foreign Campaign), its ''created'' row (p_details merged into its facts), the completed_task Assignment of p_executor_id and the Evaluation through private.evaluate_task, all as p_actor. Called by private.create_completed_task_impl with the caller and by private.create_presence_task with points_set_by. Returns the Task. Granted to nobody.';
revoke execute on function private.create_completed_task_effect(uuid, uuid, bigint, text, text, bigint, jsonb, integer, integer, text, jsonb) from public, anon, authenticated, service_role;

-- 2b. create_completed_task_impl, rebuilt from 20261124164911_double_text_limits.sql:
-- step 5 is private.create_completed_task_effect; nothing else changes.
CREATE OR REPLACE FUNCTION private.create_completed_task_impl(p_executor_id uuid, p_group_id bigint, p_title text, p_description text, p_link_label text, p_link_url text, p_campaign_id bigint, p_difficulty integer, p_rating integer, p_note text, p_links jsonb)
 RETURNS public.tasks
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor       uuid := (select auth.uid());
  v_note        text;
  v_title       text;
  v_description text;
  v_links       jsonb;
begin
  -- 1. Malformed for every caller, before the gate: the Evaluation's three
  --    inputs (as every evaluating command hoists them) and the Task's text.
  if p_difficulty is null or p_difficulty < 1 or p_difficulty > 10 then
    raise sqlstate 'PT400' using message = 'invalid_difficulty';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise sqlstate 'PT400' using message = 'invalid_rating';
  end if;
  if p_note is null or p_note !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'evaluation_note_required';
  end if;
  v_note := regexp_replace(p_note, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  perform private.require_text_length('note', v_note, null, 2000);
  if p_title is null or p_title !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'title_required';
  end if;
  v_title := regexp_replace(p_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  perform private.require_text_length('title', v_title, 3, 240);
  v_description := nullif(regexp_replace(coalesce(p_description, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  perform private.require_formatted_text_length('description', v_description);
  v_links := private.require_attached_links(p_links, p_link_label, p_link_url);
  if p_group_id is null then
    raise sqlstate 'PT400' using message = 'task_group_required';
  end if;
  if p_executor_id is null then
    raise sqlstate 'PT400' using message = 'invalid_executor';
  end if;
  -- 2. The actor: a live activ Member with organization claims.
  if v_actor is null or not coalesce(public.auth_is_member(), false)
     or not exists (select 1 from public.profiles as p where p.id = v_actor and p.status = 'activ') then
    raise exception using errcode = '42501', message = 'task_command_forbidden';
  end if;
  -- 3. Authority and eligibility, under the share locks: create_task's
  --    manage gate, then the evaluator rule for this Executor.
  perform private.require_completed_work_group(p_group_id, p_executor_id,
    'task_manage_forbidden', 'task_evaluate_forbidden', true);
  -- 4. create_task's daily cap: this Task's 'created' row counts toward it.
  perform private.require_daily_cap('task_create', v_actor);
  -- 5. Mutate through the core a Presence Task shares (#1240):
  --    private.create_completed_task_effect.
  return private.create_completed_task_effect(v_actor, p_executor_id, p_group_id, v_title, v_description,
                                              p_campaign_id, v_links, p_difficulty, p_rating, v_note,
                                              '{}'::jsonb);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. The Tracker bodies a Presence Task passes through.
-- ---------------------------------------------------------------------------

-- 3a. evaluate_task, rebuilt from 20261002000126_task_difficulty_levels.sql: the
-- Executor's notice may be turned off for a change of Presence points.
CREATE OR REPLACE FUNCTION private.evaluate_task(p_task_id bigint, p_outcome text, p_difficulty integer, p_rating integer, p_note text, p_actor uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_task           public.tasks%rowtype;
  v_note           text;
  v_base_points    integer;
  v_assignment_id  bigint;
  v_executor_id    uuid;
  v_points         integer;
  v_evaluation_id  bigint;
  v_closed         uuid[];
  v_parent_title   text;
  v_subtask_count  integer;
  v_terminal_count integer;
begin
  -- Input, all four checks repeated from the calling command so that every
  -- future caller (#337/#338/#344) inherits them without restating them.
  if p_outcome is null or p_outcome not in ('completed', 'unfulfilled') then
    raise sqlstate 'PT400' using message = 'invalid_outcome';
  end if;
  -- #985: a Difficulty is valid exactly when it names a level, and the level
  -- carries the base points the award is computed from.
  select level.base_points into v_base_points
    from public.task_difficulty_levels as level
   where level.level = p_difficulty;
  if v_base_points is null then
    raise sqlstate 'PT400' using message = 'invalid_difficulty';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise sqlstate 'PT400' using message = 'invalid_rating';
  end if;
  if p_note is null or p_note !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'evaluation_note_required';
  end if;
  v_note := regexp_replace(p_note, '^[[:space:]]+|[[:space:]]+$', '', 'g');

  -- The caller already holds this row FOR UPDATE; this read only fetches it.
  select * into v_task from public.tasks where id = p_task_id;
  if not found then
    raise sqlstate 'PT404' using message = 'task_not_found';
  end if;

  -- Defensive state precondition, keyed on exactly what
  -- task_evaluations_one_open_per_task_uidx keys on (task_id, where
  -- reversed_at is null and source = 'command'). Every caller is expected to
  -- have established its own legal source status first -- complete_task_review
  -- requires in_review -- but #337/#338/#344 each reach this core by a
  -- different route, and one that forgot would otherwise trip that unique
  -- index and surface a raw 23505 unique_violation to the client instead of a
  -- pinned reason string. A reversed Evaluation does not block a new one:
  -- that is exactly how #338's reopen -> re-evaluate path works.
  if exists (select 1 from public.task_evaluations as evaluation
              where evaluation.task_id = p_task_id
                and evaluation.source = 'command'
                and evaluation.reversed_at is null) then
    raise sqlstate 'PT409' using message = 'task_already_evaluated';
  end if;

  -- The Assignment the points are credited to. FOR UPDATE because this is
  -- the row the Evaluation, the ledger entry and end_task_assignment all
  -- hang off; a caller that has not already serialized on the tasks row
  -- (none today, but the core is shared) still cannot have two Evaluations
  -- race onto one Assignment.
  select assignment.id, assignment.member_id
    into v_assignment_id, v_executor_id
    from public.task_assignments as assignment
   where assignment.task_id = p_task_id and assignment.ended_at is null
   for update;
  if v_assignment_id is null then
    raise sqlstate 'PT409' using message = 'task_has_no_executor';
  end if;

  -- ADR-0007's scoring guide, in the one place it exists: the level's base
  -- points times rating_mult (1 -> -1, 2 -> 0, 3 -> 1, 4 -> 2, 5 -> 3), so a
  -- zero or negative award is legal and is written exactly as computed --
  -- never clamped.
  v_points := v_base_points * public.rating_mult(p_rating);

  insert into public.task_evaluations
    (task_id, assignment_id, source, evaluated_by, outcome,
     difficulty, rating, points, note)
  values (p_task_id, v_assignment_id, 'command', p_actor, p_outcome,
          p_difficulty, p_rating, v_points, v_note)
  returning id into v_evaluation_id;

  insert into public.points_ledger (member_id, delta, reason, task_id, evaluation_id)
  values (v_executor_id, v_points, 'task', p_task_id, v_evaluation_id);

  -- Before the status write, not after: see the #336 migration header.
  -- p_decided_by null marks an automatic close (task_candidates_decision_shape_ck).
  v_closed := private.close_task_queue(p_task_id, null);

  update public.tasks
     set difficulty     = p_difficulty,
         rating         = p_rating,
         status         = p_outcome::public.task_status,
         completed_at   = case when p_outcome = 'completed' then now() end,
         unfulfilled_at = case when p_outcome = 'unfulfilled' then now() end
   where id = p_task_id;

  -- now() in both places, so ended_at = completed_at exactly (conventions Sec7).
  perform private.end_task_assignment(v_assignment_id,
    case p_outcome when 'completed' then 'completed' else 'failed' end, null);

  perform private.log_task_activity(p_task_id,
    case p_outcome when 'completed' then 'evaluated' else 'unfulfilled' end,
    p_actor, v_assignment_id, v_task.status, p_outcome::public.task_status, v_note,
    jsonb_build_object('evaluation_id', v_evaluation_id,
                       'difficulty', p_difficulty,
                       'rating', p_rating,
                       'points', v_points));

  -- A direct Task closes no queue, so v_closed is '{}' and notify writes
  -- nothing; on a public Task these are the Candidates who just lost the
  -- chance to be selected.
  perform private.notify(v_closed, 'task'::public.noti_kind,
    'Coadă închisă: ' || v_task.title,
    'Nu mai poți fi selectat pentru acest task.',
    p_task_id, null, p_actor);

  -- Romanian numeral agreement on the award itself, which #985 lifts to
  -- -20..60: singular at 1, bare plural for 0 and 2-19, and `de puncte`
  -- from 20 upward (a Coordonator Task rated 1 is "-20 de puncte"). The
  -- hundreds rule is written in full so no future range needs this rewritten.
  -- #1240 (R67 decision 18): a change of Presence points tells each Member
  -- once, with its reason (private.settle_event_presence), so it turns this
  -- notice off for its own transaction through osubb.evaluation_notice.
  if coalesce(current_setting('osubb.evaluation_notice', true), '') <> 'off' then
  perform private.notify(array[v_executor_id], 'task'::public.noti_kind,
    case p_outcome when 'completed' then 'Task evaluat: ' else 'Task nerealizat: ' end
      || v_task.title,
    case when abs(v_points) = 1 then v_points || ' punct'
         when abs(v_points) = 0 or abs(v_points) % 100 between 1 and 19 then v_points || ' puncte'
         else v_points || ' de puncte' end
      || ' (dificultate ' || p_difficulty || ', calificativ ' || p_rating || ').',
    p_task_id, null, p_actor);
  end if;

  -- Umbrella rollup. The counts are taken AFTER the status update, so this
  -- Subtask is already inside terminal_count.
  if v_task.parent_task_id is not null then
    select parent.title into v_parent_title
      from public.tasks as parent where parent.id = v_task.parent_task_id;

    select count(*),
           count(*) filter (where sub.status in ('completed', 'unfulfilled', 'cancelled'))
      into v_subtask_count, v_terminal_count
      from public.tasks as sub
     where sub.parent_task_id = v_task.parent_task_id;

    perform private.log_task_activity(v_task.parent_task_id, 'subtask_completed',
      p_actor, null, null, null, null,
      jsonb_build_object('subtask_id', p_task_id,
                         'outcome', p_outcome,
                         'terminal_count', v_terminal_count,
                         'subtask_count', v_subtask_count));

    -- Romanian numeral agreement, the same rule the wave applied to the
    -- queue-count body: singular at 1, bare plural for 2-19, `de` + plural
    -- from 20 up. The noun agrees with the total (the numeral it follows).
    perform private.notify(
      array(select private.task_managers(v_task.parent_task_id, p_actor)),
      'task'::public.noti_kind,
      'Subtask încheiat: ' || v_parent_title,
      case
        when v_subtask_count = 1 then v_terminal_count || ' din 1 subtask încheiat.'
        when v_subtask_count < 20 then
          v_terminal_count || ' din ' || v_subtask_count || ' subtaskuri încheiate.'
        else v_terminal_count || ' din ' || v_subtask_count || ' de subtaskuri încheiate.'
      end,
      v_task.parent_task_id,
      'task:' || v_task.parent_task_id::text || ':subtasks',
      p_actor);
  end if;

  return v_evaluation_id;
end;
$function$;

-- 3b. require_daily_cap, rebuilt from 20261024173518_task_create_cap_300.sql: a
-- Presence Task counts toward nobody's task_create cap.
CREATE OR REPLACE FUNCTION private.require_daily_cap(p_cap text, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit integer;
  v_used  bigint;
  v_since timestamptz;
begin
  v_limit := case p_cap
    when 'group_application'      then 10
    when 'task_interest'          then 30
    when 'completed_work_request' then 30
    when 'task_create'            then 300
    when 'announcement'           then 20
    when 'event_create'           then 50
  end;
  if v_limit is null then
    raise exception 'unknown daily cap: %', p_cap;
  end if;
  if p_actor is null then
    return;
  end if;

  -- One writer per (cap, Member) at a time; released at commit or rollback.
  perform pg_advisory_xact_lock(hashtextextended('osubb.daily_cap:' || p_cap || ':' || p_actor::text, 0));
  v_since := clock_timestamp() - interval '24 hours';

  v_used := case p_cap
    when 'group_application' then
      (select count(*) from public.group_applications as row_
        where row_.member_id = p_actor and row_.created_at > v_since)
    when 'task_interest' then
      (select count(*) from public.task_activity as row_
        where row_.actor_id = p_actor and row_.kind = 'interest_expressed' and row_.created_at > v_since)
    when 'completed_work_request' then
      (select count(*) from public.completed_work_requests as row_
        where row_.requester_id = p_actor and row_.created_at > v_since)
    when 'task_create' then
      (select count(*) from public.task_activity as row_
        where row_.actor_id = p_actor and row_.kind = 'created' and row_.created_at > v_since
          -- #1240 (R67): a Presence Task is written when its Member sends
          -- the Form, as whoever set the points, and counts toward nobody's
          -- cap: its 'created' row names the Event.
          and row_.details->>'presence_event_id' is null)
    when 'announcement' then
      (select count(*) from public.announcements as row_
        where row_.created_by = p_actor and row_.published_at > v_since)
    -- R39: a new Event now notifies its audience, so creating one is capped too.
    when 'event_create' then
      (select count(*) from public.events as row_
        where row_.created_by = p_actor and row_.created_at > v_since)
  end;

  if v_used >= v_limit then
    raise sqlstate 'PT409' using
      message = 'rate_limited',
      detail  = format('%s: at most %s per Member in any 24 hours', p_cap, v_limit);
  end if;
end;
$function$;

-- 3c. validate_task_campaign, rebuilt from 20260922134557_drop_origin_bridge.sql:
-- a Presence Task keeps its Event's Campaign once closed.
CREATE OR REPLACE FUNCTION private.validate_task_campaign()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_campaign_group bigint;
  v_campaign_active boolean;
  v_task_path bigint[];
begin
  if new.campaign_id is null then return new; end if;
  select campaign.group_id, campaign.is_active into v_campaign_group, v_campaign_active
    from public.campaigns campaign where campaign.id = new.campaign_id;
  select grp.path into v_task_path from public.groups grp where grp.id = new.group_id;
  if v_campaign_group is null or not coalesce(v_task_path @> array[v_campaign_group], false) then
    raise exception using errcode = '23514', message = 'task_campaign_origin_mismatch';
  end if;
  if (tg_op = 'INSERT' or new.campaign_id is distinct from old.campaign_id)
     and not v_campaign_active
     -- #1240 (R67): a Presence Task is written in its Event's Campaign, the
     -- one the Event already carries, even after that Campaign has closed --
     -- the work happened in it. private.create_presence_task names that
     -- Campaign in osubb.presence_task_campaign for its own insert only.
     and not (tg_op = 'INSERT'
              and new.campaign_id::text = coalesce(current_setting('osubb.presence_task_campaign', true), '')) then
    raise exception using
      errcode = '23514',
      message = 'task_campaign_inactive';
  end if;

  return new;
end;
$function$;

-- 3d. delete_tasks_effect, rebuilt from 20261005022559_delete_for_good.sql: a
-- Presence Task deleted from the Tracker takes its entry off the list.
CREATE OR REPLACE FUNCTION private.delete_tasks_effect(p_task_ids bigint[], p_actor uuid, p_reason text)
 RETURNS TABLE(member_id uuid, points integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ids    bigint[];
  v_award  record;
begin
  select coalesce(array_agg(distinct given.id order by given.id), '{}'::bigint[])
    into v_ids
    from unnest(p_task_ids) as given(id)
   where given.id is not null;
  if cardinality(v_ids) = 0 then
    return;
  end if;

  -- #1240 (R67 decision 21): a Presence Task deleted from the Tracker takes
  -- its Member off the Event's list, as remove_event_presence does, so the
  -- list and the points never disagree. The caller holds the Tasks; their
  -- entries follow them (Presence's lock order: a Task before its entry).
  update public.event_presence_entries as entry
     set removed_at = now(),
         removed_by = p_actor,
         task_id    = null
   where entry.task_id = any (v_ids);

  -- 1. Reverse every award still standing, exactly as reopen_task does: the
  --    reversal trio on the Evaluation (the only UPDATE its guard permits) and
  --    one offsetting task_reversal row for the Member it credited. Driven by
  --    the ledger, so an award is reversed by what it actually paid.
  for v_award in
    select entry.evaluation_id, entry.task_id, entry.member_id, sum(entry.delta)::integer as net
      from public.points_ledger as entry
     where entry.task_id = any (v_ids)
       and entry.reason in ('task', 'task_reversal')
     group by entry.evaluation_id, entry.task_id, entry.member_id
    having sum(entry.delta) <> 0
     order by entry.evaluation_id, entry.member_id
  loop
    update public.task_evaluations
       set reversed_at     = now(),
           reversed_by     = p_actor,
           reversal_reason = p_reason
     where id = v_award.evaluation_id
       and reversed_at is null;
    insert into public.points_ledger (member_id, delta, reason, task_id, evaluation_id)
    values (v_award.member_id, -v_award.net, 'task_reversal', v_award.task_id, v_award.evaluation_id);

    member_id := v_award.member_id;
    points := -v_award.net;
    return next;
  end loop;

  -- 2. The ledger keeps every row; only the reference goes, together, with the
  --    Task's name kept beside it (points_ledger_task_reference_ck).
  update public.points_ledger as entry
     set task_id = null,
         evaluation_id = null,
         deleted_task_title = task.title
    from public.tasks as task
   where task.id = entry.task_id
     and entry.task_id = any (v_ids);

  -- 3. What was only ABOUT these Tasks goes with them: their Notifications
  --    (their push deliveries cascade) and the approved Completed-work
  --    Requests that produced them, with those Requests' Notifications.
  delete from public.notifications as notification
   where notification.task_id = any (v_ids)
      or notification.subject in (select 'task:' || gone.id::text from unnest(v_ids) as gone(id))
      or notification.subject in (
           select 'completed_work_request:' || request.id::text
             from public.completed_work_requests as request
            where request.task_id = any (v_ids));
  delete from public.completed_work_requests as request
   where request.task_id = any (v_ids);

  -- 4. A copy keeps existing; it only forgets which Task it was copied from.
  update public.tasks
     set duplicated_from_task_id = null
   where duplicated_from_task_id = any (v_ids);

  -- 5. The Task rows and their history, children before parents.
  perform set_config('osubb.deleting_task_ids', v_ids::text, true);
  delete from public.task_candidates  where task_id = any (v_ids);
  delete from public.task_activity    where task_id = any (v_ids);
  delete from public.task_evaluations where task_id = any (v_ids);
  delete from public.task_assignments where task_id = any (v_ids);
  delete from public.tasks where id = any (v_ids) and parent_task_id is not null;
  delete from public.tasks where id = any (v_ids);
  perform set_config('osubb.deleting_task_ids', '', true);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Who receives points, and the Presence Task.
-- ---------------------------------------------------------------------------

-- 4a. The outcome for a set of Members, decided once for the Group (R54's
-- rule): the setter's standing on the Group is read once, each Member's in
-- one set-based pass -- never private.is_work_decider asked per entry. The
-- rule is is_work_decider's, with create_completed_task's own refusals
-- (an archived Group, the Group's Minimum Level, a Member no longer active)
-- read as not_awardable; event_presence_points.test.sql holds the two equal.
create function private.presence_points_outcomes(
  p_group_id   bigint,
  p_setter     uuid,
  p_has_points boolean,
  p_members    uuid[]
)
returns table (member_id uuid, no_points_reason text)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select grp.status, grp.min_level, grp.path
      from public.groups as grp
     where grp.id = p_group_id
  ),
  setter as (
    select role.level,
           exists (select 1 from public.group_members as gm, target
                    where gm.member_id = profile.id
                      and target.path @> array[gm.group_id]
                      and gm.group_role = 'manager') as manages,
           exists (select 1 from public.group_members as gm, target
                    where gm.member_id = profile.id
                      and target.path @> array[gm.group_id]
                      and gm.group_role = 'responsible') as responsible
      from public.profiles as profile
      join public.roles as role on role.id = profile.role
     where profile.id = p_setter
       and profile.status = 'activ'
  ),
  given as (
    select distinct given.id
      from unnest(p_members) as given (id)
     where given.id is not null
  ),
  member as (
    select given.id,
           profile.role,
           profile.status,
           role.level,
           -- A Group Manager or Responsible of the Group (from any ancestor):
           -- a Responsible's points never reach them (private.group_role_of).
           exists (select 1 from public.group_members as gm, target
                    where gm.member_id = given.id
                      and target.path @> array[gm.group_id]
                      and gm.group_role in ('manager', 'responsible')) as leads
      from given
      left join public.profiles as profile on profile.id = given.id
      left join public.roles as role on role.id = profile.role
  )
  select member.id,
         case
           when not coalesce(p_has_points, false) then 'no_points_set'
           when member.id = p_setter then 'set_by_you'
           when member.role in ('bc', 'moderator') then 'bc_or_moderator'
           when setter.level is null
                or member.status is distinct from 'activ'
                or target.status is distinct from 'active'
                or member.level < target.min_level
                or not (setter.level >= 6
                        or setter.manages
                        or (setter.responsible and not member.leads))
             then 'not_awardable'
         end
    from member
    left join setter on true
    left join target on true;
$$;

comment on function private.presence_points_outcomes(bigint, uuid, boolean, uuid[]) is
  'R67 decision 15 (#1240): for each Member of p_members, null when p_setter can give them a completed Task in Group p_group_id, else the first reason that applies -- no_points_set (p_has_points false), set_by_you, bc_or_moderator, not_awardable (private.is_work_decider''s rule -- a live setter at level 6 or more, a Group Manager on its path, or a Group Responsible on it for a Member who leads none of it -- plus an archived Group, the Group''s Minimum Level and a Member no longer active). Decided once for the Group in one set-based read. Granted to nobody.';
revoke execute on function private.presence_points_outcomes(bigint, uuid, boolean, uuid[]) from public, anon, authenticated, service_role;

-- 4b. Who still owes the Form: present, not taken off, not sent, active.
create function private.presence_form_owed(p_event_id bigint)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(entry.member_id order by entry.member_id), '{}'::uuid[])
    from public.event_presence_entries as entry
    join public.profiles as profile
      on profile.id = entry.member_id and profile.status = 'activ'
   where entry.event_id = p_event_id
     and entry.form_sent_at is null
     and entry.removed_at is null;
$$;

comment on function private.presence_form_owed(bigint) is
  'R67 decisions 18 and 21 (#1240): the active Members present at an Event (an entry not taken off the list) who have not sent its Form -- those a reopening serves and the change of points'' confirmation counts. Granted to nobody.';
revoke execute on function private.presence_form_owed(bigint) from public, anon, authenticated, service_role;

-- 4c. One Presence Task: the Event's Group and Campaign, its title after
-- "Prezență: " cut to 240 as "Anulat: " is, deadline now, written as the
-- setter, and its 'created' row naming the Event (private.require_daily_cap
-- counts it toward nobody's task_create cap). The Event's Campaign is kept
-- even once closed (private.validate_task_campaign, through
-- osubb.presence_task_campaign): the Event was approved in it.
create function private.create_presence_task(
  p_event      public.events,
  p_setter     uuid,
  p_member     uuid,
  p_difficulty integer,
  p_rating     integer
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
begin
  perform set_config('osubb.presence_task_campaign', coalesce(p_event.campaign_id::text, ''), true);
  v_task := private.create_completed_task_effect(
    p_setter, p_member, p_event.group_id,
    case when char_length(p_event.title) <= 230
         then 'Prezență: ' || p_event.title
         else 'Prezență: ' || rtrim(left(p_event.title, 229)) || '…' end,
    null, p_event.campaign_id, '[]'::jsonb, p_difficulty, p_rating,
    'Prezență confirmată prin formularul evenimentului.',
    jsonb_build_object('presence_event_id', p_event.id));
  perform set_config('osubb.presence_task_campaign', '', true);
  return v_task.id;
end;
$$;

comment on function private.create_presence_task(public.events, uuid, uuid, integer, integer) is
  'R67 decision 15 (#1240): writes one Member''s Presence Task through private.create_completed_task_effect with p_setter (points_set_by) as its actor -- the Event''s Group and Campaign (a closed Campaign kept), the title "Prezență: <the Event''s title>" cut to 240 with an ellipsis, deadline now, the app''s evaluation note, and a ''created'' row naming the Event (details.presence_event_id), which no task_create cap counts. Returns the Task''s id. Granted to nobody.';
revoke execute on function private.create_presence_task(public.events, uuid, uuid, integer, integer) from public, anon, authenticated, service_role;

-- 4d. Settling the entries whose Form is sent against the points: on sending
-- (one Member, p_on_send) and on every change of the points (everyone).
create function private.settle_event_presence(
  p_event      public.events,
  p_difficulty integer,
  p_rating     integer,
  p_setter     uuid,
  p_members    uuid[],
  p_reason     text,
  p_actor      uuid,
  p_on_send    boolean
)
returns table (entry_member_id uuid, outcome text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_members  uuid[];
  v_row      record;
  v_task_id  bigint;
  v_member   uuid;
  v_taken    bigint[] := '{}'::bigint[];
  v_points   integer;
  v_phrase   text;
  v_body     text;
begin
  -- 1. The entries: the Form sent, still on the list, a live Member; p_members
  --    narrows them (the sender alone). A deactivated Member's entry is left
  --    as it stands.
  select coalesce(array_agg(entry.member_id order by entry.member_id), '{}'::uuid[])
    into v_members
    from public.event_presence_entries as entry
    join public.profiles as profile
      on profile.id = entry.member_id and profile.status = 'activ'
   where entry.event_id = p_event.id
     and entry.form_sent_at is not null
     and entry.removed_at is null
     and (p_members is null or entry.member_id = any (p_members));
  if cardinality(v_members) = 0 then
    return;
  end if;

  -- 2. The locks: their Tasks first, id order, then their entries -- a Task
  --    before its entry, as the Tracker's delete_task takes them.
  perform 1
     from public.tasks as task
    where task.id in (select entry.task_id
                        from public.event_presence_entries as entry
                       where entry.event_id = p_event.id
                         and entry.member_id = any (v_members)
                         and entry.task_id is not null)
    order by task.id
      for no key update;
  perform 1
     from public.event_presence_entries as entry
    where entry.event_id = p_event.id
      and entry.member_id = any (v_members)
    order by entry.member_id
      for update;

  -- 3. A change tells each Member once, below, with its reason; evaluate_task's
  --    own "Task evaluat" is for a Form just sent.
  if not coalesce(p_on_send, false) then
    perform set_config('osubb.evaluation_notice', 'off', true);
  end if;
  if p_difficulty is not null then
    select level.base_points * public.rating_mult(p_rating) into v_points
      from public.task_difficulty_levels as level
     where level.level = p_difficulty;
    v_phrase := case when abs(v_points) = 1 then v_points || ' punct'
                     when abs(v_points) = 0 or abs(v_points) % 100 between 1 and 19 then v_points || ' puncte'
                     else v_points || ' de puncte' end
                || ' (dificultate ' || p_difficulty || ', calificativ ' || p_rating || ')';
  end if;

  -- 4. Each entry against the outcome decided once for the Group, and the
  --    Evaluation its Task stands on (none once the Tracker reopened it).
  for v_row in
    select entry.member_id, entry.task_id, decided.no_points_reason as reason,
           evaluation.id as evaluation_id, evaluation.difficulty, evaluation.rating,
           evaluation.points, assignment.member_id as credited
      from public.event_presence_entries as entry
      join private.presence_points_outcomes(p_event.group_id, p_setter, p_difficulty is not null, v_members) as decided
        on decided.member_id = entry.member_id
      left join public.task_evaluations as evaluation
        on evaluation.task_id = entry.task_id
       and evaluation.source = 'command'
       and evaluation.reversed_at is null
       and evaluation.outcome = 'completed'
      left join public.task_assignments as assignment
        on assignment.id = evaluation.assignment_id
     where entry.event_id = p_event.id
       and entry.member_id = any (v_members)
       -- Read again under the locks: the Tracker's delete of a Presence Task
       -- that won the Task's lock has taken its entry off the list.
       and entry.removed_at is null
     order by entry.member_id
  loop
    entry_member_id := v_row.member_id;
    if v_row.reason is null and v_row.task_id is null then
      -- Points added (or the Form just sent): the Task.
      v_task_id := private.create_presence_task(p_event, p_setter, v_row.member_id, p_difficulty, p_rating);
      update public.event_presence_entries as entry
         set task_id = v_task_id, no_points_reason = null
       where entry.event_id = p_event.id and entry.member_id = v_row.member_id;
      outcome := 'added';
      v_body := 'Ai primit ' || v_phrase || '.';
    elsif v_row.reason is null and v_row.evaluation_id is not null
          and (v_row.difficulty, v_row.rating) is distinct from (p_difficulty, p_rating) then
      -- Points changed: reversed as reopen_task reverses them, and a new
      -- Evaluation on the same Task, without returning it to work.
      update public.task_evaluations
         set reversed_at     = now(),
             reversed_by     = p_actor,
             reversal_reason = p_reason
       where id = v_row.evaluation_id;
      insert into public.points_ledger (member_id, delta, reason, task_id, evaluation_id)
      values (v_row.credited, -v_row.points, 'task_reversal', v_row.task_id, v_row.evaluation_id);
      perform private.open_task_assignment(v_row.task_id, v_row.member_id, p_setter, 'reopen');
      perform private.evaluate_task(v_row.task_id, 'completed', p_difficulty, p_rating, p_reason, p_setter);
      outcome := 'changed';
      v_body := 'Acum ai ' || v_phrase || '.';
    elsif v_row.reason is not null and v_row.evaluation_id is not null then
      -- Points taken off, or no longer for this Member: the Task goes with its
      -- points (below), the entry keeps the reason.
      update public.event_presence_entries as entry
         set task_id = null, no_points_reason = v_row.reason
       where entry.event_id = p_event.id and entry.member_id = v_row.member_id;
      v_taken := v_taken || v_row.task_id;
      outcome := 'taken';
      v_body := 'Punctele tale au fost retrase.';
    elsif v_row.reason is not null and v_row.task_id is null then
      update public.event_presence_entries as entry
         set no_points_reason = v_row.reason
       where entry.event_id = p_event.id and entry.member_id = v_row.member_id
         and entry.no_points_reason is distinct from v_row.reason;
      outcome := 'none';
      v_body := null;
    else
      -- The same points on a standing Task, or a Task the Tracker reopened
      -- (its points are the Tracker's now): left as it is.
      outcome := 'kept';
      v_body := null;
    end if;
    if v_body is not null and not coalesce(p_on_send, false) then
      perform private.notify(array[v_row.member_id], 'event'::public.noti_kind,
        'Punctaj de prezență schimbat: ' || p_event.title,
        v_body || ' Motiv: ' || p_reason,
        null, 'event:' || p_event.id::text || ':presence_points', p_actor,
        '/calendar?event=' || p_event.id::text);
    end if;
    return next;
  end loop;

  -- 5. The Tasks taken off, with their points, as delete_task(..., true)
  --    deletes them; their entries were detached above, so they stay on the
  --    list.
  if cardinality(v_taken) > 0 then
    perform 1 from private.delete_tasks_effect(v_taken, p_actor, p_reason);
  end if;
  perform set_config('osubb.evaluation_notice', '', true);
end;
$$;

comment on function private.settle_event_presence(public.events, integer, integer, uuid, uuid[], text, uuid, boolean) is
  'R67 decisions 15, 18 and 20 (#1240): settles the entries of an Event whose Form is sent (not taken off the list, a live Member; p_members narrows them) against the points p_difficulty/p_rating set by p_setter, the outcome decided once for the Group (private.presence_points_outcomes). Per entry: a Task where there is none and points are due (private.create_presence_task; ''added''); a standing Task whose points differ reversed as reopen_task reverses one (the trio by p_actor with p_reason, a task_reversal ledger row) and evaluated again on the same Task as p_setter, without returning it to work (''changed''); a standing Task no longer due deleted with its points through private.delete_tasks_effect, the entry detached first so it stays on the list, its reason kept (''taken''); the reason written where no Task is (''none''); else left alone (''kept'', the same points, or a Task the Tracker reopened). Locks the Tasks (FOR NO KEY UPDATE, id order) before the entries. On sending (p_on_send) evaluate_task''s "Task evaluat" is the Member''s notice; on a change it is turned off (osubb.evaluation_notice) and each added, changed or taken Member gets one "Punctaj de prezență schimbat" Notification carrying p_reason. Returns each entry''s outcome. Granted to nobody.';
revoke execute on function private.settle_event_presence(public.events, integer, integer, uuid, uuid[], text, uuid, boolean) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. The Event's Form and code. Every body below is rebuilt from
-- 20261203011827_event_presence.sql (#1239), its latest definition, and
-- changes only in the blocks marked #1240.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.send_form_response_impl(p_instance_id bigint, p_answers jsonb, p_via_kind text, p_via_id bigint)
 RETURNS public.form_responses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor     uuid := (select auth.uid());
  v_answers   jsonb;
  v_role      public.member_role;
  v_instance  public.form_instances%rowtype;
  v_item_kind text;
  v_item_id   bigint;
  v_item      public.announcements%rowtype;
  v_resource  public.resources%rowtype;
  v_label     text;
  v_single    boolean;
  v_answer    jsonb;
  v_question  public.form_questions%rowtype;
  v_options   bigint[];
  v_missing   bigint;
  v_response  public.form_responses%rowtype;
  -- #1239: the Event whose Presence carries the instance.
  v_event_id  bigint;
  -- #1240: the Event and its Presence, for the Task.
  v_event     public.events%rowtype;
  v_presence  public.event_presence%rowtype;
begin
  -- 1. Malformed for every caller.
  if p_instance_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form_instance';
  end if;
  if (p_via_kind is null) <> (p_via_id is null)
     or (p_via_kind is not null and p_via_kind not in ('announcement', 'resource')) then
    raise sqlstate 'PT400' using message = 'invalid_via';
  end if;
  v_answers := private.normalize_form_answers(p_answers);

  -- 2. A live Member with organization claims, the Profile held FOR SHARE so
  -- the Role recorded is the one they hold when the Response lands. Anyone
  -- else cannot answer any instance: not found.
  if v_actor is null or not coalesce(public.auth_is_member(), false) then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  select profile.role into v_role
    from public.profiles as profile
   where profile.id = v_actor
     and profile.status = 'activ'
     for share;
  if not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;

  -- 3. The instance and the item it is answered through: a separate
  -- instance's one item, an Announcement or a Resource (p_via, when given,
  -- must be it); a single instance's p_via.
  select * into v_instance from public.form_instances where id = p_instance_id;
  if not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  v_single := v_instance.group_id is null;
  if v_single then
    v_item_kind := p_via_kind;
    v_item_id := p_via_id;
  else
    -- #1239: a separate instance may be an Event's, which takes no p_via.
    select presence.event_id into v_event_id
      from public.event_presence as presence
     where presence.form_instance_id = v_instance.id;
    if v_event_id is not null then
      if p_via_id is not null then
        raise sqlstate 'PT404' using message = 'form_instance_not_found';
      end if;
    else
      select 'announcement', announcement.id into v_item_kind, v_item_id
        from public.announcements as announcement
       where announcement.form_instance_id = v_instance.id;
      if v_item_id is null then
        select 'resource', resource.id into v_item_kind, v_item_id
          from public.resources as resource
         where resource.form_instance_id = v_instance.id;
      end if;
      if v_item_id is null and v_instance.closed_at is null then
        raise sqlstate 'PT404' using message = 'form_instance_not_found';
      end if;
      if p_via_id is not null
         and (p_via_id is distinct from v_item_id or p_via_kind is distinct from v_item_kind) then
        raise sqlstate 'PT404' using message = 'form_instance_not_found';
      end if;
    end if;
  end if;

  -- 4. The locks, in placing's order: the item, the Form, the instance.
  if v_item_id is not null then
    if v_item_kind = 'resource' then
      select * into v_resource from public.resources where id = v_item_id for share;
    else
      select * into v_item from public.announcements where id = v_item_id for share;
    end if;
  end if;
  -- #1239: an Event's instance locks the Event (Presence's lock order).
  if v_event_id is not null then
    perform 1 from public.events as event where event.id = v_event_id for share;
  end if;
  perform 1 from public.forms as form where form.id = v_instance.form_id for share;
  select * into v_instance from public.form_instances where id = p_instance_id for share;

  -- 5. State and reach, under the locks. A closed instance takes no answer;
  -- the item must carry this instance and the caller read it; a Cerere de
  -- aprobare not yet approved, or answers stopped by its managers, take
  -- none either. A Resource has no approval state.
  if v_instance.closed_at is not null then
    raise sqlstate 'PT409' using message = 'form_closed';
  end if;
  -- #1239: an Event's instance answers to Presence instead.
  if v_event_id is not null then
    perform private.require_presence_form_open(v_event_id, v_instance.id, v_actor);
    if v_instance.answers_stopped_at is not null then
      raise sqlstate 'PT409' using message = 'form_closed';
    end if;
  elsif v_item_kind = 'resource' then
    if v_resource.id is null
       or v_resource.form_instance_id is distinct from v_instance.id
       or not coalesce(private.can_read_resource(v_resource.group_id, v_resource.min_level, v_actor), false) then
      raise sqlstate 'PT404' using message = 'form_instance_not_found';
    end if;
    if v_instance.answers_stopped_at is not null then
      raise sqlstate 'PT409' using message = 'form_closed';
    end if;
    v_label := v_resource.title;
  else
    if v_item.id is null
       or v_item.form_instance_id is distinct from v_instance.id
       or not coalesce(private.can_read_announcement(v_item.group_id, v_item.audience, v_item.min_level,
                                                     v_item.created_by, v_item.kind, v_item.deadline), false)
       or not (v_item.approval_status = 'approved'
               or v_item.created_by = v_actor
               or private.caller_level() >= 6) then
      raise sqlstate 'PT404' using message = 'form_instance_not_found';
    end if;
    if v_item.approval_status <> 'approved' or v_instance.answers_stopped_at is not null then
      raise sqlstate 'PT409' using message = 'form_closed';
    end if;
    v_label := v_item.title;
  end if;

  -- 6. Once (decision 3).
  if exists (select 1 from public.form_responses as response
              where response.instance_id = v_instance.id
                and response.member_id = v_actor) then
    raise sqlstate 'PT409' using message = 'form_already_answered';
  end if;

  -- 7. The answers against the Form's questions.
  for v_answer in select value from jsonb_array_elements(v_answers) loop
    select * into v_question
      from public.form_questions as question
     where question.id = (v_answer->>'question_id')::bigint
       and question.form_id = v_instance.form_id;
    if not found then
      raise sqlstate 'PT400' using message = 'invalid_answers',
        detail = 'question_id=' || (v_answer->>'question_id');
    end if;
    v_options := array(select jsonb_array_elements_text(v_answer->'option_ids')::bigint);
    if (v_question.type in ('short_text', 'long_text') and v_answer->>'text' is null)
       or (v_question.type = 'single_choice' and cardinality(v_options) <> 1)
       or (v_question.type = 'multiple_choice' and cardinality(v_options) = 0)
       or (v_question.type = 'scale' and v_answer->>'scale' is null)
       or exists (select 1 from unnest(v_options) as chosen (id)
                   where not exists (select 1 from public.form_question_options as option
                                      where option.id = chosen.id
                                        and option.question_id = v_question.id)) then
      raise sqlstate 'PT400' using message = 'invalid_answers', detail = 'question_id=' || v_question.id;
    end if;
    if v_question.type = 'short_text' and char_length(v_answer->>'text') > 400 then
      raise sqlstate 'PT400' using message = 'answer_too_long', detail = 'question_id=' || v_question.id;
    end if;
  end loop;

  select question.id into v_missing
    from public.form_questions as question
   where question.form_id = v_instance.form_id
     and question.required
     and not exists (select 1 from jsonb_array_elements(v_answers) as given (value)
                      where (given.value->>'question_id')::bigint = question.id)
   order by question.position
   limit 1;
  if v_missing is not null then
    raise sqlstate 'PT400' using message = 'answer_required', detail = 'question_id=' || v_missing;
  end if;

  -- 8. Write the Response and its answers. A concurrent send by the same
  -- Member that passed step 6 meets the unique key and hears the same reason.
  begin
    insert into public.form_responses
      (instance_id, member_id, role_at, groups_at, via_announcement_id, via_resource_id, via_label)
    values
      (v_instance.id, v_actor, v_role,
       case when v_single then private.form_response_groups(v_actor) end,
       case when v_single and v_item_kind = 'announcement' then v_item.id end,
       case when v_single and v_item_kind = 'resource' then v_resource.id end,
       case when v_single then left(v_label, 240) end)
    returning * into v_response;
  exception when unique_violation then
    raise sqlstate 'PT409' using message = 'form_already_answered';
  end;

  insert into public.form_answers (response_id, question_id, text, scale)
  select v_response.id, (given.value->>'question_id')::bigint, given.value->>'text', (given.value->>'scale')::integer
    from jsonb_array_elements(v_answers) as given (value)
   where given.value->>'text' is not null or given.value->>'scale' is not null;

  insert into public.form_answers (response_id, question_id, option_id)
  select v_response.id, (given.value->>'question_id')::bigint, chosen.id::bigint
    from jsonb_array_elements(v_answers) as given (value),
         jsonb_array_elements_text(given.value->'option_ids') as chosen (id);

  -- #1239: the Presence entry records the Form sent (#1240 gives its Task here).
  if v_event_id is not null then
    update public.event_presence_entries
       set form_sent_at = v_response.sent_at
     where event_id = v_event_id
       and member_id = v_actor;
    -- #1240 (R67 decision 15): in the same transaction, the completed Task
    -- with the points set in advance, written as whoever set them, or the
    -- reason there is none, kept on the entry (private.settle_event_presence).
    -- The Event is held FOR SHARE since step 4, so a change of the points
    -- waits for this Response or is already in what is read here.
    select * into v_event from public.events where id = v_event_id;
    select * into v_presence from public.event_presence where event_id = v_event_id;
    perform 1
       from private.settle_event_presence(v_event, v_presence.difficulty, v_presence.rating,
                                          v_presence.points_set_by, array[v_actor], null, null, true);
  end if;

  return v_response;
end;
$function$;

CREATE OR REPLACE FUNCTION private.require_presence_form_open(p_event_id bigint, p_instance_id bigint, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
begin
  -- The Event the caller reads (events_read's rule), still carrying this
  -- instance; else it is no instance of theirs.
  select * into v_event from public.events as event where event.id = p_event_id;
  select * into v_presence from public.event_presence as presence where presence.event_id = p_event_id;
  if v_event.id is null
     or v_presence.form_instance_id is distinct from p_instance_id
     or not private.can_read_event(v_event.group_id, v_event.min_level, p_actor)
     or not (v_event.approval_status = 'approved'
             or v_event.created_by = p_actor
             or coalesce(private.actor_level(p_actor), -1) >= 6) then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  -- Decision 17: only a Member who gave the code answers.
  -- #1240 (R67 decision 21): a Member taken off the list has no entry.
  if not exists (select 1 from public.event_presence_entries as entry
                  where entry.event_id = p_event_id
                    and entry.member_id = p_actor
                    and entry.removed_at is null) then
    raise sqlstate 'PT409' using message = 'presence_required';
  end if;
  -- Until the end of the day after the Event (form_open_until), and only
  -- while it stands approved.
  if now() > v_presence.form_open_until or v_event.approval_status <> 'approved' then
    raise sqlstate 'PT409' using message = 'form_closed';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION private.form_instance_view_impl(p_instance_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor      uuid := (select auth.uid());
  v_live       boolean;
  v_instance   public.form_instances%rowtype;
  v_form       public.forms%rowtype;
  v_reads      boolean;
  v_items      jsonb;
  v_open       boolean;
  v_resources  jsonb;
  -- #1239
  v_events     jsonb;
  v_event_open boolean;
  v_own        jsonb;
  v_can        boolean;
begin
  v_live := v_actor is not null
            and coalesce(public.auth_is_member(), false)
            and private.actor_level() is not null;
  select * into v_instance from public.form_instances where id = p_instance_id;
  if not v_live or not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  select * into v_form from public.forms where id = v_instance.form_id;

  v_reads := private.can_read_form_responses(v_instance.id);

  -- The items carrying it now that the caller reads (announcements_read's
  -- rule), and whether one of them takes answers: approved.
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind',            'announcement',
           'id',              announcement.id,
           'title',           announcement.title,
           'group_id',        announcement.group_id,
           'approval_status', announcement.approval_status)
         order by announcement.id), '[]'::jsonb),
         coalesce(bool_or(announcement.approval_status = 'approved'), false)
    into v_items, v_open
    from public.announcements as announcement
   where announcement.form_instance_id = v_instance.id
     and private.can_read_announcement(announcement.group_id, announcement.audience, announcement.min_level,
                                       announcement.created_by, announcement.kind, announcement.deadline)
     and (announcement.approval_status = 'approved'
          or announcement.created_by = v_actor
          or private.caller_level() >= 6);

  -- #1237: the Resources carrying it that the caller reads; a Resource has
  -- no approval state (approval_status null) and takes answers while read.
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind',            'resource',
           'id',              resource.id,
           'title',           resource.title,
           'group_id',        resource.group_id,
           'approval_status', null)
         order by resource.id), '[]'::jsonb)
    into v_resources
    from public.resources as resource
   where resource.form_instance_id = v_instance.id
     and private.can_read_resource(resource.group_id, resource.min_level, v_actor);
  v_open := v_open or v_resources <> '[]'::jsonb;
  v_items := v_items || v_resources;

  -- #1239: an Event carrying it through Presence is an item too (events_read's
  -- rule); it takes the caller's answers once they are present, while the
  -- Form's window lasts.
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind',            'event',
           'id',              event.id,
           'title',           event.title,
           'group_id',        event.group_id,
           'approval_status', event.approval_status,
           'form_open_until', presence.form_open_until,
           'present',         entry.member_id is not null)
         order by event.id), '[]'::jsonb),
         coalesce(bool_or(event.approval_status = 'approved'
                          and entry.member_id is not null
                          and now() <= presence.form_open_until), false)
    into v_events, v_event_open
    from public.event_presence as presence
    join public.events as event on event.id = presence.event_id
    left join public.event_presence_entries as entry
      on entry.event_id = presence.event_id and entry.member_id = v_actor
     -- #1240 (R67 decision 21): a Member taken off the list is not present.
     and entry.removed_at is null
   where presence.form_instance_id = v_instance.id
     and private.can_read_event(event.group_id, event.min_level, v_actor)
     and (event.approval_status = 'approved'
          or event.created_by = v_actor
          or private.caller_level() >= 6);
  v_open := v_open or v_event_open;
  v_items := v_items || v_events;

  select jsonb_build_object(
           'id',      response.id,
           'sent_at', response.sent_at,
           'role_at', response.role_at,
           'answers', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'question_id', grouped.question_id,
                       'text',        grouped.text,
                       'scale',       grouped.scale,
                       'option_ids',  grouped.option_ids)
                     order by grouped.question_id)
                from (select answer.question_id,
                             max(answer.text) as text,
                             max(answer.scale) as scale,
                             coalesce(array_agg(answer.option_id order by answer.option_id)
                                        filter (where answer.option_id is not null), '{}'::bigint[]) as option_ids
                        from public.form_answers as answer
                       where answer.response_id = response.id
                       group by answer.question_id) as grouped), '[]'::jsonb))
    into v_own
    from public.form_responses as response
   where response.instance_id = v_instance.id
     and response.member_id = v_actor;

  if not (v_reads or v_own is not null or v_items <> '[]'::jsonb) then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;

  v_can := v_own is null
           and v_open
           and v_instance.closed_at is null
           and v_instance.answers_stopped_at is null;

  return jsonb_build_object(
    'instance', jsonb_build_object(
      'id',                 v_instance.id,
      'form_id',            v_instance.form_id,
      'label',              v_instance.label,
      'group_id',           v_instance.group_id,
      'closed_at',          v_instance.closed_at,
      'answers_stopped_at', v_instance.answers_stopped_at,
      'created_at',         v_instance.created_at),
    'form', jsonb_build_object(
      'id',            v_form.id,
      'title',         v_form.title,
      'description',   v_form.description,
      'instance_mode', v_form.instance_mode),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',              question.id,
               'position',        question.position,
               'type',            question.type,
               'text',            question.text,
               'required',        question.required,
               'scale_min_label', question.scale_min_label,
               'scale_max_label', question.scale_max_label,
               -- The earlier wording, for the results' mark (decision 10).
               'reworded', case when v_reads then coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'field', change.field, 'previous_text', change.previous_text,
                           'changed_at', change.changed_at)
                         order by change.changed_at, change.id)
                    from public.form_wording_changes as change
                   where change.question_id = question.id), '[]'::jsonb) end,
               'options', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'id',       option.id,
                           'position', option.position,
                           'label',    option.label,
                           'reworded', case when v_reads then coalesce((
                              select jsonb_agg(jsonb_build_object(
                                       'field', change.field, 'previous_text', change.previous_text,
                                       'changed_at', change.changed_at)
                                     order by change.changed_at, change.id)
                                from public.form_wording_changes as change
                               where change.option_id = option.id), '[]'::jsonb) end)
                         order by option.position)
                    from public.form_question_options as option
                   where option.question_id = question.id), '[]'::jsonb))
             order by question.position)
        from public.form_questions as question
       where question.form_id = v_form.id), '[]'::jsonb),
    'items',              v_items,
    'can_answer',         v_can,
    'can_read_responses', v_reads,
    'can_manage_answers', v_reads and v_instance.closed_at is null,
    'response_count',     case when v_reads then (select count(*) from public.form_responses as response
                                                   where response.instance_id = v_instance.id) end,
    'own_response',       v_own);
end;
$function$;

CREATE OR REPLACE FUNCTION private.give_presence_code_impl(p_event_id bigint, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor    uuid;
  v_code     text := btrim(p_code);
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
  v_entry    public.event_presence_entries%rowtype;
  v_secret   bytea;
  v_step     bigint;
  v_misses   integer;
begin
  -- 1. Malformed for every caller: six digits, nothing else.
  if v_code is null or v_code !~ '^[0-9]{6}$' then
    raise sqlstate 'PT400' using message = 'invalid_presence_code';
  end if;

  -- 2. A live Member, the Event held FOR SHARE (a first code and an edit that
  --    started_at forbids serialize on it), read as events_read reads it. A
  --    hidden Event is a missing one.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end;
  select * into v_event from public.events as event where event.id = p_event_id for share;
  if not found then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  perform 1 from public.profiles as profile
    where profile.id = v_actor and profile.status = 'activ' for share of profile;
  if not found
     or not private.can_read_event(v_event.group_id, v_event.min_level, v_actor)
     or (v_event.approval_status <> 'approved'
         and v_event.created_by is distinct from v_actor
         and coalesce(private.actor_level(v_actor), -1) < 6) then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  select * into v_presence
    from public.event_presence as presence
   where presence.event_id = p_event_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;

  -- 3. Given once: a second call changes nothing and says so.
  select * into v_entry
    from public.event_presence_entries as entry
   where entry.event_id = p_event_id
     and entry.member_id = v_actor;
  if found then
    -- #1240 (R67 decision 21): a Member taken off the list gives the code
    -- no more at this Event.
    if v_entry.removed_at is not null then
      raise sqlstate 'PT409' using message = 'presence_removed';
    end if;
    return to_jsonb(v_entry)
           || jsonb_build_object('form_instance_id', v_presence.form_instance_id,
                                 'form_open_until', v_presence.form_open_until,
                                 'already_present', true);
  end if;

  -- 4. When a code is taken: the code's window, extended by one step at its
  --    end so the last number shown is still accepted.
  if v_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;
  if v_event.approval_status <> 'approved' then
    raise sqlstate 'PT409' using message = 'event_not_approved';
  end if;
  if v_presence.stopped_at is not null then
    raise sqlstate 'PT409' using message = 'presence_stopped';
  end if;
  if not tstzrange(lower(private.presence_code_window(v_event.starts_at, v_event.ends_at)),
                   upper(private.presence_code_window(v_event.starts_at, v_event.ends_at)) + interval '30 seconds',
                   '[]') @> now() then
    raise sqlstate 'PT409' using message = 'presence_not_open';
  end if;

  -- 5. The wrong-code limit: ten in any hour, per Member and Event. One
  --    attempt at a time per Member and Event, so the count is exact.
  perform pg_advisory_xact_lock(hashtext('presence_code:' || p_event_id::text), hashtext(v_actor::text));
  select count(*) into v_misses
    from private.presence_code_misses as miss
   where miss.event_id = p_event_id
     and miss.member_id = v_actor
     and miss.missed_at > now() - interval '1 hour';
  if v_misses >= 10 then
    raise sqlstate 'PT409' using message = 'rate_limited',
      detail = 'presence_code: at most 10 wrong codes per Member and Event in any hour';
  end if;

  -- 6. The current number or the one before it.
  select secret.secret into v_secret
    from private.event_presence_secrets as secret
   where secret.event_id = p_event_id;
  v_step := floor(extract(epoch from now()) / 30)::bigint;
  if v_code is distinct from private.presence_code_at(v_secret, p_event_id, v_step)
     and v_code is distinct from private.presence_code_at(v_secret, p_event_id, v_step - 1) then
    -- A miss is kept, so it is not raised: the refusal reaches the client as
    -- a raised PT409 would (status 409, the same body), and the transaction
    -- commits the miss. Nothing of the code typed is kept.
    insert into private.presence_code_misses (event_id, member_id) values (p_event_id, v_actor);
    perform set_config('response.status', '409', true);
    return jsonb_build_object('code', 'PT409', 'message', 'presence_code_invalid',
                              'details', null, 'hint', null);
  end if;

  -- 7. Present: the entry, the first code's time, the misses forgotten.
  insert into public.event_presence_entries (event_id, member_id)
  values (p_event_id, v_actor)
  returning * into v_entry;
  if v_presence.started_at is null then
    update public.event_presence set started_at = v_entry.code_given_at where event_id = p_event_id;
  end if;
  delete from private.presence_code_misses as miss
   where miss.event_id = p_event_id
     and miss.member_id = v_actor;
  return to_jsonb(v_entry)
         || jsonb_build_object('form_instance_id', v_presence.form_instance_id,
                               'form_open_until', v_presence.form_open_until,
                               'already_present', false);
end;
$function$;

CREATE OR REPLACE FUNCTION private.approve_event_impl(p_id bigint, p_presence_difficulty integer DEFAULT NULL::integer, p_presence_rating integer DEFAULT NULL::integer)
 RETURNS public.events
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_row public.events%rowtype;
  v_group public.groups%rowtype;
  v_announce boolean;
  v_decider text;
begin
  -- #1239: the points' shape, malformed for every caller. No Form is named
  -- here (the Event's own is kept), so presence_form_required never applies.
  if (p_presence_difficulty is null) <> (p_presence_rating is null) then
    raise sqlstate 'PT400' using message = 'presence_points_incomplete';
  end if;
  if p_presence_difficulty is not null and (p_presence_difficulty < 1 or p_presence_difficulty > 10) then
    raise sqlstate 'PT400' using message = 'invalid_difficulty';
  end if;
  if p_presence_rating is not null and (p_presence_rating < 1 or p_presence_rating > 5) then
    raise sqlstate 'PT400' using message = 'invalid_rating';
  end if;
  v_actor := private.approval_decider();
  select * into v_row from public.events where id = p_id for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  perform private.require_approval_decider_locked(v_actor);
  -- A cancelled Event is history, whatever it waited for (I1).
  if v_row.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;
  if v_row.approval_status <> 'pending' then
    raise sqlstate 'PT409' using message = 'event_not_pending';
  end if;
  -- #1239: points given here need the Event's Presence and the right to add
  -- a completed Task in its Group, judged before anything is written.
  if p_presence_difficulty is not null then
    if not exists (select 1 from public.event_presence as presence where presence.event_id = p_id) then
      raise sqlstate 'PT404' using message = 'event_presence_not_found';
    end if;
    if not coalesce(private.can_award_in_group(v_row.group_id), false) then
      raise exception using errcode = '42501', message = 'presence_points_forbidden';
    end if;
    -- #1240 (R67 decision 18): after the first code the Tasks already given
    -- bear the points and their setter, so the points change only through
    -- set_event_presence_points, for everyone.
    if private.event_presence_started(p_id) then
      raise sqlstate 'PT409' using message = 'event_presence_started';
    end if;
  end if;
  select * into v_group from public.groups where id = v_row.group_id;
  v_announce := v_row.announce_on_approval;
  perform set_config('osubb.deciding_approval', 'on', true);
  update public.events
     set approval_status = 'approved', approval_decided_by = v_actor, approval_decided_at = now(),
         rejection_reason = null, announce_on_approval = false
   where id = p_id
   returning * into v_row;
  perform set_config('osubb.deciding_approval', 'off', true);
  -- #1239: the points are approved with the Event, by whoever approves it:
  -- the ones given here replace those set, and points that stand bear the
  -- approver as points_set_by.
  -- #1240: only before the first code; afterwards the setter stays the one
  -- the Tasks already given were written by.
  if p_presence_difficulty is not null then
    update public.event_presence
       set difficulty = p_presence_difficulty,
           rating = p_presence_rating,
           points_set_by = v_actor
     where event_id = p_id
       and started_at is null;
  else
    update public.event_presence
       set points_set_by = v_actor
     where event_id = p_id
       and difficulty is not null
       and started_at is null;
  end if;
  -- The Announcement the Event asked for, as the Event's author (the authorship
  -- stamp honours osubb.announcement_author), approved since BC inserts it,
  -- with its own fan-out -- and never "Anunț nou" to that author. Not once the
  -- Event has started: its Termen would be in the past (I1); the notice then.
  -- #1098 (R63): an all-day Event's Announcement has no Termen, so it is
  -- written while the Event lasts.
  if v_announce and (case when v_row.all_day then v_row.ends_at > now()
                          else v_row.starts_at > now() end) then
    perform set_config('osubb.announcement_author', v_row.created_by::text, true);
    -- R53: the Announcement records the Event it was written for.
    perform set_config('osubb.announcement_event', v_row.id::text, true);
    insert into public.announcements(title, body, group_id, audience, min_level, deadline, created_by)
      values (v_row.title,
              private.event_announcement_body(v_row.starts_at, v_row.ends_at, v_row.location, v_row.description,
                                                    v_row.all_day),
              v_row.group_id,
              case when v_group.is_organization then 'org' else 'local' end,
              v_row.min_level,
              -- #1098 (R63): the Termen is the start, except an all-day Event's.
              case when not v_row.all_day then v_row.starts_at end,
              v_row.created_by);
    perform set_config('osubb.announcement_author', '', true);
    perform set_config('osubb.announcement_event', '', true);
  else
    perform private.notify_event_created(v_row, v_row.created_by);
  end if;
  select profile.full_name into v_decider from public.profiles as profile where profile.id = v_actor;
  perform private.notify(array[v_row.created_by], 'event', 'Evenimentul tău a fost aprobat: ' || v_row.title,
    'Publicat de ' || coalesce(v_decider, 'BC') || '.', null,
    'approval:events:' || p_id::text || ':approved', v_actor, '/calendar?event=' || p_id::text);
  return v_row;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Opening the Form again (decision 21).
-- ---------------------------------------------------------------------------

-- 6a. The effect, shared with set_event_presence_points' p_reopen_form: one
-- more day for everyone who owes the Form, and one Notification each.
create function private.reopen_presence_form_effect(p_event public.events, p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owed  uuid[] := private.presence_form_owed(p_event.id);
  v_today date := (now() at time zone 'Europe/Bucharest')::date;
begin
  if cardinality(v_owed) = 0 then
    return 0;
  end if;
  -- The end of the next day, Romania's time.
  update public.event_presence
     set form_open_until  = ((v_today + 2)::timestamp) at time zone 'Europe/Bucharest',
         form_reopened_at = now()
   where event_id = p_event.id;
  perform private.notify(v_owed, 'event'::public.noti_kind,
    'Formular redeschis: ' || p_event.title,
    'Poți trimite formularul de prezență până la sfârșitul zilei de '
      || to_char(v_today + 1, 'DD.MM.YYYY') || '.',
    null, 'event:' || p_event.id::text || ':presence_form:reopened', p_actor,
    '/calendar?event=' || p_event.id::text);
  return cardinality(v_owed);
end;
$$;

comment on function private.reopen_presence_form_effect(public.events, uuid) is
  'R67 decision 21 (#1240): opens an Event''s Form again for those who owe it (private.presence_form_owed) -- form_open_until becomes the end of the next day (Romania''s time), form_reopened_at now -- and sends each of them one "Formular redeschis" Notification. Does nothing when nobody owes it. Returns how many owe it. The caller holds the Presence row. Granted to nobody.';
revoke execute on function private.reopen_presence_form_effect(public.events, uuid) from public, anon, authenticated, service_role;

-- 6b. reopen_presence_form ------------------------------------------------------
create function private.reopen_presence_form_impl(p_event_id bigint)
returns public.event_presence
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
begin
  -- 1. Nothing is malformed for everyone.
  -- 2. The Event's managers, the Event FOR NO KEY UPDATE.
  v_event := private.require_event_manager_locked(p_event_id);
  select * into v_presence
    from public.event_presence as presence
   where presence.event_id = p_event_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;
  -- 3. Once the window has passed, and only for someone who owes the Form.
  if now() <= v_presence.form_open_until then
    raise sqlstate 'PT409' using message = 'presence_form_open';
  end if;
  if cardinality(private.presence_form_owed(p_event_id)) = 0 then
    raise sqlstate 'PT409' using message = 'presence_form_not_owed';
  end if;
  -- 4. The effect.
  perform private.reopen_presence_form_effect(v_event, (select auth.uid()));
  select * into v_presence from public.event_presence where event_id = p_event_id;
  return v_presence;
end;
$$;

comment on function private.reopen_presence_form_impl(bigint) is
  'R67 (#1240): body of public.reopen_presence_form.';

create function public.reopen_presence_form(p_event_id bigint)
returns public.event_presence
language sql
security invoker
set search_path = ''
as $$
  select * from private.reopen_presence_form_impl(p_event_id);
$$;

comment on function public.reopen_presence_form(bigint) is
  'R67 decision 21 (#1240): an Event''s managers (private.can_manage_event) open its Form again once its window has passed, for every Member present who has not sent it -- they may send it until the end of the next day (Romania''s time) and each gets one "Formular redeschis" Notification. Can be repeated; never brings the Presence Code back; the 09:00 Reminder belongs to the first window only. 42501 calendar_manage_forbidden; PT404 event_not_found, event_presence_not_found; PT409 presence_form_open (the window has not passed), presence_form_not_owed (nobody owes it). Returns the Presence row.';

revoke execute on function private.reopen_presence_form_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.reopen_presence_form(bigint) from public, anon, authenticated, service_role;
grant execute on function private.reopen_presence_form_impl(bigint) to authenticated;
grant execute on function public.reopen_presence_form(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Changing the points for everyone (decisions 18 and 20).
-- ---------------------------------------------------------------------------

-- 7a. set_event_presence_points ---------------------------------------------------
create function private.set_event_presence_points_impl(
  p_event_id    bigint,
  p_difficulty  integer,
  p_rating      integer,
  p_reason      text,
  p_reopen_form boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select auth.uid());
  v_reason   text;
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
  v_counts   jsonb;
  v_reopened integer := 0;
begin
  -- 1. Malformed for every caller: the points' shape (no Form is named; the
  --    Event's own stays) and the reason.
  perform private.require_presence_points(0, p_difficulty, p_rating);
  if p_reason is null or p_reason !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'reason_required';
  end if;
  v_reason := regexp_replace(p_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  perform private.require_text_length('reason', v_reason, null, 2000);

  -- 2. The Event's managers, the Event FOR NO KEY UPDATE, then its Presence.
  v_event := private.require_event_manager_locked(p_event_id);
  select * into v_presence
    from public.event_presence as presence
   where presence.event_id = p_event_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;
  -- 3. Whoever may add a completed Task in the Event's Group (decision 15).
  if not coalesce(private.can_award_in_group(v_event.group_id), false) then
    raise exception using errcode = '42501', message = 'presence_points_forbidden';
  end if;
  -- 4. State.
  if v_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;

  -- 5. The points and their setter, then every sent Form settled against
  --    them, then (ticked) the Form opened again for those who owe it.
  update public.event_presence
     set difficulty    = p_difficulty,
         rating        = p_rating,
         points_set_by = case when p_difficulty is null then null else v_actor end
   where event_id = p_event_id
  returning * into v_presence;
  select jsonb_build_object(
           'added',     count(*) filter (where settled.outcome = 'added'),
           'changed',   count(*) filter (where settled.outcome = 'changed'),
           'taken',     count(*) filter (where settled.outcome = 'taken'),
           'unchanged', count(*) filter (where settled.outcome in ('kept', 'none')))
    into v_counts
    from private.settle_event_presence(v_event, p_difficulty, p_rating, v_presence.points_set_by,
                                       null, v_reason, v_actor, false) as settled;
  if coalesce(p_reopen_form, false) and now() > v_presence.form_open_until then
    v_reopened := private.reopen_presence_form_effect(v_event, v_actor);
  end if;
  select * into v_presence from public.event_presence where event_id = p_event_id;
  return v_counts || jsonb_build_object('reopened', v_reopened, 'presence', to_jsonb(v_presence));
end;
$$;

comment on function private.set_event_presence_points_impl(bigint, integer, integer, text, boolean) is
  'R67 (#1240): body of public.set_event_presence_points.';

create function public.set_event_presence_points(
  p_event_id    bigint,
  p_difficulty  integer,
  p_rating      integer,
  p_reason      text,
  p_reopen_form boolean default false
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.set_event_presence_points_impl(p_event_id, p_difficulty, p_rating, p_reason, p_reopen_form);
$$;

comment on function public.set_event_presence_points(bigint, integer, integer, text, boolean) is
  'R67 decisions 18 and 20 (#1240): an Event''s managers who may add a completed Task in its Group (private.can_award_in_group) change its Presence points for everyone, before or after the first code -- one Dificultate (1-10) and one Nota (1-5), or both null to take them off -- with a reason (at most 2000 characters), and become points_set_by. In one transaction every entry whose Form is sent is settled again against them (private.settle_event_presence): a Task added, its Evaluation reversed and written again on the same Task, or the Task deleted with its points; who may receive points is judged again against the new setter and each no_points_reason rewritten; each Member added, changed or taken gets one Notification carrying the reason. Entries whose Form is not sent receive the new values when they send it. p_reopen_form, once the Form''s window has passed, opens it again for those who owe it (as public.reopen_presence_form; nothing when nobody does). PT400 presence_points_incomplete, invalid_difficulty, invalid_rating, reason_required, reason_too_long; 42501 calendar_manage_forbidden, presence_points_forbidden; PT404 event_not_found, event_presence_not_found; PT409 event_cancelled. Returns {added, changed, taken, unchanged, reopened, presence}.';

revoke execute on function private.set_event_presence_points_impl(bigint, integer, integer, text, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.set_event_presence_points(bigint, integer, integer, text, boolean) from public, anon, authenticated, service_role;
grant execute on function private.set_event_presence_points_impl(bigint, integer, integer, text, boolean) to authenticated;
grant execute on function public.set_event_presence_points(bigint, integer, integer, text, boolean) to authenticated;

-- 7b. The confirmation's numbers: what set_event_presence_points would do,
-- read under the same gate, writing nothing.
create function private.preview_event_presence_points_impl(
  p_event_id   bigint,
  p_difficulty integer,
  p_rating     integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select auth.uid());
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
  v_members  uuid[];
  v_counts   jsonb;
begin
  -- 1. Malformed for every caller.
  perform private.require_presence_points(0, p_difficulty, p_rating);
  -- 2. require_event_manager_locked's answers, without its locks.
  if v_actor is null or not coalesce(public.auth_is_member(), false)
     or private.actor_level(v_actor) is null then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  select * into v_event from public.events where id = p_event_id;
  if not found
     or private.actor_level(v_actor) < v_event.min_level
     or not private.can_read_event(v_event.group_id, v_event.min_level, v_actor) then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  if not private.can_manage_event(p_event_id) then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  select * into v_presence from public.event_presence where event_id = p_event_id;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;
  if not coalesce(private.can_award_in_group(v_event.group_id), false) then
    raise exception using errcode = '42501', message = 'presence_points_forbidden';
  end if;

  -- 3. settle_event_presence's outcomes, counted: the caller as the setter.
  select coalesce(array_agg(entry.member_id), '{}'::uuid[]) into v_members
    from public.event_presence_entries as entry
    join public.profiles as profile
      on profile.id = entry.member_id and profile.status = 'activ'
   where entry.event_id = p_event_id
     and entry.form_sent_at is not null
     and entry.removed_at is null;
  select jsonb_build_object(
           'members', count(*),
           'added',   count(*) filter (where decided.no_points_reason is null and entry.task_id is null),
           'changed', count(*) filter (where decided.no_points_reason is null and evaluation.id is not null
                                         and (evaluation.difficulty, evaluation.rating)
                                               is distinct from (p_difficulty, p_rating)),
           'taken',   count(*) filter (where decided.no_points_reason is not null and evaluation.id is not null),
           'without_points', count(*) filter (where decided.no_points_reason is not null))
    into v_counts
    from public.event_presence_entries as entry
    join private.presence_points_outcomes(v_event.group_id,
                                          case when p_difficulty is null then null else v_actor end,
                                          p_difficulty is not null, v_members) as decided
      on decided.member_id = entry.member_id
    left join public.task_evaluations as evaluation
      on evaluation.task_id = entry.task_id
     and evaluation.source = 'command'
     and evaluation.reversed_at is null
     and evaluation.outcome = 'completed'
   where entry.event_id = p_event_id
     and entry.member_id = any (v_members);

  return v_counts || jsonb_build_object(
    'current',         jsonb_build_object('difficulty', v_presence.difficulty, 'rating', v_presence.rating,
                                          'points_set_by', v_presence.points_set_by),
    'proposed',        jsonb_build_object('difficulty', p_difficulty, 'rating', p_rating),
    'form_open_until', v_presence.form_open_until,
    'form_closed',     now() > v_presence.form_open_until,
    'owed',            cardinality(private.presence_form_owed(p_event_id)));
end;
$$;

comment on function private.preview_event_presence_points_impl(bigint, integer, integer) is
  'R67 (#1240): body of public.preview_event_presence_points.';

create function public.preview_event_presence_points(
  p_event_id   bigint,
  p_difficulty integer,
  p_rating     integer
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.preview_event_presence_points_impl(p_event_id, p_difficulty, p_rating);
$$;

comment on function public.preview_event_presence_points(bigint, integer, integer) is
  'R67 decision 18 (#1240): the numbers for set_event_presence_points'' confirmation, under its gate and writing nothing -- with the caller as the new setter: members (Forms sent, on the list, active), added, changed, taken (a standing Task deleted with its points), without_points (no Task after the change); current {difficulty, rating, points_set_by} and proposed {difficulty, rating} (the page computes the points); form_open_until, form_closed (its window has passed) and owed (present Members who have not sent it, those **Redeschide formularul** would serve). PT400 presence_points_incomplete, invalid_difficulty, invalid_rating; 42501 calendar_manage_forbidden, presence_points_forbidden; PT404 event_not_found, event_presence_not_found.';

revoke execute on function private.preview_event_presence_points_impl(bigint, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function public.preview_event_presence_points(bigint, integer, integer) from public, anon, authenticated, service_role;
grant execute on function private.preview_event_presence_points_impl(bigint, integer, integer) to authenticated;
grant execute on function public.preview_event_presence_points(bigint, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Taking one Member off the list (decision 21).
-- ---------------------------------------------------------------------------
create function private.remove_event_presence_impl(p_event_id bigint, p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor   uuid := (select auth.uid());
  v_event   public.events%rowtype;
  v_task_id bigint;
  v_entry   public.event_presence_entries%rowtype;
  v_points  integer := 0;
begin
  -- 1. Malformed for every caller.
  if p_member_id is null then
    raise sqlstate 'PT400' using message = 'invalid_member';
  end if;
  -- 2. The Event's managers (BC and the Moderator among them), the Event FOR
  --    NO KEY UPDATE, then its Presence.
  v_event := private.require_event_manager_locked(p_event_id);
  perform 1 from public.event_presence as presence
   where presence.event_id = p_event_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;
  -- 3. The Member's Task before their entry. Under the Event's lock only the
  --    Tracker's delete can still change the entry, and it marks it removed.
  select entry.task_id into v_task_id
    from public.event_presence_entries as entry
   where entry.event_id = p_event_id and entry.member_id = p_member_id;
  if v_task_id is not null then
    perform 1 from public.tasks as task where task.id = v_task_id for no key update;
  end if;
  select * into v_entry
    from public.event_presence_entries as entry
   where entry.event_id = p_event_id and entry.member_id = p_member_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'presence_entry_not_found';
  end if;
  if v_entry.removed_at is not null then
    raise sqlstate 'PT409' using message = 'presence_removed';
  end if;

  -- 4. Off the list, then the Task with its points as delete_task(..., true)
  --    deletes it. Their Response stays.
  update public.event_presence_entries as entry
     set removed_at = now(), removed_by = v_actor, task_id = null
   where entry.event_id = p_event_id and entry.member_id = p_member_id;
  if v_entry.task_id is not null then
    select coalesce(sum(effect.points), 0)::integer into v_points
      from private.delete_tasks_effect(array[v_entry.task_id], v_actor, 'Scos din prezență') as effect;
  end if;
  -- One Notification naming the Event, in place of the delete's own.
  perform private.notify(array[p_member_id], 'event'::public.noti_kind,
    'Prezență retrasă: ' || v_event.title,
    case when v_entry.task_id is not null
         then 'Prezența ta la acest eveniment a fost retrasă, împreună cu taskul și punctele lui.'
         else 'Prezența ta la acest eveniment a fost retrasă.' end,
    null, 'event:' || p_event_id::text || ':presence_removed', v_actor,
    '/calendar?event=' || p_event_id::text);

  return jsonb_build_object('member_id', p_member_id,
                            'task_deleted', v_entry.task_id is not null,
                            'points_reversed', v_points);
end;
$$;

comment on function private.remove_event_presence_impl(bigint, uuid) is
  'R67 (#1240): body of public.remove_event_presence.';

create function public.remove_event_presence(p_event_id bigint, p_member_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.remove_event_presence_impl(p_event_id, p_member_id);
$$;

comment on function public.remove_event_presence(bigint, uuid) is
  'R67 decision 21 (#1240): **Scoate din prezență** -- an Event''s managers (private.can_manage_event: BC and the Moderator among them) take one Member off its list of those present, whatever the entry''s state: removed_at and removed_by are set and, where the Form gave a Task, that Task is deleted with its points (private.delete_tasks_effect, as delete_task(..., true)). Their Response stays. The Member gets one "Prezență retrasă" Notification naming the Event, in place of the delete''s own. A removed entry counts nowhere, and give_presence_code refuses them at that Event (PT409 presence_removed). No undo in this version. PT400 invalid_member; 42501 calendar_manage_forbidden; PT404 event_not_found, event_presence_not_found, presence_entry_not_found; PT409 presence_removed (already taken off). Returns {member_id, task_deleted, points_reversed} (points_reversed is the reversal''s sign: minus what was taken back).';

revoke execute on function private.remove_event_presence_impl(bigint, uuid) from public, anon, authenticated, service_role;
revoke execute on function public.remove_event_presence(bigint, uuid) from public, anon, authenticated, service_role;
grant execute on function private.remove_event_presence_impl(bigint, uuid) to authenticated;
grant execute on function public.remove_event_presence(bigint, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. The Reminder: send_reminders, rebuilt from
-- 20261110091829_purge_read_notifications.sql, gains the Presence branch.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.send_reminders(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_local timestamp := p_now at time zone 'Europe/Bucharest';
  v_today date := (p_now at time zone 'Europe/Bucharest')::date;
  -- #1151: tomorrow in Bucharest as instants, [00:00, the next 00:00), so the
  -- Event filter compares starts_at itself instead of casting every row. A
  -- day that changes the clock is 23 or 25 hours long; local midnights keep
  -- it whole.
  v_tomorrow_from timestamptz := (v_today + 1)::timestamp at time zone 'Europe/Bucharest';
  v_tomorrow_until timestamptz := (v_today + 2)::timestamp at time zone 'Europe/Bucharest';
  v_count integer := 0;
  v_key text;
  v_members uuid[];
  v_task record;
  v_event record;
  v_announcement public.announcements%rowtype;
begin
  -- 09:00 Bucharest time, whatever the season: the job runs every hour.
  if extract(hour from v_local) <> 9 then
    return 0;
  end if;
  -- #69: serialize scheduled and manual retries; the unread-only key index
  -- alone cannot keep a reminder its recipient already read from repeating.
  perform pg_catalog.pg_advisory_xact_lock(69, 1);

  -- Tasks: the current Executor, three days before and the day before. A
  -- Task handed in for review is out of the Executor's hands.
  for v_task in
    select task.id, task.title, task.deadline, assignment.member_id,
           (task.deadline at time zone 'Europe/Bucharest')::date - v_today as days_left
      from public.tasks as task
      join public.task_assignments as assignment
        on assignment.task_id = task.id and assignment.ended_at is null
      join public.profiles as member
        on member.id = assignment.member_id and member.status = 'activ'
     where task.kind = 'task'
       and task.status in ('todo', 'in_progress')
       and task.deadline is not null
       and (task.deadline at time zone 'Europe/Bucharest')::date - v_today in (1, 3)
  loop
    v_key := 'task:' || v_task.id::text || ':reminder:' || v_today::text;
    if not exists (select 1 from public.notifications as notification
                    where notification.member_id = v_task.member_id
                      and notification.dedupe_key = v_key) then
      v_count := v_count + private.notify(array[v_task.member_id], 'deadline',
        case v_task.days_left when 3 then 'Mai sunt 3 zile: ' else 'Termenul e mâine: ' end || v_task.title,
        'Termen: ' || to_char(v_task.deadline at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI'),
        v_task.id, v_key, null);
    end if;
  end loop;

  -- Events: everyone going who can still read it, the day before it starts.
  for v_event in
    select event.id, event.title, event.starts_at, event.ends_at, event.all_day, event.location, attendance.member_id
      from public.events as event
      join public.event_attendance as attendance
        on attendance.event_id = event.id and attendance.status = 'going'
      join public.profiles as member
        on member.id = attendance.member_id and member.status = 'activ'
     where event.approval_status = 'approved'
       and event.cancelled_at is null
       and event.starts_at >= v_tomorrow_from
       and event.starts_at < v_tomorrow_until
       and private.can_read_event(event.group_id, event.min_level, attendance.member_id)
  loop
    v_key := 'event:' || v_event.id::text || ':reminder:' || v_today::text;
    if not exists (select 1 from public.notifications as notification
                    where notification.member_id = v_event.member_id
                      and notification.dedupe_key = v_key) then
      v_count := v_count + private.notify(array[v_event.member_id], 'event', 'Mâine: ' || v_event.title,
        -- #1098 (R63): an all-day Event has no hour to start at; one that
        -- spans several days names its last (the day before its end).
        case when v_event.all_day then
          'Toată ziua'
          || case when ((v_event.ends_at at time zone 'Europe/Bucharest') - interval '1 day')::date
                       > (v_event.starts_at at time zone 'Europe/Bucharest')::date
                  then ', până la ' || to_char((v_event.ends_at at time zone 'Europe/Bucharest') - interval '1 day', 'DD.MM.YYYY')
                  else '' end
        else 'Începe la ' || to_char(v_event.starts_at at time zone 'Europe/Bucharest', 'HH24:MI') end
          || coalesce(', ' || v_event.location, '') || '.',
        null, v_key, null, '/calendar?event=' || v_event.id::text);
    end if;
  end loop;

  -- #1240 (R67 decision 17): an Event's Form, on the morning of the last day
  -- it is open -- every Member present who has not sent it, in the first
  -- window only (a reopening sends its own Notification). form_open_until is
  -- a Romanian midnight, so that day is the one it closes at the end of. A
  -- Member taken off the list, or who no longer reads the Event, is skipped.
  for v_event in
    select event.id, event.title, entry.member_id
      from public.event_presence as presence
      join public.events as event on event.id = presence.event_id
      join public.event_presence_entries as entry
        on entry.event_id = presence.event_id
       and entry.form_sent_at is null
       and entry.removed_at is null
      join public.profiles as member
        on member.id = entry.member_id and member.status = 'activ'
     where presence.form_reopened_at is null
       and presence.form_open_until > (v_today::timestamp at time zone 'Europe/Bucharest')
       and presence.form_open_until <= v_tomorrow_from
       and event.approval_status = 'approved'
       and private.can_read_event(event.group_id, event.min_level, entry.member_id)
  loop
    v_key := 'event:' || v_event.id::text || ':presence_form:reminder';
    if not exists (select 1 from public.notifications as notification
                    where notification.member_id = v_event.member_id
                      and notification.dedupe_key = v_key) then
      v_count := v_count + private.notify(array[v_event.member_id], 'event',
        'Completează formularul: ' || v_event.title,
        'Formularul de prezență se închide la sfârșitul zilei de azi.',
        null, v_key, null, '/calendar?event=' || v_event.id::text);
    end if;
  end loop;

  -- Announcements and Deals: everyone the notice reaches, never the author,
  -- the day before the Termen -- not an Event's Announcement, and not a
  -- Member whose latest notice about it came today (it is still fresh; this
  -- also keeps a retry from repeating the reminder).
  for v_announcement in
    select * from public.announcements as announcement
     where announcement.approval_status = 'approved'
       and announcement.deadline is not null
       and not announcement.from_event
       and (announcement.deadline at time zone 'Europe/Bucharest')::date = v_today + 1
  loop
    v_key := 'announcement:' || v_announcement.id::text;
    select coalesce(array_agg(member), '{}'::uuid[]) into v_members
      from unnest(coalesce(private.announcement_recipients(v_announcement), '{}'::uuid[])) as member
     where not exists (
       select 1 from public.notifications as notification
        where notification.member_id = member
          and (notification.dedupe_key = v_key or notification.dedupe_key like v_key || ':%')
          and (notification.created_at at time zone 'Europe/Bucharest')::date = v_today)
       and not exists (
       select 1 from public.notifications as notification
        where notification.member_id = member
          and notification.dedupe_key = v_key || ':termen:' || v_today::text);
    v_count := v_count + private.notify(v_members, 'announce',
      case when v_announcement.kind = 'deal' then 'Oferta se încheie mâine: ' else 'Termen mâine: ' end
        || v_announcement.title,
      'Termen: ' || to_char(v_announcement.deadline at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI'),
      null, v_key || ':termen:' || v_today::text, v_announcement.created_by,
      case when v_announcement.kind = 'deal' then '/anunturi/deals?deal=' else '/anunturi?anunt=' end
        || v_announcement.id::text,
      v_announcement.priority = 'critical');
  end loop;

  return v_count;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 10. The rebuilt bodies keep their comments, each with one sentence added
-- (20260929200000_group_member_set.sql's way); R59's catalog read names the
-- new actor column.
-- ---------------------------------------------------------------------------
do $$
declare
  v_note record;
begin
  for v_note in
    select * from (values
      ('private.create_completed_task_impl(uuid, bigint, text, text, text, text, bigint, integer, integer, text, jsonb)',
       ' #1240: its step 5 is private.create_completed_task_effect, the core a Presence Task shares.'),
      ('public.create_completed_task(uuid, bigint, text, text, text, text, bigint, integer, integer, text, jsonb)',
       ' #1240: the Task, its Assignment and its Evaluation are written by private.create_completed_task_effect, which a Presence Task shares with points_set_by as its actor.'),
      ('private.evaluate_task(bigint, text, integer, integer, text, uuid)',
       ' #1240 (R67 decision 18): the Executor''s "Task evaluat" is not sent while osubb.evaluation_notice is ''off'' -- private.settle_event_presence''s change of the points, which tells each Member once, with its reason.'),
      ('private.require_daily_cap(text, uuid)',
       ' #1240 (R67 decision 15): a ''created'' row naming an Event (details.presence_event_id, a Presence Task) counts toward nobody''s task_create cap.'),
      ('private.validate_task_campaign()',
       ' #1240 (R67 decision 15): a Presence Task is inserted in its Event''s Campaign even once that Campaign has closed, while osubb.presence_task_campaign names it (private.create_presence_task).'),
      ('private.delete_tasks_effect(bigint[], uuid, text)',
       ' #1240 (R67 decision 21): a Presence Task''s entry is first taken off its Event''s list (removed_at now, removed_by p_actor, task_id cleared), so the list and the points never disagree; a caller that keeps the entry on the list (a change of the points) detaches it before.'),
      ('private.send_form_response_impl(bigint, jsonb, text, bigint)',
       ' #1240 (R67 decision 15): on an Event''s instance, the same transaction settles the sender''s entry (private.settle_event_presence) -- a completed Task written as points_set_by, or the reason there is none kept on the entry.'),
      ('public.send_form_response(bigint, jsonb, text, bigint)',
       ' #1240 (R67 decisions 15 and 21): sending an Event''s Form gives, in the same transaction, the completed Task of its points (written as whoever set them, in the Event''s Group and Campaign, counted toward nobody''s task_create cap) or keeps on the Member''s entry why there is none (event_presence_entries.no_points_reason); a Member taken off the list has no entry (PT409 presence_required).'),
      ('private.require_presence_form_open(bigint, bigint, uuid)',
       ' #1240 (R67 decision 21): an entry taken off the list is no entry.'),
      ('private.form_instance_view_impl(bigint)',
       ' #1240 (R67 decision 21): an Event item reads present false, and takes no answer, for a Member taken off the list.'),
      ('public.form_instance_view(bigint)',
       ' #1240 (R67 decision 21): an Event item reads present false, and takes no answer, for a Member taken off the list.'),
      ('private.give_presence_code_impl(bigint, text)',
       ' #1240 (R67 decision 21): a Member taken off the list is refused at that Event with PT409 presence_removed.'),
      ('public.give_presence_code(bigint, text)',
       ' #1240 (R67 decision 21): a Member taken off the list (public.remove_event_presence) is refused at that Event with PT409 presence_removed.'),
      ('private.approve_event_impl(bigint, integer, integer)',
       ' #1240 (R67 decision 18): once the first code was given, points given here are PT409 event_presence_started (after presence_points_forbidden) and the approver does not become points_set_by; the points then change only through set_event_presence_points.'),
      ('public.approve_event(bigint, integer, integer)',
       ' #1240 (R67 decision 18): once the first code was given, points given here are PT409 event_presence_started and the approver does not become points_set_by; the points then change only through set_event_presence_points.'),
      ('private.send_reminders(timestamptz)',
       ' #1240 (R67 decision 17): at 09:00 on the last day of an Event''s first Form window (form_reopened_at null), each active Member present who has not sent it and still reads the approved Event gets "Completează formularul: <title>", once per Event (dedupe key event:<id>:presence_form:reminder).'),
      ('private.member_deletion_holds(uuid)',
       ' #1240: event_presence_entries.removed_by (who took a Member off an Event''s list) holds an account.')
    ) as note (signature, sentence)
  loop
    execute format('comment on function %s is %L',
      v_note.signature,
      obj_description(v_note.signature::regprocedure, 'pg_proc') || v_note.sentence);
  end loop;
end;
$$;
