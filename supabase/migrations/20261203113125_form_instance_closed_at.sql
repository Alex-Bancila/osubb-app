-- #1255: closing a Form Instance never writes a closed_at before its created_at.
--
-- now() is when the closing transaction began. An instance placed by another
-- transaction that committed after this one began has a later created_at, so
-- closed_at = now() broke form_instances_closed_at_ck (closed_at >= created_at)
-- and the Announcement edit or delete, or the Event delete, failed with 23514.
-- The three remaining closing sites take greatest(now(), created_at), as the
-- Resource path already does (private.close_resource_form, #1237).
--
-- Each body is rebuilt from main's latest definition; only the closing
-- timestamp changes. Comments and revokes are restated unchanged.
--   private.place_announcement_form()          20261202162022_form_answers.sql
--   private.close_announcement_form()          20261202162022_form_answers.sql
--   private.release_presence_instance(bigint)  20261203011827_event_presence.sql

create or replace function private.place_announcement_form()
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

create or replace function private.close_announcement_form()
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

comment on function private.close_announcement_form() is
  'R67 (#1233): announcements_close_form (after delete) -- deleting an Announcement closes the separate Form Instance it carried (closed_at, closed_by = auth.uid(), null for a job); a single instance is untouched. Every delete path goes through it: the app, delete_event, a job. Granted to nobody.';
revoke execute on function private.close_announcement_form() from public, anon, authenticated, service_role;

-- An instance Presence no longer carries: deleted while it has no Response
-- (nobody answers before giving the code), else closed and kept for BC
-- (decision 11).
create or replace function private.release_presence_instance(p_instance_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Closed never before it was created: now() is this transaction's start,
  -- and the instance may have been made after it (form_instances_closed_at_ck).
  if exists (select 1 from public.form_responses as response where response.instance_id = p_instance_id) then
    update public.form_instances
       set closed_at = greatest(now(), created_at),
           closed_by = (select auth.uid())
     where id = p_instance_id
       and closed_at is null;
  else
    delete from public.form_instances where id = p_instance_id;
  end if;
end;
$$;

comment on function private.release_presence_instance(bigint) is
  'R67 (#1239): what happens to a Form Instance Presence stops carrying (the Form swapped or removed before the first code, or the Event deleted): deleted when it has no Response, else closed (closed_at, closed_by = auth.uid()) with its Responses kept for level >= 6 (decision 11). Granted to nobody.';
revoke execute on function private.release_presence_instance(bigint) from public, anon, authenticated, service_role;
