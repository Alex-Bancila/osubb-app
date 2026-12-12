-- #1267: ruling R68 part 1 -- a BCE leader runs the Groups below their Home Group.
--
-- Spec: docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md, points 1-9.
-- A BCE leader is a live `activ` Member at level >= 5 holding a `manager` or
-- `responsible` roster row (a Home Group). Their Reach is every Group strictly
-- below a Home Group. In the Reach they appoint and remove Group Responsibles
-- and Group Managers, create Child Groups (private under a public parent
-- included), edit the operational settings, archive, unarchive and delete, and
-- switch privacy -- the Group Manager's structural powers. The Home Group itself
-- stays with its own Managers and BC, and structure (update_group_structure)
-- stays BC's apart from privacy, which moves into its own command here.
--
-- Shape: every Group command keeps its gate and falls back to the Reach only
-- when that gate refuses (`exception when insufficient_privilege`), so nothing
-- anyone could do before changes. Three protections bind only the new powers:
-- a caller admitted by the Reach never changes the existing position of a
-- holder at BCE rank or above -- removal, demotion, promotion or title
-- (42501 group_leader_protected); never appoints themselves, in set_group_role
-- or as create_group's Manager (42501 group_manage_forbidden), since a row
-- they gave themselves would lift the other two; and never archives or deletes
-- a subtree where someone else at BCE rank or above holds a position
-- (PT409 group_has_senior_leaders). Every other refusal stays
-- 42501 group_manage_forbidden. No Notification is added (point 9).
--
-- Every replaced body is main's latest version of that function, rebuilt here.

-- ---------------------------------------------------------------------------
-- The Reach: one predicate and one locking gate
-- ---------------------------------------------------------------------------
create function private.in_bce_reach(p_group_id bigint, p_actor uuid, p_include_self boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.actor_level(p_actor), -1) >= 5
     and exists (
       select 1
         from public.groups as target
         join public.group_members as gm on target.path @> array[gm.group_id]
        where target.id = p_group_id
          and gm.member_id = p_actor
          and gm.group_role in ('manager', 'responsible')
          and (p_include_self or gm.group_id <> target.id));
$$;

