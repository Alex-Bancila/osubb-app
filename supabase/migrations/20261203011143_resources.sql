-- #1237: Resurse on the server -- a Group's Resources, who writes and reads them, and a Form on a Resource (R67, part 2).
--
-- Spec docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md
-- section B (decisions 12, 13, 14) and section A's placing rules.
--
-- A Resource is a title, an optional short plain description and exactly one
-- thing to open: an http(s) address or a Form. Unlike an Announcement, it is
-- written through three commands (create_resource, update_resource,
-- delete_resource), so a Form is placed inside the command rather than by a
-- row trigger: the command takes the Form id and decides the instance -- a
-- new one named after the Resource for a separate Form, the Form's one
-- instance for a single Form. Swapping the Form, taking it off for an
-- address, or deleting the Resource closes a separate instance; a single one
-- is untouched. No Notification, no Fan-out, no approval state, no cap (a
-- daily cap guards writes that notify, and this one notifies nobody).
--
-- Sections:
--   1. public.resources: limits, RLS, the live-change trigger, grants.
--   2. Who reads: one rule per Group (private.can_read_resource_group),
--      decided once per Group for the policy and the page (R54), and the row
--      predicate the commands read.
--   3. Who manages: the Group's work managers (private.can_manage_group_work)
--      who read the Resource. The Organization Group has no position below
--      BC, so only BC and the Moderator write there; no special case.
--   4. Deleting a Resource closes its separate instance (a row trigger, so
--      delete_group's path closes it too).
--   5. The commands: create_resource, update_resource, delete_resource.
--   6. form_responses.via_resource_id, and send_form_response accepting a
--      Resource as the item a Response came through.
--   7. Who reads a Resource's Responses: form_instance_reader_ids gains the
--      Resources the caller manages; form_instance_list, form_instance_view
--      and form_instance_results name a Resource as an item.
--   8. The page read: public.resource_list.
--   9. delete_group counts and removes a subtree's Resources.
--
-- Lock order, binding with 20261202162022_form_answers.sql's: the item, then
-- the Form (FOR SHARE, 20261202135150_forms.sql's protocol), then the
-- instance. update_resource holds the Group it names FOR SHARE before the
-- Resource (update_event's order against archive_group and delete_group).
--
-- Every create-or-replace body below is main's latest, read from
-- 20261202162022_form_answers.sql (send_form_response_impl,
-- form_instance_reader_ids, form_instance_list_impl, form_instance_view_impl,
-- form_instance_results_impl) and 20261202135150_forms.sql
-- (group_delete_summary, delete_group_impl), with only the Resource parts
-- added.

-- ---------------------------------------------------------------------------
-- 1. The table.
-- ---------------------------------------------------------------------------
create table public.resources (
  id               bigint generated always as identity primary key,
  group_id         bigint not null references public.groups (id),
  title            text not null,
  description      text,
  url              text,
  form_instance_id bigint references public.form_instances (id),
  min_level        integer not null default 0,
  created_by       uuid not null references public.profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint resources_title_length_ck check (char_length(title) between 3 and 240),
  constraint resources_description_length_ck
    check (description is null or char_length(description) between 1 and 600),
  -- Exactly one thing to open: an address or a Form (decision 14).
  constraint resources_target_ck check (num_nonnulls(url, form_instance_id) = 1),
  constraint resources_url_ck
    check (url is null or (url ~ '^https?://' and char_length(url) <= 4096)),
  -- The Announcement ladder (R29b), as an Event's and a Form's.
  constraint resources_min_level_ck check (min_level in (0, 1, 2, 3, 5, 6)),
  constraint resources_updated_at_ck check (updated_at >= created_at)
);

alter table public.resources enable row level security;

create trigger resources_set_updated_at
before update on public.resources
for each row execute function private.set_updated_at();

create trigger broadcast_change after insert or update or delete on public.resources
  for each statement execute function private.broadcast_change();

create index resources_group_id_idx on public.resources (group_id);
create index resources_form_instance_id_idx on public.resources (form_instance_id);
create index resources_created_by_idx on public.resources (created_by);

comment on table public.resources is
  'R67 decisions 12-14 (#1237): a Resource (Resursă, page Resurse) -- a title, an optional plain description and exactly one thing to open: an http(s) address (url) or a Form (form_instance_id). Written only by public.create_resource, update_resource and delete_resource: a Group Manager or Responsible on the Group''s path, BC and the Moderator (private.can_manage_group_work); on the Organization Group that leaves BC and the Moderator. Read (resources_read) by a live Member who sees the Group, stands at or above min_level, and is in its Group Audience, holds a Manager or Responsible position on its path, or is at live level >= 5 (private.can_read_resource_group). No Notification, no Fan-out, no approval state.';
comment on column public.resources.group_id is 'R67: the Group the Resource belongs to; its readers are this Group''s Audience (the members of it and of every Group below it), its position holders and level >= 5.';
comment on column public.resources.title is 'R67: the title, plain text, 3-240 characters as stored (trimmed).';
comment on column public.resources.description is 'R67 decision 14: an optional short plain description, at most 600 characters; null for none.';
comment on column public.resources.url is 'R67 decision 14: the http(s) address the Resource opens, at most 4096 characters; null when it carries a Form.';
comment on column public.resources.form_instance_id is
  'R67 (#1237): the Form Instance the Resource carries, decided by the command from the Form chosen and never by the writer: a new instance for a separate Form (its Group and label the Resource''s, refreshed while it carries it), the one instance of a single Form. Swapping the Form, taking it off for an address or deleting the Resource closes a separate instance; a single one is untouched. Null when the Resource opens an address.';
comment on column public.resources.min_level is 'R67: the Resource''s Minimum Level -- the lowest live level that reads it; never below its Group''s Minimum Level nor above its writer''s live level (when written). On the R29b ladder (0, 1, 2, 3, 5, 6).';
comment on column public.resources.created_by is 'R67: the Member who added the Resource. Holds the account (R59).';

-- The commands are the only write path: no client role writes the table nor
-- draws from its id counter.
revoke all on table public.resources from public, anon, authenticated, service_role;
grant select on table public.resources to authenticated, service_role;
revoke all on sequence public.resources_id_seq from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Who reads.
-- ---------------------------------------------------------------------------
create function private.can_read_resource_group(p_group_id bigint, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- The Group part of the read rule, whatever the Resource's Minimum Level:
  -- a live Member who sees the Group (a Private Group they are not in stays
  -- hidden, even at level 5) and is at level >= 5, or holds a Manager or
  -- Responsible position on its path, or is in its Group Audience (the
  -- members of it and of every Group below it). The case keeps the cheap
  -- answers ahead of building the Audience.
  select private.actor_level(p_member) is not null
     and private.can_see_group(p_group_id, p_member)
     and case
           when private.actor_level(p_member) >= 5 then true
           when private.group_role_of(p_group_id, p_member) in ('manager', 'responsible') then true
           else p_member in (select private.group_audience(p_group_id))
         end;
$$;

comment on function private.can_read_resource_group(bigint, uuid) is
  'R67 decisions 12 and 13 (#1237): whether p_member reads the Resources of p_group_id, before the Resource''s own Minimum Level: a live (activ) Member who sees the Group (private.can_see_group: a Private Group only from inside or on its path, or at level >= 6) and is at live level >= 5 (BCE, BC, the Moderator), or holds a Group Manager or Responsible position on its path (private.group_role_of), or belongs to its Group Audience (private.group_audience: the members of the Group and of every Group below it, Automatic Membership included). The one definition of the rule: private.resource_reader_group_ids decides it once per Group for the policy, private.can_read_resource once for a row, the page read once per Group. Granted to nobody.';
revoke execute on function private.can_read_resource_group(bigint, uuid) from public, anon, authenticated, service_role;

create function private.can_read_resource(p_group_id bigint, p_min_level integer, p_member uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.actor_level(p_member) >= p_min_level, false)
     and private.can_read_resource_group(p_group_id, p_member);
$$;

comment on function private.can_read_resource(bigint, integer, uuid) is
  'R67 (#1237): whether p_member reads one Resource -- at or above its Minimum Level (live) and private.can_read_resource_group of its Group. The rule of resources_read for one row, read by the commands and send_form_response; never asked of a list (R54). Granted to nobody.';
revoke execute on function private.can_read_resource(bigint, integer, uuid) from public, anon, authenticated, service_role;

create function private.resource_reader_group_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  -- The Groups holding a Resource whose Resources the caller reads, decided
  -- once per Group, never once per Resource (R54).
  select coalesce(array_agg(listed.group_id order by listed.group_id), '{}'::bigint[])
    from (select distinct resource.group_id from public.resources as resource) as listed
   where coalesce(public.auth_is_member(), false)
     and private.can_read_resource_group(listed.group_id, (select auth.uid()));
$$;

comment on function private.resource_reader_group_ids() is
  'R67 (#1237): the Groups holding a Resource whose Resources the caller reads (private.can_read_resource_group), decided once per Group (R54). Empty without organization claims or an activ Profile. Read by resources_read through (select ...) as one InitPlan.';
revoke execute on function private.resource_reader_group_ids() from public, anon, authenticated, service_role;
grant execute on function private.resource_reader_group_ids() to authenticated;

create policy resources_read on public.resources
  for select to authenticated
  using ((select public.auth_is_member())
         and min_level <= (select private.caller_level())
         and group_id = any ((select private.resource_reader_group_ids())::bigint[]));

comment on policy resources_read on public.resources is
  'R67 decisions 12 and 13 (#1237): a live Member with organization claims at or above the Resource''s min_level (live private.caller_level, -1 when not activ) whose Group they read (private.resource_reader_group_ids: they see it, and are at level >= 5, hold a Manager or Responsible position on its path, or belong to its Group Audience). Each caller fact is read once per statement.';

-- ---------------------------------------------------------------------------
-- 3. Who manages.
-- ---------------------------------------------------------------------------
create function private.can_manage_resource(p_group_id bigint, p_min_level integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- The Group's work managers (BC and the Moderator everywhere, a Group
  -- Manager or Responsible on the path of an active Group) who read it.
  select coalesce(public.auth_is_member(), false)
     and coalesce(private.can_read_resource(p_group_id, p_min_level, (select auth.uid())), false)
     and coalesce(private.can_manage_group_work(p_group_id), false);
$$;

comment on function private.can_manage_resource(bigint, integer) is
  'R67 decision 12 (#1237): who manages a Resource -- edits or deletes it, stops and resumes the answers of the separate Form Instance it carries and reads its Responses: a caller who reads it (private.can_read_resource) and manages its Group''s work (private.can_manage_group_work: BC and the Moderator everywhere, a Group Manager or Responsible on the path of an active Group). On the Organization Group nobody below BC holds such a position, so BC and the Moderator alone (decision 13), with no special case. Lists decide the same rule once per Group (private.form_instance_reader_ids, public.resource_list). Granted to nobody.';
revoke execute on function private.can_manage_resource(bigint, integer) from public, anon, authenticated, service_role;

create function private.require_resource_manager(p_group_id bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The authority kit's gate, which holds the Profile and the roster rows the
  -- answer rests on FOR SHARE; only its reason changes.
  return private.require_group_work_manager(p_group_id);
exception when insufficient_privilege then
  raise exception using errcode = '42501', message = 'resource_manage_forbidden';
end;
$$;

comment on function private.require_resource_manager(bigint) is
  'R67 (#1237): private.require_group_work_manager (the live Profile and the Manager or Responsible roster rows on the path held FOR SHARE, the rule asked again on the locked snapshot) with its refusal named 42501 resource_manage_forbidden. Returns the actor. Granted to nobody.';
revoke execute on function private.require_resource_manager(bigint) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Deleting a Resource closes its separate instance.
-- ---------------------------------------------------------------------------
create function private.close_resource_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Answers outlive the item (decision 11): the separate instance closes and
  -- keeps its Group, label and Responses for BC. Never before it was created:
  -- now() is this transaction's start, and an instance a concurrent edit
  -- placed after it may be the one closed (form_instances_closed_at_ck).
  if old.form_instance_id is not null then
    update public.form_instances
       set closed_at = greatest(now(), created_at),
           closed_by = (select auth.uid())
     where id = old.form_instance_id
       and group_id is not null
       and closed_at is null;
  end if;
  return null;
end;
$$;

comment on function private.close_resource_form() is
  'R67 (#1237): resources_close_form (after delete) -- deleting a Resource closes the separate Form Instance it carried (closed_at, never before its created_at; closed_by = auth.uid(), null for a job); a single instance is untouched. Every delete path goes through it: delete_resource and delete_group. Granted to nobody.';
revoke execute on function private.close_resource_form() from public, anon, authenticated, service_role;

create trigger resources_close_form
after delete on public.resources
for each row execute function private.close_resource_form();

-- ---------------------------------------------------------------------------
-- 5. The commands.
-- ---------------------------------------------------------------------------

-- 5a. What is malformed for every caller ------------------------------------
create function private.normalize_resource_input(
  p_group_id    bigint,
  p_title       text,
  p_description text,
  p_url         text,
  p_form_id     bigint,
  p_min_level   integer,
  out title       text,
  out description text,
  out url         text
)
language plpgsql
immutable
set search_path = ''
as $$
begin
  title := nullif(btrim(p_title), '');
  if title is null then
    raise sqlstate 'PT400' using message = 'title_required';
  end if;
  perform private.require_text_length('title', title, 3, 240);

  description := nullif(btrim(p_description), '');
  if char_length(description) > 600 then
    raise sqlstate 'PT400' using message = 'resource_description_too_long';
  end if;

  -- Exactly one thing to open.
  url := nullif(btrim(p_url), '');
  if (url is null) = (p_form_id is null) then
    raise sqlstate 'PT400' using message = 'invalid_resource_target';
  end if;
  if url is not null then
    if char_length(url) > 4096 then
      raise sqlstate 'PT400' using message = 'link_url_too_long';
    end if;
    if not private.is_http_url(url) then
      raise sqlstate 'PT400' using message = 'link_url_invalid';
    end if;
  end if;

  if p_min_level is null or p_min_level not in (0, 1, 2, 3, 5, 6) then
    raise sqlstate 'PT400' using message = 'invalid_resource_min_level';
  end if;
  if p_group_id is null then
    raise sqlstate 'PT400' using message = 'resource_group_required';
  end if;
end;
$$;

comment on function private.normalize_resource_input(bigint, text, text, text, bigint, integer) is
  'R67 (#1237): step 1 of create_resource and update_resource -- what no caller could ever write, raised before the gate, and the text as it is stored (trimmed, blank as null). PT400 title_required, title_too_short / title_too_long (3-240), resource_description_too_long (above 600), invalid_resource_target (neither or both of an address and a Form), link_url_too_long (above 4096), link_url_invalid (not http(s)), invalid_resource_min_level (off the R29b ladder), resource_group_required. Granted to nobody.';
revoke execute on function private.normalize_resource_input(bigint, text, text, text, bigint, integer)
  from public, anon, authenticated, service_role;

-- 5b. Placing a Form ----------------------------------------------------------
create function private.place_resource_form(p_form_id bigint, p_group_id bigint, p_title text)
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
  -- delete_form waits, then sees this placing.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for share;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  -- Only a Form the writer sees in Formulare (forms_read): a Group Role
  -- anywhere or BC+, at or above its Minimum Level; an archived Form is
  -- placed by nobody. The placing rule of private.place_announcement_form.
  if v_level < v_form.min_level
     or (v_level < 6 and (v_form.archived_at is not null
                          or not coalesce(private.holds_any_group_role(), false))) then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  if v_form.archived_at is not null then
    raise sqlstate 'PT409' using message = 'form_archived';
  end if;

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
  'R67 (#1237): placing a Form on a Resource, section A''s rule as private.place_announcement_form applies it. The Form FOR SHARE; PT404 form_not_found unless the caller sees it in Formulare (a Group Role anywhere or live level >= 6, at or above its Minimum Level, unarchived below level 6); PT409 form_archived for an archived one. Returns the instance: a new separate one with the Resource''s Group and title (cut to 240), or a single Form''s one instance. Called by create_resource and update_resource after their gates; granted to nobody.';
revoke execute on function private.place_resource_form(bigint, bigint, text) from public, anon, authenticated, service_role;

-- 5c. create_resource ---------------------------------------------------------
create function private.create_resource_impl(
  p_group_id    bigint,
  p_title       text,
  p_description text,
  p_url         text,
  p_form_id     bigint,
  p_min_level   integer
)
returns public.resources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_input    record;
  v_actor    uuid;
  v_group    public.groups%rowtype;
  v_level    integer;
  v_instance bigint;
  v_resource public.resources%rowtype;
begin
  -- 1. Malformed for every caller.
  select * into v_input
    from private.normalize_resource_input(p_group_id, p_title, p_description, p_url, p_form_id, p_min_level);

  -- 2. The Group FOR SHARE before anything else (create_event's order, #1145):
  --    a concurrent archive_group serializes ahead while creators share the
  --    row. An unknown Group is "you may not", never "no such Group". Then
  --    the gate, which holds the Profile and the roster rows FOR SHARE.
  select * into v_group from public.groups where id = p_group_id for share;
  if not found then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;
  v_actor := private.require_resource_manager(p_group_id);

  -- 3. State, after authority: an archived Group takes nothing new, whoever
  --    the caller is (the creators' reason, #1127).
  if v_group.status <> 'active' then
    raise sqlstate 'PT409' using message = 'group_archived';
  end if;

  -- 4. The Minimum Level against the loaded rows, as on an Event.
  v_level := private.actor_level(v_actor);
  if p_min_level < v_group.min_level then
    raise sqlstate 'PT400' using message = 'resource_min_level_below_group';
  end if;
  if v_level < 9 and p_min_level > v_level then
    raise sqlstate 'PT400' using message = 'resource_min_level_above_actor';
  end if;

  -- 5. The Form, then the Resource.
  if p_form_id is not null then
    v_instance := private.place_resource_form(p_form_id, p_group_id, v_input.title);
  end if;

  insert into public.resources (group_id, title, description, url, form_instance_id, min_level, created_by)
  values (p_group_id, v_input.title, v_input.description, v_input.url, v_instance, p_min_level, v_actor)
  returning * into v_resource;
  return v_resource;
end;
$$;

comment on function private.create_resource_impl(bigint, text, text, text, bigint, integer) is
  'R67 (#1237): body of public.create_resource. Step 1 private.normalize_resource_input; then the Group FOR SHARE (42501 resource_manage_forbidden if unknown) and private.require_resource_manager (42501 resource_manage_forbidden); PT409 group_archived for an archived Group; PT400 resource_min_level_below_group (below the Group''s Minimum Level) and resource_min_level_above_actor (above the caller''s live level, the Moderator exempt); for a Form private.place_resource_form (PT404 form_not_found, PT409 form_archived). Writes the Resource with the caller as created_by.';

create function public.create_resource(
  p_group_id    bigint,
  p_title       text,
  p_description text default null,
  p_url         text default null,
  p_form_id     bigint default null,
  p_min_level   integer default 0
)
returns public.resources
language sql
security invoker
set search_path = ''
as $$
  select * from private.create_resource_impl(p_group_id, p_title, p_description, p_url, p_form_id, p_min_level);
$$;

comment on function public.create_resource(bigint, text, text, text, bigint, integer) is
  'R67 decisions 12-14 (#1237): adds a Resource to a Group -- a title (3-240), an optional plain description (at most 600) and exactly one of an http(s) address (p_url, at most 4096) or a Form (p_form_id: a separate Form gets a new instance named after the Resource, a single Form points at its one instance). Written by a Group Manager or Responsible on the Group''s path, BC or the Moderator (on the Organization Group BC and the Moderator alone); every refusal 42501 resource_manage_forbidden. p_min_level on the R29b ladder, never below the Group''s nor above the caller''s own. Notifies nobody. PT400 title_required, title_too_short, title_too_long, resource_description_too_long, invalid_resource_target, link_url_too_long, link_url_invalid, invalid_resource_min_level, resource_group_required, resource_min_level_below_group, resource_min_level_above_actor; PT404 form_not_found; PT409 group_archived, form_archived. Returns the Resource.';

revoke execute on function private.create_resource_impl(bigint, text, text, text, bigint, integer)
  from public, anon, authenticated, service_role;
revoke execute on function public.create_resource(bigint, text, text, text, bigint, integer)
  from public, anon, authenticated, service_role;
grant execute on function private.create_resource_impl(bigint, text, text, text, bigint, integer) to authenticated;
grant execute on function public.create_resource(bigint, text, text, text, bigint, integer) to authenticated;

-- 5d. update_resource ---------------------------------------------------------
create function private.update_resource_impl(
  p_resource_id bigint,
  p_group_id    bigint,
  p_title       text,
  p_description text,
  p_url         text,
  p_form_id     bigint,
  p_min_level   integer
)
returns public.resources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_input        record;
  v_actor        uuid := (select auth.uid());
  v_resource     public.resources%rowtype;
  v_target       public.groups%rowtype;
  v_level        integer;
  v_old_instance public.form_instances%rowtype;
  v_instance     bigint;
begin
  -- 1. Malformed for every caller.
  if p_resource_id is null then
    raise sqlstate 'PT400' using message = 'invalid_resource';
  end if;
  select * into v_input
    from private.normalize_resource_input(p_group_id, p_title, p_description, p_url, p_form_id, p_min_level);

  -- 2. A live Member with organization claims.
  if v_actor is null or not coalesce(public.auth_is_member(), false) then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;

  -- 3. The Group the call names FOR SHARE, then the Resource FOR NO KEY
  --    UPDATE (update_event's order against archive_group and delete_group),
  --    then the Profile FOR SHARE.
  select * into v_target from public.groups where id = p_group_id for share;
  select * into v_resource
    from public.resources as resource
   where resource.id = p_resource_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'resource_not_found';
  end if;
  perform 1 from public.profiles as profile
   where profile.id = v_actor and profile.status = 'activ'
     for share;
  if not found then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;

  -- 4. A Resource the caller does not read is a missing one.
  if not private.can_read_resource(v_resource.group_id, v_resource.min_level, v_actor) then
    raise sqlstate 'PT404' using message = 'resource_not_found';
  end if;

  -- 5. Authority on its Group (the manage rule, then the gate that holds the
  --    roster rows it rests on and asks again) and, for a move, on the Group
  --    it goes to, which must be active.
  if not private.can_manage_resource(v_resource.group_id, v_resource.min_level) then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;
  perform private.require_resource_manager(v_resource.group_id);
  if v_target.id is null then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;
  if p_group_id <> v_resource.group_id then
    perform private.require_resource_manager(p_group_id);
    if v_target.status <> 'active' then
      raise sqlstate 'PT409' using message = 'group_archived';
    end if;
  end if;

  -- 6. The Minimum Level against the Group it sits in after the edit.
  v_level := private.actor_level(v_actor);
  if p_min_level < v_target.min_level then
    raise sqlstate 'PT400' using message = 'resource_min_level_below_group';
  end if;
  if v_level < 9 and p_min_level > v_level then
    raise sqlstate 'PT400' using message = 'resource_min_level_above_actor';
  end if;

  -- 7. The Form. The same Form keeps its instance; an open separate instance
  --    follows the Resource's title and Group. Another Form, or an address,
  --    closes a separate instance for good and places the new Form.
  if v_resource.form_instance_id is not null then
    select * into v_old_instance from public.form_instances where id = v_resource.form_instance_id;
  end if;
  if p_form_id is not distinct from v_old_instance.form_id then
    v_instance := v_resource.form_instance_id;
    if v_instance is not null
       and (v_input.title is distinct from v_resource.title or p_group_id is distinct from v_resource.group_id) then
      update public.form_instances
         set label = left(v_input.title, 240),
             group_id = p_group_id
       where id = v_instance
         and group_id is not null
         and closed_at is null;
    end if;
  else
    if v_resource.form_instance_id is not null then
      update public.form_instances
         set closed_at = greatest(now(), created_at),
             closed_by = v_actor
       where id = v_resource.form_instance_id
         and group_id is not null
         and closed_at is null;
    end if;
    if p_form_id is not null then
      v_instance := private.place_resource_form(p_form_id, p_group_id, v_input.title);
    end if;
  end if;

  -- 8. The whole Resource, as sent.
  update public.resources
     set group_id         = p_group_id,
         title            = v_input.title,
         description      = v_input.description,
         url              = v_input.url,
         form_instance_id = v_instance,
         min_level        = p_min_level
   where id = v_resource.id
  returning * into v_resource;
  return v_resource;
end;
$$;

comment on function private.update_resource_impl(bigint, bigint, text, text, text, bigint, integer) is
  'R67 (#1237): body of public.update_resource. Step 1 PT400 invalid_resource, then private.normalize_resource_input; 42501 resource_manage_forbidden without organization claims; the named Group FOR SHARE, the Resource FOR NO KEY UPDATE (PT404 resource_not_found), the Profile FOR SHARE (42501); PT404 resource_not_found unless the caller reads it (private.can_read_resource); private.require_resource_manager on its Group and, for a move, on the target Group (42501 resource_manage_forbidden, an unknown one included), which must be active (PT409 group_archived); PT400 resource_min_level_below_group / resource_min_level_above_actor against the Group it sits in after the edit. The same Form keeps its instance (an open separate one takes the new title and Group); another Form or an address closes a separate instance (closed_at, closed_by) and places the new Form (private.place_resource_form: PT404 form_not_found, PT409 form_archived). Writes the whole Resource.';

create function public.update_resource(
  p_resource_id bigint,
  p_group_id    bigint,
  p_title       text,
  p_description text,
  p_url         text,
  p_form_id     bigint,
  p_min_level   integer
)
returns public.resources
language sql
security invoker
set search_path = ''
as $$
  select * from private.update_resource_impl(p_resource_id, p_group_id, p_title, p_description, p_url, p_form_id, p_min_level);
$$;

comment on function public.update_resource(bigint, bigint, text, text, text, bigint, integer) is
  'R67 (#1237): edits a Resource, a full-state replace -- its Group (one the caller also manages, active), title, description, address or Form, Minimum Level -- by whoever manages it (its Group''s Managers and Responsibles on the path, BC, the Moderator; on the Organization Group BC and the Moderator alone). Keeping the Form keeps its answers; swapping it, or taking it off for an address, closes a separate instance for good (its Responses stay for BC) and places the new one. 42501 resource_manage_forbidden; PT400 invalid_resource and create_resource''s input reasons, resource_min_level_below_group, resource_min_level_above_actor; PT404 resource_not_found, form_not_found; PT409 group_archived, form_archived. Notifies nobody. Returns the Resource.';

revoke execute on function private.update_resource_impl(bigint, bigint, text, text, text, bigint, integer)
  from public, anon, authenticated, service_role;
revoke execute on function public.update_resource(bigint, bigint, text, text, text, bigint, integer)
  from public, anon, authenticated, service_role;
grant execute on function private.update_resource_impl(bigint, bigint, text, text, text, bigint, integer) to authenticated;
grant execute on function public.update_resource(bigint, bigint, text, text, text, bigint, integer) to authenticated;

-- 5e. delete_resource ---------------------------------------------------------
create function private.delete_resource_impl(p_resource_id bigint)
returns public.resources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select auth.uid());
  v_resource public.resources%rowtype;
begin
  if p_resource_id is null then
    raise sqlstate 'PT400' using message = 'invalid_resource';
  end if;
  if v_actor is null or not coalesce(public.auth_is_member(), false) then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;

  -- The Resource FOR UPDATE: it is deleted, and a Response in flight through
  -- it (FOR SHARE) is waited for.
  select * into v_resource
    from public.resources as resource
   where resource.id = p_resource_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'resource_not_found';
  end if;
  perform 1 from public.profiles as profile
   where profile.id = v_actor and profile.status = 'activ'
     for share;
  if not found then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;
  if not private.can_read_resource(v_resource.group_id, v_resource.min_level, v_actor) then
    raise sqlstate 'PT404' using message = 'resource_not_found';
  end if;
  if not private.can_manage_resource(v_resource.group_id, v_resource.min_level) then
    raise exception using errcode = '42501', message = 'resource_manage_forbidden';
  end if;
  perform private.require_resource_manager(v_resource.group_id);

  -- resources_close_form closes a separate instance; Responses that came
  -- through it keep its title (via_label), their via_resource_id set null.
  delete from public.resources where id = v_resource.id
  returning * into v_resource;
  return v_resource;
end;
$$;

comment on function private.delete_resource_impl(bigint) is
  'R67 (#1237): body of public.delete_resource. PT400 invalid_resource; 42501 resource_manage_forbidden without organization claims or an activ Profile (held FOR SHARE); the Resource FOR UPDATE, PT404 resource_not_found if unknown or not read by the caller (private.can_read_resource); private.require_resource_manager on its Group (42501 resource_manage_forbidden). Deletes it; resources_close_form closes a separate instance.';

create function public.delete_resource(p_resource_id bigint)
returns public.resources
language sql
security invoker
set search_path = ''
as $$
  select * from private.delete_resource_impl(p_resource_id);
$$;

comment on function public.delete_resource(bigint) is
  'R67 (#1237): deletes a Resource for good, by whoever manages it. A separate Form Instance it carried closes: nobody answers it any more and its Responses stay for BC and the Moderator (decision 11); a single instance is untouched, and a Response that came through this Resource keeps its title. 42501 resource_manage_forbidden; PT400 invalid_resource; PT404 resource_not_found. Returns the deleted Resource.';

revoke execute on function private.delete_resource_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.delete_resource(bigint) from public, anon, authenticated, service_role;
grant execute on function private.delete_resource_impl(bigint) to authenticated;
grant execute on function public.delete_resource(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. A Response through a Resource.
-- ---------------------------------------------------------------------------
alter table public.form_responses
  add column via_resource_id bigint references public.resources (id) on delete set null,
  add constraint form_responses_via_resource_ck check (via_resource_id is null or via_label is not null),
  -- One item at most: an Announcement or a Resource.
  add constraint form_responses_via_one_ck check (num_nonnulls(via_announcement_id, via_resource_id) <= 1);

create index form_responses_via_resource_id_idx on public.form_responses (via_resource_id);

comment on column public.form_responses.via_resource_id is
  'R67 decision 7 (#1237): for a single instance, the Resource it was opened from; set null when that Resource is deleted (via_label keeps its title). At most one of via_announcement_id and via_resource_id.';

-- Rebuilt from 20261202162022_form_answers.sql: p_via_kind also names a
-- Resource, a separate instance's one item may be a Resource, and a Resource
-- is reached through its own read rule with no approval state.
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

  -- 4. The locks, in placing's order: the item, the Form, the instance.
  if v_item_id is not null then
    if v_item_kind = 'resource' then
      select * into v_resource from public.resources where id = v_item_id for share;
    else
      select * into v_item from public.announcements where id = v_item_id for share;
    end if;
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
  if v_item_kind = 'resource' then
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

  return v_response;
end;
$$;

comment on function private.send_form_response_impl(bigint, jsonb, text, bigint) is
  'R67 (#1233, #1237): body of public.send_form_response. Step 1: PT400 invalid_form_instance (null id), invalid_via (a kind without an id or the reverse, or a kind other than announcement or resource), then private.normalize_form_answers (invalid_answers, answer_too_long). Step 2: organization claims and an activ Profile, held FOR SHARE, else PT404 form_instance_not_found. Step 3: the instance (PT404 form_instance_not_found) and its item -- a separate instance''s one Announcement or Resource, which p_via must name when given; a single instance''s p_via, required. Step 4: the item, the Form and the instance FOR SHARE, in that order. Step 5: PT409 form_closed for a closed instance; PT404 form_instance_not_found unless the item carries this instance and the caller reads it (announcements_read''s rule, or private.can_read_resource); PT409 form_closed for a Cerere de aprobare not yet approved or answers stopped. Step 6: PT409 form_already_answered. Step 7: each answer names a question of the Form and fits its type, else PT400 invalid_answers; a short text above 400 is answer_too_long; a required question unanswered is answer_required (the question in DETAIL). Writes the Response with role_at, and for a single instance groups_at (private.form_response_groups), via_announcement_id or via_resource_id and via_label (the item''s title, cut to 240), then its answers.';

comment on function public.send_form_response(bigint, jsonb, text, bigint) is
  'R67 decisions 3, 7 and 8 (#1233, #1237): a live Member sends their Response to a Form Instance, once and for good. p_answers is a JSON array of {question_id, text} (Răspuns scurt at most 400, Paragraf at most 4000), {question_id, option_ids: [id]} (one for O singură variantă, one or more for Mai multe variante) or {question_id, scale} (1-5); a blank or empty answer counts as none. p_via_kind / p_via_id name the item it was opened from (announcement or resource): required for a single instance and recorded with the item''s title, optional for a separate one (its own item). The Response records the Role held now and, for a single instance, the Member''s own Groups. PT400 invalid_form_instance, invalid_via, invalid_answers, answer_too_long, answer_required; PT404 form_instance_not_found (unknown, not readable through that item, or the wrong item); PT409 form_closed (closed, stopped, or a Cerere de aprobare not yet approved), form_already_answered. Returns the Response.';

-- ---------------------------------------------------------------------------
-- 7. Who reads a Resource's Responses, and the instance reads.
-- ---------------------------------------------------------------------------
-- Rebuilt from 20261202162022_form_answers.sql: the open separate instances
-- on a Resource the caller manages join those on an Announcement, decided
-- once per Group too.
create or replace function private.form_instance_reader_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  -- The open separate instances on an Announcement the caller manages
  -- (private.can_manage_announcement) or on a Resource they manage
  -- (private.can_manage_resource), whatever the Form's Minimum Level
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
     where announcement.kind = 'announcement'
       and instance.group_id is not null
       and instance.closed_at is null
  ), resource_item as materialized (
    select resource.form_instance_id as instance_id,
           resource.group_id,
           resource.min_level
      from public.resources as resource
      join public.form_instances as instance on instance.id = resource.form_instance_id
     where instance.group_id is not null
       and instance.closed_at is null
  ), decided as materialized (
    -- An Organization Group Announcement is decided by its author below;
    -- a Resource there goes through the Group rule like any other.
    select listed.group_id,
           coalesce(private.can_manage_group_work(listed.group_id), false) as manages
      from (select item.group_id from item where not item.is_organization
            union
            select resource_item.group_id from resource_item) as listed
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
    ) as found;
$$;

comment on function private.form_instance_reader_ids() is
  'R67 decisions 4 and 6 (#1233, #1237): the open separate Form Instances whose item the caller manages -- an Announcement (private.can_manage_announcement''s rule) or a Resource (private.can_manage_resource''s) --, decided once per Group (R54), whatever the Form''s Minimum Level. Empty for a caller without organization claims or an activ Profile. A closed instance, a single one and another Group''s are never in it. BC and the Moderator read every instance through their level, not through this set. Read by the policies through (select ...) as one InitPlan, and by the read bodies.';

-- Rebuilt from 20261202162022_form_answers.sql: a separate instance's item
-- may be a Resource, and the Group filter finds a single instance under each
-- Group whose Announcement or Resource carries it now.
create or replace function private.form_instance_list_impl(p_group_id bigint, p_form_id bigint)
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
  item_id            bigint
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
         item.id
    from public.form_instances as instance
    join public.forms as form on form.id = instance.form_id
    left join lateral (
      select carrier.kind, carrier.id
        from (select 'announcement'::text as kind, announcement.id
                from public.announcements as announcement
               where announcement.form_instance_id = instance.id
              union all
              select 'resource'::text, resource.id
                from public.resources as resource
               where resource.form_instance_id = instance.id) as carrier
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
   order by instance.created_at desc, instance.id desc;
$$;

comment on function private.form_instance_list_impl(bigint, bigint) is
  'R67 (#1233, #1237): body of public.form_instance_list. Authority once per statement: live level >= 6 reads every instance, anyone else the managers'' set (private.form_instance_reader_ids). No row without organization claims and an activ Profile.';

comment on function public.form_instance_list(bigint, bigint) is
  'R67 decisions 4, 6 and 7 (#1233, #1237): the Form Instances (locuri) whose Responses the caller reads, newest first -- every instance for BC and the Moderator; for anyone else only the open separate instances on Announcements and Resources they manage, a Form above their Minimum Level included, and never a closed one or a single one. Each with its Form''s title and kind, its label (null for a single instance, shown under the Form''s title), Group, state, its own response_count (never a figure across instances), and for a separate one the item carrying it now (item_kind announcement or resource, item_id). p_group_id: a separate instance under its own Group, a single one under each Group whose Announcement or Resource carries it now, and under none once it is taken off. p_form_id: one Form''s instances.';

-- Rebuilt from 20261202162022_form_answers.sql: the items carrying the
-- instance include the Resources the caller reads, which take answers with
-- no approval state.
create or replace function private.form_instance_view_impl(p_instance_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor     uuid := (select auth.uid());
  v_live      boolean;
  v_instance  public.form_instances%rowtype;
  v_form      public.forms%rowtype;
  v_reads     boolean;
  v_items     jsonb;
  v_open      boolean;
  v_resources jsonb;
  v_own       jsonb;
  v_can       boolean;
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
$$;

comment on function private.form_instance_view_impl(bigint) is
  'R67 (#1233, #1237): body of public.form_instance_view. PT404 form_instance_not_found unless the caller is a live Member who reads its Responses (private.can_read_form_responses), sent one of them, or reads an Announcement or a Resource carrying it.';

comment on function public.form_instance_view(bigint) is
  'R67 (#1233, #1237): one Form Instance as the answer page and Răspunsuri need it -- {instance: {id, form_id, label, group_id, closed_at, answers_stopped_at, created_at}, form: {id, title, description, instance_mode}, questions: [{id, position, type, text, required, scale_min_label, scale_max_label, reworded, options: [{id, position, label, reworded}]}], items: the Announcements and then the Resources carrying it now that the caller reads [{kind (announcement or resource), id, title, group_id, approval_status (null for a Resource, which has none)}], can_answer, can_read_responses, can_manage_answers (stop and resume), response_count (for its readers only), own_response: {id, sent_at, role_at, answers: [{question_id, text, scale, option_ids}]} or null}. reworded lists each earlier wording with its date (form_wording_changes) for the instance''s readers, null for anyone else. The questions come with the instance whatever the Form''s Minimum Level (decision 6). PT404 form_instance_not_found for anyone who neither reads its Responses, nor sent one, nor reads an item carrying it.';

-- Rebuilt from 20261202162022_form_answers.sql: a single instance's count
-- per item names a Resource as well as an Announcement.
create or replace function private.form_instance_results_impl(p_instance_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_instance public.form_instances%rowtype;
begin
  select * into v_instance from public.form_instances where id = p_instance_id;
  if not found or not private.can_read_form_responses(p_instance_id) then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;

  return jsonb_build_object(
    'response_count', (select count(*) from public.form_responses as response
                        where response.instance_id = p_instance_id),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'question_id', question.id,
               'type',        question.type,
               'answered',    (select count(distinct answer.response_id)
                                 from public.form_answers as answer
                                 join public.form_responses as response on response.id = answer.response_id
                                where answer.question_id = question.id
                                  and response.instance_id = p_instance_id),
               'options', case when question.type in ('single_choice', 'multiple_choice') then coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'option_id', option.id,
                           'count',     (select count(*)
                                           from public.form_answers as answer
                                           join public.form_responses as response on response.id = answer.response_id
                                          where answer.option_id = option.id
                                            and response.instance_id = p_instance_id))
                         order by option.position)
                    from public.form_question_options as option
                   where option.question_id = question.id), '[]'::jsonb) end,
               'scale', case when question.type = 'scale' then (
                  select jsonb_build_object(
                           'counts', jsonb_build_array(
                              count(*) filter (where answer.scale = 1),
                              count(*) filter (where answer.scale = 2),
                              count(*) filter (where answer.scale = 3),
                              count(*) filter (where answer.scale = 4),
                              count(*) filter (where answer.scale = 5)),
                           'average', round(avg(answer.scale), 2))
                    from public.form_answers as answer
                    join public.form_responses as response on response.id = answer.response_id
                   where answer.question_id = question.id
                     and response.instance_id = p_instance_id) end)
             order by question.position)
        from public.form_questions as question
       where question.form_id = v_instance.form_id), '[]'::jsonb),
    -- A single instance only (decision 7): the answers per item it came
    -- through -- an Announcement or a Resource --, kept by its title after
    -- the item is gone, and per Group the Member belonged to directly -- a
    -- Member in several counts in each.
    'items', case when v_instance.group_id is null then coalesce((
       select jsonb_agg(jsonb_build_object(
                'kind',  case when per_item.via_announcement_id is not null then 'announcement'
                              when per_item.via_resource_id is not null then 'resource' end,
                'id',    coalesce(per_item.via_announcement_id, per_item.via_resource_id),
                'label', per_item.via_label,
                'count', per_item.answers)
              order by per_item.answers desc, per_item.via_label)
         -- An item that still exists is one entry, under the title its
         -- latest Response recorded, however often it was renamed; a deleted
         -- one (both ids null) is kept apart by the title it had.
         from (select response.via_announcement_id, response.via_resource_id,
                      (array_agg(response.via_label order by response.sent_at desc, response.id desc))[1] as via_label,
                      count(*) as answers
                 from public.form_responses as response
                where response.instance_id = p_instance_id
                group by response.via_announcement_id, response.via_resource_id,
                         case when response.via_announcement_id is null and response.via_resource_id is null
                              then response.via_label end) as per_item),
       '[]'::jsonb) end,
    'groups', case when v_instance.group_id is null then coalesce((
       select jsonb_agg(jsonb_build_object(
                'group_id', per_group.group_id,
                'name',     grp.name,
                'count',    per_group.answers)
              order by per_group.answers desc, grp.name)
         from (select listed.group_id, count(*) as answers
                 from public.form_responses as response
                 cross join lateral unnest(response.groups_at) as listed (group_id)
                where response.instance_id = p_instance_id
                group by listed.group_id) as per_group
         left join public.groups as grp on grp.id = per_group.group_id), '[]'::jsonb) end);
end;
$$;

comment on function private.form_instance_results_impl(bigint) is
  'R67 (#1233, #1237): body of public.form_instance_results. PT404 form_instance_not_found unless the caller reads its Responses (private.can_read_form_responses), decided once for the instance.';

comment on function public.form_instance_results(bigint) is
  'R67 (#1233, #1237): one Form Instance''s counts, computed in the database, for whoever reads its Responses -- {response_count, questions: [{question_id, type, answered, options: [{option_id, count}] for a choice question, scale: {counts: [1..5], average} for a scale}], items, groups}. For a single instance items counts the answers per item they came through ({kind announcement or resource, id, label, count}; one entry per existing item, under the title its latest Response recorded; kind and id null once the item is deleted, kept apart by the title it had) and groups per Group in groups_at ({group_id, name, count}; a Member in several Groups counts in each, so they may add up to more than response_count); both null for a separate instance. Nothing across instances. The open answers and the Responses by person are read from form_answers and form_responses, whose policies decide once per statement. PT404 form_instance_not_found.';

comment on table public.form_instances is
  'R67 decision 4: a Form Instance (loc) -- one use of a Form, with Responses kept apart from every other instance. A single Form has exactly one, made with it (group_id and label null, form_instances_single_uidx); a separate Form gets one per item it is placed on (announcements.form_instance_id since #1233; resources.form_instance_id since #1237; Event Presence #1239). Read (form_instances_read) by level >= 6, by the managers of an open separate instance''s item, and by a Member who answered it.';
comment on table public.form_responses is
  'R67 decisions 3 and 8: a Form Response -- one Member''s answers to one instance, sent once and final through public.send_form_response (#1233), through an Announcement or a Resource (#1237). Its first row on any instance locks the Form (private.form_has_responses). Read (form_responses_read) by level >= 6, by the Member who sent it, and by the managers of an open separate instance''s item. member_id holds the account (R59).';

-- ---------------------------------------------------------------------------
-- 8. The page read.
-- ---------------------------------------------------------------------------
create function private.resource_list_impl(p_group_id bigint, p_preferred boolean)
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
    select (select auth.uid()) as id, private.caller_level() as level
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
         -- Resource's managers for a separate one (decisions 4 and 7).
         resource.form_instance_id is not null
           and (caller.level >= 6 or (listed.manages and instance.group_id is not null)),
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

comment on function private.resource_list_impl(bigint, boolean) is
  'R67 (#1237): body of public.resource_list. The read rule (private.can_read_resource_group), the manage rule (private.can_manage_group_work) and Grupuri preferate (private.group_muted_for) decided once per Group holding a Resource (R54); the Minimum Level and the caller''s own answer on the row. Nothing without organization claims or an activ Profile.';

create function public.resource_list(p_group_id bigint default null, p_preferred boolean default false)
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
security invoker
set search_path = ''
as $$
  select * from private.resource_list_impl(p_group_id, p_preferred);
$$;

comment on function public.resource_list(bigint, boolean) is
  'R67 decisions 12-14 (#1237): the Resurse page -- every Resource the caller reads (exactly resources_read), by Group (group_id ascending), newest first in each. p_group_id: that Group and every Group below it. p_preferred (R43): without the Resources of a Group the caller unticked in Grupuri preferate (level >= 5; the Organization Group, the Adunarea Generală, Biroul de Conducere and a Group of their own position are never unticked), their own excepted. Each row carries its Form when it opens one (form_instance_id, form_id, form_title even above the caller''s Minimum Level -- decision 6 --, instance_mode, answers_stopped_at), whether the caller has answered it, can_manage (edit, delete, stop and resume its answers) and can_read_responses (the Răspunsuri link: BC and the Moderator, and a separate instance''s managers). No paging: a Group keeps a handful of Resources. Nothing without organization claims.';

revoke execute on function private.resource_list_impl(bigint, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.resource_list(bigint, boolean) from public, anon, authenticated, service_role;
grant execute on function private.resource_list_impl(bigint, boolean) to authenticated;
grant execute on function public.resource_list(bigint, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. delete_group and the Resources of a subtree.
-- ---------------------------------------------------------------------------
-- resources.group_id is NO ACTION, as every content key into groups is, so a
-- Group delete must know its Resources: the summary counts them, mode empty
-- refuses a subtree holding one (group_not_empty) and mode everything deletes
-- them with the rest of its content. A separate instance on one of them has
-- the subtree's Group and is already refused by group_has_form_instances; a
-- single instance only loses that item. Both bodies are rebuilt from
-- 20261202135150_forms.sql; only the resources count and its two uses are new.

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
    -- #1129: one definition of the protected set, shared with archive_group.
    'protected',         private.is_protected_group(p_group_id));
$function$;

comment on function private.group_delete_summary(bigint) is
  '#1017: what a Group''s subtree holds, for group_delete_preview and delete_group. Counts Child Groups (subgroups, the Group itself excluded), distinct roster Members, Tasks, Tasks still holding Task Points, the net points and the Members holding them, Events, Announcements, Campaigns, Applications (every status), Completed-work Requests not yet turned into a Task, Form Instances placed on its items, closed ones included (#1232), and Resources (#1237); protected is private.is_protected_group (#1129): true when the subtree contains the Organization Group, an Automatic-Membership Group, or the Group named by org_settings board_group_id or adunarea_generala_group_id. Granted to nobody.';

create or replace function private.delete_group_impl(p_group_id bigint, p_mode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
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
  -- #1232: nor, in either mode, one whose subtree holds a Form Instance. Its
  -- Responses outlive their item (R67 decision 11) and only BC deletes them,
  -- so neither mode takes them; the instance names a Group, so the Group stays.
  if (v_summary ->> 'form_instances')::integer > 0 then
    raise sqlstate 'PT409' using message = 'group_has_form_instances', detail = v_summary::text;
  end if;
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

comment on function private.delete_group_impl(bigint, text) is
  '#1017 (ruling R38): body of public.delete_group. PT400 invalid_delete_mode unless p_mode is everything or empty (before any gate). Then the two naming settings (board_group_id, adunarea_generala_group_id) FOR SHARE, so a Group named board or AG while the delete runs is protected or the naming waits (#1176). Locks the Group FOR NO KEY UPDATE (42501 group_manage_forbidden if unknown), then private.require_group_remover (archive_group''s authority), then every Group below it FOR NO KEY UPDATE in id order. PT409 group_protected when the subtree holds the Organization Group, an Automatic-Membership Group or the Group named by org_settings board_group_id / adunarea_generala_group_id. PT409 group_has_form_instances (the summary in DETAIL), in either mode, when the subtree holds a Form Instance (#1232): its Responses outlive their item. Mode empty: PT409 group_not_empty (the summary in DETAIL) when the subtree holds a Child Group, Task, Event, Announcement, Campaign, Application, Completed-work Request or Resource (#1237) -- roster rows do not count and go with the Group, and nothing but the Group rows is deleted, so content added after the check fails the delete (23503). Mode everything: 42501 task_evaluate_forbidden unless the caller may evaluate every Task that still holds points (reopen_task''s rule; below level 6 that excludes archived Groups); the subtree''s Tasks locked in id order and removed through private.delete_tasks_effect (every award reversed first), then its Completed-work Requests, Events (RSVPs cascade), Announcements (reads cascade), Resources (#1237), Campaigns, the Notifications about each of them, and the Groups (roster rows and Applications cascade); one system Notification per Member whose points were reversed. Returns private.group_delete_summary as it stood, plus mode and points_reversed (the net change).';
