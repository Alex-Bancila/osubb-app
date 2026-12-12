-- #1268: ruling R68 part 2 -- BCE manages every OSUBB-wide Event and Announcement.
--
-- Spec: docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md,
-- points 10-15. An OSUBB-wide item is an Event or Announcement on the
-- Organization Group, or an Announcement with the organisation Audience from
-- any Group (R49). Part 2 follows the rank: every live `activ` Member at BCE
-- (level 5) or above; part 1's Reach plays no role here.
--
--  10. No approval: BCE counts as BC in private.stamp_approval, so what a BCE
--      member creates is published at once and their edit keeps it approved.
--      Deciding other people's requests stays BC's (approval_decider). A BCE
--      author's content edit of an item rejected before R68 asks again.
--  11. Events on the Organization Group: private.can_manage_event admits level
--      5, so a BCE member edits, cancels, sets up Presence (Form, code) on
--      every published one they can read (a Cerere de aprobare stays its
--      author's, BC's and the Moderator's); private.can_award_presence lets them set its
--      points, and presence_points_outcomes pays the points they set. Deleting
--      for good stays the creator's, BC's and the Moderator's
--      (delete_event_impl, event_delete_forbidden), and so does moving another
--      author's off the Organization Group (update_event_impl,
--      event_move_forbidden); presence points still never reach BC or the
--      Moderator.
--  12. Form answers: a separate Form Instance on an Organization Event or
--      Announcement is read at level 5 (private.form_instance_reader_ids)
--      while the item is published and within its Minimum Level. A
--      single set stays its Form's writers' (R69) and BC's; deleting answers
--      for good stays a Form writer's at level 6.
--  13. Announcements on the Organization Group: private.can_manage_announcement
--      admits level 5 for edit and Form; deleting stays the creator's, BC's and
--      the Moderator's (private.can_delete_announcement, announcements_delete).
--  14. An organisation-Audience Announcement on another Group: only the
--      approval exemption; who edits and deletes it does not change.
--  15. Pins: the OSUBB-wide pin guard moves from level 6 to level 5.
--
-- And, since more people now edit Organization Events: an Event's own
-- Announcement keeps a Minimum Level raised on it alone: an Event edit gives it
-- the Event's level only while it followed the Event, and otherwise the higher
-- of the two (private.sync_event_announcement). The points preview refuses a cancelled Event,
-- as setting the points does.
--
-- Every replaced body is main's latest version of that function, rebuilt here.


-- ---------------------------------------------------------------------------
-- 10. No approval for BCE
-- ---------------------------------------------------------------------------

create or replace function private.stamp_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_level integer;
  v_org boolean;
  -- A Campaign is a reporting label, never content (ADR-0007): changing or
  -- clearing it -- a Campaign manager's deletion does -- asks nobody again (M4).
  v_skip constant text[] := array['approval_status', 'approval_decided_by', 'approval_decided_at', 'rejection_reason',
                                  'updated_at', 'pinned', 'cancelled_at', 'cancel_reason', 'announce_on_approval',
                                  'campaign_id',
                                  -- R53: the Event an Announcement was written for is
                                  -- bookkeeping, never content -- its link being written or
                                  -- cleared (the Event deleted) asks nobody again.
                                  'event_id', 'from_event',
                                  -- #1152: computed from code after this trigger, so null
                                  -- in NEW here; code is compared itself.
                                  'has_code'];
  v_was_org boolean;
  v_changed boolean;
