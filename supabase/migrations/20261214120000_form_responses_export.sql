-- #1278 (ruling R70, spec docs/superpowers/specs/2026-12-14-form-responses-download-design.md
-- section A): one read for the download of a Form's Responses as an Excel
-- file, for exactly the Responses the caller reads on Răspunsuri.
--
-- Răspunsuri reads a loc's answers one Response at a time (form_answers per
-- Response); a file of a whole Form built from those reads would cost a
-- round trip per Response. This read gives the file everything at once:
-- the Form, its questions with their earlier wordings, the locuri included
-- and every Response with its answers.
--
-- Who: a loc for whoever reads its Responses (private.can_read_form_responses,
-- the rule of form_responses_read and of form_instance_view's
-- can_read_responses: live level >= 6, or the loc in
-- private.form_instance_reader_ids -- the item's managers, the Form's
-- writers, BCE on an Organization item, R68). A Member's own Response never
-- opens it: form_responses_read's own-Response branch is not part of that
-- rule. The whole Form for its writers (private.form_writer_group_ids) and
-- live level >= 6, R70 decision 4, over the locuri they read. Refused as
-- form_instance_view refuses, so nothing tells a caller that a Form or a loc
-- exists.
--
-- No contact details: the app reads them through public.member_contacts,
-- which keeps its own rule (live level >= 5).
--
-- Presence (R67 decision 21): a Response on an Event's Presence loc stays
-- when its Member is taken off the Event's list of those present, and the
-- file marks it. Who reads that list is event_presence_entries_read's rule,
-- decided once per Presence loc: the Event as events_read lets the caller
-- read it (its Level, its Group, approved or their own unless live level
-- >= 6), and live level >= 5 or the Event's managers. A loc's reader
-- outside it (a Form's writer, for an Event above their Level) gets
-- presence_readable false and presence_removed null: not known, never
-- "not taken off".

create function private.form_responses_export_impl(p_form_id bigint, p_instance_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_live boolean;
  v_form public.forms%rowtype;
  v_locs bigint[];
  v_presence_readable bigint[];
begin
  v_live := (select auth.uid()) is not null
            and coalesce(public.auth_is_member(), false)
            and private.actor_level() is not null;
  select * into v_form from public.forms where id = p_form_id;
  if not v_live or not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;

  if p_instance_id is null then
    -- R70 decision 4: the whole Form, for those who read every loc of it.
    if not (private.caller_level() >= 6
            or v_form.group_id = any (private.form_writer_group_ids())) then
      raise sqlstate 'PT404' using message = 'form_not_found';
    end if;
    -- Still only the locuri the caller reads, decided once for the set.
    select coalesce(array_agg(instance.id order by instance.id), '{}'::bigint[])
      into v_locs
      from public.form_instances as instance
     where instance.form_id = v_form.id
       and ((select private.caller_level()) >= 6
            or instance.id = any ((select private.form_instance_reader_ids())::bigint[]));
  else
    if not exists (select 1 from public.form_instances as instance
                    where instance.id = p_instance_id and instance.form_id = v_form.id)
       or not private.can_read_form_responses(p_instance_id) then
      raise sqlstate 'PT404' using message = 'form_instance_not_found';
    end if;
    v_locs := array[p_instance_id];
  end if;

  -- The Presence locuri whose list of those present the caller reads, as
  -- event_presence_entries_read decides it (with events_read inside it).
  select coalesce(array_agg(presence.form_instance_id), '{}'::bigint[])
    into v_presence_readable
    from public.event_presence as presence
    join public.events as event on event.id = presence.event_id
   where presence.form_instance_id = any (v_locs)
     and private.can_read_event(event.group_id, event.min_level, (select auth.uid()))
     and (event.approval_status = 'approved'
          or event.created_by = (select auth.uid())
          or private.caller_level() >= 6)
     and (private.caller_level() >= 5
          or coalesce(private.can_manage_event(event.id), false));

  return jsonb_build_object(
    'form', jsonb_build_object(
      'id',            v_form.id,
      'title',         v_form.title,
      'instance_mode', v_form.instance_mode,
      'group_id',      v_form.group_id,
      'archived_at',   v_form.archived_at),
    -- As form_instance_view gives them to a loc's readers: in order, with
    -- every earlier wording and the date it changed.
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',              question.id,
               'position',        question.position,
               'type',            question.type,
               'text',            question.text,
               'required',        question.required,
               'scale_min_label', question.scale_min_label,
               'scale_max_label', question.scale_max_label,
               'reworded', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'field', change.field, 'previous_text', change.previous_text,
                           'changed_at', change.changed_at)
                         order by change.changed_at, change.id)
                    from public.form_wording_changes as change
                   where change.question_id = question.id), '[]'::jsonb),
               'options', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'id',       option.id,
                           'position', option.position,
                           'label',    option.label,
                           'reworded', coalesce((
                              select jsonb_agg(jsonb_build_object(
                                       'field', change.field, 'previous_text', change.previous_text,
                                       'changed_at', change.changed_at)
                                     order by change.changed_at, change.id)
                                from public.form_wording_changes as change
                               where change.option_id = option.id), '[]'::jsonb))
                         order by option.position)
                    from public.form_question_options as option
                   where option.question_id = question.id), '[]'::jsonb))
             order by question.position)
        from public.form_questions as question
       where question.form_id = v_form.id), '[]'::jsonb),
    -- The locuri included: a single Form's one instance has no label or
    -- Group; an Event's Presence loc names its Event, and whether the
    -- caller reads who was taken off its list.
    'locs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',                instance.id,
               'label',             instance.label,
               'group_id',          instance.group_id,
               'closed_at',         instance.closed_at,
               'event_id',          presence.event_id,
               'presence_readable', instance.id = any (v_presence_readable))
             order by instance.id)
        from public.form_instances as instance
        left join public.event_presence as presence on presence.form_instance_id = instance.id
       where instance.id = any (v_locs)), '[]'::jsonb),
    -- Oldest first, as Răspunsuri lists them. A Mai multe variante answer's
    -- options come in the options' order.
    'responses', coalesce((
      with presence_locs as (
        select presence.form_instance_id as instance_id,
               presence.event_id,
               presence.form_instance_id = any (v_presence_readable) as readable
          from public.event_presence as presence
         where presence.form_instance_id = any (v_locs)
      ), chosen as (
        select answer.response_id,
               answer.question_id,
               max(answer.text) as text,
               max(answer.scale) as scale,
               coalesce(array_agg(answer.option_id order by option.position)
                          filter (where answer.option_id is not null), '{}'::bigint[]) as option_ids
          from public.form_answers as answer
          join public.form_responses as response on response.id = answer.response_id
          left join public.form_question_options as option on option.id = answer.option_id
         where response.instance_id = any (v_locs)
         group by answer.response_id, answer.question_id
      ), per_response as (
        select chosen.response_id,
               jsonb_agg(jsonb_build_object(
                 'question_id', chosen.question_id,
                 'text',        chosen.text,
                 'scale',       chosen.scale,
                 'option_ids',  to_jsonb(chosen.option_ids))
               order by chosen.question_id) as answers
          from chosen
         group by chosen.response_id
      )
      select jsonb_agg(jsonb_build_object(
               'id',          response.id,
               'instance_id', response.instance_id,
               'member_id',   response.member_id,
               'role_at',     response.role_at,
               -- A single set's Groups then, named while they exist.
               'groups_at',   case when response.groups_at is null then null else (
                  select coalesce(jsonb_agg(jsonb_build_object('id', listed.group_id, 'name', grp.name)
                                            order by listed.ord), '[]'::jsonb)
                    from unnest(response.groups_at) with ordinality as listed (group_id, ord)
                    left join public.groups as grp on grp.id = listed.group_id) end,
               'via_kind',    case when response.via_announcement_id is not null then 'announcement'
                                   when response.via_resource_id is not null then 'resource' end,
               'via_id',      coalesce(response.via_announcement_id, response.via_resource_id),
               'via_label',   response.via_label,
               'sent_at',     response.sent_at,
               -- Null off a Presence loc, and where the caller may not know.
               'presence_removed', case when presence_locs.readable
                                       then entry.removed_at is not null end,
               'answers',     coalesce(per_response.answers, '[]'::jsonb))
             order by response.sent_at, response.id)
        from public.form_responses as response
        left join per_response on per_response.response_id = response.id
        left join presence_locs on presence_locs.instance_id = response.instance_id
        left join public.event_presence_entries as entry
               on presence_locs.readable
              and entry.event_id = presence_locs.event_id
              and entry.member_id = response.member_id
       where response.instance_id = any (v_locs)), '[]'::jsonb));
