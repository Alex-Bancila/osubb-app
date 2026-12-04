-- #1231: the loc list dates each loc and runs newest first by that date.
--
-- R67 follow-up from the product owner's hands-on pass (2026-12-04): the
-- picker on Răspunsuri ("Răspunsurile de la") listed an Event's locuri by
-- when their Form was placed, so two Events read in no order a person would
-- recognise, and with no time to tell them apart. form_instance_list now
-- returns dated_at, a loc's own date:
--
--   * a loc on an Event: the Event's start, when the Presence happens;
--   * any other loc (an Announcement, a Resource, a single set, a closed
--     loc whose item is gone): when its Form was placed, created_at.
--
-- and orders by it, newest first, the instance id breaking a tie.
--
-- A new column, so both functions are dropped and recreated, rebuilt from
-- main's latest definition in 20261203011827_event_presence.sql (the impl)
-- and 20261202162022_form_answers.sql (the wrapper); only dated_at and the
-- order are new. Grants are as before.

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
  dated_at           timestamptz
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
         coalesce(item.at, instance.created_at)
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
  'R67 (#1233, #1237, #1239): body of public.form_instance_list. Authority once per statement: live level >= 6 reads every instance, anyone else the managers'' set (private.form_instance_reader_ids). No row without organization claims and an activ Profile. item_kind is announcement, resource or event (#1239). dated_at (2026-12-04): an Event''s start for a loc on an Event, otherwise created_at; the rows run newest first by it.';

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
  dated_at           timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.form_instance_list_impl(p_group_id, p_form_id);
$$;

comment on function public.form_instance_list(bigint, bigint) is
  'R67 decisions 4, 6 and 7 (#1233, #1237, #1239): the Form Instances (locuri) whose Responses the caller reads -- every instance for BC and the Moderator; for anyone else only the open separate instances on Announcements, Resources and Events they manage, a Form above their Minimum Level included, and never a closed one or a single one. Each with its Form''s title and kind, its label (null for a single instance, shown under the Form''s title), Group, state, its own response_count (never a figure across instances), for a separate one the item carrying it now (item_kind announcement, resource or event, item_id), and dated_at: the Event''s start for a loc on an Event, otherwise when the Form was placed (created_at). Newest first by dated_at (2026-12-04). p_group_id: a separate instance under its own Group, a single one under each Group whose Announcement or Resource carries it now, and under none once it is taken off. p_form_id: one Form''s instances.';

revoke execute on function private.form_instance_list_impl(bigint, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.form_instance_list(bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function private.form_instance_list_impl(bigint, bigint) to authenticated;
grant execute on function public.form_instance_list(bigint, bigint) to authenticated;