create function private.require_bce_reach(p_group_id bigint, p_include_self boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
begin
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end;
  -- The live Profile first, then the roster rows the authority rests on, both
  -- held FOR SHARE through the transaction -- require_group_work_manager's
  -- order, never a groups row.
  perform 1 from public.profiles as profile
    where profile.id = v_actor and profile.status = 'activ'
    for share of profile;
  if not found or coalesce(private.actor_level(v_actor), -1) < 5 then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  -- An archived target is refused, as can_manage_group_work refuses it to a
  -- Group Manager below level 6; unarchive_group reads the Reach itself.
  perform 1
     from public.groups as target
     join public.group_members as gm on target.path @> array[gm.group_id]
    where target.id = p_group_id
      and target.status = 'active'
      and gm.member_id = v_actor
      and gm.group_role in ('manager', 'responsible')
      and (p_include_self or gm.group_id <> target.id)
    order by gm.group_id
      for share of gm;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  return v_actor;
end;
$$;

-- Point 7: a caller below level 6 who is not a Group Manager of the target
-- (so only the Reach admitted them) never archives or deletes a subtree in
-- which someone else at BCE rank or above holds a Manager or Responsible row.
create function private.require_no_senior_leaders(p_group_id bigint, p_actor uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(private.actor_level(p_actor), -1) >= 6
     or private.group_role_of(p_group_id, p_actor) = 'manager' then
    return;
  end if;
  if exists (
    select 1
      from public.groups as below
      join public.group_members as gm on gm.group_id = below.id
      join public.profiles as holder on holder.id = gm.member_id
      join public.roles as role on role.id = holder.role
     where below.path @> array[p_group_id]
       and gm.group_role in ('manager', 'responsible')
       and gm.member_id <> p_actor
       and holder.status = 'activ'
       and role.level >= 5
  ) then
    raise sqlstate 'PT409' using message = 'group_has_senior_leaders';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- set_group_private: privacy out of the structure command (point 8)
-- ---------------------------------------------------------------------------
create function private.set_group_private_impl(p_group_id bigint, p_is_private boolean)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor   uuid;
  v_group   public.groups%rowtype;
  v_parent  public.groups%rowtype;
  v_updated public.groups%rowtype;
begin
  -- 1. Malformed for every caller: a null is never read as "public".
  if p_is_private is null then
    raise sqlstate 'PT400' using message = 'invalid_group_privacy';
  end if;

  -- 2. BC and the Moderator, or a BCE leader whose Home Group is above this one.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end;
  perform 1 from public.profiles as profile
    where profile.id = v_actor and profile.status = 'activ'
    for share of profile;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  if coalesce(private.actor_level(v_actor), -1) < 6 then
    perform private.require_bce_reach(p_group_id, false);
  end if;

  -- 3. The target FOR UPDATE, then its parent FOR NO KEY UPDATE --
  --    update_group_structure's order.
  select * into v_group from public.groups where id = p_group_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;
  if p_is_private and v_group.is_organization then
    raise sqlstate 'PT400' using message = 'private_not_allowed_for_organization';
  end if;
  if v_group.parent_id is not null then
    select parent.* into v_parent
      from public.groups as parent
     where parent.id = v_group.parent_id
     for no key update;
    -- #756 (ruling R25): a Private Group's subtree is private.
    if v_parent.is_private and not p_is_private then
      raise sqlstate 'PT400' using message = 'private_parent';
    end if;
  end if;
  if p_is_private = v_group.is_private then
    raise sqlstate 'PT409' using message = 'nothing_to_update';
  end if;

  update public.groups
     set is_private           = p_is_private,
         -- #756: a Private Group accepts no Applications (ruling R25).
         accepts_applications = accepts_applications and not p_is_private
   where id = p_group_id
  returning * into v_updated;

  -- The cascade and the withdrawals of update_group_structure_impl (#756), the
  -- same statements in the same order: repeat until a pass changes nothing, so
  -- a Child Group created concurrently under a descendant is caught.
  if p_is_private then
    loop
      update public.groups as below
         set is_private           = true,
             accepts_applications = false
       where below.path @> array[p_group_id]
         and below.id <> p_group_id
         and (not below.is_private or below.accepts_applications);
      exit when not found;
    end loop;

    perform 1 from public.group_applications as application
      join public.groups as below on below.id = application.group_id
     where below.path @> array[p_group_id]
       and application.status = 'pending'
     order by application.id
       for update of application;

    update public.group_applications as application
       set status     = 'withdrawn',
           decided_by = v_actor,
           decided_at = clock_timestamp()
      from public.groups as below
     where below.id = application.group_id
       and below.path @> array[p_group_id]
       and application.status = 'pending';
  end if;

  return v_updated;
end;
$$;

create function public.set_group_private(p_group_id bigint, p_is_private boolean)
returns public.groups
language sql
set search_path = ''
as $$
  select private.set_group_private_impl(p_group_id, p_is_private);
$$;


-- ---------------------------------------------------------------------------
-- create_group: a Child Group under the Home Group or the Reach, private included
-- ---------------------------------------------------------------------------
create or replace function private.create_group_impl(p_name text, p_category text, p_parent_id bigint DEFAULT NULL::bigint, p_min_level integer DEFAULT NULL::integer, p_manager_id uuid DEFAULT NULL::uuid, p_color text DEFAULT NULL::text, p_short text DEFAULT NULL::text, p_is_private boolean DEFAULT false)
 RETURNS groups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor       uuid;
  v_actor_level integer;
  v_by_reach    boolean := false;
  v_parent      public.groups%rowtype;
  v_min_level   integer;
  v_is_private  boolean;
  v_created     public.groups%rowtype;
begin
  -- 1. Malformed for every caller, so it is answered ahead of any authority
  --    verdict (conventions section 2). The presentation label is validated
  --    against the same vocabulary groups_category_ck holds, minus
  --    'organization': the Organization marker is a structural setting BC moves
  --    with update_group_structure, never something a create call may claim.
  if p_name is null or p_name !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'invalid_group_name';
  end if;
  -- #673 (R8): measured as stored (btrim).
  perform private.require_text_length('name', btrim(p_name), 3, 240);
  -- Security pass 2026-09-27 (L1): groups_short_length_ck, measured as stored.
  perform private.require_text_length('short', nullif(btrim(p_short), ''), null, 32);
  if p_category is null or p_category not in ('department', 'project', 'team') then
    raise sqlstate 'PT400' using message = 'invalid_group_category';
  end if;
  if p_min_level is not null and p_min_level not in (0, 1, 2, 3, 5, 6, 9) then
    raise sqlstate 'PT400' using message = 'invalid_group_min_level';
  end if;
  if p_color is not null and p_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise sqlstate 'PT400' using message = 'invalid_group_color';
  end if;

  -- 2. Authority. A root Group is BC's and the Moderator's alone; a Child
  --    Group belongs to its parent's Managers. Every denial is the same
  --    42501, so an unknown parent, an archived one and one the caller may
  --    not touch are indistinguishable.
  if p_parent_id is null then
    begin
      v_actor := private.require_active_member();
    exception when insufficient_privilege then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end;
    perform 1 from public.profiles as profile
      where profile.id = v_actor and profile.status = 'activ'
      for share of profile;
    if not found then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
    if coalesce(private.actor_level(v_actor), -1) < 6 then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
  else
    -- The parent is a parent row, so it is locked FOR NO KEY UPDATE and never
    -- FOR UPDATE (conventions section 1): the new row's path is derived from
    -- it, two creates under one parent must serialize, and the foreign-key
    -- KEY SHARE every child insert takes must keep flowing.
    select parent.* into v_parent
      from public.groups as parent
     where parent.id = p_parent_id
     for no key update;
    if not found then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
    begin
      v_actor := private.require_group_manager(p_parent_id);
    exception when insufficient_privilege then
      -- R68 (#1267): a BCE leader holds the Manager's structural powers below their Home Group.
      v_actor := private.require_bce_reach(p_parent_id, true);
      v_by_reach := true;
    end;
    -- Reached only by a level-6 actor: below that, can_manage_group_work has
    -- already refused an archived parent with 42501. An authorized actor gets
    -- the real state conflict instead of a forbidden.
    if v_parent.status <> 'active' then
      raise sqlstate 'PT409' using message = 'group_archived';
    end if;
  end if;

  v_actor_level := private.actor_level(v_actor);
  v_min_level   := coalesce(p_min_level, v_parent.min_level, 0);
  -- #756 (ruling R25): a Child Group inherits its parent's privacy -- a
  -- Private Group's subtree is private, whatever the caller asked. Making a
  -- Group private is BC's and the Moderator's structural choice, and since
  -- R68 (#1267) a BCE leader's below their Home Group; any other parent's
  -- Manager below level 6 may not start a private Child Group under a public
  -- parent (the same non-disclosing 42501 as every refusal of this gate).
  v_is_private  := coalesce(p_is_private, false) or coalesce(v_parent.is_private, false);
  if v_is_private and not coalesce(v_parent.is_private, false)
     and coalesce(v_actor_level, -1) < 6
     and not private.in_bce_reach(p_parent_id, v_actor, true) then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;

  -- 3. Minimum Level, judged against the loaded parent and the live actor.
  if v_parent.id is not null and v_min_level < v_parent.min_level then
    raise sqlstate 'PT400' using message = 'group_min_level_below_parent';
  end if;
  -- Moderator is exempt, as ADR-0009 already rules for Events: nobody else
  -- may put a Group out of their own reach.
  if coalesce(v_actor_level, -1) < 9 and v_min_level > coalesce(v_actor_level, -1) then
    raise sqlstate 'PT400' using message = 'group_min_level_above_actor';
  end if;

  -- 4. The Manager appointed with the Group (ruling R19: create_group is
  --    atomic, like create_project(p_leader_id) was). The profile is held
  --    `for share` before a roster row names it, so a concurrent deactivation
  --    serializes behind the decision. The same two reasons are raised again
  --    by the Appointment core at step 6; they are checked here first because
  --    an ineligible Manager must refuse before the Group row exists.
  -- R68 (#1267): through the Reach nobody names themselves the new Group's
  -- Manager -- that row would outlive the Reach and lift its protections.
  if v_by_reach and p_manager_id = v_actor then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  if p_manager_id is not null then
    perform 1 from public.profiles as manager
      where manager.id = p_manager_id and manager.status = 'activ'
      for share of manager;
    if not found then
      raise sqlstate 'PT400' using message = 'group_member_not_eligible';
    end if;
    if coalesce(private.actor_level(p_manager_id), -1) < v_min_level then
      raise sqlstate 'PT400' using message = 'group_member_below_min_level';
    end if;
  end if;

  -- 5. Sibling names. The pre-check answers deterministically under the
  --    parent's lock; the exception arm below catches two roots racing, where
  --    there is no parent row to serialize on. Since #591 groups_parent_name_uidx
  --    is total, so the pre-check covers every sibling, exactly as the index does.
  if exists (
    select 1 from public.groups as sibling
     where coalesce(sibling.parent_id, 0) = coalesce(p_parent_id, 0)
       and lower(sibling.name) = lower(btrim(p_name))
  ) then
    raise sqlstate 'PT409' using message = 'group_name_taken';
  end if;

  begin
    insert into public.groups (
      name, category, parent_id, min_level, color, short, created_by, is_private
    ) values (
      btrim(p_name), p_category, p_parent_id, v_min_level,
      p_color, nullif(btrim(p_short), ''), v_actor, v_is_private
    )
    returning * into v_created;
  exception when unique_violation then
    raise sqlstate 'PT409' using message = 'group_name_taken';
  end;

  -- 6. The Manager's own roster row, written here so the Group is never
  --    created leaderless in a separate round trip -- and written through
  --    #583's Appointment core, the one insert path into public.group_members,
  --    which also tells the new Group Manager they were appointed.
  if p_manager_id is not null then
    perform private.appoint_group_member(v_created.id, p_manager_id, v_actor, 'manager');
  end if;

  return v_created;
end;
$function$;


-- ---------------------------------------------------------------------------
-- update_group: operational settings in the Reach
-- ---------------------------------------------------------------------------
create or replace function private.update_group_impl(p_group_id bigint, p_name text, p_manager_title text, p_responsible_title text, p_accepts_applications boolean, p_application_level integer, p_shared_work_visibility boolean, p_min_level integer, p_application_form_label text, p_application_form_url text, p_confirm_removals boolean DEFAULT false)
 RETURNS groups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor       uuid;
  v_actor_level integer;
  v_group       public.groups%rowtype;
  v_parent      public.groups%rowtype;
  v_accepts     boolean := coalesce(p_accepts_applications, false);
  v_shared      boolean := coalesce(p_shared_work_visibility, false);
  v_title       text    := nullif(btrim(p_manager_title), '');
  v_resp_title  text    := nullif(btrim(p_responsible_title), '');
  v_form_label  text;
  v_form_url    text;
  v_updated     public.groups%rowtype;
  v_below       uuid[];
  v_removed     uuid[];
  v_managers    uuid[];
begin
  if p_name is null or p_name !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'invalid_group_name';
  end if;
  -- #673 (R8): measured as stored (btrim).
  perform private.require_text_length('name', btrim(p_name), 3, 240);
  if p_manager_title is not null and p_manager_title !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'invalid_position_title';
  end if;
  -- Security pass 2026-09-27 (L1): groups_manager_title_length_ck.
  perform private.require_text_length('manager_title', v_title, null, 160);
  -- #962: the Group Responsible position's display name, judged exactly as
  -- the Manager's is -- blank is malformed, over 80 is too long.
  if p_responsible_title is not null and p_responsible_title !~ '[^[:space:]]' then
    raise sqlstate 'PT400' using message = 'invalid_position_title';
  end if;
  perform private.require_text_length('responsible_title', v_resp_title, null, 160);
  if p_min_level is null or p_min_level not in (0, 1, 2, 3, 5, 6, 9) then
    raise sqlstate 'PT400' using message = 'invalid_group_min_level';
  end if;
  if p_application_level is not null and p_application_level not in (0, 1, 2, 3, 5, 6, 9) then
    raise sqlstate 'PT400' using message = 'invalid_application_level';
  end if;
  if v_accepts and p_application_level is null then
    raise sqlstate 'PT400' using message = 'invalid_application_level';
  end if;
  if p_application_level is not null and p_application_level < p_min_level then
    raise sqlstate 'PT400' using message = 'application_level_below_min_level';
  end if;
  -- #697 (R18/R8): the application form link, trimmed (blank -> null) and
  -- judged exactly as a Task's Attached Link is.
  v_form_label := nullif(regexp_replace(coalesce(p_application_form_label, ''),
                                        '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  v_form_url := nullif(regexp_replace(coalesce(p_application_form_url, ''),
                                      '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  perform private.require_attached_link(v_form_label, v_form_url);

  begin
    v_actor := private.require_group_manager(p_group_id);
  exception when insufficient_privilege then
    -- R68 (#1267): a BCE leader holds the Manager's structural powers below their Home Group.
    v_actor := private.require_bce_reach(p_group_id, false);
  end;
  v_actor_level := private.actor_level(v_actor);

  select * into v_group from public.groups where id = p_group_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;

  if v_group.parent_id is null
     and p_min_level is distinct from v_group.min_level
     and coalesce(v_actor_level, -1) < 6 then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;

  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;

  if v_accepts and v_group.automatic_membership then
    raise sqlstate 'PT409' using message = 'automatic_group_accepts_no_applications';
  end if;
  -- #756 (ruling R25): a Private Group accepts no Applications -- the same
  -- reason apply_to_group answers. update_group_structure switched them off
  -- when the Group turned private, so this refuses only turning them on.
  if v_accepts and v_group.is_private then
    raise sqlstate 'PT400' using message = 'group_private';
  end if;

  if v_group.parent_id is not null then
    select parent.* into v_parent
      from public.groups as parent
     where parent.id = v_group.parent_id
     for no key update;
    if v_parent.id is not null and p_min_level < v_parent.min_level then
      raise sqlstate 'PT400' using message = 'group_min_level_below_parent';
    end if;
  end if;
  if exists (select 1 from public.groups as child
              where child.parent_id = p_group_id and child.min_level < p_min_level) then
    raise sqlstate 'PT400' using message = 'group_min_level_above_children';
  end if;
  if coalesce(v_actor_level, -1) < 9 and p_min_level > coalesce(v_actor_level, -1) then
    raise sqlstate 'PT400' using message = 'group_min_level_above_actor';
  end if;

  if exists (
    select 1 from public.groups as sibling
     where sibling.id <> p_group_id
       and coalesce(sibling.parent_id, 0) = coalesce(v_group.parent_id, 0)
       and lower(sibling.name) = lower(btrim(p_name))
  ) then
    raise sqlstate 'PT409' using message = 'group_name_taken';
  end if;

  if (btrim(p_name), v_title, v_resp_title, v_accepts, p_application_level, v_shared, p_min_level,
      v_form_label, v_form_url)
     is not distinct from
     (v_group.name, v_group.manager_title, v_group.responsible_title, v_group.accepts_applications,
      v_group.application_level, v_group.shared_work_visibility, v_group.min_level,
      v_group.application_form_label, v_group.application_form_url) then
    raise sqlstate 'PT409' using message = 'nothing_to_update';
  end if;

  -- Review of PR #1123 (CodeRabbit): hold the Events this raise will lift
  -- BEFORE the roster rows. update_event locks its Event first and then the
  -- editor's roster row for share; taking them in the other order here would
  -- form an ABBA cycle with a Responsible below the new level editing an
  -- Event at the same moment (conventions section 2).
  perform 1 from public.events as event
    where event.group_id = p_group_id
      and event.min_level < least(p_min_level, 6)
    order by event.id
    for no key update;

  select array_agg(membership.member_id order by membership.member_id)
    into v_below
    from public.group_members as membership
    join public.profiles as profile on profile.id = membership.member_id
    join public.roles as role on role.id = profile.role
   where membership.group_id = p_group_id
     and role.level < p_min_level;

  if v_below is not null then
    if not coalesce(p_confirm_removals, false) then
      raise sqlstate 'PT409' using
        message = 'group_has_members_below_level',
        detail  = cardinality(v_below)::text;
    end if;

    perform 1 from public.group_members as membership
      where membership.group_id = p_group_id
        and membership.member_id = any (v_below)
      order by membership.member_id
      for update of membership;

    delete from public.group_members as membership
     where membership.group_id = p_group_id
       and membership.member_id = any (v_below);
    v_removed := v_below;

    -- #584 (ruling R30), the Application half of ruling R23.
    perform 1 from public.group_applications as application
      where application.group_id = p_group_id
        and application.member_id = any (v_removed)
        and application.status = 'pending'
      order by application.id
      for update of application;

    update public.group_applications as application
       set status     = 'withdrawn',
           decided_by = v_actor,
           decided_at = clock_timestamp()
     where application.group_id = p_group_id
       and application.member_id = any (v_removed)
       and application.status = 'pending';
  end if;

  update public.groups
     set name                   = btrim(p_name),
         manager_title          = v_title,
         responsible_title      = v_resp_title,
         accepts_applications   = v_accepts,
         application_level      = p_application_level,
         shared_work_visibility = v_shared,
         min_level              = p_min_level,
         application_form_label = v_form_label,
         application_form_url   = v_form_url
   where id = p_group_id
  returning * into v_updated;

  -- Audit 2026-10-30 (H2): the Group's own Events follow its Minimum Level up.
  -- The Event ladder stops at 6; see the migration header.
  update public.events as event
     set min_level = least(p_min_level, 6)
   where event.group_id = p_group_id
     and event.min_level < least(p_min_level, 6);

  if v_removed is not null then
    perform private.notify(
      v_removed, 'system'::public.noti_kind,
      'Nu mai faci parte din ' || v_updated.name,
      'Nivelul minim al grupului ' || v_updated.name
        || ' a fost ridicat, așa că nu mai faci parte din el.',
      null, null, v_actor);
    select array_agg(manager) into v_managers
      from private.group_managers(p_group_id) as manager;
    perform private.notify(
      v_managers, 'system'::public.noti_kind,
      'Nivel minim actualizat: ' || v_updated.name,
      cardinality(v_removed)::text || ' membri au fost eliminați din '
        || v_updated.name || ' după ridicarea nivelului minim.',
      null, null, v_actor, '/administrare/grupuri/' || p_group_id::text);
  end if;

  return v_updated;
end;
$function$;


-- ---------------------------------------------------------------------------
-- set_group_role: both tiers in the Reach, with the rank protection
-- ---------------------------------------------------------------------------
create or replace function private.set_group_role_impl(p_group_id bigint, p_member_id uuid, p_group_role text, p_position_title text DEFAULT NULL::text)
 RETURNS group_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor        uuid;
  v_parent_id    bigint;
  v_manager_tier boolean;
  v_group        public.groups%rowtype;
  v_row          public.group_members%rowtype;
  v_current      text;
  v_title        text := nullif(btrim(p_position_title), '');
  v_display      text;
  v_old_display  text;
  v_by_reach     boolean;
begin
  -- 1. Malformed for every caller, so it is answered ahead of any authority
  --    verdict (conventions section 2). group_members_role_ck holds the same
  --    vocabulary; group_members_position_title_ck rejects a blank title.
  if p_group_role is null or p_group_role not in ('manager', 'responsible', 'member') then
    raise sqlstate 'PT400' using message = 'invalid_group_role';
  end if;
  if p_position_title is not null and v_title is null then
    raise sqlstate 'PT400' using message = 'invalid_position_title';
  end if;
  -- Security pass 2026-09-27 (L1): group_members_position_title_length_ck.
  perform private.require_text_length('position_title', v_title, null, 160);
  -- A Group Responsible is always shown under a custom display name
  -- (CONTEXT.md, ADR-0009 Group Roles), so the name is part of the
  -- appointment and not an afterthought. A Group Manager's position is named
  -- by a GROUP setting (groups.manager_title — BCE, Coordonator Principal),
  -- which is update_group's to write; since #967 each Manager MAY also carry
  -- a function name of their own under it, judged by the two checks above.
  -- Ordinary membership has none: sending it a title here is the caller
  -- misunderstanding the model, not a value to silently drop.
  if p_group_role = 'responsible' and v_title is null then
    raise sqlstate 'PT400' using message = 'position_title_required';
  end if;
  if p_group_role = 'member' and v_title is not null then
    raise sqlstate 'PT400' using message = 'invalid_position_title';
  end if;

  -- 2. Which tier decides. Read unlocked first: the gate must run before any
  --    lock on public.groups (shape 6), and both inputs it needs — whether
  --    the Group is a root and whether this call grants or removes `manager`
  --    — are re-read under the lock at step 4, where an escalation is caught.
  select grp.parent_id into v_parent_id
    from public.groups as grp where grp.id = p_group_id;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  select existing.group_role into v_current
    from public.group_members as existing
   where existing.group_id = p_group_id and existing.member_id = p_member_id;
  v_manager_tier := p_group_role = 'manager' or coalesce(v_current = 'manager', false);

  -- 3-4. Gate, then locks, then the same question again under them. The loop
  --      runs twice only when the answer changed while the gate ran — a
  --      concurrent promotion to `manager` committing between the unlocked
  --      read and the lock — in which case the STRONGER tier is re-run. The
  --      reverse never needs re-running: a parent's Group Manager holds the
  --      position in every Group below (ADR-0009), and level >= 6 passes
  --      everywhere, so the strong gate always implies the weak one.
  for v_attempt in 1 .. 2 loop
    v_by_reach := false;
    if v_manager_tier then
      if v_parent_id is null then
        -- A root Group's Managers are BC's and the Moderator's appointment.
        begin
          v_actor := private.require_active_member();
        exception when insufficient_privilege then
          raise exception using errcode = '42501', message = 'group_manage_forbidden';
        end;
        perform 1 from public.profiles as profile
          where profile.id = v_actor and profile.status = 'activ'
          for share of profile;
        if not found then
          raise exception using errcode = '42501', message = 'group_manage_forbidden';
        end if;
        if coalesce(private.actor_level(v_actor), -1) < 6 then
          raise exception using errcode = '42501', message = 'group_manage_forbidden';
        end if;
      else
        -- The PARENT's Managers appoint a Child Group's (shape 1), and since
        -- R68 a BCE leader whose Home Group is above this Group.
        begin
          v_actor := private.require_group_manager(v_parent_id);
        exception when insufficient_privilege then
          -- R68 (#1267): a BCE leader holds the Manager's structural powers below their Home Group.
          v_actor := private.require_bce_reach(p_group_id, false);
          v_by_reach := true;
        end;
      end if;
    else
      begin
        v_actor := private.require_group_manager(p_group_id);
      exception when insufficient_privilege then
        -- R68 (#1267): a BCE leader holds the Manager's structural powers below their Home Group.
        v_actor := private.require_bce_reach(p_group_id, false);
        v_by_reach := true;
      end;
    end if;

    select grp.* into v_group
      from public.groups as grp
     where grp.id = p_group_id
     for no key update;
    if not found then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
    select existing.* into v_row
      from public.group_members as existing
     where existing.group_id = p_group_id and existing.member_id = p_member_id
     for update of existing;
    v_current := v_row.group_role;

    exit when v_manager_tier
           or not (p_group_role = 'manager' or coalesce(v_current = 'manager', false));
    v_manager_tier := true;
  end loop;

  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;

  -- R68 (#1267): through the Reach nobody changes their own position. A
  -- Manager or Responsible row a BCE leader gave themselves would be a real
  -- position, past group_leader_protected and group_has_senior_leaders.
  if v_by_reach and p_member_id = v_actor then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;

  -- 5. The write the caller asked for, judged against the loaded row.
  if v_current is null then
    -- No roster row yet: this IS an Appointment, so it goes through the one
    -- insert path (shape 3), which re-checks eligibility and Minimum Level,
    -- answers automatic_group_has_no_roster_members for an ordinary row on an
    -- Automatic-Membership Group, and writes the target's Notification.
    return private.appoint_group_member(
      p_group_id, p_member_id, v_actor, p_group_role, v_title);
  end if;

  if (p_group_role, v_title) is not distinct from (v_current, v_row.position_title) then
    raise sqlstate 'PT409' using message = 'nothing_to_update';
  end if;

  -- R68 (#1267), points 3-4: a caller admitted only by the BCE Reach never
  -- changes the position of a Group Manager or Group Responsible at BCE rank
  -- or above -- no removal, demotion, promotion or new title. The holder's
  -- Profile is held so a concurrent rank change waits.
  if v_by_reach and v_current in ('manager', 'responsible') then
    perform 1 from public.profiles as holder
      where holder.id = p_member_id
      for share of holder;
    if coalesce(private.actor_level(p_member_id), -1) >= 5 then
      raise exception using errcode = '42501', message = 'group_leader_protected';
    end if;
  end if;

  -- Shape 4: a write that PLACES the Member in a position they do not hold
  --  — any appointment — demands a live, eligible Member; a demotion or a
  -- removal never does, or an inactive Group Manager could be neither demoted
  -- here nor removed by remove_group_member.
  if p_group_role in ('manager', 'responsible') then
    perform 1 from public.profiles as target
      where target.id = p_member_id and target.status = 'activ'
      for share of target;
    if not found then
      raise sqlstate 'PT400' using message = 'group_member_not_eligible';
    end if;
    if coalesce(private.actor_level(p_member_id), -1) < v_group.min_level then
      raise sqlstate 'PT400' using message = 'group_member_below_min_level';
    end if;
  end if;

  -- #962: a Group Responsible's position is named by their own title, then
  -- by the Group setting groups.responsible_title; a Group Manager's by their
  -- own title (#967), then groups.manager_title.
  if v_current = 'responsible' then
    v_old_display := coalesce(v_row.position_title,
                              nullif(btrim(v_group.responsible_title), ''),
                              'responsabil');
  else
    v_old_display := coalesce(v_row.position_title,
                              nullif(btrim(v_group.manager_title), ''),
                              'coordonator de grup');
  end if;

  if p_group_role = 'member' and v_group.automatic_membership then
    -- Shape 5: the row goes rather than becoming an ordinary one. The Member
    -- keeps their place in the Group through the derived roster.
    delete from public.group_members as membership
     where membership.group_id = p_group_id and membership.member_id = p_member_id;
    perform private.notify(
      array[p_member_id], 'system'::public.noti_kind,
      'Numire încheiată în ' || v_group.name,
      'Nu mai ești ' || v_old_display || ' în grupul ' || v_group.name || '.',
      null, null, v_actor, '/grupuri/' || p_group_id::text);
    return null;
  end if;

  update public.group_members as membership
     set group_role     = p_group_role,
         position_title = v_title
   where membership.group_id = p_group_id and membership.member_id = p_member_id
  returning * into v_row;

  if p_group_role = 'member' then
    perform private.notify(
      array[p_member_id], 'system'::public.noti_kind,
      'Numire încheiată în ' || v_group.name,
      'Nu mai ești ' || v_old_display || ' în grupul ' || v_group.name
        || ', dar rămâi membru.',
      null, null, v_actor, '/grupuri/' || p_group_id::text);
  else
    if p_group_role = 'responsible' then
      v_display := coalesce(v_title, nullif(btrim(v_group.responsible_title), ''), 'responsabil');
    else
      v_display := coalesce(v_title, nullif(btrim(v_group.manager_title), ''), 'coordonator de grup');
    end if;
    perform private.notify(
      array[p_member_id], 'system'::public.noti_kind,
      'Numire în ' || v_group.name,
      'Ai fost numit ' || v_display || ' în grupul ' || v_group.name || '.',
      null, null, v_actor, '/grupuri/' || p_group_id::text);
  end if;

  return v_row;
end;
$function$;


-- ---------------------------------------------------------------------------
-- require_group_remover: delete and its preview in the Reach
-- ---------------------------------------------------------------------------
create or replace function private.require_group_remover(p_group_id bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor     uuid;
  v_parent_id bigint;
begin
  select parent_id into v_parent_id from public.groups where id = p_group_id;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  -- archive_group's two branches, unchanged: a top-level Group is BC's and the
  -- Moderator's; a Child Group is its Managers' (the parent's included).
  if v_parent_id is null then
    begin
      v_actor := private.require_active_member();
    exception when insufficient_privilege then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end;
    perform 1 from public.profiles as profile
      where profile.id = v_actor and profile.status = 'activ'
      for share of profile;
    if not found or coalesce(private.actor_level(v_actor), -1) < 6 then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
  else
    begin
      v_actor := private.require_group_manager(p_group_id);
    exception when insufficient_privilege then
      -- R68 (#1267): a BCE leader holds the Manager's structural powers below their Home Group.
      v_actor := private.require_bce_reach(p_group_id, false);
    end;
  end if;
  return v_actor;
end;
$function$;


-- ---------------------------------------------------------------------------
-- archive_group: in the Reach, with the senior-leader protection
-- ---------------------------------------------------------------------------
create or replace function private.archive_group_impl(p_group_id bigint)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor       uuid;
  v_group       public.groups%rowtype;
  v_updated     public.groups%rowtype;
  v_event_id    bigint;
  v_application record;
begin
  -- #1129 (review of PR #1161): hold the two settings that name a protected
  -- Group FOR SHARE before the Group lock. set_org_setting_impl locks its
  -- setting row FOR UPDATE and then the Group it names FOR KEY SHARE, which
  -- no lock below conflicts with -- so without this a descendant named board
  -- or AG while the archive runs would commit after the protection check and
  -- be archived, its future Events cancelled for good. Settings first, then
  -- the Group: set_org_setting_impl's own order, so the two never cycle.
  perform 1
     from public.org_settings as setting
    where setting.key in ('board_group_id', 'adunarea_generala_group_id')
    order by setting.key
      for share;

  select * into v_group from public.groups where id = p_group_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;

  if v_group.parent_id is null then
    begin
      v_actor := private.require_active_member();
    exception when insufficient_privilege then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end;
    perform 1 from public.profiles as profile
      where profile.id = v_actor and profile.status = 'activ'
      for share of profile;
    if not found then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
    if coalesce(private.actor_level(v_actor), -1) < 6 then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
  else
    begin
      v_actor := private.require_group_manager(p_group_id);
    exception when insufficient_privilege then
      -- R68 (#1267): a BCE leader holds the Manager's structural powers below their Home Group.
      v_actor := private.require_bce_reach(p_group_id, false);
    end;
  end if;

  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_already_archived';
  end if;

  perform 1
     from public.groups as descendant
    where descendant.path @> array[p_group_id]
      and descendant.id <> p_group_id
    order by descendant.id
    for no key update;

  -- #1129: never the Organization Group, an Automatic-Membership Group, the
  -- board or AG Group set in Setări, or a Group above one -- delete_group's
  -- set, read after the authority check and the subtree lock and before any
  -- write, because the cancellations below are never undone (R65).
  if private.is_protected_group(p_group_id) then
    raise sqlstate 'PT409' using message = 'group_protected';
  end if;
  -- R68 (#1267), point 7: read under the subtree lock, before any write.
  perform private.require_no_senior_leaders(p_group_id, v_actor);

  if exists (
    select 1
      from public.tasks as task
      join public.groups as owner on owner.id = task.group_id
     where owner.path @> array[p_group_id]
       and task.status not in ('completed', 'unfulfilled', 'cancelled')
  ) or exists (
    select 1
      from public.completed_work_requests as request
      join public.groups as owner on owner.id = request.group_id
     where owner.path @> array[p_group_id]
       and request.status = 'pending'
  ) then
    raise sqlstate 'PT409' using message = 'group_has_open_work';
  end if;

  for v_event_id in
    select event.id
      from public.events as event
      join public.groups as owner on owner.id = event.group_id
     where owner.path @> array[p_group_id]
       and event.cancelled_at is null
       and event.starts_at > now()
     order by event.id
     for no key update of event
  loop
    perform private.cancel_event_effect(v_event_id, 'Grup arhivat', v_actor);
  end loop;

  -- #584 (ruling R30 discharging ruling R21's Application half). The rows are
  -- locked in id order before anything is decided about them, the same
  -- discipline the Event loop above follows.
  perform 1
     from public.group_applications as application
     join public.groups as owner on owner.id = application.group_id
    where owner.path @> array[p_group_id]
      and application.status = 'pending'
    order by application.id
    for update of application;

  for v_application in
    update public.group_applications as application
       set status        = 'declined',
           decided_by    = v_actor,
           decided_at    = clock_timestamp(),
           decision_note = 'Grup arhivat'
      from public.groups as owner
     where owner.id = application.group_id
       and owner.path @> array[p_group_id]
       and application.status = 'pending'
    returning application.member_id, application.id as application_id,
              application.group_id, owner.name as group_name
  loop
    perform private.notify(
      array[v_application.member_id], 'system'::public.noti_kind,
      'Cerere respinsă: ' || v_application.group_name,
      'Grupul ' || v_application.group_name
        || ' a fost arhivat, așa că cererea ta de înscriere a fost respinsă.',
      null, 'application:' || v_application.application_id::text, v_actor,
      -- #843 (D23): an archived Group's page is unavailable, so no link.
      null);
  end loop;

  update public.groups
     set status = 'archived'
   where path @> array[p_group_id];

  select * into v_updated from public.groups where id = p_group_id;
  return v_updated;
end;
$function$;


-- ---------------------------------------------------------------------------
-- delete_group: the senior-leader protection under the subtree lock
-- ---------------------------------------------------------------------------
-- R68: rebuilt from 20261212220000_group_forms.sql (R69 moves the subtree's Forms up).
create or replace function private.delete_group_impl(p_group_id bigint, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor      uuid;
  v_group      public.groups%rowtype;
  v_summary    jsonb;
  v_task_ids   bigint[];
  v_event_ids  bigint[];
  v_award      record;
  v_notified   uuid[];
  v_reversed   integer := 0;
begin
  -- 1. Malformed for everyone.
  if p_mode is null or p_mode not in ('everything', 'empty') then
    raise sqlstate 'PT400' using message = 'invalid_delete_mode';
  end if;

  -- #1176: hold the two settings that name a protected Group FOR SHARE before
  -- the Group lock. set_org_setting_impl locks its setting row FOR UPDATE and
  -- then the Group it names FOR KEY SHARE, which no lock below conflicts with,
  -- so without this a Group named board or AG while the delete runs would
  -- commit after the protection check and be deleted. Settings first, then the
  -- Group: set_org_setting_impl's own order, as archive_group_impl does (#1129).
  perform 1
     from public.org_settings as setting
    where setting.key in ('board_group_id', 'adunarea_generala_group_id')
    order by setting.key
      for share;

  -- 2-3. The target first, FOR NO KEY UPDATE (it is a parent), then the gate,
  --    then the rest of the subtree in one id-ordered statement -- archive_group's
  --    order, so the two serialize instead of crossing.
  select * into v_group from public.groups where id = p_group_id for no key update;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  v_actor := private.require_group_remover(p_group_id);
  perform 1
     from public.groups as descendant
    where descendant.path @> array[p_group_id]
      and descendant.id <> p_group_id
    order by descendant.id
      for no key update;

  -- R68 (#1267), point 7: read under the subtree lock, before any write.
  perform private.require_no_senior_leaders(p_group_id, v_actor);
  v_summary := private.group_delete_summary(p_group_id);

  -- 6. State. Protected Groups are never deleted, in any mode, nor is any
  --    Group whose subtree holds one.
  if (v_summary ->> 'protected')::boolean then
    raise sqlstate 'PT409' using message = 'group_protected';
  end if;
  -- R69 decision 6 (#1269): a Form or a Form Instance never blocks the
  -- delete. Their Responses outlive their item (R67 decision 11), so neither
  -- mode takes them: the subtree's Forms and the locuri its items leave
  -- behind move to the nearest Group above it (private.move_group_forms),
  -- just before the Group rows go.
  if p_mode = 'empty' and (
       (v_summary ->> 'subgroups')::integer > 0
    or (v_summary ->> 'tasks')::integer > 0
    or (v_summary ->> 'events')::integer > 0
    or (v_summary ->> 'announcements')::integer > 0
    or (v_summary ->> 'campaigns')::integer > 0
    or (v_summary ->> 'applications')::integer > 0
    or (v_summary ->> 'requests')::integer > 0
    -- #1237: a Resource is content too.
    or (v_summary ->> 'resources')::integer > 0)
  then
    raise sqlstate 'PT409' using message = 'group_not_empty', detail = v_summary::text;
  end if;

  -- 7a. Mode empty deletes the Group rows and nothing else: content that a
  --     concurrent insert slipped in after the check above makes this DELETE
  --     fail its NO ACTION foreign key (23503) instead of being removed unseen.
  if p_mode = 'empty' then
    perform private.move_group_forms(p_group_id, (v_summary -> 'forms_move_to' ->> 'id')::bigint);
    delete from public.groups where path @> array[p_group_id];
    return v_summary || jsonb_build_object('mode', p_mode, 'points_reversed', 0);
  end if;

  -- 7b. Mode everything. Content first, then the Groups.
  select coalesce(array_agg(locked.id order by locked.id), '{}'::bigint[])
    into v_task_ids
    from (
      select task.id
        from public.tasks as task
        join public.groups as owner on owner.id = task.group_id
       where owner.path @> array[p_group_id]
       order by task.id
         for no key update of task
    ) as locked;

  -- Taking an award back keeps reopen_task's authority here too: a Group
  -- Manager below level 6 evaluates only the work of ACTIVE Groups on their
  -- path, so a subtree holding points in an archived Group is BC's to delete.
  if exists (
    select 1
      from (
        select entry.task_id
          from public.points_ledger as entry
         where entry.task_id = any (v_task_ids)
           and entry.reason in ('task', 'task_reversal')
         group by entry.task_id, entry.member_id
        having sum(entry.delta) <> 0
      ) as staked
     where not coalesce(private.can_evaluate_task(staked.task_id), false))
  then
    raise exception using errcode = '42501', message = 'task_evaluate_forbidden';
  end if;

  for v_award in
    select effect.member_id, sum(effect.points)::integer as points
      from private.delete_tasks_effect(v_task_ids, v_actor, 'Grup șters definitiv') as effect
     group by effect.member_id
     order by effect.member_id
  loop
    v_reversed := v_reversed + v_award.points;
    v_notified := v_notified || v_award.member_id;
  end loop;

  -- Completed-work Requests still pending or rejected (an approved one went
  -- with its Task above), with their Notifications.
  perform 1
     from public.completed_work_requests as request
     join public.groups as owner on owner.id = request.group_id
    where owner.path @> array[p_group_id]
    order by request.id
      for update of request;
  delete from public.notifications
   where subject in (
     select 'completed_work_request:' || request.id::text
       from public.completed_work_requests as request
       join public.groups as owner on owner.id = request.group_id
      where owner.path @> array[p_group_id]);
  delete from public.completed_work_requests as request
   using public.groups as owner
   where owner.id = request.group_id
     and owner.path @> array[p_group_id];

  -- Events (their RSVPs cascade) and their Notifications.
  select coalesce(array_agg(locked.id order by locked.id), '{}'::bigint[])
    into v_event_ids
    from (
      select event.id
        from public.events as event
        join public.groups as owner on owner.id = event.group_id
       where owner.path @> array[p_group_id]
       order by event.id
         for update of event
    ) as locked;
  delete from public.notifications
   where subject in (select 'event:' || gone.id::text from unnest(v_event_ids) as gone(id));
  delete from public.events where id = any (v_event_ids);

  -- Announcements (their reads cascade) and their Notifications.
  perform 1
     from public.announcements as announcement
     join public.groups as owner on owner.id = announcement.group_id
    where owner.path @> array[p_group_id]
    order by announcement.id
      for update of announcement;
  delete from public.notifications
   where subject in (
     select 'announcement:' || announcement.id::text
       from public.announcements as announcement
       join public.groups as owner on owner.id = announcement.group_id
      where owner.path @> array[p_group_id]);
  delete from public.announcements as announcement
   using public.groups as owner
   where owner.id = announcement.group_id
     and owner.path @> array[p_group_id];

  -- #1237: Resources, in id order. They notify nobody; a Response that came
  -- through one keeps its title (via_label).
  perform 1
     from public.resources as resource
     join public.groups as owner on owner.id = resource.group_id
    where owner.path @> array[p_group_id]
    order by resource.id
      for update of resource;
  delete from public.resources as resource
   using public.groups as owner
   where owner.id = resource.group_id
     and owner.path @> array[p_group_id];

  -- Campaigns: everything they labelled lived in this subtree and is gone.
  delete from public.campaigns as campaign
   using public.groups as owner
   where owner.id = campaign.group_id
     and owner.path @> array[p_group_id];

  -- Applications' Notifications; the Applications and roster rows cascade
  -- with their Group. One statement for the whole subtree: groups_parent_id_fkey
  -- is NO ACTION, checked once the statement ends.
  delete from public.notifications
   where subject in (
     select 'group_application:' || application.id::text
       from public.group_applications as application
       join public.groups as owner on owner.id = application.group_id
      where owner.path @> array[p_group_id]);
  -- R69 decision 6: the Forms, then the locuri the deleted items closed.
  perform private.move_group_forms(p_group_id, (v_summary -> 'forms_move_to' ->> 'id')::bigint);
  delete from public.groups where path @> array[p_group_id];

  perform private.notify(v_notified, 'system'::public.noti_kind,
    'Grup șters: ' || v_group.name,
    'Grupul ' || v_group.name || ' a fost șters; punctele din taskurile lui au fost retrase.',
    null, null, v_actor, null);

  return v_summary || jsonb_build_object(
    'mode', p_mode,
    'points_reversed', v_reversed);
end;
$function$;


-- ---------------------------------------------------------------------------
-- the two previews answer the protection too
-- ---------------------------------------------------------------------------
create or replace function private.group_archive_preview_impl(p_group_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_group_remover(p_group_id);
  if private.is_protected_group(p_group_id) then
    raise sqlstate 'PT409' using message = 'group_protected';
  end if;
  -- R68 (#1267): the page learns point 7's refusal before the archive.
  perform private.require_no_senior_leaders(p_group_id, (select auth.uid()));
  return (
    with subtree as (
      select grp.id from public.groups as grp where grp.path @> array[p_group_id]
    )
    select jsonb_build_object(
      -- Only the Groups the archive changes: one archived already stays as it is.
      'subgroups',    (select count(*) from public.groups as below
                        where below.path @> array[p_group_id]
                          and below.id <> p_group_id
                          and below.status = 'active'),
      'events',       (select count(*) from public.events as event
                        where event.group_id in (select subtree.id from subtree)
                          and event.cancelled_at is null
                          and event.starts_at > now()),
      'applications', (select count(*) from public.group_applications as application
                        where application.group_id in (select subtree.id from subtree)
                          and application.status = 'pending')));
end;
$$;

create or replace function private.group_delete_preview_impl(p_group_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.require_group_remover(p_group_id);
  -- R68 (#1267): the page learns point 7's refusal before the delete.
  perform private.require_no_senior_leaders(p_group_id, (select auth.uid()));
  return private.group_delete_summary(p_group_id);
end;
$function$;


-- ---------------------------------------------------------------------------
-- unarchive_group: the Reach, without the status test
-- ---------------------------------------------------------------------------
create or replace function private.unarchive_group_impl(p_group_id bigint)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor     uuid;
  v_parent_id bigint;
  v_group     public.groups%rowtype;
  v_parent    public.groups%rowtype;
  v_updated   public.groups%rowtype;
begin
  -- 1. The parent first. groups.parent_id never changes (ruling R20), so the
  --    unlocked read names the row to lock.
  select parent_id into v_parent_id from public.groups where id = p_group_id;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  if v_parent_id is not null then
    select * into v_parent from public.groups where id = v_parent_id for no key update;
  end if;

  select * into v_group from public.groups where id = p_group_id for no key update;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;

  -- 2. The gate: archive_group's two branches, with the Child branch read
  --    without can_manage_group_work's active-status test.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end;
  perform 1 from public.profiles as profile
    where profile.id = v_actor and profile.status = 'activ'
    for share of profile;
  if not found then
    raise exception using errcode = '42501', message = 'group_manage_forbidden';
  end if;
  if coalesce(private.actor_level(v_actor), -1) < 6 then
    if v_group.parent_id is null then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
    -- The roster rows the authority rests on, never a groups row: a Group
    -- Manager of the target or of any Group above it -- or, since R68
    -- (#1267), at BCE rank, a Manager or Responsible of a Group strictly
    -- above it (the BCE Reach, read here without the active-status test).
    perform 1
       from public.group_members as gm
      where gm.group_id = any (v_group.path)
        and gm.member_id = v_actor
        and (gm.group_role = 'manager'
             or (gm.group_role = 'responsible'
                 and gm.group_id <> p_group_id
                 and coalesce(private.actor_level(v_actor), -1) >= 5))
      order by gm.group_id
        for share of gm;
    if not found then
      raise exception using errcode = '42501', message = 'group_manage_forbidden';
    end if;
  end if;

  perform 1
     from public.groups as descendant
    where descendant.path @> array[p_group_id]
      and descendant.id <> p_group_id
    order by descendant.id
      for no key update;

  -- 3. State.
  if v_group.status <> 'archived' then
    raise sqlstate 'PT409' using message = 'group_not_archived';
  end if;
  if v_parent_id is not null and v_parent.status = 'archived' then
    raise sqlstate 'PT409' using message = 'group_parent_archived';
  end if;

  -- 4. The whole archived subtree returns in one statement.
  update public.groups
     set status = 'active'
   where path @> array[p_group_id]
     and status = 'archived';

  select * into v_updated from public.groups where id = p_group_id;
  return v_updated;
end;
$$;


-- ---------------------------------------------------------------------------
-- Grants (conventions section 4): the new helpers get nothing back; the
-- command pair is the caller's. Replaced bodies keep their grants.
-- ---------------------------------------------------------------------------
revoke execute on function private.in_bce_reach(bigint, uuid, boolean)
  from public, anon, authenticated, service_role;
revoke execute on function private.require_bce_reach(bigint, boolean)
  from public, anon, authenticated, service_role;
revoke execute on function private.require_no_senior_leaders(bigint, uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.set_group_private_impl(bigint, boolean)
  from public, anon, authenticated, service_role;
revoke execute on function public.set_group_private(bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function private.set_group_private_impl(bigint, boolean) to authenticated;
grant execute on function public.set_group_private(bigint, boolean) to authenticated;

comment on function public.set_group_private(bigint, boolean) is
  'R68 (#1267): switch a Group between private and public. BC and the Moderator '
  'anywhere but the Organization Group; a BCE leader (level 5 with a Manager or '
  'Responsible position) in the Groups strictly below their Home Group. Turning '
  'private cascades down the subtree and withdraws pending Applications, exactly '
  'as update_group_structure does; a Group under a private parent stays private.';
comment on function private.in_bce_reach(bigint, uuid, boolean) is
  'R68 (#1267): true when the Member is live at level >= 5 and holds a manager '
  'or responsible row on a Group of the target''s path -- the target itself only '
  'when p_include_self. A Home Group is never in its own Reach.';