end;
$$;

comment on function private.form_responses_export_impl(bigint, bigint) is
  'R70 (#1278): body of public.form_responses_export. PT404 form_not_found without a live Profile or for an unknown Form. With p_instance_id: PT404 form_instance_not_found unless that loc belongs to the Form and the caller reads its Responses (private.can_read_form_responses; a Member''s own Response does not count). Without it, the whole Form: PT404 form_not_found unless the caller writes it (private.form_writer_group_ids) or is at live level >= 6; it then covers the locuri they read. Returns {form: {id, title, instance_mode, group_id, archived_at}, questions: [{id, position, type, text, required, scale_min_label, scale_max_label, reworded, options: [{id, position, label, reworded}]}], locs: [{id, label, group_id, closed_at, event_id, presence_readable}], responses: [{id, instance_id, member_id, role_at, groups_at: [{id, name}] or null, via_kind, via_id, via_label, sent_at, presence_removed (true or false on a Presence loc whose list the caller reads -- as event_presence_entries_read decides, the Event''s own read included -- null otherwise), answers: [{question_id, text, scale, option_ids}]}]}, Responses oldest first, option_ids in the options'' order. No contact details.';

create function public.form_responses_export(p_form_id bigint, p_instance_id bigint default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.form_responses_export_impl(p_form_id, p_instance_id);
$$;

comment on function public.form_responses_export(bigint, bigint) is
  'R70 (#1278): everything the download of a Form''s Responses needs, in one read -- one loc (p_instance_id) for whoever reads its Responses on Răspunsuri, or every loc of the Form (p_instance_id null) for its writers, BC and the Moderator. See private.form_responses_export_impl.';

revoke execute on function private.form_responses_export_impl(bigint, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.form_responses_export(bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function private.form_responses_export_impl(bigint, bigint) to authenticated;
grant execute on function public.form_responses_export(bigint, bigint) to authenticated;
