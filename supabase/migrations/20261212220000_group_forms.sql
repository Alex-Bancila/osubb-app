-- #1269 (ruling R69): a Form belongs to a Group.
--
-- docs/superpowers/specs/2026-12-12-group-forms-design.md, section A. Until
-- now only BC and the Moderator wrote Forms (R67 decision 1). From here:
--
--   1. forms.group_id names the Form's Group, as resources.group_id does.
--      Every existing Form belongs to the Organization Group, so nothing in
--      use changes. Its writers are private.can_manage_group_work(group_id):
--      BC and the Moderator everywhere, a Group Manager or Group Responsible
--      on the Group's path (an active Group). On the Organization Group that
--      leaves BC and the Moderator alone.
--   2. A Form of the Organization Group is placed on any item, as before.
--      Any other Form goes only on items of its own Group and of the Groups
--      below it (private.require_form_reach, PT409 form_outside_group), and
--      an Event, a Resource or an Announcement carrying one never moves out
--      of that reach (the three *_guard_form_reach triggers). The Minimum
--      Level still limits placers; a writer never sets one above their own
--      (PT400 form_min_level_above_actor, the Moderator exempt, as on a
--      Resource).
--   3. A Form's writers hold R67's BC powers over it: they see it archived
--      and whatever its Minimum Level (forms_read), read every loc of it,
--      open or closed, archived or not, and its single set
--      (private.form_instance_reader_ids), and create, edit, Duplică,
--      Arhivează, Scoate din arhivă and Șterge it. Deleting Responses for
--      good stays at live level >= 6 (private.require_form_writer, kept as
--      that gate alone).
--   4. A Form's Group changes through update_form only while its kind may
--      (no Response, no item carrying it), else PT409 form_group_locked; the
--      caller writes in both Groups. Duplică copies into any Group the copier
--      writes in.
--   6. Deleting a Group for good (R38) moves the subtree's Forms, with every
--      Response, and the closed locuri of its items to the nearest Group
--      above it that remains: the root's parent, or the Organization Group
--      for a top-level root. group_has_form_instances is gone; Forms never
--      block a delete, and the summary names how many move and where.
--
-- Rebuilt from main's latest definitions: form_instance_reader_ids and
-- form_states_impl (bodies only) from 20261204124911 and 20261204111301,
-- resource_list_impl, place_resource_form, group_delete_summary and
-- delete_group_impl from 20261203011143, place_announcement_form from
-- 20261203113125, apply_event_presence from 20261203011827. The Form
-- commands are dropped and recreated with a trailing Group argument that
-- defaults to null, so installed clients calling them as before reach the
-- same function: null is the Organization Group on create_form, the Form's
-- own Group on update_form and duplicate_form.

-- ---------------------------------------------------------------------------
-- 1. forms.group_id
-- ---------------------------------------------------------------------------
alter table public.forms add column group_id bigint references public.groups (id);

do $$
begin
  if exists (select 1 from public.forms)
     and not exists (select 1 from public.groups as grp where grp.is_organization) then
    raise exception 'R69: Forms exist but no Organization Group to give them';
  end if;
end;
$$;

-- The backfill keeps each Form's updated_at: nothing about the Form changed.
alter table public.forms disable trigger forms_set_updated_at;
update public.forms
   set group_id = (select grp.id from public.groups as grp where grp.is_organization);
alter table public.forms enable trigger forms_set_updated_at;

alter table public.forms alter column group_id set not null;
create index forms_group_id_idx on public.forms (group_id);

comment on column public.forms.group_id is
  'R69 decision 1 (#1269): the Group the Form belongs to. Its writers are private.can_manage_group_work(group_id) -- BC and the Moderator everywhere, a Group Manager or Group Responsible on the path of an active Group; on the Organization Group, BC and the Moderator alone. A Form of the Organization Group is placed on any item; any other only on items of this Group and of the Groups below it. Changed by update_form only while the Form has never been placed (PT409 form_group_locked); moved up by delete_group (decision 6). NO ACTION: delete_group moves Forms before it deletes their Group.';

-- ---------------------------------------------------------------------------
-- 2. Who writes, who places, and the reach.
-- ---------------------------------------------------------------------------

-- 2a. The Groups owning a Form whose Forms the caller writes. Decided once
-- per Group that owns a Form, never per Form row (R54).
create function private.form_writer_group_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(owner.group_id order by owner.group_id), '{}'::bigint[])
    from (select distinct form.group_id from public.forms as form) as owner
   where coalesce(private.can_manage_group_work(owner.group_id), false);
$$;

comment on function private.form_writer_group_ids() is
  'R69 decision 1 (#1269): the Groups owning a Form in which the caller writes Forms (private.can_manage_group_work, decided once per such Group, R54). Every Group owning a Form for BC and the Moderator; none without organization claims or a live Profile. Read by forms_read (once per statement), private.form_instance_reader_ids, form_states, resource_list and the Form commands'' visibility test.';

revoke execute on function private.form_writer_group_ids() from public, anon, authenticated, service_role;
grant execute on function private.form_writer_group_ids() to authenticated;

-- 2b. The Groups owning a Form whose Forms the caller may place somewhere.
create function private.form_placer_group_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  -- R67's placers hold a Group Role (manager or responsible) somewhere.
  -- Under R69 a Group's Form reaches its own Group and the Groups below it,
  -- whose items are written by a Group Role on one of them or above them:
  -- on a Group at or below the Form's, or on a Group above it. A Form of the
  -- Organization Group reaches every item, so any Group Role places it.
  with caller as materialized (
    select (select auth.uid()) as uid
     where coalesce(public.auth_is_member(), false)
       and private.actor_level() is not null
  ), held as materialized (
    select grp.id, grp.path
      from caller
      join public.group_members as gm on gm.member_id = caller.uid
      join public.groups as grp on grp.id = gm.group_id
     where gm.group_role in ('manager', 'responsible')
  )
  select coalesce(array_agg(owner.id order by owner.id), '{}'::bigint[])
    from public.groups as owner
   where owner.id in (select form.group_id from public.forms as form)
     and exists (select 1
                   from held
                  where owner.is_organization
                     or held.path @> array[owner.id]
                     or owner.path @> array[held.id]);
$$;

comment on function private.form_placer_group_ids() is
  'R69 decision 2 (#1269): the Groups owning a Form whose Forms the caller may place on some item, as forms_read shows them below level 6: the Organization Group for any holder of a Group Role (manager or responsible) anywhere -- R67''s placers --, and any other Group for a holder of one on that Group, on a Group below it or on a Group above it. One read of the caller''s roster per statement (R54). The Minimum Level and archiving are the caller''s to add. Empty without organization claims or a live Profile.';

revoke execute on function private.form_placer_group_ids() from public, anon, authenticated, service_role;
grant execute on function private.form_placer_group_ids() to authenticated;

-- 2c. forms_read's rule for one Form, for the commands that hold its row.
create function private.caller_sees_form(p_group_id bigint, p_min_level integer, p_archived_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.auth_is_member(), false)
     and (private.caller_level() >= 6
          or p_group_id = any (private.form_writer_group_ids())
          or (p_archived_at is null
              and p_min_level <= private.caller_level()
              and p_group_id = any (private.form_placer_group_ids())));
$$;

comment on function private.caller_sees_form(bigint, integer, timestamp with time zone) is
  'R69 (#1269): forms_read''s rule for one Form -- BC and the Moderator; the Form''s writers, archived or not, whatever its Minimum Level; anyone else at or above its Minimum Level, unarchived, when private.form_placer_group_ids holds its Group. Read by the placing paths after they hold the Form. Granted to nobody.';

revoke execute on function private.caller_sees_form(bigint, integer, timestamp with time zone) from public, anon, authenticated, service_role;

