-- #1231: archiving a Form archives its Responses with it.
--
-- R67 follow-up from the product owner's hands-on pass (2026-12-04):
-- "archive a form and all the responses will be archived with it". Until
-- now Arhivează took a Form out of the pickers only (decision 11): its
-- locuri still took answers and its Responses stayed with every item's
-- managers. From here an archived Form is in the archive whole:
--
--   * none of its locuri takes an answer (send_form_response: PT409
--     form_archived, after the reach checks, so nobody learns of a loc they
--     could not answer anyway); form_instance_view says can_answer false
--     and carries the Form's archived_at;
--   * its Responses are read only by BC and the Moderator, as every closed
--     loc's already are: private.form_instance_reader_ids leaves out an
--     archived Form's locuri, so the read policies, form_instance_list,
--     form_instance_view, form_instance_results and stop/resume answers
--     follow without a change of their own; can_manage_answers is false;
--   * form_instance_list carries form_archived_at, so Răspunsuri lists the
--     active Forms' locuri apart from the archived ones.
--
-- Nothing is written to the locuri: archived_at alone decides, so
-- Dezarhivează brings every loc back as it was, open or closed, stopped or
-- not, with its readers. A Presence Code still records Presence (decision
-- 1); only the Form, and the points it brings, wait.
--
-- Every body is rebuilt from main's latest definition:
-- form_instance_reader_ids from 20261203011827_event_presence.sql,
-- send_form_response_impl and form_instance_view_impl from
-- 20261203031559_event_presence_points.sql, and form_instance_list (a new
-- column, so dropped and recreated) from
-- 20261204122937_form_instance_dated_at.sql. Grants are as before.