begin
  -- The decision commands write the approval columns themselves -- on an
  -- update only: an insert is always judged (M7).
  if tg_op = 'UPDATE' and coalesce(current_setting('osubb.deciding_approval', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- A client value is ignored: the stamp decides.
    new.approval_status := 'approved';
    new.approval_decided_by := null;
    new.approval_decided_at := null;
    new.rejection_reason := null;
    if v_actor is null then
      return new;  -- migrations, seed, jobs: published
    end if;
    -- A Deal (R45) is the OSUBB Deals team's own publication, never a request.
    if tg_table_name = 'announcements' and (to_jsonb(new) ->> 'kind') = 'deal' then
      return new;
    end if;
    select grp.is_organization into v_org from public.groups as grp where grp.id = new.group_id;
    -- OSUBB-wide: the Organization Group, or an Announcement whose Audience is
    -- the whole organisation from any Group (security review of 2026-10-11).
    v_org := coalesce(v_org, false)
             or (tg_table_name = 'announcements' and (to_jsonb(new) ->> 'audience') = 'org');
    v_level := coalesce(private.actor_level(v_actor), 0);
    -- R68 (#1268), point 10: BCE publishes OSUBB-wide at once, as BC does.
    if v_org and v_level < 5 then
      new.approval_status := 'pending';
    end if;
    return new;
  end if;
  -- UPDATE: the approval columns are kept; an author's content edit of a
  -- decided OSUBB-wide row re-enters review.
  new.approval_status := old.approval_status;
  new.approval_decided_by := old.approval_decided_by;
  new.approval_decided_at := old.approval_decided_at;
  new.rejection_reason := old.rejection_reason;
  if v_actor is null then
    return new;
  end if;
  if tg_table_name = 'announcements' and (to_jsonb(new) ->> 'kind') = 'deal' then
    return new;
  end if;
  select grp.is_organization into v_org from public.groups as grp where grp.id = new.group_id;
  v_org := coalesce(v_org, false)
           or (tg_table_name = 'announcements' and (to_jsonb(new) ->> 'audience') = 'org');
  if not v_org then
    -- No longer OSUBB-wide -- moved to a local Group, or the Audience narrowed:
    -- there is nothing to approve, so a pending or rejected row is published
    -- by the change itself (I2). An Announcement it asked for is not written:
    -- a local Event's Announcement is its author's to post.
    if old.approval_status <> 'approved' then
      new.approval_status := 'approved';
      new.approval_decided_by := null;
      new.approval_decided_at := null;
      new.rejection_reason := null;
      if tg_table_name = 'events' then
        new.announce_on_approval := false;
      end if;
    end if;
    return new;
  end if;
  v_level := coalesce(private.actor_level(v_actor), 0);
  -- R68 (#1268), point 10: a BCE edit keeps the status, as a BC edit does --
  -- except a BCE author's content edit of an item rejected before R68, which
  -- asks again rather than stay rejected for good (BC approves only pending).
  if v_level >= 5 then
    if v_level < 6
       and old.approval_status = 'rejected'
       and (to_jsonb(new) - v_skip) is distinct from (to_jsonb(old) - v_skip) then
      new.approval_status := 'pending';
      new.approval_decided_by := null;
      new.approval_decided_at := null;
      new.rejection_reason := null;
    end if;
    return new;
  end if;
  -- Became OSUBB-wide by this very change -- a local Event moved onto the
  -- Organization Group, an Audience widened -- below BC: a request, whoever
  -- made it (a Group Manager may move a member's Event; security review of
  -- 2026-10-13).
  select grp.is_organization into v_was_org from public.groups as grp where grp.id = old.group_id;
  v_was_org := coalesce(v_was_org, false)
               or (tg_table_name = 'announcements' and (to_jsonb(old) ->> 'audience') = 'org');
  if not v_was_org then
    new.approval_status := 'pending';
    new.approval_decided_by := null;
    new.approval_decided_at := null;
    new.rejection_reason := null;
    return new;
  end if;
  -- A content change by any writer below BC asks again.
  v_changed := (to_jsonb(new) - v_skip) is distinct from (to_jsonb(old) - v_skip);
  if v_changed and old.approval_status in ('approved', 'rejected') then
    new.approval_status := 'pending';
    new.approval_decided_by := null;
    new.approval_decided_at := null;
    new.rejection_reason := null;
  end if;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 11. Events on the Organization Group
-- ---------------------------------------------------------------------------

create or replace function private.can_manage_event(p_event_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.auth_is_member(), false)
     and exists (
       select 1
         from public.events as event
         join public.groups as grp on grp.id = event.group_id
        where event.id = p_event_id
          and private.can_read_event(event.group_id, event.min_level, (select auth.uid()))
          and case
                -- #582: the Organization is the Group carrying the marker. Its
                -- Events belong to their creator, or to BCE, BC and the
                -- Moderator (R68 #1268, point 11; delete_event_impl keeps
                -- deleting for good to the creator, BC and the Moderator). A
                -- BCE member manages only a published one: a Cerere de
                -- aprobare is read by its author, BC and the Moderator alone.
                when grp.is_organization then
                  event.created_by = (select auth.uid())
                  or coalesce(private.actor_level(), -1) >= 6
                  or (coalesce(private.actor_level(), -1) >= 5
                      and event.approval_status = 'approved')
                -- Every other Group: BC/Moderator, or a Group Manager/Responsible
                -- on the path of an active Group.
                else coalesce(private.can_manage_group_work(event.group_id), false)
              end
     );
$$;

create or replace function private.update_event_impl(p_event_id bigint, p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_capacity integer, p_description text, p_min_level integer, p_campaign_id bigint, p_all_day boolean DEFAULT NULL::boolean)
 RETURNS events
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_level integer;
  v_event public.events%rowtype;
  v_updated public.events%rowtype;
  v_target public.groups%rowtype;
  v_recipients uuid[];
  v_old_members uuid[];
  v_fields text[];
  v_parts text[];
  v_constraint text;
  v_all_day boolean;
begin
  -- 1. Malformed input, judged for everyone before the gate.
  if p_title is null or p_title !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'invalid_event_title';
  end if;
  -- #673 (R8): measured as stored (btrim).
  perform private.require_text_length('title', btrim(p_title), 3, 240);
  perform private.require_formatted_text_length('description', btrim(p_description));
  -- Security pass 2026-09-27 (L1): events_location_length_ck, measured as stored.
  perform private.require_text_length('location', btrim(p_location), null, 400);
  if p_type is null or p_type not in ('sedinta', 'activitate', 'call', 'eveniment', 'deadline', 'recrutare') then
    raise sqlstate 'PT400' using message = 'invalid_event_type';
  end if;
  if p_starts_at is null or (p_ends_at is not null and p_ends_at <= p_starts_at) then
    raise sqlstate 'PT400' using message = 'invalid_event_interval';
  end if;
  -- #1098 (R63): events_all_day_bounds_ck, create_event's reason. A null
  -- p_all_day (a client from before it) keeps the Event's own, judged at
  -- step 5 once the row is loaded.
  if p_all_day and (
       p_ends_at is null
       or (p_starts_at at time zone 'Europe/Bucharest')::time <> time '00:00'
       or (p_ends_at at time zone 'Europe/Bucharest')::time <> time '00:00') then
    raise sqlstate 'PT400' using message = 'invalid_all_day_bounds';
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

  -- 2. Gate.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end;

  -- 3a. #1145 (audit M6): the Group the call names -- a move's target, or the
  --     Event's own on an edit in place -- is held FOR SHARE before the Event
  --     row, the order archive_group takes (the Groups, then the subtree's
  --     Events), so the two serialize instead of deadlocking and a move's
  --     target status, judged after authority, is the one a concurrent
  --     archive committed; concurrent edits share the row. Unconditional on
  --     purpose: whether the call is a move is known only once the Event row
  --     is locked, and an edit in place only waits here (it is still not
  --     refused when its Group has been archived meanwhile, the header's
  --     reason 2). An unknown Group locks nothing and is judged below.
  perform 1 from public.groups as target where target.id = p_group_id for share;
  -- 3. Lock the Event before inspecting its state; concurrent edits and cancellation serialize.
  select * into v_event from public.events where id = p_event_id for no key update;
  if not found or coalesce(private.actor_level(v_actor), -1) < v_event.min_level then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  perform 1 from public.profiles where id = v_actor and status = 'activ' for share;
  if not found then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;

  -- 4. Visibility is judged before authority: a hidden Event is a missing one.
  --    #756: the events_read rule itself, so an Event of a Private Group is
  --    missing for an outsider rather than forbidden.
  v_level := private.actor_level(v_actor);
  if not private.can_read_event(v_event.group_id, v_event.min_level, v_actor) then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  -- #934: who manages the Event is one rule, private.can_manage_event, which
  -- the other command and the event_attendance_read policy read too. Hold the
  -- roster rows a Group Role answer rests on FOR SHARE, then ask again on the
  -- locked snapshot (require_group_work_manager's discipline), so a Group Role
  -- removed concurrently serializes behind this decision. BC, the Moderator and
  -- an Organization Event's creator rest on the Profile row held above.
  if not private.can_manage_event(p_event_id) then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  perform 1
     from public.groups as target
     join public.group_members as gm on target.path @> array[gm.group_id]
    where target.id = v_event.group_id
      and gm.member_id = v_actor
      and gm.group_role in ('manager', 'responsible')
    order by gm.group_id
      for share of gm;
  if not private.can_manage_event(p_event_id) then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;

  -- An unknown Group is refused as "you may not", never as "no such Group".
  -- The ACTIVE requirement belongs to the move, not to the argument: see the
  -- header (reason 2). An edit that keeps the Event in its own Group is left
  -- to step 4's rule, which already gates a Group Role on the Group's status.
  -- On a move this reads the row step 3a holds.
  select * into v_target from public.groups where id = p_group_id;
  if not found then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  if p_group_id is distinct from v_event.group_id then
    -- R68 (#1268), point 11: BCE edits another author's Organization Event but
    -- never takes it off the Organization Group, where it would no longer be
    -- delete_event's to refuse; that stays the creator's, BC's and the
    -- Moderator's.
    if v_level < 6
       and v_event.created_by is distinct from v_actor
       and exists (select 1 from public.groups as grp
                    where grp.id = v_event.group_id and grp.is_organization) then
      raise exception using errcode = '42501', message = 'event_move_forbidden';
    end if;
    -- Even an Organization Event's creator must hold authority in the new Group.
    begin
      if v_target.is_organization then
        if v_level < 6 then
          -- Lock only roster rows here; on a move the target Group row is
          -- held FOR SHARE at step 3a (#1145). The legacy mirror upserts that
          -- once made a Group SHARE lock unsafe are gone since #586.
          perform 1 from public.group_members as gm
            where gm.member_id = v_actor and gm.group_role in ('manager', 'responsible')
            order by gm.group_id for share of gm;
          if not found then
            raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
          end if;
        end if;
      else
        perform private.require_group_work_manager(p_group_id);
      end if;
    exception when insufficient_privilege then
      raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
    end;
    -- #1145 (audit M6): the target must be active, judged after its authority
    -- on the row held at step 3a (PT409 group_archived, the creators' reason
    -- since #1127). A Group Role below level 6 already failed the rule above.
    if v_target.status <> 'active' then
      raise sqlstate 'PT409' using message = 'group_archived';
    end if;
  end if;

  -- 5. Minimum Level, judged against the loaded target Group and the live actor.
  if p_min_level < v_target.min_level then
    raise sqlstate 'PT400' using message = 'event_min_level_below_group';
  end if;
  if v_level < 9 and p_min_level > v_level then
    raise sqlstate 'PT400' using message = 'event_min_level_above_actor';
  end if;
  -- #1098 (R63): Toată ziua as asked, or -- p_all_day null, a client from
  -- before it -- as the Event already is, so such an edit never turns an
  -- all-day Event into a timed one; its bounds then answer to the kept value.
  v_all_day := coalesce(p_all_day, v_event.all_day);
  if p_all_day is null and v_all_day and (
       p_ends_at is null
       or (p_starts_at at time zone 'Europe/Bucharest')::time <> time '00:00'
       or (p_ends_at at time zone 'Europe/Bucharest')::time <> time '00:00') then
    raise sqlstate 'PT400' using message = 'invalid_all_day_bounds';
  end if;

  -- 6. Terminal state.
  if v_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;
  -- 6b. #1239 (R67 decision 18): once a Presence Code is given, the Tasks
  --     Presence pays name the Event's Group and Campaign, so neither
  --     changes. The Event row held above keeps a first code from landing
  --     meanwhile (give_presence_code holds it FOR SHARE).
  if (p_group_id is distinct from v_event.group_id or p_campaign_id is distinct from v_event.campaign_id)
     and private.event_presence_started(p_event_id) then
    raise sqlstate 'PT409' using message = 'event_presence_started';
  end if;

  -- 7. Full-state replace: every column the caller names is written, so a null
  --    argument CLEARS a nullable column instead of leaving the old value.
  -- #601: the old Group's whole Group Audience, not only its explicit roster -- and,
  -- like every Event recipient, only those who can read the Event at its NEW
  -- Minimum Level (private.can_read_event, the events_read rule) -- and, since
  -- #756, in its NEW Group, so a move into a Private Group tells no outsider.
  -- #929 (R32): the Group Audience that Notifications reach, so no BC or
  -- Moderator hears of it through membership.
  -- Final review of 2026-10-13 (I2): an audience never told of a pending or
  -- rejected Event is not told of its move either.
  if v_event.approval_status = 'approved' then
    select array_agg(member_id) into v_old_members
      from private.group_notification_audience(v_event.group_id) as member_id
     where private.can_read_event(p_group_id, p_min_level, member_id);
  end if;
  -- #691: the Campaign is judged by events_validate_campaign against the Event's
  -- (possibly new) Group; a move carrying a Campaign off the new path, an unknown
  -- id or a newly attached inactive Campaign is PT400 invalid_campaign.
  begin
    update public.events set title = btrim(p_title), type = p_type::public.event_type,
      group_id = p_group_id, starts_at = p_starts_at, ends_at = p_ends_at,
      all_day = v_all_day,
      location = nullif(btrim(p_location), ''), capacity = p_capacity,
      description = nullif(btrim(p_description), ''), min_level = p_min_level,
      campaign_id = p_campaign_id
     where id = p_event_id returning * into v_updated;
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
  -- #1239: the Presence instance takes the new title and Group, and the Form
  -- window the new dates.
  perform private.sync_event_presence(v_event, v_updated);
  select array_agg(recipient) into v_recipients
    from private.event_notification_recipients(p_event_id) as recipient;
  -- Published by the move (spec 2026-10-11, final review I2): a pending or
  -- rejected OSUBB-wide Event that left the Organization Group is approved by
  -- private.stamp_approval; its new Group hears of it as a new Event, not of
  -- the changes to one it never saw.
  if v_event.approval_status <> 'approved' and v_updated.approval_status = 'approved' then
    perform private.notify_event_created(v_updated, v_actor);
    -- #1150: the Event's own Announcement follows it, after the Event's
    -- notices, so who hears "new" or "changed" of the Event is decided as
    -- before.
    perform private.sync_event_announcement(v_event, v_updated);
    return v_updated;
  end if;
  -- #1130 (audit M7): the old Group's audience hears of the move only while
  -- the Event stays approved. A move by a Manager below BC onto the
  -- Organization Group sends it back to pending (private.stamp_approval), so
  -- v_recipients is empty and the old audience must not get "Eveniment
  -- actualizat" of an Event events_read now hides from them: approve_event
  -- tells them, "new" or "changed" through private.told_of, with the rest of
  -- the organisation once BC decides.
  if v_event.group_id is distinct from v_updated.group_id
     and v_updated.approval_status = 'approved' then
    v_recipients := coalesce(v_recipients, '{}'::uuid[]) || coalesce(v_old_members, '{}'::uuid[]);
  end if;
  -- R53 (2026-10-14): every content change tells them, in one notice per
  -- edit that names what changed and spells out a new schedule, place, Group
  -- or Minimum Level (private.notify_event: "Eveniment nou" to anyone never
  -- told of the Event, such as a new Group's audience). #691: a Campaign is a
  -- label -- absent from both lists, so a Campaign-only edit tells nobody.
  v_fields := array_remove(array[
    case when v_event.title is distinct from v_updated.title then 'titlu' end,
    case when v_event.description is distinct from v_updated.description then 'descriere' end,
    case when v_event.type is distinct from v_updated.type then 'tip' end,
    case when v_event.starts_at is distinct from v_updated.starts_at
           or v_event.ends_at is distinct from v_updated.ends_at
           or v_event.all_day is distinct from v_updated.all_day then 'programare' end,
    case when v_event.location is distinct from v_updated.location then 'locație' end,
    case when v_event.capacity is distinct from v_updated.capacity then 'capacitate' end,
    case when v_event.group_id is distinct from v_updated.group_id then 'grup' end,
    case when v_event.min_level is distinct from v_updated.min_level then 'nivel minim' end
  ], null);
  -- The notice names what changed, then always the current schedule and
  -- place: a later edit refreshes an unread notice in place, and must never
  -- hide that the time or the place moved before it.
  if cardinality(v_fields) > 0 then
    v_parts := array_remove(array[
      'Modificat: ' || array_to_string(v_fields, ', '),
      'Programare: '
        || case when v_updated.all_day then
             -- #1098: days only, the last one the day before the exclusive end.
             to_char(v_updated.starts_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY')
             || case when ((v_updated.ends_at at time zone 'Europe/Bucharest') - interval '1 day')::date
                          > (v_updated.starts_at at time zone 'Europe/Bucharest')::date
                     then ' - ' || to_char((v_updated.ends_at at time zone 'Europe/Bucharest') - interval '1 day', 'DD.MM.YYYY')
                     else '' end
             || ', toată ziua'
           else
             to_char(v_updated.starts_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI')
             || coalesce(' - ' || to_char(v_updated.ends_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI'), '')
           end,
      'Locație: ' || v_updated.location,
      case when v_event.group_id is distinct from v_updated.group_id then 'Grup: ' || v_target.name end,
      case when v_event.min_level is distinct from v_updated.min_level
        then 'Nivel minim: ' || v_updated.min_level::text end
    ], null);
    perform private.notify_event(v_updated, v_actor, v_recipients, array_to_string(v_parts, '. '));
  end if;
  -- #1150 (audit M8): the Event's own Announcement now says what the Event
  -- says -- after the Event's notices, so who hears "new" or "changed" of the
  -- Event is decided exactly as before.
  perform private.sync_event_announcement(v_event, v_updated);
  return v_updated;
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
  -- The Termen is the start; an all-day Event's Announcement has none (R63).
  v_deadline := case when not p_after.all_day then p_after.starts_at end;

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

create or replace function private.delete_event_impl(p_event_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_event public.events%rowtype;
  v_rsvps integer;
begin
  -- cancel_event's gate, step for step (#934): the Event is managed by one rule.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end;
  -- Nothing hangs below an Event but its RSVPs and its own Announcement, so
  -- the target is FOR UPDATE.
  select * into v_event from public.events where id = p_event_id for update;
  if not found or coalesce(private.actor_level(v_actor), -1) < v_event.min_level then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  perform 1 from public.profiles where id = v_actor and status = 'activ' for share;
  if not found then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  if not private.can_read_event(v_event.group_id, v_event.min_level, v_actor) then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  if not private.can_manage_event(p_event_id) then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  perform 1
     from public.groups as target
     join public.group_members as gm on target.path @> array[gm.group_id]
    where target.id = v_event.group_id
      and gm.member_id = v_actor
      and gm.group_role in ('manager', 'responsible')
    order by gm.group_id
      for share of gm;
  if not private.can_manage_event(p_event_id) then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  -- R68 (#1268), point 11: BCE manages every Organization Event but deletes
  -- for good only its own; another author's is BC's and the Moderator's.
  if v_event.created_by is distinct from v_actor
     and coalesce(private.actor_level(v_actor), -1) < 6
     and exists (select 1 from public.groups as grp
                  where grp.id = v_event.group_id and grp.is_organization) then
    raise exception using errcode = '42501', message = 'event_delete_forbidden';
  end if;

  -- The RSVPs cascade with the row; the Event's Notifications go with it.
  -- #1150 (audit M8): so does the Announcement the Event wrote for itself
  -- (announcements.event_id), with its Notifications, as delete_group
  -- deletes a subtree's; its reads cascade. Its rows are locked in id order
  -- after the Event, the order update_event and cancel_event reach them in.
  select count(*)::integer into v_rsvps from public.event_attendance where event_id = p_event_id;
  perform 1 from public.announcements as announcement
    where announcement.event_id = p_event_id
    order by announcement.id
      for update of announcement;
  delete from public.notifications
   where subject in (select 'announcement:' || announcement.id::text
                       from public.announcements as announcement
                      where announcement.event_id = p_event_id);
  delete from public.announcements where event_id = p_event_id;
  delete from public.notifications where subject = 'event:' || p_event_id::text;
  delete from public.events where id = p_event_id;

  return jsonb_build_object('rsvps', v_rsvps);
end;
$function$;

create function private.can_award_presence(p_group_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- Who sets, changes or takes off an Event's presence points: whoever adds a
  -- completed Task in its Group (decision 15), and -- R68 (#1268), point 11 --
  -- a BCE member on an Event of the active Organization Group, which no other
  -- Task write reaches.
  select coalesce(private.can_award_in_group(p_group_id), false)
      or (coalesce(public.auth_is_member(), false)
          and coalesce(private.caller_level(), -1) >= 5
          and exists (select 1 from public.groups as grp
                       where grp.id = p_group_id and grp.is_organization and grp.status = 'active'));
$$;

create or replace function private.apply_event_presence(p_event public.events, p_actor uuid, p_form_id bigint, p_difficulty integer, p_rating integer)
 RETURNS public.event_presence
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_presence       public.event_presence%rowtype;
  v_form           public.forms%rowtype;
  v_level          integer := coalesce(private.actor_level(p_actor), -1);
  v_old_form       bigint;
  v_new_form       boolean;
  v_points_changed boolean;
  v_instance       bigint;
  v_old_instance   bigint;
begin
  select * into v_presence
    from public.event_presence as presence
   where presence.event_id = p_event.id
     for update;

  -- Removing Presence: only before the first code (its instance, having no
  -- Response, goes with it: event_presence_release_form).
  if p_form_id is null then
    if v_presence.event_id is null then
      return null;
    end if;
    if v_presence.started_at is not null then
      raise sqlstate 'PT409' using message = 'event_presence_started';
    end if;
    -- Removing Presence takes its points off too, which needs what taking
    -- them off alone needs (below).
    if v_presence.difficulty is not null
       and not private.can_award_presence(p_event.group_id) then
      raise exception using errcode = '42501', message = 'presence_points_forbidden';
    end if;
    delete from public.event_presence where event_id = p_event.id;
    return null;
  end if;

  if v_presence.event_id is not null then
    select instance.form_id into v_old_form
      from public.form_instances as instance
     where instance.id = v_presence.form_instance_id;
  end if;
  v_new_form := v_old_form is distinct from p_form_id;
  v_points_changed := p_difficulty is distinct from v_presence.difficulty
                      or p_rating is distinct from v_presence.rating;

  -- After the first code the Form is fixed, and the points change only
  -- through #1240's step for everyone (decision 18). The same setup again
  -- changes nothing.
  if v_presence.started_at is not null then
    if v_new_form or v_points_changed then
      raise sqlstate 'PT409' using message = 'event_presence_started';
    end if;
    return v_presence;
  end if;
  if not v_new_form and not v_points_changed then
    return v_presence;
  end if;
  if p_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;

  -- A new Form: held FOR SHARE (20261202135150_forms.sql's protocol), seen by
  -- the caller as in Formulare (private.caller_sees_form, R69), at or above
  -- its Minimum Level below BC, unarchived, made for separate answers and
  -- inside its reach (R69 decision 2). A Form already placed stays, whatever
  -- has become of it since; the Event never moves out of its reach
  -- (events_guard_form_reach).
  if v_new_form then
    select * into v_form
      from public.forms as form
     where form.id = p_form_id
       for share;
    if not found
       or not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at)
       or (v_level < 6 and v_level < v_form.min_level) then
      raise sqlstate 'PT404' using message = 'form_not_found';
    end if;
    if v_form.archived_at is not null then
      raise sqlstate 'PT409' using message = 'form_archived';
    end if;
    if v_form.instance_mode <> 'separate' then
      raise sqlstate 'PT400' using message = 'single_form_not_allowed_for_event';
    end if;
    perform private.require_form_reach(v_form.id, p_event.group_id);
  end if;

  -- Setting, changing or taking off the points needs what adding a completed
  -- Task in the Event's Group needs (decision 15); a manager who cannot
  -- passes them back unchanged.
  if v_points_changed and not private.can_award_presence(p_event.group_id) then
    raise exception using errcode = '42501', message = 'presence_points_forbidden';
  end if;

  if v_new_form then
    insert into public.form_instances (form_id, group_id, label)
    values (v_form.id, p_event.group_id, left(p_event.title, 240))
    returning id into v_instance;
  else
    v_instance := v_presence.form_instance_id;
  end if;

  if v_presence.event_id is null then
    insert into public.event_presence
      (event_id, form_instance_id, difficulty, rating, points_set_by, form_open_until)
    values
      (p_event.id, v_instance, p_difficulty, p_rating,
       case when p_difficulty is not null then p_actor end,
       private.presence_form_open_until(p_event.starts_at, p_event.ends_at))
    returning * into v_presence;
    insert into private.event_presence_secrets (event_id) values (p_event.id);
    return v_presence;
  end if;

  v_old_instance := v_presence.form_instance_id;
  update public.event_presence
     set form_instance_id = v_instance,
         difficulty       = p_difficulty,
         rating           = p_rating,
         points_set_by    = case when not v_points_changed then points_set_by
                                 when p_difficulty is null then null
                                 else p_actor end
   where event_id = p_event.id
  returning * into v_presence;
  -- The Form swapped before the first code: its old instance goes.
  if v_new_form then
    perform private.release_presence_instance(v_old_instance);
  end if;
  return v_presence;
end;
$function$;

create or replace function private.set_event_presence_points_impl(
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
  if not private.can_award_presence(v_event.group_id) then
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

create or replace function private.preview_event_presence_points_impl(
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
  if not private.can_award_presence(v_event.group_id) then
    raise exception using errcode = '42501', message = 'presence_points_forbidden';
  end if;
  -- R68 (#1268): set_event_presence_points' state check, so a preview never
  -- reports a change the command refuses.
  if v_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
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

create or replace function private.presence_points_outcomes(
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
    select grp.status, grp.min_level, grp.path, grp.is_organization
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
                        -- R68 (#1268), point 11: BCE gives points on an
                        -- Organization Event, which no Group position reaches.
                        or (setter.level >= 5 and target.is_organization)
                        or setter.manages
                        or (setter.responsible and not member.leads))
             then 'not_awardable'
         end
    from member
    left join setter on true
    left join target on true;
$$;

-- ---------------------------------------------------------------------------
-- 12. Separate Form answers on Organization items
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
           announcement.min_level,
           announcement.approval_status,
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
           event.approval_status,
           grp.is_organization
      from public.event_presence as presence
      join public.events as event on event.id = presence.event_id
      join public.form_instances as instance on instance.id = presence.form_instance_id
      join public.groups as grp on grp.id = event.group_id
      join public.forms as form on form.id = instance.form_id
     where instance.closed_at is null
       and form.archived_at is null
  ), written as materialized (
    -- R69 decision 3 (#1269): every instance of a Form whose Group the
    -- caller writes in -- the single set, every loc open or closed, and the
    -- archive. Below level 6 only: BC and the Moderator read every instance
    -- through their own branch wherever this set is read.
    select instance.id as instance_id
      from public.form_instances as instance
      join public.forms as form on form.id = instance.form_id
     where (select private.caller_level()) < 6
       and form.group_id = any ((select private.form_writer_group_ids())::bigint[])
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
  select coalesce(array_agg(distinct found.instance_id order by found.instance_id), '{}'::bigint[])
    from (
      select item.instance_id
        from item
        cross join caller
        left join decided on decided.group_id = item.group_id
       where caller.live
         -- R68 (#1268), point 12: BCE reads an Organization item's separate
         -- set, on a published Announcement it can read (its Minimum Level).
         and case when item.is_organization
                  then item.created_by = caller.uid
                       or caller.level >= 6
                       or (caller.level >= 5 and caller.level >= item.min_level
                           and item.approval_status = 'approved')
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
         -- R68 (#1268), point 12: BCE on a published Organization Event.
         and case when event_item.is_organization
                  then event_item.created_by = caller.uid
                       or caller.level >= 6
                       or (caller.level >= 5 and event_item.approval_status = 'approved')
                  else coalesce(decided.manages, false)
             end
      -- R69 (#1269): the Form's writers.
      union all
      select written.instance_id
        from written
        cross join caller
       where caller.live
    ) as found;
$$;

-- ---------------------------------------------------------------------------
-- 13. Announcements on the Organization Group; 15. pins
-- ---------------------------------------------------------------------------

create or replace function private.can_manage_announcement(p_group_id bigint, p_kind text, p_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.auth_is_member(), false)
     and coalesce(
           case when p_kind = 'deal'
                then private.can_manage_deal(p_created_by)
                when exists (select 1 from public.groups as grp
                              where grp.id = p_group_id and grp.is_organization)
                -- R68 (#1268), point 13: BCE, BC and the Moderator edit them;
                -- deleting is private.can_delete_announcement's.
                then p_created_by = (select auth.uid()) or private.caller_level() >= 5
                else private.can_manage_group_work(p_group_id)
           end, false);
$$;

create function private.can_delete_announcement(p_group_id bigint, p_kind text, p_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- The edit rule, less BCE on another author's Organization Announcement
  -- (R68 #1268, point 13). A Deal keeps the OSUBB Deals team's own rule.
  select coalesce(private.can_manage_announcement(p_group_id, p_kind, p_created_by), false)
     and (p_kind = 'deal'
          or p_created_by = (select auth.uid())
          or private.caller_level() >= 6
          or not exists (select 1 from public.groups as grp
                          where grp.id = p_group_id and grp.is_organization));
$$;

drop policy announcements_delete on public.announcements;
create policy announcements_delete on public.announcements
  for delete to authenticated
  using (public.auth_is_member() and private.can_delete_announcement(group_id, kind, created_by));

create or replace function private.guard_announcement_pin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_org boolean;
begin
  if v_actor is null or new.kind = 'deal' then
    return new;  -- a migration / seed / job; a Deal is never pinned by R45's own constraint
  end if;
  -- A pin: pinned changing on an update, or a row written already pinned
  -- (security review of 2026-10-13: the compose sheet offers the pin at
  -- creation).
  if tg_op = 'UPDATE' and new.pinned is not distinct from old.pinned then
    return new;
  end if;
  if tg_op = 'INSERT' and not coalesce(new.pinned, false) then
    return new;
  end if;
  select grp.is_organization into v_org from public.groups as grp where grp.id = new.group_id;
  v_org := coalesce(v_org, false) or new.audience = 'org';
  -- R68 (#1268), point 15: BCE pins OSUBB-wide as BC does.
  if v_org and coalesce(private.actor_level(v_actor), 0) < 5 then
    raise exception using errcode = '42501', message = 'announcement_pin_forbidden';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function private.can_delete_announcement(bigint, text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.can_delete_announcement(bigint, text, uuid) to authenticated;
revoke execute on function private.can_award_presence(bigint) from public, anon, authenticated, service_role;

comment on function private.can_award_presence(bigint) is
  'R68 (#1268), point 11: who sets, changes or takes off an Event''s presence points -- private.can_award_in_group''s rule, and a live BCE member, BC or the Moderator on the active Organization Group. Read by apply_event_presence, set_event_presence_points and its preview. Who receives them stays private.presence_points_outcomes''s.';

comment on function private.can_delete_announcement(bigint, text, uuid) is
  'R68 (#1268), point 13: who deletes an Announcement for good -- private.can_manage_announcement''s rule, less a BCE member on another author''s Announcement on the Organization Group, which stays its creator''s, BC''s and the Moderator''s. Read by announcements_delete.';