-- 2d. The reach: a Form of the Organization Group goes anywhere, any other
-- only on its own Group and the Groups below it.
create function private.require_form_reach(p_form_id bigint, p_item_group_id bigint)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_form record;
begin
  select form.id, form.title, form.group_id, owner.is_organization
    into v_form
    from public.forms as form
    join public.groups as owner on owner.id = form.group_id
   where form.id = p_form_id;
  -- No such Form: the caller has already said so (PT404 form_not_found).
  if not found or v_form.is_organization then
    return;
  end if;
  if exists (select 1
               from public.groups as item
              where item.id = p_item_group_id
                and item.path @> array[v_form.group_id]) then
    return;
  end if;
  raise sqlstate 'PT409' using
    message = 'form_outside_group',
    detail = jsonb_build_object('form_id', v_form.id, 'title', v_form.title)::text;
end;
$$;

comment on function private.require_form_reach(bigint, bigint) is
  'R69 decisions 2 and 8 (#1269): PT409 form_outside_group (DETAIL: {"form_id", "title"} of the Form) unless the Form belongs to the Organization Group or the item''s Group is the Form''s Group or a Group below it. Returns quietly for an unknown Form. Called by every placing path and by the three item move guards. Granted to nobody.';

revoke execute on function private.require_form_reach(bigint, bigint) from public, anon, authenticated, service_role;