-- ---------------------------------------------------------------------------
-- 1. The managers' set leaves out an archived Form's locuri.
-- ---------------------------------------------------------------------------
create or replace function private.form_instance_reader_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  -- The open separate instances on an Announcement the caller manages
  -- (private.can_manage_announcement), on a Resource they manage
  -- (private.can_manage_resource) or on an Event's Presence they manage
  -- (private.can_manage_event, #1239), whatever the Form's Minimum Level
  -- (decision 6). Decided once per Group, never once per instance or
  -- Response (R54): can_manage_group_work runs once for each Group that has
  -- such an instance. A Deal carries no Form, so its branch is absent.
  with item as materialized (
    select announcement.form_instance_id as instance_id,
           announcement.group_id,
           announcement.created_by,
           grp.is_organization
      from public.announcements as announcement
      join public.form_instances as instance on instance.id = announcement.form_instance_id
      join public.groups as grp on grp.id = announcement.group_id
      join public.forms as form on form.id = instance.form_id
     where announcement.kind = 'announcement'
       and instance.group_id is not null
       and instance.closed_at is null
       -- 2026-12-04: an archived Form's Responses are in the archive.
       and form.archived_at is null
  ), resource_item as materialized (
    select resource.form_instance_id as instance_id,
           resource.group_id,
           resource.min_level
      from public.resources as resource
      join public.form_instances as instance on instance.id = resource.form_instance_id
      join public.forms as form on form.id = instance.form_id
     where instance.group_id is not null
       and instance.closed_at is null
       and form.archived_at is null
  ), event_item as materialized (
    -- #1239: the open instance of an Event's Presence, read by whoever
    -- manages the Event (private.can_manage_event's rule).
    select presence.form_instance_id as instance_id,
           event.group_id,
           event.min_level,
           event.created_by,
           grp.is_organization
      from public.event_presence as presence
      join public.events as event on event.id = presence.event_id
      join public.form_instances as instance on instance.id = presence.form_instance_id
      join public.groups as grp on grp.id = event.group_id
      join public.forms as form on form.id = instance.form_id
     where instance.closed_at is null
       and form.archived_at is null
  ), decided as materialized (
    -- An Organization Group Announcement or Event is decided by its author
    -- below; a Resource there goes through the Group rule like any other.
    select listed.group_id,
           coalesce(private.can_manage_group_work(listed.group_id), false) as manages
      from (select item.group_id from item where not item.is_organization
            union
            select resource_item.group_id from resource_item
            -- #1239
            union
            select event_item.group_id from event_item where not event_item.is_organization) as listed
  ), seen as materialized (
    -- #1239: can_read_event's Group half, once per Group of such an Event.
    select listed.group_id,
           coalesce(private.can_see_group(listed.group_id, (select auth.uid())), false) as sees
      from (select distinct event_item.group_id from event_item) as listed
  ), caller as materialized (
    select coalesce(public.auth_is_member(), false) and private.actor_level() is not null as live,
           private.caller_level() as level,
           (select auth.uid()) as uid
  )
  select coalesce(array_agg(found.instance_id order by found.instance_id), '{}'::bigint[])
    from (
      select item.instance_id
        from item
        cross join caller
        left join decided on decided.group_id = item.group_id
       where caller.live
         and case when item.is_organization
                  then item.created_by = caller.uid or caller.level >= 6
                  else coalesce(decided.manages, false)
             end
      union all
      -- A Resource's managers also read it: at or above its Minimum Level
      -- (private.can_manage_resource; a Group's work managers read every
      -- Group whose work they manage).
      select resource_item.instance_id
        from resource_item
        cross join caller
        join decided on decided.group_id = resource_item.group_id
       where caller.live
         and decided.manages
         and caller.level >= resource_item.min_level
      -- #1239: an Event's managers, on an Event they read.
      union all
      select event_item.instance_id
        from event_item
        cross join caller
        join seen on seen.group_id = event_item.group_id
        left join decided on decided.group_id = event_item.group_id
       where caller.live
         and caller.level >= event_item.min_level
         and seen.sees
         and case when event_item.is_organization
                  then event_item.created_by = caller.uid or caller.level >= 6
                  else coalesce(decided.manages, false)
             end
    ) as found;
$$;

do $$
begin
  execute format('comment on function %s is %L',
    'private.form_instance_reader_ids()',
    obj_description('private.form_instance_reader_ids()'::regprocedure, 'pg_proc')
      || ' 2026-12-04: an archived Form''s instances are never in it either; BC and the Moderator read them in the archive.');
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. An archived Form takes no answer.
-- ---------------------------------------------------------------------------
create or replace function private.send_form_response_impl(
  p_instance_id bigint,
  p_answers     jsonb,
  p_via_kind    text,
  p_via_id      bigint
)
returns public.form_responses
language plpgsql
security definer
set search_path = ''
as $$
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
  -- 2026-12-04: whether the Form is archived, read under its lock.
  v_archived  timestamptz;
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
  select form.archived_at into v_archived
    from public.forms as form
   where form.id = v_instance.form_id
     for share;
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
  -- 2026-12-04: an archived Form's locuri take no answer until it comes
  -- back. archive_form holds the Form FOR NO KEY UPDATE, so a send either
  -- lands before the archiving or reads it here.
  if v_archived is not null then
    raise sqlstate 'PT409' using message = 'form_archived';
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
$$;

do $$
begin
  execute format('comment on function %s is %L',
    'private.send_form_response_impl(bigint, jsonb, text, bigint)',
    obj_description('private.send_form_response_impl(bigint, jsonb, text, bigint)'::regprocedure, 'pg_proc')
      || ' 2026-12-04: step 4 reads the Form''s archived_at under its FOR SHARE lock; after the reach checks of step 5, PT409 form_archived while the Form is archived.');
  execute format('comment on function %s is %L',
    'public.send_form_response(bigint, jsonb, text, bigint)',
    obj_description('public.send_form_response(bigint, jsonb, text, bigint)'::regprocedure, 'pg_proc')
      || ' PT409 form_archived while the Form is archived (2026-12-04).');
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. The view says so.
-- ---------------------------------------------------------------------------
create or replace function private.form_instance_view_impl(p_instance_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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

  -- 2026-12-04: an archived Form takes no answer.
  v_can := v_own is null
           and v_open
           and v_instance.closed_at is null
           and v_instance.answers_stopped_at is null
           and v_form.archived_at is null;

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
      'instance_mode', v_form.instance_mode,
      'archived_at',   v_form.archived_at),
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
    'can_manage_answers', v_reads and v_instance.closed_at is null and v_form.archived_at is null,
    'response_count',     case when v_reads then (select count(*) from public.form_responses as response
                                                   where response.instance_id = v_instance.id) end,
    'own_response',       v_own);
end;
$$;

do $$
begin
  execute format('comment on function %s is %L',
    'private.form_instance_view_impl(bigint)',
    obj_description('private.form_instance_view_impl(bigint)'::regprocedure, 'pg_proc')
      || ' 2026-12-04: form carries archived_at; an archived Form gives can_answer and can_manage_answers false, and its Responses are read only at level >= 6 (private.form_instance_reader_ids).');
  execute format('comment on function %s is %L',
    'public.form_instance_view(bigint)',
    obj_description('public.form_instance_view(bigint)'::regprocedure, 'pg_proc')
      || ' 2026-12-04: form.archived_at; an archived Form takes no answer, and its Responses are read only by BC and the Moderator.');
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The loc list carries the Form's archived_at.
-- ---------------------------------------------------------------------------
drop function public.form_instance_list(bigint, bigint);
drop function private.form_instance_list_impl(bigint, bigint);

create function private.form_instance_list_impl(p_group_id bigint, p_form_id bigint)
returns table (
  instance_id        bigint,
  form_id            bigint,
  form_title         text,
  instance_mode      text,
  label              text,
  group_id           bigint,
  closed_at          timestamptz,
  answers_stopped_at timestamptz,
  created_at         timestamptz,
  response_count     integer,
  item_kind          text,
  item_id            bigint,
  dated_at           timestamptz,
  form_archived_at   timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select instance.id,
         instance.form_id,
         form.title,
         form.instance_mode,
         instance.label,
         instance.group_id,
         instance.closed_at,
         instance.answers_stopped_at,
         instance.created_at,
         (select count(*)::integer from public.form_responses as response
           where response.instance_id = instance.id),
         item.kind,
         item.id,
         coalesce(item.at, instance.created_at),
         form.archived_at
    from public.form_instances as instance
    join public.forms as form on form.id = instance.form_id
    left join lateral (
      select carrier.kind, carrier.id, carrier.at
        from (select 'announcement'::text as kind, announcement.id, null::timestamptz as at
                from public.announcements as announcement
               where announcement.form_instance_id = instance.id
              union all
              select 'resource'::text, resource.id, null::timestamptz
                from public.resources as resource
               where resource.form_instance_id = instance.id
              -- #1239; an Event's loc is dated by the Event (2026-12-04).
              union all
              select 'event'::text, presence.event_id, event.starts_at
                from public.event_presence as presence
                join public.events as event on event.id = presence.event_id
               where presence.form_instance_id = instance.id) as carrier
       where instance.group_id is not null
       limit 1
    ) as item on true
   where (select coalesce(public.auth_is_member(), false))
     and ((select private.caller_level()) >= 6
          or instance.id = any ((select private.form_instance_reader_ids())::bigint[]))
     and (p_form_id is null or instance.form_id = p_form_id)
     -- The Group filter: a separate instance by its own Group; a single one
     -- under each Group whose Announcement or Resource carries it now.
     and (p_group_id is null
          or instance.group_id = p_group_id
          or (instance.group_id is null
              and (exists (select 1 from public.announcements as carrier
                            where carrier.form_instance_id = instance.id
                              and carrier.group_id = p_group_id)
                   or exists (select 1 from public.resources as carrier
                               where carrier.form_instance_id = instance.id
                                 and carrier.group_id = p_group_id))))
   order by coalesce(item.at, instance.created_at) desc, instance.id desc;
$$;

comment on function private.form_instance_list_impl(bigint, bigint) is
  'R67 (#1233, #1237, #1239): body of public.form_instance_list. Authority once per statement: live level >= 6 reads every instance, anyone else the managers'' set (private.form_instance_reader_ids, which never holds an archived Form''s instance). No row without organization claims and an activ Profile. item_kind is announcement, resource or event (#1239). dated_at (2026-12-04): an Event''s start for a loc on an Event, otherwise created_at; the rows run newest first by it. form_archived_at (2026-12-04): the Form''s archived_at.';

create function public.form_instance_list(p_group_id bigint default null, p_form_id bigint default null)
returns table (
  instance_id        bigint,
  form_id            bigint,
  form_title         text,
  instance_mode      text,
  label              text,
  group_id           bigint,
  closed_at          timestamptz,
  answers_stopped_at timestamptz,
  created_at         timestamptz,
  response_count     integer,
  item_kind          text,
  item_id            bigint,
  dated_at           timestamptz,
  form_archived_at   timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.form_instance_list_impl(p_group_id, p_form_id);
$$;

comment on function public.form_instance_list(bigint, bigint) is
  'R67 decisions 4, 6 and 7 (#1233, #1237, #1239): the Form Instances (locuri) whose Responses the caller reads -- every instance for BC and the Moderator, an archived Form''s included; for anyone else only the open separate instances on Announcements, Resources and Events they manage, a Form above their Minimum Level included, and never a closed one, a single one or an archived Form''s. Each with its Form''s title and kind, its label (null for a single instance, shown under the Form''s title), Group, state, its own response_count (never a figure across instances), for a separate one the item carrying it now (item_kind announcement, resource or event, item_id), dated_at: the Event''s start for a loc on an Event, otherwise when the Form was placed (created_at), and form_archived_at: when its Form was archived, null while active (2026-12-04). Newest first by dated_at. p_group_id: a separate instance under its own Group, a single one under each Group whose Announcement or Resource carries it now, and under none once it is taken off. p_form_id: one Form''s instances.';

revoke execute on function private.form_instance_list_impl(bigint, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.form_instance_list(bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function private.form_instance_list_impl(bigint, bigint) to authenticated;
grant execute on function public.form_instance_list(bigint, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Arhivează and Dezarhivează say what they now do.
-- ---------------------------------------------------------------------------
comment on column public.forms.archived_at is
  'R67 decision 11, amended 2026-12-04: when BC archived the Form -- gone from the pickers and from every list below level 6, and its Responses with it: none of its instances takes an answer (send_form_response PT409 form_archived) and only BC and the Moderator read their Responses. Nothing is written to the instances, so unarchive_form brings each back as it was. Null while active.';

comment on function public.archive_form(bigint) is
  'R67 decision 11 (#1232), amended 2026-12-04: Arhivează -- BC or the Moderator puts a Form in the archive with its Responses: out of the pickers and out of every list below level 6, none of its instances takes an answer, and only BC and the Moderator read their Responses. Nothing is written to the instances or Responses. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found; PT409 form_archived. Returns the Form.';

comment on function public.unarchive_form(bigint) is
  'R67 (#1232), amended 2026-12-04: Dezarhivează -- BC or the Moderator brings an archived Form back to the pickers with its Responses: each instance takes answers and is read by its item''s managers again, as before the archiving. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found; PT409 form_not_archived. Returns the Form.';
