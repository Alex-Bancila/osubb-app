-- #1233: a Form on an Announcement -- placing it, answering it once, stopping and resuming its answers, BC deleting a closed instance's Responses, and who reads them (R67, part 1).
--
-- Spec docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md
-- section A (decisions 3, 4, 6, 7, 8, 11, 14, 22).
--
-- The app writes Announcements directly, behind announcements_create /
-- _update / _delete and the row guards; there is no create_announcement or
-- update_announcement command. So the Form is placed the same way: a writer
-- sets announcements.form_id, and the announcements_place_form row trigger
-- turns it into announcements.form_instance_id -- a new instance for a
-- separate Form, the one instance of a single Form. Every rule of any other
-- Announcement applies unchanged, the Cerere de aprobare on the Organization
-- Group included (decision 14): stamp_approval reads form_id and
-- form_instance_id as content, so placing a Form on a decided OSUBB-wide
-- Announcement below BC asks again.
--
-- Sections:
--   1. announcements.form_id / form_instance_id.
--   2. Who manages an Announcement: one predicate, the update and delete
--      policies rebuilt on it.
--   3. Placing, taking off and deleting: the two row triggers.
--   4. The edit notice names a Form placed or taken off.
--   5. Who reads Responses: the managers' set (decided once per Group, R54),
--      and the read policies of form_instances, form_responses, form_answers.
--   6. send_form_response.
--   7. stop_form_answers / resume_form_answers.
--   8. delete_form_instance_responses.
--   9. The page reads: form_instance_list, form_instance_view,
--      form_instance_results.
--
-- Lock order, binding on every later writer (#1237, #1239): the item, then the
-- Form (FOR SHARE, 20261202135150_forms.sql's protocol), then the instance.
-- An Announcement write already holds its row when the trigger reaches the
-- Form and the instance, so send_form_response takes the Announcement FOR
-- SHARE before the Form and the instance, never after.

-- ---------------------------------------------------------------------------
-- 1. The columns.
-- ---------------------------------------------------------------------------
alter table public.announcements
  add column form_id bigint references public.forms (id),
  add column form_instance_id bigint references public.form_instances (id),
  -- (announcements_form_ck is the legacy external pair's.)
  add constraint announcements_form_instance_ck check ((form_id is null) = (form_instance_id is null));

create index announcements_form_id_idx on public.announcements (form_id);
create index announcements_form_instance_id_idx on public.announcements (form_instance_id);

-- Select on announcements is granted column by column (code stays hidden);
-- insert and update are table-wide, so the writer reaches form_id, and the
-- trigger below decides form_instance_id whatever the writer sent.
grant select (form_id, form_instance_id) on table public.announcements to authenticated;

comment on column public.announcements.form_id is
  'R67 (#1233): the Form the Announcement carries, chosen by its writer -- a Form they see (unarchived, at or above its Minimum Level, holding a Group Role or BC+), else PT404 form_not_found / PT409 form_archived; never on a Deal (PT400 form_not_allowed_for_deal). Distinct from the legacy form_label / form_url pair, which is an Attached Link. Turned into form_instance_id by announcements_place_form.';
comment on column public.announcements.form_instance_id is
  'R67 (#1233): the Form Instance the Announcement carries, decided by announcements_place_form and never by the writer: a new instance for a separate Form (its Group and label the Announcement''s, refreshed while it carries it), the one instance of a single Form. Taking the Form off or deleting the Announcement closes a separate instance; a single one is untouched.';

-- ---------------------------------------------------------------------------
-- 2. Who manages an Announcement.
-- ---------------------------------------------------------------------------
-- Rebuilt from 20261101100404_org_announcement_managers.sql's policies, whose
-- case expression moves into one predicate unchanged: the managers of an
-- Announcement are those who may edit it today (spec section A), and the read
-- rule below reads the same definition.
create function private.can_manage_announcement(p_group_id bigint, p_kind text, p_created_by uuid)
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
                then p_created_by = (select auth.uid()) or private.caller_level() >= 6
                else private.can_manage_group_work(p_group_id)
           end, false);
$$;

comment on function private.can_manage_announcement(bigint, text, uuid) is
  'R67 (#1233): who manages an Announcement -- edits or deletes it (announcements_update, announcements_delete), and so reads the Responses of the open separate Form Instance it carries. A Deal: private.can_manage_deal. On the Organization Group: its author or live level >= 6 (#1126). Elsewhere: private.can_manage_group_work. Moved here unchanged from the policies of 20261101100404_org_announcement_managers.sql.';
revoke execute on function private.can_manage_announcement(bigint, text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.can_manage_announcement(bigint, text, uuid) to authenticated;

drop policy announcements_update on public.announcements;
drop policy announcements_delete on public.announcements;

create policy announcements_update on public.announcements
  for update to authenticated
  using (public.auth_is_member() and private.can_manage_announcement(group_id, kind, created_by))
  with check (public.auth_is_member() and private.can_manage_announcement(group_id, kind, created_by));

create policy announcements_delete on public.announcements
  for delete to authenticated
  using (public.auth_is_member() and private.can_manage_announcement(group_id, kind, created_by));

-- ---------------------------------------------------------------------------
-- 3. Placing, taking off and deleting.
-- ---------------------------------------------------------------------------
create function private.place_announcement_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  if v_old_instance is not null then
    update public.form_instances
       set closed_at = now(),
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
  -- A signed-in writer places only a Form they see in Formulare (forms_read):
  -- a Group Role anywhere or BC+, at or above its Minimum Level; an archived
  -- Form is placed by nobody. Writes without auth.uid() (seed, jobs) pass.
  if v_actor is not null then
    v_level := private.caller_level();
    if v_level < v_form.min_level
       or (v_level < 6 and (v_form.archived_at is not null
                            or not coalesce(private.holds_any_group_role(), false))) then
      raise sqlstate 'PT404' using message = 'form_not_found';
    end if;
  end if;
  if v_form.archived_at is not null then
    raise sqlstate 'PT409' using message = 'form_archived';
  end if;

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
$$;

comment on function private.place_announcement_form() is
  'R67 (#1233): announcements_place_form (before insert or update, after the text guards, before the approval stamp). form_instance_id always follows form_id, never the writer: the same Form keeps its instance, and an open separate instance takes the Announcement''s new title (cut to 240) and Group; another Form or none closes a separate instance taken off (closed_at, closed_by = auth.uid()) and leaves a single one untouched; a new Form makes a separate instance with the Announcement''s Group and title, or points at a single Form''s one instance. PT400 form_not_allowed_for_deal on a Deal; the Form held FOR SHARE; for a signed-in writer PT404 form_not_found unless they see it (a Group Role anywhere or live level >= 6, at or above its Minimum Level, unarchived below level 6); PT409 form_archived for an archived Form. Granted to nobody.';
revoke execute on function private.place_announcement_form() from public, anon, authenticated, service_role;

create trigger announcements_place_form
before insert or update on public.announcements
for each row execute function private.place_announcement_form();

create function private.close_announcement_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Answers outlive the item (decision 11): the separate instance closes and
  -- keeps its Group, label and Responses for BC.
  if old.form_instance_id is not null then
    update public.form_instances
       set closed_at = now(),
           closed_by = (select auth.uid())
     where id = old.form_instance_id
       and group_id is not null
       and closed_at is null;
  end if;
  return null;
end;
$$;

comment on function private.close_announcement_form() is
  'R67 (#1233): announcements_close_form (after delete) -- deleting an Announcement closes the separate Form Instance it carried (closed_at, closed_by = auth.uid(), null for a job); a single instance is untouched. Every delete path goes through it: the app, delete_event, a job. Granted to nobody.';
revoke execute on function private.close_announcement_form() from public, anon, authenticated, service_role;

create trigger announcements_close_form
after delete on public.announcements
for each row execute function private.close_announcement_form();

-- ---------------------------------------------------------------------------
-- 4. The edit notice names a Form placed or taken off.
-- ---------------------------------------------------------------------------
-- Rebuilt from 20261014153142_edit_notices.sql, its latest definition; only
-- the formular field also reads form_id.
create or replace function private.notify_announcement_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_fields text[];
begin
  -- A write with nobody signed in (a migration, a job) tells nobody; an edit
  -- of a row that was not published -- the decision commands only touch
  -- pending rows -- tells nobody; and an edit that sends the Announcement
  -- back to BC tells nobody until BC approves it.
  if v_actor is null
     or old.approval_status <> 'approved'
     or new.approval_status <> 'approved' then
    return new;
  end if;
  -- Content only: a pin is a label, and the Group and Audience never change.
  v_fields := array_remove(array[
    case when new.title is distinct from old.title then 'titlu' end,
    case when new.body is distinct from old.body then 'text' end,
    case when new.priority is distinct from old.priority then 'prioritate' end,
    case when new.deadline is distinct from old.deadline then 'termen' end,
    case when new.min_level is distinct from old.min_level then 'nivel minim' end,
    case when new.links is distinct from old.links then 'linkuri' end,
    -- #1233: an in-app Form placed, swapped or taken off is the same field
    -- as the legacy external pair.
    case when new.form_label is distinct from old.form_label
           or new.form_url is distinct from old.form_url
           or new.form_id is distinct from old.form_id then 'formular' end,
    case when new.code is distinct from old.code then 'cod' end
  ], null);
  if cardinality(v_fields) = 0 then
    return new;
  end if;
  -- The current Termen is always carried, so a later edit that refreshes an
  -- unread notice never hides that it moved.
  perform private.notify_announcement(new, v_actor,
    'Modificat: ' || array_to_string(v_fields, ', ') || '.'
    || coalesce(' Termen: ' || to_char(new.deadline at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI') || '.', ''));
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Who reads Responses.
-- ---------------------------------------------------------------------------
create function private.form_instance_reader_ids()
returns bigint[]
language sql
stable
security definer
set search_path = ''
as $$
  -- The open separate instances on an Announcement the caller manages
  -- (private.can_manage_announcement), whatever the Form's Minimum Level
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
  ), decided as materialized (
    select listed.group_id,
           coalesce(private.can_manage_group_work(listed.group_id), false) as manages
      from (select distinct item.group_id from item where not item.is_organization) as listed
  ), caller as materialized (
    select coalesce(public.auth_is_member(), false) and private.actor_level() is not null as live,
           private.caller_level() as level,
           (select auth.uid()) as uid
  )
  select coalesce(array_agg(item.instance_id order by item.instance_id), '{}'::bigint[])
    from item
    cross join caller
    left join decided on decided.group_id = item.group_id
   where caller.live
     and case when item.is_organization
              then item.created_by = caller.uid or caller.level >= 6
              else coalesce(decided.manages, false)
         end;
$$;

comment on function private.form_instance_reader_ids() is
  'R67 decision 4 and 6 (#1233): the open separate Form Instances whose Announcement the caller manages (private.can_manage_announcement''s rule, decided once per Group: R54), whatever the Form''s Minimum Level. Empty for a caller without organization claims or an activ Profile. A closed instance, a single one and another Group''s are never in it. BC and the Moderator read every instance through their level, not through this set. Read by the policies through (select ...) as one InitPlan, and by the read bodies.';
revoke execute on function private.form_instance_reader_ids() from public, anon, authenticated, service_role;
grant execute on function private.form_instance_reader_ids() to authenticated;

create function private.can_read_form_responses(p_instance_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.auth_is_member(), false)
     and (private.caller_level() >= 6
          or p_instance_id = any (private.form_instance_reader_ids()));
$$;

comment on function private.can_read_form_responses(bigint) is
  'R67 (#1233): whether the caller reads one instance''s Responses: live level >= 6 for every instance, else the managers'' set (private.form_instance_reader_ids). The same rule as the read policies, decided once for the instance. Called from security-definer bodies; granted to nobody.';
revoke execute on function private.can_read_form_responses(bigint) from public, anon, authenticated, service_role;

drop policy form_instances_read on public.form_instances;
drop policy form_responses_read on public.form_responses;
drop policy form_answers_read on public.form_answers;

create policy form_instances_read on public.form_instances
  for select to authenticated
  using ((select public.auth_is_member())
         and ((select private.caller_level()) >= 6
              or id = any ((select private.form_instance_reader_ids())::bigint[])
              or exists (select 1 from public.form_responses as response
                          where response.instance_id = form_instances.id
                            and response.member_id = (select auth.uid()))));

comment on policy form_instances_read on public.form_instances is
  'R67 (#1233): BC and the Moderator read every instance (decision 4); the managers of an open separate instance''s Announcement read it (private.form_instance_reader_ids, whatever the Form''s Minimum Level, decision 6); a Member reads an instance they answered (through form_responses_read''s own-row limb).';

create policy form_responses_read on public.form_responses
  for select to authenticated
  using ((select public.auth_is_member())
         and ((select private.caller_level()) >= 6
              or ((select private.caller_level()) >= 0
                  and (member_id = (select auth.uid())
                       or instance_id = any ((select private.form_instance_reader_ids())::bigint[])))));

comment on policy form_responses_read on public.form_responses is
  'R67 (#1233): BC and the Moderator read every Response; a live Member reads their own; the managers of an open separate instance''s Announcement read that instance''s Responses (private.form_instance_reader_ids), and nobody else -- never once the instance is closed, and never a single instance''s below level 6 (decision 7).';

create policy form_answers_read on public.form_answers
  for select to authenticated
  using ((select public.auth_is_member())
         and exists (select 1 from public.form_responses as response
                      where response.id = form_answers.response_id));

comment on policy form_answers_read on public.form_answers is
  'R67 (#1233): an answer is read with its Response (form_responses_read decides through the subquery).';

-- ---------------------------------------------------------------------------
-- 6. send_form_response.
-- ---------------------------------------------------------------------------
create function private.normalize_form_answers(p_answers jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_answer     jsonb;
  v_option     jsonb;
  v_out        jsonb := '[]'::jsonb;
  v_seen       bigint[] := '{}'::bigint[];
  v_question   bigint;
  v_text       text;
  v_option_ids bigint[];
  v_scale      integer;
  v_given      integer;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 50 then
    raise sqlstate 'PT400' using message = 'invalid_answers';
  end if;

  for v_answer in select value from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(v_answer) <> 'object'
       or coalesce(v_answer->>'question_id', '') !~ '^[1-9][0-9]{0,17}$'
       or jsonb_typeof(coalesce(v_answer->'text', 'null')) not in ('string', 'null')
       or jsonb_typeof(coalesce(v_answer->'option_ids', 'null')) not in ('array', 'null')
       or jsonb_typeof(coalesce(v_answer->'scale', 'null')) not in ('number', 'null')
       or jsonb_array_length(coalesce(nullif(v_answer->'option_ids', 'null'::jsonb), '[]'::jsonb)) > 20 then
      raise sqlstate 'PT400' using message = 'invalid_answers';
    end if;

    v_question := (v_answer->>'question_id')::bigint;
    if v_question = any (v_seen) then
      raise sqlstate 'PT400' using message = 'invalid_answers';
    end if;
    v_seen := v_seen || v_question;

    -- A text trimmed as it is stored; blank is no answer.
    v_text := nullif(regexp_replace(coalesce(v_answer->>'text', ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    if char_length(v_text) > 4000 then
      raise sqlstate 'PT400' using message = 'answer_too_long';
    end if;

    v_option_ids := '{}'::bigint[];
    for v_option in
      select value from jsonb_array_elements(coalesce(nullif(v_answer->'option_ids', 'null'::jsonb), '[]'::jsonb))
    loop
      if coalesce(v_option #>> '{}', '') !~ '^[1-9][0-9]{0,17}$'
         or (v_option #>> '{}')::bigint = any (v_option_ids) then
        raise sqlstate 'PT400' using message = 'invalid_answers';
      end if;
      v_option_ids := v_option_ids || (v_option #>> '{}')::bigint;
    end loop;

    -- A scale is a whole number from 1 to 5 (form_answers_scale_ck).
    v_scale := null;
    if jsonb_typeof(coalesce(v_answer->'scale', 'null')) = 'number' then
      if v_answer->>'scale' !~ '^[1-5]$' then
        raise sqlstate 'PT400' using message = 'invalid_answers';
      end if;
      v_scale := (v_answer->>'scale')::integer;
    end if;

    v_given := (v_text is not null)::integer + (cardinality(v_option_ids) > 0)::integer + (v_scale is not null)::integer;
    if v_given > 1 then
      raise sqlstate 'PT400' using message = 'invalid_answers';
    end if;
    if v_given = 1 then
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'question_id', v_question,
        'text',        v_text,
        'option_ids',  to_jsonb(v_option_ids),
        'scale',       v_scale));
    end if;
  end loop;

  return v_out;
end;
$$;

comment on function private.normalize_form_answers(jsonb) is
  'R67 (#1233): step 1 of send_form_response -- judges an answer list as malformed for every caller and returns it in one shape, unanswered entries dropped: [{question_id, text, option_ids, scale}]. The list: an array of at most 50 objects [{question_id, text?, option_ids?, scale?}], each question once, at most one of a text (trimmed; blank is none), a list of distinct option ids (at most 20) or a scale (a whole number 1-5). PT400 invalid_answers for anything else; answer_too_long for a text above 4000. Whether an answer fits its question is judged under the lock. Granted to nobody.';
revoke execute on function private.normalize_form_answers(jsonb) from public, anon, authenticated, service_role;

create function private.form_response_groups(p_member uuid)
returns bigint[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(distinct membership.group_id order by membership.group_id), '{}'::bigint[])
    from public.group_members as membership
    join public.groups as grp on grp.id = membership.group_id
   where membership.member_id = p_member
     and grp.status = 'active';
$$;

comment on function private.form_response_groups(uuid) is
  'R67 decisions 7 and 8 (#1233): the Groups a Member belongs to directly when they send a single instance''s Response -- every active Group where they hold a roster row (member, Group Manager or Responsible), each once, in id order; never a Group above them, nor an Automatic Membership, which is not a roster row. Granted to nobody.';
revoke execute on function private.form_response_groups(uuid) from public, anon, authenticated, service_role;

create function private.send_form_response_impl(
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
  v_item_id   bigint;
  v_item      public.announcements%rowtype;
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
     or (p_via_kind is not null and p_via_kind <> 'announcement') then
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
  -- instance's one Announcement (p_via, when given, must be it), a single
  -- instance's p_via.
  select * into v_instance from public.form_instances where id = p_instance_id;
  if not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  v_single := v_instance.group_id is null;
  if v_single then
    v_item_id := p_via_id;
  else
    select announcement.id into v_item_id
      from public.announcements as announcement
     where announcement.form_instance_id = v_instance.id;
    if v_item_id is null and v_instance.closed_at is null then
      raise sqlstate 'PT404' using message = 'form_instance_not_found';
    end if;
    if p_via_id is not null and p_via_id is distinct from v_item_id then
      raise sqlstate 'PT404' using message = 'form_instance_not_found';
    end if;
  end if;

  -- 4. The locks, in placing's order: the item, the Form, the instance.
  if v_item_id is not null then
    select * into v_item from public.announcements where id = v_item_id for share;
  end if;
  perform 1 from public.forms as form where form.id = v_instance.form_id for share;
  select * into v_instance from public.form_instances where id = p_instance_id for share;

  -- 5. State and reach, under the locks. A closed instance takes no answer;
  -- the item must carry this instance and the caller read it
  -- (announcements_read's rule); a Cerere de aprobare not yet approved, or
  -- answers stopped by its managers, take none either.
  if v_instance.closed_at is not null then
    raise sqlstate 'PT409' using message = 'form_closed';
  end if;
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
      (instance_id, member_id, role_at, groups_at, via_announcement_id, via_label)
    values
      (v_instance.id, v_actor, v_role,
       case when v_single then private.form_response_groups(v_actor) end,
       case when v_single then v_item.id end,
       case when v_single then left(v_item.title, 240) end)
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
  'R67 (#1233): body of public.send_form_response. Step 1: PT400 invalid_form_instance (null id), invalid_via (a kind without an id or the reverse, or a kind other than announcement), then private.normalize_form_answers (invalid_answers, answer_too_long). Step 2: organization claims and an activ Profile, held FOR SHARE, else PT404 form_instance_not_found. Step 3: the instance (PT404 form_instance_not_found) and its item -- a separate instance''s one Announcement, which p_via must name when given; a single instance''s p_via, required. Step 4: the item, the Form and the instance FOR SHARE, in that order. Step 5: PT409 form_closed for a closed instance; PT404 form_instance_not_found unless the item carries this instance and the caller reads it (announcements_read''s rule); PT409 form_closed for a Cerere de aprobare not yet approved or answers stopped. Step 6: PT409 form_already_answered. Step 7: each answer names a question of the Form and fits its type (one option of that question for O singură variantă, one or more for Mai multe variante, a text for the two text types, a scale for Scală), else PT400 invalid_answers; a short text above 400 is answer_too_long; a required question unanswered is answer_required (the question in DETAIL). Writes the Response with role_at, and for a single instance groups_at (private.form_response_groups), via_announcement_id and via_label (the title, cut to 240), then its answers.';

create function public.send_form_response(
  p_instance_id bigint,
  p_answers     jsonb,
  p_via_kind    text,
  p_via_id      bigint
)
returns public.form_responses
language sql
security invoker
set search_path = ''
as $$
  select * from private.send_form_response_impl(p_instance_id, p_answers, p_via_kind, p_via_id);
$$;

comment on function public.send_form_response(bigint, jsonb, text, bigint) is
  'R67 decisions 3, 7 and 8 (#1233): a live Member sends their Response to a Form Instance, once and for good. p_answers is a JSON array of {question_id, text} (Răspuns scurt at most 400, Paragraf at most 4000), {question_id, option_ids: [id]} (one for O singură variantă, one or more for Mai multe variante) or {question_id, scale} (1-5); a blank or empty answer counts as none. p_via_kind / p_via_id name the item it was opened from (announcement): required for a single instance and recorded with the item''s title, optional for a separate one (its own Announcement). The Response records the Role held now and, for a single instance, the Member''s own Groups. PT400 invalid_form_instance, invalid_via, invalid_answers, answer_too_long, answer_required; PT404 form_instance_not_found (unknown, not readable through that item, or the wrong item); PT409 form_closed (closed, stopped, or a Cerere de aprobare not yet approved), form_already_answered. Returns the Response.';

revoke execute on function private.send_form_response_impl(bigint, jsonb, text, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.send_form_response(bigint, jsonb, text, bigint) from public, anon, authenticated, service_role;
grant execute on function private.send_form_response_impl(bigint, jsonb, text, bigint) to authenticated;
grant execute on function public.send_form_response(bigint, jsonb, text, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. stop_form_answers / resume_form_answers.
-- ---------------------------------------------------------------------------
create function private.switch_form_answers(p_instance_id bigint, p_stop boolean)
returns public.form_instances
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select auth.uid());
  v_instance public.form_instances%rowtype;
begin
  -- 1. Malformed for every caller.
  if p_instance_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form_instance';
  end if;

  -- 2. A live Member, the Profile held FOR SHARE.
  if v_actor is null or not coalesce(public.auth_is_member(), false) then
    raise exception using errcode = '42501', message = 'form_answers_forbidden';
  end if;
  perform 1
     from public.profiles as profile
    where profile.id = v_actor
      and profile.status = 'activ'
      for share;
  if not found then
    raise exception using errcode = '42501', message = 'form_answers_forbidden';
  end if;

  -- 3. The instance, FOR NO KEY UPDATE: a send in flight (FOR SHARE) is
  -- waited for, and waits for this.
  select * into v_instance
    from public.form_instances as instance
   where instance.id = p_instance_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;

  -- 4. Its readers: BC and the Moderator, and the managers of an open
  -- separate instance's Announcement. A single instance is BC's alone: its
  -- answers come through items of several Groups (decision 7).
  if not private.can_read_form_responses(v_instance.id) then
    raise exception using errcode = '42501', message = 'form_answers_forbidden';
  end if;

  -- 5. State.
  if v_instance.closed_at is not null then
    raise sqlstate 'PT409' using message = 'form_closed';
  end if;
  if p_stop and v_instance.answers_stopped_at is not null then
    raise sqlstate 'PT409' using message = 'form_answers_stopped';
  end if;
  if not p_stop and v_instance.answers_stopped_at is null then
    raise sqlstate 'PT409' using message = 'form_answers_not_stopped';
  end if;

  update public.form_instances
     set answers_stopped_at = case when p_stop then now() end
   where id = v_instance.id
  returning * into v_instance;
  return v_instance;
end;
$$;

comment on function private.switch_form_answers(bigint, boolean) is
  'R67 decision 22 (#1233): the shared body of stop_form_answers and resume_form_answers. PT400 invalid_form_instance; 42501 form_answers_forbidden without organization claims and an activ Profile (held FOR SHARE); the instance FOR NO KEY UPDATE, PT404 form_instance_not_found; 42501 form_answers_forbidden unless the caller reads its Responses (private.can_read_form_responses: BC and the Moderator, the managers of an open separate instance''s Announcement); PT409 form_closed for a closed instance; PT409 form_answers_stopped / form_answers_not_stopped. Sets or clears answers_stopped_at. Granted to nobody.';
revoke execute on function private.switch_form_answers(bigint, boolean) from public, anon, authenticated, service_role;

create function private.stop_form_answers_impl(p_instance_id bigint)
returns public.form_instances
language sql
security definer
set search_path = ''
as $$
  select * from private.switch_form_answers(p_instance_id, true);
$$;

comment on function private.stop_form_answers_impl(bigint) is
  'R67 (#1233): body of public.stop_form_answers (private.switch_form_answers).';

create function public.stop_form_answers(p_instance_id bigint)
returns public.form_instances
language sql
security invoker
set search_path = ''
as $$
  select * from private.stop_form_answers_impl(p_instance_id);
$$;

comment on function public.stop_form_answers(bigint) is
  'R67 decision 22 (#1233): the managers of an Announcement, BC or the Moderator stop the Form Instance it carries from taking new answers; Responses already sent stay. A single instance is stopped only by BC and the Moderator. 42501 form_answers_forbidden; PT400 invalid_form_instance; PT404 form_instance_not_found; PT409 form_closed, form_answers_stopped. Returns the instance.';

revoke execute on function private.stop_form_answers_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.stop_form_answers(bigint) from public, anon, authenticated, service_role;
grant execute on function private.stop_form_answers_impl(bigint) to authenticated;
grant execute on function public.stop_form_answers(bigint) to authenticated;

create function private.resume_form_answers_impl(p_instance_id bigint)
returns public.form_instances
language sql
security definer
set search_path = ''
as $$
  select * from private.switch_form_answers(p_instance_id, false);
$$;

comment on function private.resume_form_answers_impl(bigint) is
  'R67 (#1233): body of public.resume_form_answers (private.switch_form_answers).';

create function public.resume_form_answers(p_instance_id bigint)
returns public.form_instances
language sql
security invoker
set search_path = ''
as $$
  select * from private.resume_form_answers_impl(p_instance_id);
$$;

comment on function public.resume_form_answers(bigint) is
  'R67 decision 22 (#1233): whoever may stop a Form Instance''s answers lets it take them again. 42501 form_answers_forbidden; PT400 invalid_form_instance; PT404 form_instance_not_found; PT409 form_closed, form_answers_not_stopped. Returns the instance.';

revoke execute on function private.resume_form_answers_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.resume_form_answers(bigint) from public, anon, authenticated, service_role;
grant execute on function private.resume_form_answers_impl(bigint) to authenticated;
grant execute on function public.resume_form_answers(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. delete_form_instance_responses.
-- ---------------------------------------------------------------------------
create function private.delete_form_instance_responses_impl(p_instance_id bigint)
returns public.form_instances
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_instance public.form_instances%rowtype;
begin
  if p_instance_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form_instance';
  end if;
  perform private.require_form_writer();

  select * into v_instance from public.form_instances where id = p_instance_id;
  if not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  -- The Form FOR SHARE, then the instance FOR UPDATE (it is deleted): an
  -- update_form reading the lock waits for the Responses to go.
  perform 1 from public.forms as form where form.id = v_instance.form_id for share;
  select * into v_instance
    from public.form_instances as instance
   where instance.id = p_instance_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  -- Only a closed instance: an open one still takes answers through its item.
  if v_instance.closed_at is null then
    raise sqlstate 'PT409' using message = 'form_instance_not_closed';
  end if;

  -- The Responses (their answers cascade), then the instance.
  delete from public.form_responses where instance_id = p_instance_id;
  delete from public.form_instances where id = p_instance_id
  returning * into v_instance;
  return v_instance;
end;
$$;

comment on function private.delete_form_instance_responses_impl(bigint) is
  'R67 (#1233): body of public.delete_form_instance_responses. PT400 invalid_form_instance; private.require_form_writer (42501 form_manage_forbidden below live level 6); PT404 form_instance_not_found; the Form FOR SHARE, then the instance FOR UPDATE; PT409 form_instance_not_closed for an open instance. Deletes its Responses (answers cascade) and the instance row.';

create function public.delete_form_instance_responses(p_instance_id bigint)
returns public.form_instances
language sql
security invoker
set search_path = ''
as $$
  select * from private.delete_form_instance_responses_impl(p_instance_id);
$$;

comment on function public.delete_form_instance_responses(bigint) is
  'R67 decision 11 (#1233): BC or the Moderator deletes for good the Responses of a closed Form Instance -- one whose Announcement was deleted or whose Form was taken off -- with their answers and the instance itself. A Form whose last Response goes this way is editable again (the lock is read live). 42501 form_manage_forbidden; PT400 invalid_form_instance; PT404 form_instance_not_found; PT409 form_instance_not_closed. Returns the deleted instance.';

revoke execute on function private.delete_form_instance_responses_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.delete_form_instance_responses(bigint) from public, anon, authenticated, service_role;
grant execute on function private.delete_form_instance_responses_impl(bigint) to authenticated;
grant execute on function public.delete_form_instance_responses(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. The page reads.
-- ---------------------------------------------------------------------------

-- 9a. The instances the caller reads ---------------------------------------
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
         case when item.id is not null then 'announcement' end,
         item.id
    from public.form_instances as instance
    join public.forms as form on form.id = instance.form_id
    left join lateral (
      select announcement.id
        from public.announcements as announcement
       where announcement.form_instance_id = instance.id
         and instance.group_id is not null
       limit 1
    ) as item on true
   where (select coalesce(public.auth_is_member(), false))
     and ((select private.caller_level()) >= 6
          or instance.id = any ((select private.form_instance_reader_ids())::bigint[]))
     and (p_form_id is null or instance.form_id = p_form_id)
     -- The Group filter: a separate instance by its own Group; a single one
     -- under each Group whose Announcement carries it now.
     and (p_group_id is null
          or instance.group_id = p_group_id
          or (instance.group_id is null
              and exists (select 1 from public.announcements as carrier
                           where carrier.form_instance_id = instance.id
                             and carrier.group_id = p_group_id)))
   order by instance.created_at desc, instance.id desc;
$$;

comment on function private.form_instance_list_impl(bigint, bigint) is
  'R67 (#1233): body of public.form_instance_list. Authority once per statement: live level >= 6 reads every instance, anyone else the managers'' set (private.form_instance_reader_ids). No row without organization claims and an activ Profile.';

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
  item_id            bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.form_instance_list_impl(p_group_id, p_form_id);
$$;

comment on function public.form_instance_list(bigint, bigint) is
  'R67 decisions 4, 6 and 7 (#1233): the Form Instances (locuri) whose Responses the caller reads, newest first -- every instance for BC and the Moderator; for anyone else only the open separate instances on Announcements they manage, a Form above their Minimum Level included, and never a closed one or a single one. Each with its Form''s title and kind, its label (null for a single instance, shown under the Form''s title), Group, state, its own response_count (never a figure across instances), and for a separate one the item carrying it now (item_kind announcement, item_id). p_group_id: a separate instance under its own Group, a single one under each Group whose Announcement carries it now, and under none once it is taken off. p_form_id: one Form''s instances.';

revoke execute on function private.form_instance_list_impl(bigint, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.form_instance_list(bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function private.form_instance_list_impl(bigint, bigint) to authenticated;
grant execute on function public.form_instance_list(bigint, bigint) to authenticated;

-- 9b. One instance: its Form, its questions, the caller's place in it -------
create function private.form_instance_view_impl(p_instance_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor    uuid := (select auth.uid());
  v_live     boolean;
  v_instance public.form_instances%rowtype;
  v_form     public.forms%rowtype;
  v_reads    boolean;
  v_items    jsonb;
  v_open     boolean;
  v_own      jsonb;
  v_can      boolean;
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
  'R67 (#1233): body of public.form_instance_view. PT404 form_instance_not_found unless the caller is a live Member who reads its Responses (private.can_read_form_responses), sent one of them, or reads an Announcement carrying it.';

create function public.form_instance_view(p_instance_id bigint)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.form_instance_view_impl(p_instance_id);
$$;

comment on function public.form_instance_view(bigint) is
  'R67 (#1233): one Form Instance as the answer page and Răspunsuri need it -- {instance: {id, form_id, label, group_id, closed_at, answers_stopped_at, created_at}, form: {id, title, description, instance_mode}, questions: [{id, position, type, text, required, scale_min_label, scale_max_label, reworded, options: [{id, position, label, reworded}]}], items: the Announcements carrying it now that the caller reads [{kind, id, title, group_id, approval_status}], can_answer, can_read_responses, can_manage_answers (stop and resume), response_count (for its readers only), own_response: {id, sent_at, role_at, answers: [{question_id, text, scale, option_ids}]} or null}. reworded lists each earlier wording with its date (form_wording_changes) for the instance''s readers, null for anyone else. The questions come with the instance whatever the Form''s Minimum Level (decision 6). PT404 form_instance_not_found for anyone who neither reads its Responses, nor sent one, nor reads an item carrying it.';

revoke execute on function private.form_instance_view_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.form_instance_view(bigint) from public, anon, authenticated, service_role;
grant execute on function private.form_instance_view_impl(bigint) to authenticated;
grant execute on function public.form_instance_view(bigint) to authenticated;

-- 9c. One instance's counts ---------------------------------------------------
create function private.form_instance_results_impl(p_instance_id bigint)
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
    -- through, kept by its title after the item is gone, and per Group the
    -- Member belonged to directly -- a Member in several counts in each.
    'items', case when v_instance.group_id is null then coalesce((
       select jsonb_agg(jsonb_build_object(
                'kind',  case when per_item.via_announcement_id is not null then 'announcement' end,
                'id',    per_item.via_announcement_id,
                'label', per_item.via_label,
                'count', per_item.answers)
              order by per_item.answers desc, per_item.via_label)
         from (select response.via_announcement_id, response.via_label, count(*) as answers
                 from public.form_responses as response
                where response.instance_id = p_instance_id
                group by response.via_announcement_id, response.via_label) as per_item), '[]'::jsonb) end,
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
  'R67 (#1233): body of public.form_instance_results. PT404 form_instance_not_found unless the caller reads its Responses (private.can_read_form_responses), decided once for the instance.';

create function public.form_instance_results(p_instance_id bigint)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.form_instance_results_impl(p_instance_id);
$$;

comment on function public.form_instance_results(bigint) is
  'R67 (#1233): one Form Instance''s counts, computed in the database, for whoever reads its Responses -- {response_count, questions: [{question_id, type, answered, options: [{option_id, count}] for a choice question, scale: {counts: [1..5], average} for a scale}], items, groups}. For a single instance items counts the answers per Announcement it came through ({kind, id, label, count}; id null once the item is deleted, its title kept) and groups per Group in groups_at ({group_id, name, count}; a Member in several Groups counts in each, so they may add up to more than response_count); both null for a separate instance. Nothing across instances. The open answers and the Responses by person are read from form_answers and form_responses, whose policies decide once per statement. PT404 form_instance_not_found.';

revoke execute on function private.form_instance_results_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.form_instance_results(bigint) from public, anon, authenticated, service_role;
grant execute on function private.form_instance_results_impl(bigint) to authenticated;
grant execute on function public.form_instance_results(bigint) to authenticated;

-- Table comments now that the rest of the read rule exists.
comment on table public.form_instances is
  'R67 decision 4: a Form Instance (loc) -- one use of a Form, with Responses kept apart from every other instance. A single Form has exactly one, made with it (group_id and label null, form_instances_single_uidx); a separate Form gets one per item it is placed on (announcements.form_instance_id since #1233; resources #1237; Event Presence #1239). Read (form_instances_read) by level >= 6, by the managers of an open separate instance''s item, and by a Member who answered it.';
comment on table public.form_responses is
  'R67 decisions 3 and 8: a Form Response -- one Member''s answers to one instance, sent once and final through public.send_form_response (#1233). Its first row on any instance locks the Form (private.form_has_responses). Read (form_responses_read) by level >= 6, by the Member who sent it, and by the managers of an open separate instance''s item. member_id holds the account (R59).';
comment on table public.form_answers is
  'R67: one row per answered question of a Response, and one per chosen option of a multiple_choice question: a text (short_text at most 400, long_text at most 4000, judged by send_form_response), an option, or a scale of 1-5. Written by public.send_form_response (#1233); read with its Response.';