-- 2e. The gates. A live Member, the Profile held FOR SHARE so a demotion or
-- a deactivation waits for the write (require_form_writer's discipline).
create function private.require_form_member()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not coalesce(public.auth_is_member(), false) then
    raise exception using errcode = '42501', message = 'form_manage_forbidden';
  end if;
  perform 1
     from public.profiles as profile
    where profile.id = v_actor
      and profile.status = 'activ'
      for share of profile;
  if not found then
    raise exception using errcode = '42501', message = 'form_manage_forbidden';
  end if;
  return v_actor;
end;
$$;

comment on function private.require_form_member() is
  'R69 (#1269): the first step of every Form command -- 42501 form_manage_forbidden without organization claims or an activ Profile, which it holds FOR SHARE. Returns the caller. Taken before any Group or Form lock, as private.require_form_writer was. Granted to nobody.';

revoke execute on function private.require_form_member() from public, anon, authenticated, service_role;

create function private.require_form_group_writer(p_group_id bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_form_member();
  -- The authority kit's gate, which holds the Profile and the roster rows
  -- the answer rests on FOR SHARE and asks again on that snapshot; only its
  -- reason changes (private.require_resource_manager's shape).
  return private.require_group_work_manager(p_group_id);
exception when insufficient_privilege then
  raise exception using errcode = '42501', message = 'form_manage_forbidden';
end;
$$;

comment on function private.require_form_group_writer(bigint) is
  'R69 decision 1 (#1269): 42501 form_manage_forbidden unless the caller writes Forms in the Group (private.require_group_work_manager: BC and the Moderator everywhere, a Group Manager or Group Responsible on the path of an active Group; an unknown Group refused the same way). Holds the Profile and the roster rows FOR SHARE. Returns the caller. Granted to nobody.';

revoke execute on function private.require_form_group_writer(bigint) from public, anon, authenticated, service_role;

comment on function private.require_form_writer() is
  'R67 (#1232): 42501 form_manage_forbidden unless the caller is a live Member at level >= 6, the Profile held FOR SHARE. Since R69 (#1269) it gates only delete_form_instance_responses -- deleting Responses for good stays BC''s and the Moderator''s --; every other Form command asks private.require_form_group_writer of the Form''s Group.';

-- ---------------------------------------------------------------------------
-- 3. forms_read: writers, then placers.
-- ---------------------------------------------------------------------------
drop policy forms_read on public.forms;
create policy forms_read on public.forms for select to authenticated
  using ((select public.auth_is_member())
         and ((select private.caller_level()) >= 6
              or group_id = any ((select private.form_writer_group_ids())::bigint[])
              or (archived_at is null
                  and min_level <= (select private.caller_level())
                  and group_id = any ((select private.form_placer_group_ids())::bigint[]))));

comment on policy forms_read on public.forms is
  'R67 decision 6, R69 decisions 1-2 (#1269): BC and the Moderator read every Form; a Form''s writers read it archived or not, whatever its Minimum Level; anyone else reads it at or above its Minimum Level, unarchived, when they may place it (private.form_placer_group_ids). Decided once per Group owning a Form (R54). Questions, options and wording history follow through their own policies.';

-- ---------------------------------------------------------------------------
-- 4. The Form commands.
-- ---------------------------------------------------------------------------

-- 4a. create_form takes the Group.
drop function public.create_form(text, text, text, integer, jsonb);
drop function private.create_form_impl(text, text, text, integer, jsonb);

create function private.create_form_impl(
  p_title         text,
  p_description   text,
  p_instance_mode text,
  p_min_level     integer,
  p_questions     jsonb,
  p_group_id      bigint
)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor       uuid;
  v_group       public.groups%rowtype;
  v_level       integer;
  v_title       text;
  v_description text;
  v_questions   jsonb;
  v_form        public.forms%rowtype;
begin
  -- 1. Malformed for every caller.
  v_title := nullif(regexp_replace(coalesce(p_title, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  if v_title is null then
    raise sqlstate 'PT400' using message = 'title_required';
  end if;
  perform private.require_text_length('title', v_title, 3, 240);
  v_description := nullif(regexp_replace(coalesce(p_description, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  perform private.require_text_length('form_description', v_description, null, 2000);
  if p_instance_mode is null or p_instance_mode not in ('separate', 'single') then
    raise sqlstate 'PT400' using message = 'invalid_form_instance_mode';
  end if;
  if p_min_level is null or p_min_level not in (0, 1, 2, 3, 5, 6) then
    raise sqlstate 'PT400' using message = 'invalid_form_min_level';
  end if;
  v_questions := private.normalize_form_questions(p_questions, false);

  -- 2. The caller, then the Group FOR SHARE (delete_group holds it FOR NO
  -- KEY UPDATE while it moves the subtree's Forms, so a Form is never added
  -- behind its back), then the gate. No Group named: the Organization Group,
  -- as every Form was before R69.
  perform private.require_form_member();
  select * into v_group
    from public.groups as grp
   where grp.id = coalesce(p_group_id, (select org.id from public.groups as org where org.is_organization))
     for share;
  if not found then
    raise exception using errcode = '42501', message = 'form_manage_forbidden';
  end if;
  v_actor := private.require_form_group_writer(v_group.id);

  -- 3. State, after authority: an archived Group takes nothing new (a
  -- Resource's rule).
  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;

  -- 4. Never a Minimum Level above the caller's own (the Moderator exempt).
  v_level := private.actor_level(v_actor);
  if v_level < 9 and p_min_level > v_level then
    raise sqlstate 'PT400' using message = 'form_min_level_above_actor';
  end if;

  -- 5. Write: the Form, its questions and, for a single Form, its one instance.
  insert into public.forms (title, description, instance_mode, min_level, created_by, group_id)
  values (v_title, v_description, p_instance_mode, p_min_level, v_actor, v_group.id)
  returning * into v_form;

  perform private.replace_form_questions(v_form.id, v_questions);

  if p_instance_mode = 'single' then
    insert into public.form_instances (form_id) values (v_form.id);
  end if;

  return v_form;
end;
$$;

comment on function private.create_form_impl(text, text, text, integer, jsonb, bigint) is
  'R67 (#1232), R69 (#1269): body of public.create_form. Step 1: PT400 title_required, title_too_short / title_too_long (3-240), form_description_too_long (2000), invalid_form_instance_mode, invalid_form_min_level (0, 1, 2, 3, 5, 6), then private.normalize_form_questions (no ids). Step 2: private.require_form_member, the Group FOR SHARE (the Organization Group when p_group_id is null; 42501 form_manage_forbidden if unknown), private.require_form_group_writer (42501 form_manage_forbidden). PT409 group_archived for an archived Group; PT400 form_min_level_above_actor above the caller''s live level (the Moderator exempt). Writes the Form in the Group with created_by = the caller, its questions, and the one instance of a single Form.';

create function public.create_form(
  p_title         text,
  p_description   text,
  p_instance_mode text,
  p_min_level     integer,
  p_questions     jsonb,
  p_group_id      bigint default null
)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.create_form_impl(p_title, p_description, p_instance_mode, p_min_level, p_questions, p_group_id);
$$;

comment on function public.create_form(text, text, text, integer, jsonb, bigint) is
  'R67 (#1232), R69 decision 1 (#1269): a Form''s writers create it in a Group -- p_group_id, the Organization Group when null (BC and the Moderator alone write there); a Group Manager or Group Responsible writes in the Groups on whose path they hold that Group Role, BC and the Moderator everywhere. Its title (plain, 3-240), an optional description (plain, at most 2000), its kind (p_instance_mode: separate or single), its Minimum Level (0, 1, 2, 3, 5 or 6, never above the caller''s own) and its questions (1-50): a JSON array of {type, text, required, scale_min_label, scale_max_label, options: [{label}]} with type short_text, long_text, single_choice, multiple_choice or scale, text at most 600, 2-20 options of at most 240 on a choice question and none on any other, scale end labels (optional, at most 80) on a scale only. A single Form gets its one instance with it. 42501 form_manage_forbidden; PT409 group_archived; PT400 title_required, title_too_short, title_too_long, form_description_too_long, invalid_form_instance_mode, invalid_form_min_level, form_min_level_above_actor, invalid_questions, questions_required, too_many_questions, invalid_question_type, question_text_required, question_text_too_long, scale_label_too_long, too_few_options, too_many_options, option_label_required, option_label_too_long, duplicate_option_label, invalid_question_id, invalid_option_id. Returns the Form.';

revoke execute on function private.create_form_impl(text, text, text, integer, jsonb, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.create_form(text, text, text, integer, jsonb, bigint) from public, anon, authenticated, service_role;
grant execute on function private.create_form_impl(text, text, text, integer, jsonb, bigint) to authenticated;
grant execute on function public.create_form(text, text, text, integer, jsonb, bigint) to authenticated;

-- 4b. update_form takes the Group.
drop function public.update_form(bigint, text, text, integer, jsonb, text);
drop function private.update_form_impl(bigint, text, text, integer, jsonb, text);

create function private.update_form_impl(
  p_form_id       bigint,
  p_title         text,
  p_description   text,
  p_min_level     integer,
  p_questions     jsonb,
  p_instance_mode text,
  p_group_id      bigint
)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor       uuid;
  v_level       integer;
  v_target      public.groups%rowtype;
  v_title       text;
  v_description text;
  v_questions   jsonb;
  v_current     jsonb;
  v_mode        text;
  v_group_id    bigint;
  v_form        public.forms%rowtype;
begin
  -- 1. Malformed for every caller. A null kind or Group is no change.
  if p_form_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form';
  end if;
  v_title := nullif(regexp_replace(coalesce(p_title, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  if v_title is null then
    raise sqlstate 'PT400' using message = 'title_required';
  end if;
  perform private.require_text_length('title', v_title, 3, 240);
  v_description := nullif(regexp_replace(coalesce(p_description, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  perform private.require_text_length('form_description', v_description, null, 2000);
  if p_instance_mode is not null and p_instance_mode not in ('separate', 'single') then
    raise sqlstate 'PT400' using message = 'invalid_form_instance_mode';
  end if;
  if p_min_level is null or p_min_level not in (0, 1, 2, 3, 5, 6) then
    raise sqlstate 'PT400' using message = 'invalid_form_min_level';
  end if;
  v_questions := private.normalize_form_questions(p_questions, true);

  -- 2. The caller; then the Group the call names, FOR SHARE, before the
  -- Form -- delete_group's order (the Groups, then their Forms), so the two
  -- serialize instead of crossing. An unknown Group locks nothing and is
  -- refused below.
  v_actor := private.require_form_member();
  if p_group_id is not null then
    select * into v_target
      from public.groups as grp
     where grp.id = p_group_id
       for share;
  end if;

  -- 3. The Form, held against a concurrent answer (FOR SHARE, #1233) and
  -- every other writer. It is also what serializes a change of kind or of
  -- Group with a placing: private.place_announcement_form,
  -- private.place_resource_form and private.apply_event_presence each hold
  -- the Form FOR SHARE before they read its kind and Group, and FOR SHARE
  -- conflicts with this FOR NO KEY UPDATE. A placing that came first makes
  -- this wait and then see its item (form_kind_locked, form_group_locked
  -- below); a change that came first makes the placing wait, and its locking
  -- read returns the row as committed. FOR NO KEY UPDATE, not FOR UPDATE: a
  -- new instance's foreign key takes FOR KEY SHARE on this row, which it
  -- lets through.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  -- A Form the caller does not see answers as a missing one (PT404, never
  -- 42501): nobody learns which ids exist (conventions, PT404).
  if not found
     or not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;

  -- 4. The gate: the Form's Group, read under the lock above; for a move,
  -- the target too, which must be active.
  perform private.require_form_group_writer(v_form.group_id);
  v_group_id := coalesce(p_group_id, v_form.group_id);
  if v_group_id <> v_form.group_id then
    if v_target.id is null then
      raise exception using errcode = '42501', message = 'form_manage_forbidden';
    end if;
    perform private.require_form_group_writer(v_group_id);
    if v_target.status <> 'active' then
      raise sqlstate 'PT409' using message = 'group_archived';
    end if;
  end if;
  v_mode := coalesce(p_instance_mode, v_form.instance_mode);

  -- 5. Nothing changed: nothing is written.
  v_current := private.form_questions_snapshot(p_form_id, true);
  if v_form.title = v_title
     and v_form.description is not distinct from v_description
     and v_form.min_level = p_min_level
     and v_form.instance_mode = v_mode
     and v_form.group_id = v_group_id
     and v_current = v_questions then
    return v_form;
  end if;

  -- 6. A new Minimum Level never above the caller's own (the Moderator
  -- exempt); one BC set before stays when it is not touched.
  v_level := private.actor_level(v_actor);
  if p_min_level <> v_form.min_level and v_level < 9 and p_min_level > v_level then
    raise sqlstate 'PT400' using message = 'form_min_level_above_actor';
  end if;

  -- 7. The kind and the Group, only while the Form has never been placed:
  -- no Response on any instance and no item carrying one, both read under
  -- the lock above. Its instances are then all unused -- a single Form's
  -- one instance, or the closed separate ones an item left behind -- so
  -- they go, as delete_form deletes them, and a single Form gets its one
  -- instance, as create_form makes it.
  if v_group_id <> v_form.group_id
     and (private.form_has_responses(p_form_id) or private.form_in_use(p_form_id)) then
    raise sqlstate 'PT409' using message = 'form_group_locked';
  end if;
  if v_mode <> v_form.instance_mode then
    if private.form_has_responses(p_form_id) or private.form_in_use(p_form_id) then
      raise sqlstate 'PT409' using message = 'form_kind_locked';
    end if;
  end if;
  if v_mode <> v_form.instance_mode or v_group_id <> v_form.group_id then
    delete from public.form_instances where form_id = p_form_id;
    if v_mode = 'single' then
      insert into public.form_instances (form_id) values (p_form_id);
    end if;
  end if;

  -- 8. The questions.
  if private.form_has_responses(p_form_id) then
    -- Locked: the same Minimum Level, and the same questions and options in
    -- the same order with the same types and Obligatoriu. Only wording may
    -- change: the title, the description and the questions' own words
    -- (spec decision 10).
    if v_form.min_level <> p_min_level
       or jsonb_array_length(v_current) <> jsonb_array_length(v_questions)
       or exists (
         select 1
           from jsonb_array_elements(v_current) with ordinality as current_question (value, place)
           join jsonb_array_elements(v_questions) with ordinality as listed (value, place)
             on listed.place = current_question.place
          where listed.value->'id' is distinct from current_question.value->'id'
             or listed.value->'type' is distinct from current_question.value->'type'
             or listed.value->'required' is distinct from current_question.value->'required'
             or jsonb_path_query_array(listed.value->'options', '$[*].id')
                is distinct from jsonb_path_query_array(current_question.value->'options', '$[*].id')) then
      raise sqlstate 'PT409' using message = 'form_locked';
    end if;

    -- The earlier wording first, then the new.
    insert into public.form_wording_changes (question_id, field, previous_text)
    select question.id, change.field, change.previous_text
      from jsonb_array_elements(v_questions) as listed (value)
      join public.form_questions as question on question.id = (listed.value->>'id')::bigint
     cross join lateral (values
       ('text',            question.text,            listed.value->>'text'),
       ('scale_min_label', question.scale_min_label, listed.value->>'scale_min_label'),
       ('scale_max_label', question.scale_max_label, listed.value->>'scale_max_label')
     ) as change (field, previous_text, next_text)
     where change.previous_text is distinct from change.next_text;

    insert into public.form_wording_changes (option_id, field, previous_text)
    select option.id, 'label', option.label
      from jsonb_array_elements(v_questions) as listed (value),
           jsonb_array_elements(listed.value->'options') as listed_option (value)
      join public.form_question_options as option
        on option.id = (listed_option.value->>'id')::bigint
     where option.label is distinct from listed_option.value->>'label';

    update public.form_questions as question
       set text            = listed.value->>'text',
           scale_min_label = listed.value->>'scale_min_label',
           scale_max_label = listed.value->>'scale_max_label'
      from jsonb_array_elements(v_questions) as listed (value)
     where question.id = (listed.value->>'id')::bigint
       and (question.text, question.scale_min_label, question.scale_max_label)
           is distinct from
           (listed.value->>'text', listed.value->>'scale_min_label', listed.value->>'scale_max_label');

    update public.form_question_options as option
       set label = listed_option.value->>'label'
      from jsonb_array_elements(v_questions) as listed (value),
           jsonb_array_elements(listed.value->'options') as listed_option (value)
     where option.id = (listed_option.value->>'id')::bigint
       and option.label is distinct from listed_option.value->>'label';
  else
    perform private.replace_form_questions(p_form_id, v_questions);
  end if;

  -- 9. The Form itself; its updated_at moves with any edit.
  update public.forms
     set title         = v_title,
         description   = v_description,
         min_level     = p_min_level,
         instance_mode = v_mode,
         group_id      = v_group_id
   where id = p_form_id
  returning * into v_form;

  return v_form;
end;
$$;

comment on function private.update_form_impl(bigint, text, text, integer, jsonb, text, bigint) is
  'R67 (#1232, #1231), R69 (#1269): body of public.update_form. Step 1: PT400 invalid_form (null id), the title, description and Minimum Level reasons of create_form, invalid_form_instance_mode (a kind other than separate, single or null), then private.normalize_form_questions (ids allowed). Step 2: private.require_form_member (42501 form_manage_forbidden), then the named Group FOR SHARE. Step 3: the Form FOR NO KEY UPDATE, which also serializes a change of kind or Group with a placing (every placing holds the Form FOR SHARE); PT404 form_not_found (a Form the caller does not see answers the same). Step 4: private.require_form_group_writer on the Form''s Group and, for a move, on the target (42501 form_manage_forbidden, an unknown one included), which must be active (PT409 group_archived). Nothing changed (the kind and Group included; null is the stored value): returns the Form unwritten. PT400 form_min_level_above_actor for a new Minimum Level above the caller''s live level (the Moderator exempt). A new Group: PT409 form_group_locked, a new kind: PT409 form_kind_locked, while the Form has a Response (private.form_has_responses) or an item carries one of its instances (private.form_in_use); else its unused instances are deleted and a single Form gets its one instance. Locked (private.form_has_responses): PT409 form_locked unless the Minimum Level is the same and the questions and their options are the same ids in the same order with the same type and required; every question text, scale end label and option label that changes is first kept in form_wording_changes. Unlocked: private.replace_form_questions (PT400 invalid_question_id / invalid_option_id), keeping nothing. Then the title, description, Minimum Level (the last unchanged once locked), kind and Group.';

create function public.update_form(
  p_form_id       bigint,
  p_title         text,
  p_description   text,
  p_min_level     integer,
  p_questions     jsonb,
  p_instance_mode text default null,
  p_group_id      bigint default null
)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.update_form_impl(p_form_id, p_title, p_description, p_min_level, p_questions, p_instance_mode, p_group_id);
$$;

comment on function public.update_form(bigint, text, text, integer, jsonb, text, bigint) is
  'R67 decision 10 (#1232, #1231), R69 decision 4 (#1269): a Form''s writers edit it. While nobody has answered: anything -- its title, description, Minimum Level (never above the caller''s own), questions and options (an id keeps a question or option, none adds one, a missing one goes). While it has never been placed (no Response, no item carrying it): also its kind (p_instance_mode) and its Group (p_group_id, which the caller must write in too); null keeps either as it is. Once answered: only wording -- the title, the description and the questions'' and options'' text, the earlier wording kept with its date. 42501 form_manage_forbidden; PT404 form_not_found (a Form the caller does not see answers the same); PT409 group_archived, form_group_locked, form_kind_locked, form_locked; PT400 invalid_form, form_min_level_above_actor and create_form''s reasons. Returns the Form.';

revoke execute on function private.update_form_impl(bigint, text, text, integer, jsonb, text, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.update_form(bigint, text, text, integer, jsonb, text, bigint) from public, anon, authenticated, service_role;
grant execute on function private.update_form_impl(bigint, text, text, integer, jsonb, text, bigint) to authenticated;
grant execute on function public.update_form(bigint, text, text, integer, jsonb, text, bigint) to authenticated;

-- 4c. duplicate_form takes the copy's Group.
drop function public.duplicate_form(bigint);
drop function private.duplicate_form_impl(bigint);

create function private.duplicate_form_impl(p_form_id bigint, p_group_id bigint)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid;
  v_level    integer;
  v_group_id bigint;
  v_target   public.groups%rowtype;
  v_source   public.forms%rowtype;
  v_form     public.forms%rowtype;
begin
  -- 1. Malformed for every caller.
  if p_form_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form';
  end if;

  -- 2. The caller, then the copy's Group FOR SHARE before the source --
  -- delete_group's order (the Groups, then their Forms). No Group named: the
  -- source's own, as it stands now.
  v_actor := private.require_form_member();
  v_group_id := coalesce(p_group_id, (select form.group_id from public.forms as form where form.id = p_form_id));
  if v_group_id is not null then
    select * into v_target
      from public.groups as grp
     where grp.id = v_group_id
       for share;
  end if;

  -- 3. The source, held for share: its questions are read whole, never
  -- halfway through an update_form.
  select * into v_source
    from public.forms as form
   where form.id = p_form_id
     for share;
  -- A source the caller does not see answers as a missing one (PT404,
  -- never 42501): nobody learns which ids exist (conventions, PT404).
  if not found
     or not private.caller_sees_form(v_source.group_id, v_source.min_level, v_source.archived_at) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;

  -- 4. The gate: Duplică is the source's writers' (decision 3), into a Group
  -- they write in, which must be active.
  perform private.require_form_group_writer(v_source.group_id);
  if v_target.id is null then
    raise exception using errcode = '42501', message = 'form_manage_forbidden';
  end if;
  perform private.require_form_group_writer(v_target.id);
  if v_target.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;

  -- 5. Write: a new Form with the same questions and no wording history. Its
  -- Minimum Level never above the copier's own (the Moderator exempt): a
  -- writer below a level BC set copies the Form at their own.
  v_level := private.actor_level(v_actor);
  insert into public.forms (title, description, instance_mode, min_level, created_by, group_id)
  values (v_source.title, v_source.description, v_source.instance_mode,
          case when v_level < 9 and v_source.min_level > v_level
               then (select max(ladder.level) from unnest(array[0, 1, 2, 3, 5, 6]) as ladder (level)
                      where ladder.level <= v_level)
               else v_source.min_level end,
          v_actor, v_target.id)
  returning * into v_form;

  perform private.replace_form_questions(v_form.id, private.form_questions_snapshot(p_form_id, false));

  if v_form.instance_mode = 'single' then
    insert into public.form_instances (form_id) values (v_form.id);
  end if;

  return v_form;
end;
$$;

comment on function private.duplicate_form_impl(bigint, bigint) is
  'R67 (#1232), R69 (#1269): body of public.duplicate_form. PT400 invalid_form; private.require_form_member (42501 form_manage_forbidden); the copy''s Group FOR SHARE (p_group_id, else the source''s), then the source FOR SHARE (PT404 form_not_found (a Form the caller does not see answers the same)); private.require_form_group_writer on the source''s Group and on the copy''s (42501 form_manage_forbidden, an unknown one included), which must be active (PT409 group_archived). Writes a new, active Form in that Group with the source''s title, description, kind, questions and options and its Minimum Level -- lowered to the highest rung of the ladder at or below the copier''s live level when it is above it (the Moderator exempt) --, created_by = the caller, no wording history, and for a single Form its own instance.';

create function public.duplicate_form(p_form_id bigint, p_group_id bigint default null)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.duplicate_form_impl(p_form_id, p_group_id);
$$;

comment on function public.duplicate_form(bigint, bigint) is
  'R67 decision 10 (#1232), R69 decision 4 (#1269): Duplică -- a Form''s writers copy it, archived or locked ones included, into a new unlocked Form in a Group they write in (p_group_id; the source''s own when null), to ask something different. Copies no instance, Response or earlier wording; a single copy gets its own instance; the copy''s Minimum Level is never above the copier''s own. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found (a Form the caller does not see answers the same); PT409 group_archived. Returns the new Form.';

revoke execute on function private.duplicate_form_impl(bigint, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.duplicate_form(bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function private.duplicate_form_impl(bigint, bigint) to authenticated;
grant execute on function public.duplicate_form(bigint, bigint) to authenticated;

-- 4d. archive_form / unarchive_form / delete_form gate on the Form's Group.
create or replace function private.archive_form_impl(p_form_id bigint)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form public.forms%rowtype;
begin
  if p_form_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form';
  end if;
  perform private.require_form_member();
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  -- A Form the caller does not see answers as a missing one (PT404, never
  -- 42501): nobody learns which ids exist (conventions, PT404).
  if not found
     or not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  perform private.require_form_group_writer(v_form.group_id);
  if v_form.archived_at is not null then
    raise sqlstate 'PT409' using message = 'form_archived';
  end if;
  -- Only the Form: its instances and Responses stay as they are.
  update public.forms set archived_at = now() where id = p_form_id
  returning * into v_form;
  return v_form;
end;
$$;

comment on function private.archive_form_impl(bigint) is
  'R67 (#1232), R69 (#1269): body of public.archive_form. PT400 invalid_form; private.require_form_member (42501 form_manage_forbidden); the Form FOR NO KEY UPDATE; PT404 form_not_found (a Form the caller does not see answers the same); private.require_form_group_writer on its Group (42501 form_manage_forbidden); PT409 form_archived. Sets archived_at and writes nothing else.';

comment on function public.archive_form(bigint) is
  'R67 decision 11 (#1232), R69 decision 3 (#1269): Arhivează -- a Form''s writers take it out of the pickers and out of every list but their own and BC''s; its locuri take no answer and their Responses are read only by its writers, BC and the Moderator. Its instances, placements and Responses stay as they are. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found (a Form the caller does not see answers the same); PT409 form_archived. Returns the Form.';

create or replace function private.unarchive_form_impl(p_form_id bigint)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form public.forms%rowtype;
begin
  if p_form_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form';
  end if;
  perform private.require_form_member();
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  -- A Form the caller does not see answers as a missing one (PT404, never
  -- 42501): nobody learns which ids exist (conventions, PT404).
  if not found
     or not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  perform private.require_form_group_writer(v_form.group_id);
  if v_form.archived_at is null then
    raise sqlstate 'PT409' using message = 'form_not_archived';
  end if;
  update public.forms set archived_at = null where id = p_form_id
  returning * into v_form;
  return v_form;
end;
$$;

comment on function private.unarchive_form_impl(bigint) is
  'R67 (#1232), R69 (#1269): body of public.unarchive_form. PT400 invalid_form; private.require_form_member (42501 form_manage_forbidden); the Form FOR NO KEY UPDATE; PT404 form_not_found (a Form the caller does not see answers the same); private.require_form_group_writer on its Group (42501 form_manage_forbidden); PT409 form_not_archived. Clears archived_at.';

comment on function public.unarchive_form(bigint) is
  'R67 (#1232), R69 decision 3 (#1269): a Form''s writers bring an archived Form back to the pickers, with every loc as it was. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found (a Form the caller does not see answers the same); PT409 form_not_archived. Returns the Form.';

create or replace function private.delete_form_impl(p_form_id bigint)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form public.forms%rowtype;
begin
  if p_form_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form';
  end if;
  perform private.require_form_member();
  -- FOR UPDATE: the row itself is deleted, and an answer or a placing in
  -- flight (FOR SHARE) is waited for and then seen.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for update;
  -- A Form the caller does not see answers as a missing one (PT404, never
  -- 42501): nobody learns which ids exist (conventions, PT404).
  if not found
     or not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  perform private.require_form_group_writer(v_form.group_id);
  if private.form_has_responses(p_form_id) then
    raise sqlstate 'PT409' using message = 'form_has_responses';
  end if;
  if private.form_in_use(p_form_id) then
    raise sqlstate 'PT409' using message = 'form_in_use';
  end if;
  -- Its instances hold no Response and no item: they go first, then the
  -- Form, whose questions, options and wording history cascade.
  delete from public.form_instances where form_id = p_form_id;
  delete from public.forms where id = p_form_id
  returning * into v_form;
  return v_form;
end;
$$;

comment on function private.delete_form_impl(bigint) is
  'R67 (#1232), R69 (#1269): body of public.delete_form. PT400 invalid_form; private.require_form_member (42501 form_manage_forbidden); the Form FOR UPDATE; PT404 form_not_found (a Form the caller does not see answers the same); private.require_form_group_writer on its Group (42501 form_manage_forbidden); PT409 form_has_responses (private.form_has_responses), then form_in_use (private.form_in_use). Deletes its instances and the Form; questions, options and wording history cascade.';

comment on function public.delete_form(bigint) is
  'R67 decision 11 (#1232), R69 decision 3 (#1269): Șterge -- a Form''s writers delete it for good, with its questions and its instances. Only a Form nobody has answered (else PT409 form_has_responses; a Member who sent a Response has history, R59) and that no item carries (else PT409 form_in_use: take it off first). 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found (a Form the caller does not see answers the same). Returns the deleted Form.';

-- ---------------------------------------------------------------------------
-- 5. Reading Responses: a Form's writers read every loc of it.
-- ---------------------------------------------------------------------------
-- R69 decision 3. private.form_instance_reader_ids gains every instance of a
-- Form the caller writes, open or closed, archived or not, single or
-- separate, decided once per Group owning a Form
-- (private.form_writer_group_ids). Every read that already lets level >= 6
-- in or reads this set follows without a change of its own: the
-- form_instances and form_responses policies (and form_answers through
-- them), private.can_read_form_responses, form_instance_list,
-- form_instance_view (can_read_responses, can_manage_answers),
-- form_instance_results and stop/resume answers. Deleting Responses for
-- good does not read it. The body is main's latest (20261204124911) with the
-- written CTE and its branch added.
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
      -- R69 (#1269): the Form's writers.
      union all
      select written.instance_id
        from written
        cross join caller
       where caller.live
    ) as found;
$$;

comment on function private.form_instance_reader_ids() is
  'R67 decisions 4 and 6 (#1233, #1237, #1239), R69 decision 3 (#1269): the Form Instances the caller reads beyond their own Responses, below level 6. (1) The open separate instances whose item the caller manages -- an Announcement (private.can_manage_announcement''s rule), a Resource (private.can_manage_resource''s) or an Event''s Presence (private.can_manage_event''s rule: the Event read, then its creator or level >= 6 on the Organization Group, else can_manage_group_work) --, whatever the Form''s Minimum Level; a closed instance, a single one, another Group''s and an archived Form''s (2026-12-04) are never in this part. (2) Every instance of a Form whose Group the caller writes in (private.form_writer_group_ids): the single set and every loc, open or closed, archived or not. Each decided once per Group (R54). Empty for a caller without organization claims or an activ Profile. BC and the Moderator read every instance through their level, not through this set. Read by the policies through (select ...) as one InitPlan, and by the read bodies.';

-- form_states: a row for every Form the caller writes.
create or replace function private.form_states_impl()
returns table (form_id bigint, locked boolean, in_use boolean, places jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  -- Every item carrying an instance now, read once for all Forms: an
  -- Announcement or a Resource (either kind), an Event's Presence (separate
  -- only). A closed instance has no item, so it is in no list.
  with carrier as materialized (
    select instance.form_id, instance.created_at as placed_at, 'announcement'::text as kind,
           announcement.id, announcement.title, announcement.group_id, announcement.published_at as item_at
      from public.announcements as announcement
      join public.form_instances as instance on instance.id = announcement.form_instance_id
    union all
    select instance.form_id, instance.created_at, 'resource'::text,
           resource.id, resource.title, resource.group_id, resource.created_at
      from public.resources as resource
      join public.form_instances as instance on instance.id = resource.form_instance_id
    union all
    select instance.form_id, instance.created_at, 'event'::text,
           event.id, event.title, event.group_id, presence.created_at
      from public.event_presence as presence
      join public.events as event on event.id = presence.event_id
      join public.form_instances as instance on instance.id = presence.form_instance_id
  ), placed as (
    -- Newest first: a separate instance by when it was placed, the items
    -- sharing a single one by their own age (an Announcement's published_at).
    select carrier.form_id,
           jsonb_agg(jsonb_build_object('kind', carrier.kind, 'id', carrier.id,
                                        'title', carrier.title, 'group_id', carrier.group_id)
                     order by carrier.placed_at desc, carrier.item_at desc, carrier.kind, carrier.id desc) as places
      from carrier
     group by carrier.form_id
  )
  select form.id,
         private.form_has_responses(form.id),
         private.form_in_use(form.id),
         coalesce(placed.places, '[]'::jsonb)
    from public.forms as form
    left join placed on placed.form_id = form.id
   where (select public.auth_is_member())
     -- R69 (#1269): BC and the Moderator, and the Form's writers.
     and ((select private.caller_level()) >= 6
          or form.group_id = any ((select private.form_writer_group_ids())::bigint[]))
   order by form.id;
$$;

comment on function private.form_states_impl() is
  'R67 (#1232, #1231), R69 (#1269): body of public.form_states. Rows only for organization claims and, per Form, live level >= 6 or a writer of its Group (private.form_writer_group_ids, once per statement). places is read once for every Form: the Announcements, Resources and Events'' Presence pointing at one of its instances.';

comment on function public.form_states() is
  'R67 (#1232, #1231), R69 decision 3 (#1269): one row per Form the caller writes -- every Form for BC and the Moderator, a Group''s Forms for its writers -- so a row is also the app''s sign that Editează, Duplică, Arhivează and Șterge are the caller''s: locked (it has a Response, so update_form takes only wording and delete_form refuses), in_use (an item carries one of its instances, so delete_form refuses; with locked, the kind and the Group no longer change) and places, the items carrying it now, newest first -- a JSON array of {kind: announcement, resource or event; id; title; group_id}, empty when nothing does. A closed instance has no item and is in none. No row for anyone else: nothing tells a Form''s use across its instances to someone who does not write it (decision 4).';

-- resource_list: Răspunsuri for a Form's writers too.
create or replace function private.resource_list_impl(p_group_id bigint, p_preferred boolean)
returns table (
  id                 bigint,
  group_id           bigint,
  title              text,
  description        text,
  url                text,
  min_level          integer,
  form_instance_id   bigint,
  form_id            bigint,
  form_title         text,
  instance_mode      text,
  answers_stopped_at timestamptz,
  answered           boolean,
  can_manage         boolean,
  can_read_responses boolean,
  created_by         uuid,
  created_at         timestamptz,
  updated_at         timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as materialized (
    select (select auth.uid()) as id, private.caller_level() as level,
           -- R69 (#1269): the Groups whose Forms the caller writes.
           private.form_writer_group_ids() as writes
     where coalesce(public.auth_is_member(), false)
       and private.actor_level() is not null
  ),
  -- The read and manage rules, decided once per Group holding a Resource
  -- (R54), in p_group_id and every Group below it; Grupuri preferate (R43)
  -- once per Group too.
  listed as materialized (
    select grp.id,
           coalesce(private.can_manage_group_work(grp.id), false) as manages,
           coalesce(p_preferred, false) and private.group_muted_for(grp.id, caller.id) as muted
      from caller
      join public.groups as grp
        on grp.id in (select resource.group_id from public.resources as resource)
     where (p_group_id is null or grp.path @> array[p_group_id])
       and private.can_read_resource_group(grp.id, caller.id)
  )
  select resource.id,
         resource.group_id,
         resource.title,
         resource.description,
         resource.url,
         resource.min_level,
         resource.form_instance_id,
         instance.form_id,
         form.title,
         form.instance_mode,
         instance.answers_stopped_at,
         exists (select 1 from public.form_responses as response
                  where response.instance_id = resource.form_instance_id
                    and response.member_id = caller.id),
         listed.manages,
         -- Răspunsuri: BC and the Moderator for every instance, the
         -- Resource's managers for a separate one (decisions 4 and 7), and
         -- the Form's writers for either (R69 decision 3).
         resource.form_instance_id is not null
           and (caller.level >= 6
                or (listed.manages and instance.group_id is not null)
                or form.group_id = any (caller.writes)),
         resource.created_by,
         resource.created_at,
         resource.updated_at
    from caller
    join public.resources as resource on resource.min_level <= caller.level
    join listed on listed.id = resource.group_id
    left join public.form_instances as instance on instance.id = resource.form_instance_id
    left join public.forms as form on form.id = instance.form_id
   -- Grupuri preferate hides an unticked Group's Resources, the caller's
   -- own excepted (the Anunțuri feed's rule).
   where not (listed.muted and resource.created_by is distinct from caller.id)
   order by resource.group_id, resource.created_at desc, resource.id desc;
$$;

do $$
begin
  execute format('comment on function %s is %L',
    'private.resource_list_impl(bigint, boolean)',
    obj_description('private.resource_list_impl(bigint, boolean)'::regprocedure, 'pg_proc')
      || ' R69 (#1269): can_read_responses also for the writers of the Form''s Group (private.form_writer_group_ids, once per call).');
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Placing: the placer's sight, then the reach.
-- ---------------------------------------------------------------------------
create or replace function private.place_resource_form(p_form_id bigint, p_group_id bigint, p_title text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form     public.forms%rowtype;
  v_level    integer := private.caller_level();
  v_instance bigint;
begin
  -- The Form, held FOR SHARE (the lock protocol of 20261202135150_forms.sql):
  -- delete_form waits, then sees this placing; update_form's change of
  -- Group waits too, so the reach below reads the Group the Form keeps.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for share;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  -- Only a Form the writer sees in Formulare (forms_read,
  -- private.caller_sees_form), at or above its Minimum Level: R69 decision 2,
  -- the Minimum Level still limits every placer below BC, the Form's own
  -- writers included. An archived Form is placed by nobody.
  if not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at)
     or (v_level < 6 and v_level < v_form.min_level) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  if v_form.archived_at is not null then
    raise sqlstate 'PT409' using message = 'form_archived';
  end if;
  -- R69 decision 2: inside the Form's reach.
  perform private.require_form_reach(v_form.id, p_group_id);

  if v_form.instance_mode = 'single' then
    select instance.id into v_instance
      from public.form_instances as instance
     where instance.form_id = v_form.id
       and instance.group_id is null;
    if v_instance is null then
      -- create_form makes it and nothing deletes it; should it be missing,
      -- two placings at once share the one form_instances_single_uidx keeps.
      insert into public.form_instances (form_id) values (v_form.id)
      on conflict (form_id) where group_id is null do nothing;
      select instance.id into v_instance
        from public.form_instances as instance
       where instance.form_id = v_form.id
         and instance.group_id is null;
    end if;
  else
    insert into public.form_instances (form_id, group_id, label)
    values (v_form.id, p_group_id, left(p_title, 240))
    returning id into v_instance;
  end if;
  return v_instance;
end;
$$;

comment on function private.place_resource_form(bigint, bigint, text) is
  'R67 (#1237), R69 (#1269): placing a Form on a Resource, section A''s rule as private.place_announcement_form applies it. The Form FOR SHARE; PT404 form_not_found unless the caller sees it in Formulare (private.caller_sees_form) and, below level 6, stands at or above its Minimum Level; PT409 form_archived for an archived one; PT409 form_outside_group (private.require_form_reach) unless it is of the Organization Group or p_group_id is its Group or below it. Returns the instance: a new separate one with the Resource''s Group and title (cut to 240), or a single Form''s one instance. Called by create_resource and update_resource after their gates; granted to nobody.';

-- ---------------------------------------------------------------------------
-- 7. An item carrying a Form never leaves the Form's reach (decision 8).
-- ---------------------------------------------------------------------------
-- One guard per item table, before an update that changes group_id: the
-- Event's Presence, the Resource's loc and the Announcement's Form. They
-- cover every path that moves an item -- update_event, update_resource and
-- the Announcement an Event command moves with its Event
-- (private.sync_event_announcement) -- and a placing in the same statement
-- has already checked its own Form. Writes without auth.uid() are held to it
-- too: the reach is the data's, not the caller's.
create function private.guard_event_form_reach()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form_id bigint;
begin
  select instance.form_id into v_form_id
    from public.event_presence as presence
    join public.form_instances as instance on instance.id = presence.form_instance_id
   where presence.event_id = new.id;
  if v_form_id is not null then
    perform private.require_form_reach(v_form_id, new.group_id);
  end if;
  return new;
end;
$$;

comment on function private.guard_event_form_reach() is
  'R69 decision 8 (#1269): events_guard_form_reach (before update of group_id, when it changes) -- an Event whose Presence carries a Form moves only inside that Form''s reach (private.require_form_reach: PT409 form_outside_group, the Form''s id and title in DETAIL). Granted to nobody.';
revoke execute on function private.guard_event_form_reach() from public, anon, authenticated, service_role;

create trigger events_guard_form_reach
before update of group_id on public.events
for each row
when (new.group_id is distinct from old.group_id)
execute function private.guard_event_form_reach();

create function private.guard_resource_form_reach()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form_id bigint;
begin
  if new.form_instance_id is not null then
    select instance.form_id into v_form_id
      from public.form_instances as instance
     where instance.id = new.form_instance_id;
    perform private.require_form_reach(v_form_id, new.group_id);
  end if;
  return new;
end;
$$;

comment on function private.guard_resource_form_reach() is
  'R69 decision 8 (#1269): resources_guard_form_reach (before update of group_id, when it changes) -- a Resource opening a Form, separate or single, moves only inside that Form''s reach (private.require_form_reach: PT409 form_outside_group, the Form''s id and title in DETAIL). Granted to nobody.';
revoke execute on function private.guard_resource_form_reach() from public, anon, authenticated, service_role;

create trigger resources_guard_form_reach
before update of group_id on public.resources
for each row
when (new.group_id is distinct from old.group_id)
execute function private.guard_resource_form_reach();

create function private.guard_announcement_form_reach()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.form_id is not null then
    perform private.require_form_reach(new.form_id, new.group_id);
  end if;
  return new;
end;
$$;

comment on function private.guard_announcement_form_reach() is
  'R69 decision 8 (#1269): announcements_guard_form_reach (before update of group_id, when it changes) -- an Announcement carrying a Form moves only inside that Form''s reach (private.require_form_reach: PT409 form_outside_group, the Form''s id and title in DETAIL). Only an Event command moves an Announcement, with its Event (announcement_group_immutable otherwise). Granted to nobody.';
revoke execute on function private.guard_announcement_form_reach() from public, anon, authenticated, service_role;

create trigger announcements_guard_form_reach
before update of group_id on public.announcements
for each row
when (new.group_id is distinct from old.group_id)
execute function private.guard_announcement_form_reach();

-- ---------------------------------------------------------------------------
-- 8. Deleting a Group for good moves its Forms up (decision 6).
-- ---------------------------------------------------------------------------
create function private.move_group_forms(p_group_id bigint, p_heir bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The subtree's Forms in id order, FOR NO KEY UPDATE, after every Group
  -- lock the caller took: update_form and duplicate_form hold a Group FOR
  -- SHARE before a Form, so the two serialize instead of crossing.
  perform 1
     from public.forms as form
     join public.groups as owner on owner.id = form.group_id
    where owner.path @> array[p_group_id]
    order by form.id
      for no key update of form;
  update public.forms as form
     set group_id = p_heir
    from public.groups as owner
   where owner.id = form.group_id
     and owner.path @> array[p_group_id];
  -- The locuri the subtree's items left behind -- closed by now, each with
  -- its Responses -- name the heir instead, whatever the Form's Group.
  update public.form_instances as instance
     set group_id = p_heir
    from public.groups as owner
   where owner.id = instance.group_id
     and owner.path @> array[p_group_id];
end;
$$;

comment on function private.move_group_forms(bigint, bigint) is
  'R69 decision 6 (#1269): delete_group''s last step before the Group rows go -- every Form of the subtree under p_group_id (locked FOR NO KEY UPDATE in id order) and every Form Instance naming a Group of it move to p_heir, Responses untouched. Granted to nobody.';
revoke execute on function private.move_group_forms(bigint, bigint) from public, anon, authenticated, service_role;

create or replace function private.group_delete_summary(p_group_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with subtree as (
    select grp.id
      from public.groups as grp
     where grp.path @> array[p_group_id]
  ), subtree_tasks as (
    select task.id from public.tasks as task where task.group_id in (select subtree.id from subtree)
  ), stakes as (
    select stake.member_id, stake.points
      from private.task_points_at_stake(array(select subtree_tasks.id from subtree_tasks)) as stake
  ), task_stakes as (
    select entry.task_id
      from public.points_ledger as entry
     where entry.task_id in (select subtree_tasks.id from subtree_tasks)
       and entry.reason in ('task', 'task_reversal')
     group by entry.task_id, entry.member_id
    having sum(entry.delta) <> 0
  ), heir as (
    -- R69 decision 6: the nearest Group above the subtree that remains --
    -- the root's parent, or the Organization Group for a top-level root.
    select grp.id, grp.name
      from public.groups as grp
     where grp.id = coalesce((select root.parent_id from public.groups as root where root.id = p_group_id),
                             (select org.id from public.groups as org where org.is_organization))
  )
  select jsonb_build_object(
    'subgroups',         (select count(*) - 1 from subtree),
    'members',           (select count(distinct gm.member_id) from public.group_members as gm
                           where gm.group_id in (select subtree.id from subtree)),
    'tasks',             (select count(*) from subtree_tasks),
    'tasks_with_points', (select count(distinct task_stakes.task_id) from task_stakes),
    'points',            (select coalesce(sum(stakes.points), 0) from stakes),
    'point_members',     (select count(*) from stakes),
    'events',            (select count(*) from public.events as event
                           where event.group_id in (select subtree.id from subtree)),
    'announcements',     (select count(*) from public.announcements as announcement
                           where announcement.group_id in (select subtree.id from subtree)),
    'campaigns',         (select count(*) from public.campaigns as campaign
                           where campaign.group_id in (select subtree.id from subtree)),
    'applications',      (select count(*) from public.group_applications as application
                           where application.group_id in (select subtree.id from subtree)),
    'requests',          (select count(*) from public.completed_work_requests as request
                           where request.group_id in (select subtree.id from subtree)
                             and request.task_id is null),
    -- #1232: a Form Instance placed on an item of the subtree, closed or not.
    'form_instances',    (select count(*) from public.form_instances as instance
                           where instance.group_id in (select subtree.id from subtree)),
    -- #1237: the subtree's Resources.
    'resources',         (select count(*) from public.resources as resource
                           where resource.group_id in (select subtree.id from subtree)),
    -- R69 (#1269): the subtree's Forms, and where they move.
    'forms',             (select count(*) from public.forms as form
                           where form.group_id in (select subtree.id from subtree)),
    'forms_move_to',     (select jsonb_build_object('id', heir.id, 'name', heir.name) from heir),
    -- #1129: one definition of the protected set, shared with archive_group.
    'protected',         private.is_protected_group(p_group_id));
$function$;

comment on function private.group_delete_summary(bigint) is
  '#1017: what a Group''s subtree holds, for group_delete_preview and delete_group. Counts Child Groups (subgroups, the Group itself excluded), distinct roster Members, Tasks, Tasks still holding Task Points, the net points and the Members holding them, Events, Announcements, Campaigns, Applications (every status), Completed-work Requests not yet turned into a Task, Form Instances placed on its items, closed ones included (#1232), Resources (#1237) and Forms (R69, #1269), with forms_move_to {id, name}: the Group the Forms and the closed locuri move to -- the root''s parent, or the Organization Group for a top-level root; protected is private.is_protected_group (#1129): true when the subtree contains the Organization Group, an Automatic-Membership Group, or the Group named by org_settings board_group_id or adunarea_generala_group_id. Granted to nobody.';

do $$
begin
  execute format('comment on function %s is %L',
    'public.group_delete_preview(bigint)',
    obj_description('public.group_delete_preview(bigint)'::regprocedure, 'pg_proc')
      || ' R69 (#1269): it also counts the Forms of the subtree (forms) and names the Group they move to with their Responses (forms_move_to {id, name}); Forms and Form Instances never block the delete.');
end;
$$;

-- place_announcement_form: the placer's sight, then the reach. Rebuilt from
-- 20261203113125_form_instance_closed_at.sql; only the sight test and the
-- reach are new.
CREATE OR REPLACE FUNCTION private.place_announcement_form()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor        uuid := (select auth.uid());
  v_old_form     bigint;
  v_old_instance bigint;
  v_form         public.forms%rowtype;
  v_level        integer;
begin
  if tg_op = 'UPDATE' then
    v_old_form := old.form_id;
    v_old_instance := old.form_instance_id;
  end if;

  -- The same Form: the instance stays, whatever the writer sent for it. An
  -- open separate instance follows the Announcement's title and Group.
  if new.form_id is not distinct from v_old_form then
    new.form_instance_id := v_old_instance;
    if tg_op = 'UPDATE' and v_old_instance is not null
       and (new.title is distinct from old.title or new.group_id is distinct from old.group_id) then
      update public.form_instances
         set label = left(new.title, 240),
             group_id = new.group_id
       where id = v_old_instance
         and group_id is not null
         and closed_at is null;
    end if;
    return new;
  end if;

  -- Another Form, or none: the separate instance taken off closes for good.
  -- Never before it was created: now() is this transaction's start, and an
  -- instance a concurrent edit placed after it may be the one closed
  -- (form_instances_closed_at_ck).
  if v_old_instance is not null then
    update public.form_instances
       set closed_at = greatest(now(), created_at),
           closed_by = v_actor
     where id = v_old_instance
       and group_id is not null
       and closed_at is null;
  end if;
  new.form_instance_id := null;
  if new.form_id is null then
    return new;
  end if;

  -- A Deal is an offer, never something to answer (R45).
  if new.kind = 'deal' then
    raise sqlstate 'PT400' using message = 'form_not_allowed_for_deal';
  end if;

  -- The Form, held FOR SHARE (the lock protocol of 20261202135150_forms.sql):
  -- delete_form waits, then sees this placing.
  select * into v_form
    from public.forms as form
   where form.id = new.form_id
     for share;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  -- A signed-in writer places only a Form they see in Formulare (forms_read,
  -- private.caller_sees_form), at or above its Minimum Level below BC -- R69
  -- decision 2: the Minimum Level still limits every placer, the Form's own
  -- writers included; an archived Form is placed by nobody. Writes without
  -- auth.uid() (seed, jobs) pass this test.
  if v_actor is not null then
    v_level := private.caller_level();
    if not private.caller_sees_form(v_form.group_id, v_form.min_level, v_form.archived_at)
       or (v_level < 6 and v_level < v_form.min_level) then
      raise sqlstate 'PT404' using message = 'form_not_found';
    end if;
  end if;
  if v_form.archived_at is not null then
    raise sqlstate 'PT409' using message = 'form_archived';
  end if;
  -- R69 decision 2: inside the Form's reach, for every writer.
  perform private.require_form_reach(v_form.id, new.group_id);

  if v_form.instance_mode = 'single' then
    select instance.id into new.form_instance_id
      from public.form_instances as instance
     where instance.form_id = v_form.id
       and instance.group_id is null;
    if new.form_instance_id is null then
      -- create_form makes it and nothing deletes it; should it be missing,
      -- two placings at once share the one form_instances_single_uidx keeps.
      insert into public.form_instances (form_id) values (v_form.id)
      on conflict (form_id) where group_id is null do nothing;
      select instance.id into new.form_instance_id
        from public.form_instances as instance
       where instance.form_id = v_form.id
         and instance.group_id is null;
    end if;
  else
    insert into public.form_instances (form_id, group_id, label)
    values (v_form.id, new.group_id, left(new.title, 240))
    returning id into new.form_instance_id;
  end if;
  return new;
end;
$function$;

do $$
begin
  execute format('comment on function %s is %L',
    'private.place_announcement_form()',
    obj_description('private.place_announcement_form()'::regprocedure, 'pg_proc')
      || ' R69 (#1269): a signed-in writer sees the Form as private.caller_sees_form says (forms_read''s rule) and, below level 6, stands at or above its Minimum Level, else PT404 form_not_found; every writer places it only inside its reach (private.require_form_reach: PT409 form_outside_group).');
end;
$$;

-- apply_event_presence: the same. Rebuilt from
-- 20261203011827_event_presence.sql; only the sight test and the reach are new.
CREATE OR REPLACE FUNCTION private.apply_event_presence(p_event public.events, p_actor uuid, p_form_id bigint, p_difficulty integer, p_rating integer)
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
       and not coalesce(private.can_award_in_group(p_event.group_id), false) then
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
  if v_points_changed and not coalesce(private.can_award_in_group(p_event.group_id), false) then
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

do $$
begin
  execute format('comment on function %s is %L',
    'private.apply_event_presence(public.events, uuid, bigint, integer, integer)',
    obj_description('private.apply_event_presence(public.events, uuid, bigint, integer, integer)'::regprocedure, 'pg_proc')
      || ' R69 (#1269): a new Form is seen as private.caller_sees_form says and, below level 6, at or above its Minimum Level (else PT404 form_not_found), and must reach the Event''s Group (private.require_form_reach: PT409 form_outside_group).');
end;
$$;

-- delete_group_impl: Forms move up instead of blocking. Rebuilt from
-- 20261203011143_resources.sql; group_has_form_instances is gone and
-- private.move_group_forms runs before the Group rows go, in both modes.
CREATE OR REPLACE FUNCTION private.delete_group_impl(p_group_id bigint, p_mode text)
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

do $$
begin
  execute format('comment on function %s is %L',
    'private.delete_group_impl(bigint, text)',
    replace(obj_description('private.delete_group_impl(bigint, text)'::regprocedure, 'pg_proc'),
            'PT409 group_has_form_instances (the summary in DETAIL), in either mode, when the subtree holds a Form Instance (#1232): its Responses outlive their item. ',
            '')
      || ' R69 decision 6 (#1269): no Form and no Form Instance blocks it (group_has_form_instances is gone); in either mode, just before the Group rows go, private.move_group_forms moves the subtree''s Forms, with every Response, and the locuri its items left behind to forms_move_to -- the root''s parent, or the Organization Group for a top-level root.');
end;
$$;
