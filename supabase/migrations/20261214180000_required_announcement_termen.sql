-- Ruling R71 (2026-12-14, spec docs/superpowers/specs/2026-12-14-required-termen-design.md):
-- every Announcement and every Deal has a Termen.
--
-- Some Announcements stayed "active" for weeks because their author set no
-- Termen, and one without a Termen is never expired (R62). From now on:
--
-- 1. Every row without a Termen gets one: its publish moment plus seven days
--    (the one-week threshold). Most are already past it and move under
--    Termen expirat; a Deal past it stays only with its team (R45).
-- 2. announcements.deadline is not null, with the default now() + 7 days: a
--    direct write that leaves the column out (fixtures, scripts) takes the
--    threshold, while the forms always send a Termen.
-- 3. private.guard_announcement_settings names the rule ahead of the
--    not-null: an insert that sends no Termen, or an update that clears it,
--    is 23514 announcement_deadline_required (its own reason: the Task's
--    deadline_required copy names a Task). The past-Termen rule (R8, #909) is
--    unchanged.
-- 4. An all-day Event's own Announcement, which R63 left without a Termen,
--    gets the Event's end (the midnight after its last day) in create_event,
--    approve_event and the Event-follows sync. Bodies rebuilt from main's
--    latest: create_event_impl (20261203011827_event_presence.sql),
--    approve_event_impl (20261203031559_event_presence_points.sql),
--    sync_event_announcement (20261213001500_bce_osubb_wide_items.sql),
--    guard_announcement_settings (20261124164911_double_text_limits.sql).
--    The sync's change moves today's all-day Event Announcements too, at the
--    Event's next edit; step 1 already gave them a Termen.

-- ==================== 1. the backfill ====================
-- A write with no auth.uid() is never judged against now, so a backfilled
-- Termen in the past is stored as it is. Every row is touched once; the
-- update trigger chain (edit notices, approval stamp) ignores a migration's
-- write without a session.
-- move: begin
update public.announcements
   set deadline = published_at + interval '7 days'
 where deadline is null;

-- ==================== 2. the column ====================
alter table public.announcements
  alter column deadline set default (now() + interval '7 days'),
  alter column deadline set not null;
-- move: end

comment on column public.announcements.deadline is
  'Termen of an Announcement or Deal, required since R71 (2026-12-14): announcements_guard_settings refuses a write that sends none or clears it (23514 announcement_deadline_required); a write that leaves the column out takes now() + 7 days. Not in the past when a signed-in author creates it (23514 deadline_in_past). create_event(p_announce) sets it to the Event''s start, an all-day Event''s end.';

-- ==================== 3 and 4. the functions ====================
create or replace function private.create_event_impl(p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_location text DEFAULT NULL::text, p_capacity integer DEFAULT NULL::integer, p_description text DEFAULT NULL::text, p_min_level integer DEFAULT 0, p_campaign_id bigint DEFAULT NULL::bigint, p_announce boolean DEFAULT false, p_all_day boolean DEFAULT false, p_presence_form_id bigint DEFAULT NULL::bigint, p_presence_difficulty integer DEFAULT NULL::integer, p_presence_rating integer DEFAULT NULL::integer)
 RETURNS events
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_level integer;
  v_group public.groups%rowtype;
  v_created public.events%rowtype;
  v_constraint text;
begin
  if p_title is null or p_title !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'invalid_event_title';
  end if;
  -- #673 (R8): measured as stored (btrim).
  perform private.require_text_length('title', btrim(p_title), 3, 240);
  perform private.require_formatted_text_length('description', btrim(p_description));
  -- Security pass 2026-09-27 (L1): events_location_length_ck, measured as stored.
  perform private.require_text_length('location', btrim(p_location), null, 400);
  if p_type is null or p_type not in ('sedinta','activitate','call','eveniment','deadline','recrutare') then
    raise sqlstate 'PT400' using message = 'invalid_event_type';
  end if;
  if p_starts_at is null or (p_ends_at is not null and p_ends_at <= p_starts_at) then
    raise sqlstate 'PT400' using message = 'invalid_event_interval';
  end if;
  -- #1098 (R63): events_all_day_bounds_ck, said before anything is judged.
  if coalesce(p_all_day, false) and (
       p_ends_at is null
       or (p_starts_at at time zone 'Europe/Bucharest')::time <> time '00:00'
       or (p_ends_at at time zone 'Europe/Bucharest')::time <> time '00:00') then
    raise sqlstate 'PT400' using message = 'invalid_all_day_bounds';
  end if;
  -- #673 (R8): an Event's start is judged against now only at creation.
  -- #1098: an all-day Event starts at today's midnight, so it is judged by
  -- its Bucharest day -- today's may still be created.
  if (case when coalesce(p_all_day, false)
          then (p_starts_at at time zone 'Europe/Bucharest')::date
               < (now() at time zone 'Europe/Bucharest')::date
          else p_starts_at < now() end) then
    raise sqlstate 'PT400' using message = 'starts_at_in_past';
  end if;
  -- #673 (R8): capacity 1-1000 (events_capacity_range_ck).
  if p_capacity is not null and (p_capacity <= 0 or p_capacity > 1000) then
    raise sqlstate 'PT400' using message = 'invalid_event_capacity';
  end if;
  -- R57: every Role on the ladder.
  if p_min_level is null or p_min_level not in (0, 1, 2, 3, 5, 6) then
    raise sqlstate 'PT400' using message = 'invalid_event_min_level';
  end if;
  if p_group_id is null then
    raise sqlstate 'PT400' using message = 'event_group_required';
  end if;
  -- #1239: the Presence points' shape, malformed for every caller.
  perform private.require_presence_points(p_presence_form_id, p_presence_difficulty, p_presence_rating);

  -- #1145 (audit M6): the Group row is held FOR SHARE before anything else is
  -- read or written -- a row this command only reads (conventions section 2).
  -- FOR SHARE conflicts with exactly the locks archive_group takes (the target
  -- FOR UPDATE, the subtree FOR NO KEY UPDATE) and with every structural write
  -- of the Group, while concurrent creators share it, so an archive serializes
  -- here and the status judged below is the one it committed. An unknown
  -- Group is still "you may not" (42501), never "no such Group".
  select * into v_group from public.groups where id = p_group_id for share;
  if not found then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  begin
    -- #582: the Organization is the Group carrying the marker, not the row
    -- that happens to mirror the legacy `org` pseudo-department.
    if v_group.is_organization then
      v_actor := private.require_active_member();
      perform 1 from public.profiles as profile
        where profile.id = v_actor and profile.status = 'activ' for share of profile;
      if not found then
        raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
      end if;
      v_level := private.actor_level(v_actor);
      if v_level < 6 then
        -- An Organization Event needs a real live Group Role, not an old rank or JWT roster.
        -- Lock only roster rows here; the Group row itself is held FOR SHARE
        -- above (#1145). The legacy mirror upserts that once made a Group
        -- SHARE lock unsafe are gone since #586.
        perform 1 from public.group_members as gm
          where gm.member_id = v_actor and gm.group_role in ('manager','responsible')
          order by gm.group_id for share of gm;
        if not found then
          raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
        end if;
      end if;
    else
      v_actor := private.require_group_work_manager(p_group_id);
    end if;
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end;
  -- Refresh the level after any wait for live authority; the Group row is
  -- the locked snapshot. #1145: an archived Group is refused here, after
  -- authority, with the creators' reason (PT409 group_archived, #1127) -- a
  -- Group Role below level 6 already failed the authority rule on it.
  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;
  v_level := private.actor_level(v_actor);
  if p_min_level < v_group.min_level then
    raise sqlstate 'PT400' using message = 'event_min_level_below_group';
  end if;
  if v_level < 9 and p_min_level > v_level then
    raise sqlstate 'PT400' using message = 'event_min_level_above_actor';
  end if;
  -- #909: the Announcement is judged before anything is written. This function
  -- runs as the owner, so its insert below bypasses announcements_create: ask
  -- the policy's own predicate, or the caller would publish with more
  -- authority than a direct insert gives them.
  if coalesce(p_announce, false) then
    if not private.can_publish_announcement(p_group_id) then
      raise exception using errcode = '42501', message = 'announcement_publish_forbidden';
    end if;
  end if;
  -- R39: the Event notifies its audience, so it spends a daily cap (security
  -- pass L3), judged after every row lock the gate took.
  perform private.require_daily_cap('event_create', v_actor);
  -- #691: events_validate_campaign judges the Campaign against the Event's Group;
  -- its two reasons, and an unknown id, reach the caller as create_task_impl's
  -- PT400 invalid_campaign (same condition, same string).
  begin
    insert into public.events(title,type,group_id,starts_at,ends_at,all_day,location,capacity,description,min_level,campaign_id,created_by)
      values (btrim(p_title),p_type::public.event_type,p_group_id,p_starts_at,p_ends_at,coalesce(p_all_day, false),
        nullif(btrim(p_location),''),p_capacity,nullif(btrim(p_description),''),p_min_level,p_campaign_id,v_actor)
      returning * into v_created;
  exception
    when foreign_key_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'events_campaign_id_fkey' then
        raise sqlstate 'PT400' using message = 'invalid_campaign';
      end if;
      raise;
    when check_violation then
      if sqlerrm in ('event_campaign_origin_mismatch', 'event_campaign_inactive') then
        raise sqlstate 'PT400' using message = 'invalid_campaign';
      end if;
      raise;
  end;
  -- #1239: Presence, set up with the Event by its creator, who manages it; on
  -- a Cerere de aprobare it waits with the Event (approve_event).
  if p_presence_form_id is not null then
    perform private.apply_event_presence(v_created, v_actor, p_presence_form_id,
                                         p_presence_difficulty, p_presence_rating);
  end if;
  -- Spec 2026-10-11: a pending Event (OSUBB-wide, writer below BC -- the stamp
  -- decided) tells nobody yet; BC are asked by the request trigger. Its
  -- Announcement, if asked for, is written when approve_event publishes it.
  if v_created.approval_status = 'pending' then
    if coalesce(p_announce, false) then
      update public.events set announce_on_approval = true where id = v_created.id returning * into v_created;
    end if;
    return v_created;
  end if;
  -- #909: the Announcement goes through the table's own row guards (text,
  -- Termen, authorship stamp, the author's daily cap) and its fan-out trigger;
  -- any refusal there rolls the Event back with it. It copies the Event's
  -- Minimum Level, so it reaches exactly the Members who can see the Event.
  if coalesce(p_announce, false) then
    -- R53: the Announcement records the Event it was written for
    -- (private.guard_announcement_event reads this setting, never a client).
    perform set_config('osubb.announcement_event', v_created.id::text, true);
    insert into public.announcements(title, body, group_id, audience, min_level, deadline, created_by)
      values (v_created.title,
              private.event_announcement_body(v_created.starts_at, v_created.ends_at,
                                              v_created.location, v_created.description,
                                              v_created.all_day),
              v_created.group_id,
              case when v_group.is_organization then 'org' else 'local' end,
              v_created.min_level,
              -- The Termen is the Event's start; an all-day Event's (#1098, R63)
              -- is its end, the midnight after its last day (R71: every
              -- Announcement has a Termen; a timed start is never past here).
              case when v_created.all_day then v_created.ends_at else v_created.starts_at end,
              v_actor);
    perform set_config('osubb.announcement_event', '', true);
  else
    -- R39: without the Announcement, the Event tells its audience itself.
    perform private.notify_event_created(v_created, v_actor);
  end if;
  return v_created;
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
  -- #1098 (R63): an all-day Event's Announcement is written while the Event
  -- lasts; its Termen is the Event's end (R71).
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
              -- The Termen is the start; an all-day Event's is its end (R63, R71).
              case when v_row.all_day then v_row.ends_at else v_row.starts_at end,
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

create or replace function private.sync_event_announcement(p_before public.events, p_after public.events)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_old_title text;
  v_old_body text;
  v_new_title text;
  v_new_body text;
  v_audience text;
  v_deadline timestamptz;
begin
  -- What the Event wrote, as announcements_guard_text stores it (trimmed), so
  -- the comparison reads the stored text and the rewrite stores what it says.
  v_old_title := regexp_replace(p_before.title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_new_title := regexp_replace(p_after.title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_old_body := regexp_replace(
    private.event_announcement_body(p_before.starts_at, p_before.ends_at, p_before.location,
                                    p_before.description, p_before.all_day),
    '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_new_body := regexp_replace(
    private.event_announcement_body(p_after.starts_at, p_after.ends_at, p_after.location,
                                    p_after.description, p_after.all_day),
    '^[[:space:]]+|[[:space:]]+$', '', 'g');
  -- create_event's rule: the Organization Group's Announcement goes to the
  -- whole organisation, every other Group's to its own audience.
  select case when grp.is_organization then 'org' else 'local' end into v_audience
    from public.groups as grp
   where grp.id = p_after.group_id;
  -- The Termen is the start; an all-day Event's is its end (R63, R71).
  v_deadline := case when p_after.all_day then p_after.ends_at else p_after.starts_at end;

  perform set_config('osubb.announcement_event', p_after.id::text, true);
  update public.announcements as announcement
     set title = case when announcement.title = v_old_title then v_new_title else announcement.title end,
         body = case when announcement.body = v_old_body then v_new_body else announcement.body end,
         group_id = p_after.group_id,
         audience = v_audience,
         -- R68 (#1268): a level raised on the Announcement alone is never
         -- lowered by an Event edit: it takes the Event's level while it still
         -- followed the Event, and otherwise the higher of the two.
         min_level = case
                       when announcement.min_level = p_before.min_level
                         then p_after.min_level
                       else greatest(announcement.min_level, p_after.min_level)
                     end,
         deadline = v_deadline
   where announcement.event_id = p_after.id
     and (case when announcement.title = v_old_title then v_new_title else announcement.title end,
          case when announcement.body = v_old_body then v_new_body else announcement.body end,
          p_after.group_id, v_audience,
          case
            when announcement.min_level = p_before.min_level
              then p_after.min_level
            else greatest(announcement.min_level, p_after.min_level)
          end,
          v_deadline)
         is distinct from
         (announcement.title, announcement.body, announcement.group_id, announcement.audience,
          announcement.min_level, announcement.deadline);
  perform set_config('osubb.announcement_event', '', true);
end;
$$;

CREATE OR REPLACE FUNCTION private.guard_announcement_settings()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Named ahead of announcements_min_level_ck, so a direct write hears the rule.
  if new.min_level is null or new.min_level not in (0, 1, 2, 3, 5, 6) then
    raise exception using errcode = '23514', message = 'invalid_announcement_min_level';
  end if;
  -- R71: every Announcement and Deal has a Termen. Named ahead of the column's
  -- not-null, so a write that sends none, or an edit that clears it, hears the
  -- rule. A write that leaves the column out takes its default (a week).
  if new.deadline is null then
    raise exception using errcode = '23514', message = 'announcement_deadline_required';
  end if;
  if tg_op = 'INSERT' and (select auth.uid()) is not null
     and new.deadline < now() then
    raise exception using errcode = '23514', message = 'deadline_in_past';
  end if;
  -- R45: the Deal Code, trimmed (blank -> none), only on a Deal, at most 80.
  new.code := nullif(regexp_replace(coalesce(new.code, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  if new.code is not null and new.kind is distinct from 'deal' then
    raise sqlstate 'PT400' using message = 'code_only_on_deals';
  end if;
  if char_length(new.code) > 160 then
    raise sqlstate 'PT400' using message = 'deal_code_too_long';
  end if;
  -- R45: a Deal goes from the Organization Group to everyone, never critical
  -- or pinned. Nested, so an Announcement row never plans the Deal test.
  if new.kind = 'deal' then
    if new.audience is distinct from 'org'
       or new.min_level is distinct from 0
       or new.priority is distinct from 'normal'
       or new.pinned is distinct from false
       or not exists (select 1 from public.groups as grp
                       where grp.id = new.group_id and grp.is_organization) then
      raise exception using errcode = '23514', message = 'invalid_deal_settings';
    end if;
  end if;
  return new;
end;
$function$;

comment on function private.guard_announcement_settings() is
  'announcements_guard_settings (before insert or update): Minimum Level on the R29b ladder (23514 invalid_announcement_min_level); a Termen on every row, R71 (23514 announcement_deadline_required when a write sends none or clears it); a signed-in insert''s Termen not in the past (23514 deadline_in_past, R8/#909; an update is never judged against now); the Deal Code trimmed, only on a Deal, at most 160 (PT400 code_only_on_deals / deal_code_too_long); a Deal from the Organization Group to everyone, normal, unpinned (23514 invalid_deal_settings, R45).';

-- The comments that said an all-day Event's Announcement has no Termen. Each
-- replace must find its phrase, so a reworded comment fails here, not quietly.
do $$
declare
  v_old text;
  v_new text;
begin
  v_old := obj_description('private.create_event_impl(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer)'::regprocedure, 'pg_proc');
  v_new := replace(v_old, 'deadline = starts_at -- none for an all-day Event, #1098 --',
                          'deadline = starts_at -- an all-day Event''s ends_at, #1098 and R71 --');
  if v_new = v_old then
    raise exception 'create_event_impl comment: phrase not found';
  end if;
  execute format('comment on function private.create_event_impl(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) is %L', v_new);

  v_old := obj_description('private.sync_event_announcement(public.events, public.events)'::regprocedure, 'pg_proc');
  v_new := replace(v_old, 'Termen (the start; none for an all-day Event, R63)',
                          'Termen (the start; an all-day Event''s end, R63 and R71)');
  if v_new = v_old then
    raise exception 'sync_event_announcement comment: phrase not found';
  end if;
  execute format('comment on function private.sync_event_announcement(public.events, public.events) is %L', v_new);
end;
$$;
