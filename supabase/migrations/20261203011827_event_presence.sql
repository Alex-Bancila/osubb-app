-- #1239: Presence on the server -- adding it to an Event, the Presence Code, giving the code (R67, part 3).
--
-- Spec docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md
-- section C (decisions 15, 16, 17, 19, 20). An Event's managers add Presence
-- to it with a Form made for separate instances and, optionally, one
-- Dificultate and one Nota; they show a six-digit code that changes every 30
-- seconds; a Member who reads the Event and gives the code on show is
-- recorded as present, and may then send the Event's Form until the end of
-- the day after the Event. No Task and no points yet (#1240): the Dificultate
-- and Nota are stored here and pay nothing.
--
-- Every new identifier says presence: event_attendance stays the RSVP list,
-- and Presence neither needs nor changes an RSVP.
--
-- Sections:
--   1. The tables: event_presence, event_presence_entries (public), the
--      per-Event secret and the wrong-code record (private); events.has_qr
--      dropped.
--   2. Times and the code: the Event's end, the Form's window, the code's
--      window, the six digits.
--   3. Who reads: event_presence_read, event_presence_entries_read.
--   4. Adding Presence: the managers' gate, the effect create_event shares,
--      set_event_presence, and what removing it does to its instance.
--   5. The Event's own commands: create_event and approve_event (new
--      arguments), update_event and cancel_event_effect (the rules after the
--      first code, the instance following the Event).
--   6. presence_code, give_presence_code, stop_event_presence.
--   7. The Event's Form: send_form_response, the managers' reader set and the
--      page reads learn the Event as an item.
--   8. Member Deletion (R59) and the purge job of the wrong-code record.
--
-- Lock order, binding on #1240 and every later Presence writer: the Event row
-- first (FOR SHARE to give a code or answer its Form; FOR NO KEY UPDATE to
-- change Presence, cancel or edit; FOR UPDATE to delete), then the Form (FOR
-- SHARE, 20261202135150_forms.sql's protocol), then the instance, then
-- event_presence and its entries. Holding the Event is what keeps a code from
-- landing between a check of started_at and an edit that started_at forbids.
--
-- The wrong-code limit (spec: PT409 rate_limited after ten wrong codes for
-- one Event in an hour) needs a record of wrong attempts that survives the
-- refusal. A raised error rolls the transaction back, so a wrong code is not
-- raised: give_presence_code records the miss, sets PostgREST's
-- response.status to 409 and returns the same body a raised PT409 gives
-- ({code: PT409, message: presence_code_invalid}); the client reads it as any
-- other refusal. What is kept is private.presence_code_misses: the Event, the
-- Member and the time of each wrong code, at most ten per Member and Event,
-- deleted when the Member gives the right code, when Presence stops or goes,
-- and in any case by the job osubb-purge-presence-code-misses within a minute
-- of turning an hour old. No code typed is kept, and no client role reads it.

-- ---------------------------------------------------------------------------
-- 1. The tables.
-- ---------------------------------------------------------------------------

-- 1a. events.has_qr: never read or written since 20260822221235; Presence is
-- the row in event_presence.
alter table public.events drop column has_qr;

-- 1b. event_presence -----------------------------------------------------------
create table public.event_presence (
  event_id         bigint primary key references public.events (id) on delete cascade,
  form_instance_id bigint not null references public.form_instances (id),
  difficulty       integer,
  rating           integer,
  points_set_by    uuid references public.profiles (id),
  started_at       timestamptz,
  stopped_at       timestamptz,
  form_open_until  timestamptz not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- A separate instance is pointed at by one item, ever (spec section A).
  constraint event_presence_form_instance_key unique (form_instance_id),
  -- One Dificultate and one Nota, or neither (decision 20); points always
  -- name who set them.
  constraint event_presence_points_ck check ((difficulty is null) = (rating is null)
                                             and (difficulty is null or points_set_by is not null)),
  -- task_evaluations' own ranges: the Task #1240 writes is evaluated with them.
  constraint event_presence_difficulty_ck check (difficulty is null or difficulty between 1 and 10),
  constraint event_presence_rating_ck check (rating is null or rating between 1 and 5),
  constraint event_presence_updated_at_ck check (updated_at >= created_at)
);

alter table public.event_presence enable row level security;

create index event_presence_points_set_by_idx on public.event_presence (points_set_by);

create trigger event_presence_set_updated_at
before update on public.event_presence
for each row execute function private.set_updated_at();

create trigger broadcast_change after insert or update or delete on public.event_presence
  for each statement execute function private.broadcast_change();

comment on table public.event_presence is
  'R67 (#1239): Presence on an Event, one row per Event that records it. form_instance_id is the Event''s Form Instance (a Form made for separate instances, its own instance); difficulty and rating the points set in advance for everyone, both null for none (decision 20), points_set_by who set them (R59: holds the account); started_at the first Presence Code given, after which the Form, the Group and the Campaign are fixed and the Event is only deleted; stopped_at when its managers stopped the code; form_open_until the end of the day after the Event''s last day (Romania''s time), until which a present Member sends the Form. Written only by set_event_presence, create_event, approve_event, give_presence_code, stop_event_presence and send_form_response; read (event_presence_read) by whoever reads the Event.';

-- 1c. event_presence_entries ---------------------------------------------------
create table public.event_presence_entries (
  event_id      bigint not null references public.event_presence (event_id) on delete cascade,
  member_id     uuid not null references public.profiles (id),
  code_given_at timestamptz not null default now(),
  form_sent_at  timestamptz,
  created_at    timestamptz not null default now(),
  primary key (event_id, member_id)
);

alter table public.event_presence_entries enable row level security;

create index event_presence_entries_member_idx on public.event_presence_entries (member_id);

create trigger broadcast_change after insert or update or delete on public.event_presence_entries
  for each statement execute function private.broadcast_change();

comment on table public.event_presence_entries is
  'R67 (#1239): one row per Member who gave an Event''s Presence Code -- their Presence, which stands whether or not the Form follows (decision 17). code_given_at when they gave it; form_sent_at when they sent the Event''s Form (send_form_response). member_id holds the account (R59). Written by give_presence_code and send_form_response; read (event_presence_entries_read) by the Member (own row), the Event''s managers and live level >= 5, event_attendance_read''s rule. #1240 adds the Task, the no-points reason and removal.';

-- 1d. The per-Event secret: what the changing code is derived from. Read by
-- no client role; only the current number leaves the server, to a manager.
create table private.event_presence_secrets (
  event_id   bigint primary key references public.event_presence (event_id) on delete cascade,
  secret     bytea not null default extensions.gen_random_bytes(32),
  created_at timestamptz not null default now(),
  constraint event_presence_secrets_secret_ck check (octet_length(secret) = 32)
);

alter table private.event_presence_secrets enable row level security;
revoke all on table private.event_presence_secrets from public, anon, authenticated, service_role;
-- #1006's pattern: one restrictive deny policy, so no grant ever opens it.
create policy event_presence_secrets_no_client on private.event_presence_secrets
  as restrictive for all to authenticated, anon using (false) with check (false);

comment on table private.event_presence_secrets is
  'R67 (#1239): one random 32-byte key per Event with Presence, made with it and gone with it. private.presence_code_at derives the six-digit code from it and the 30-second step. No client role holds any privilege on it.';

-- 1e. The wrong-code record: the least the limit needs.
create table private.presence_code_misses (
  id        bigint generated always as identity primary key,
  event_id  bigint not null references public.event_presence (event_id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  missed_at timestamptz not null default now()
);

alter table private.presence_code_misses enable row level security;
revoke all on table private.presence_code_misses from public, anon, authenticated, service_role;
create policy presence_code_misses_no_client on private.presence_code_misses
  as restrictive for all to authenticated, anon using (false) with check (false);

create index presence_code_misses_event_member_idx on private.presence_code_misses (event_id, member_id, missed_at);
create index presence_code_misses_member_idx on private.presence_code_misses (member_id);
create index presence_code_misses_missed_at_idx on private.presence_code_misses (missed_at);

comment on table private.presence_code_misses is
  'R67 (#1239): one row per wrong Presence Code a Member gave for an Event -- the Event, the Member and the time, never the code typed -- so give_presence_code answers PT409 rate_limited after ten in an hour. At most ten per Member and Event (the eleventh attempt is refused before anything is written). Deleted when the Member gives the right code, when Presence is stopped or removed, with the Event or the Member, and by the job osubb-purge-presence-code-misses within a minute of turning an hour old. No client role holds any privilege on it.';

-- 1f. Grants: the commands are the only write path.
revoke all on table public.event_presence, public.event_presence_entries
  from public, anon, authenticated, service_role;
grant select on table public.event_presence, public.event_presence_entries
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Times and the code.
-- ---------------------------------------------------------------------------
create function private.event_presence_end(p_starts_at timestamptz, p_ends_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  -- Decision 17: an Event with no end counts as ending at midnight after the
  -- day it starts. An all-day Event's ends_at already is the midnight after
  -- its last day (events_all_day_bounds_ck). Romania's time.
  select coalesce(p_ends_at,
                  (((p_starts_at at time zone 'Europe/Bucharest')::date + 1)::timestamp)
                    at time zone 'Europe/Bucharest');
$$;

comment on function private.event_presence_end(timestamptz, timestamptz) is
  'R67 decision 17 (#1239): when an Event ends for Presence -- its ends_at, or for an Event with no end the midnight after the day it starts (Europe/Bucharest). An all-day Event''s ends_at is already the midnight after its last day. Granted to nobody.';
revoke execute on function private.event_presence_end(timestamptz, timestamptz) from public, anon, authenticated, service_role;

create function private.presence_form_open_until(p_starts_at timestamptz, p_ends_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  -- The end of the day after the Event's last day: its last instant's day,
  -- plus two, at midnight in Romania.
  select ((((private.event_presence_end(p_starts_at, p_ends_at) - interval '1 microsecond')
             at time zone 'Europe/Bucharest')::date + 2)::timestamp)
           at time zone 'Europe/Bucharest';
$$;

comment on function private.presence_form_open_until(timestamptz, timestamptz) is
  'R67 decision 17 (#1239): the first value of event_presence.form_open_until -- the end of the day after the Event''s last day, Romania''s time (an Event with no end counts as ending on the day it starts; an all-day Event''s last day is the one before its exclusive end). Granted to nobody.';
revoke execute on function private.presence_form_open_until(timestamptz, timestamptz) from public, anon, authenticated, service_role;

create function private.presence_code_window(p_starts_at timestamptz, p_ends_at timestamptz)
returns tstzrange
language sql
stable
set search_path = ''
as $$
  select tstzrange(p_starts_at - interval '1 hour',
                   private.event_presence_end(p_starts_at, p_ends_at) + interval '2 hours',
                   '[]');
$$;

comment on function private.presence_code_window(timestamptz, timestamptz) is
  'R67 decision 17 (#1239): when the Presence Code may be shown -- from one hour before the Event''s start until two hours after its end (private.event_presence_end), both ends included. Granted to nobody.';
revoke execute on function private.presence_code_window(timestamptz, timestamptz) from public, anon, authenticated, service_role;

create function private.presence_code_at(p_secret bytea, p_event_id bigint, p_step bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  -- RFC 4226's dynamic truncation of an HMAC-SHA256 over the Event and the
  -- 30-second step: six digits, the leading zeros kept.
  select lpad(((((get_byte(mac.digest, mac.o) & 127)::bigint << 24)
                | (get_byte(mac.digest, mac.o + 1)::bigint << 16)
                | (get_byte(mac.digest, mac.o + 2)::bigint << 8)
                |  get_byte(mac.digest, mac.o + 3)::bigint) % 1000000)::text, 6, '0')
    from (select hashed.digest, get_byte(hashed.digest, 31) & 15 as o
            from (select extensions.hmac(convert_to(p_event_id::text || ':' || p_step::text, 'UTF8'),
                                         p_secret, 'sha256') as digest) as hashed) as mac;
$$;

comment on function private.presence_code_at(bytea, bigint, bigint) is
  'R67 decision 16 (#1239): the Presence Code of an Event for one 30-second step (floor(epoch / 30)) -- six digits from an HMAC-SHA256 of the Event id and the step under the Event''s secret (private.event_presence_secrets), truncated as RFC 4226 does. Granted to nobody.';
revoke execute on function private.presence_code_at(bytea, bigint, bigint) from public, anon, authenticated, service_role;

create function private.event_presence_started(p_event_id bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.event_presence as presence
                  where presence.event_id = p_event_id
                    and presence.started_at is not null);
$$;

comment on function private.event_presence_started(bigint) is
  'R67 decision 18 (#1239): whether an Event''s first Presence Code has been given. From then on its Form, Group and Campaign are fixed and it is deleted, never cancelled (PT409 event_presence_started). Read under the Event''s lock. Granted to nobody.';
revoke execute on function private.event_presence_started(bigint) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Who reads.
-- ---------------------------------------------------------------------------
-- Readability is the events_read policy, through the exists over
-- public.events (the attendance rule's shape, 20261023160000).
create policy event_presence_read on public.event_presence
  for select to authenticated
  using ((select public.auth_is_member())
         and exists (select 1 from public.events as event where event.id = event_presence.event_id));

comment on policy event_presence_read on public.event_presence is
  'R67 (#1239): an Event''s Presence is read by whoever reads the Event (events_read, through the exists over public.events). Claimless sessions read nothing.';

create policy event_presence_entries_read on public.event_presence_entries
  for select to authenticated
  using ((select public.auth_is_member())
         and exists (select 1 from public.events as event where event.id = event_presence_entries.event_id)
         and (member_id = (select auth.uid())
              or (select private.caller_level()) >= 5
              or private.can_manage_event(event_presence_entries.event_id)));

comment on policy event_presence_entries_read on public.event_presence_entries is
  'R67 decision 19 (#1239): who was present is read as the RSVPs are (event_attendance_read, R61): a Member their own entry, the Event''s managers (private.can_manage_event) and every live BCE, BC member and the Moderator (private.caller_level() >= 5) every entry -- each only on an Event they read (events_read, through the exists). Claimless sessions read nothing.';

-- ---------------------------------------------------------------------------
-- 4. Adding Presence.
-- ---------------------------------------------------------------------------

-- 4a. The managers' gate: cancel_event_impl's, step for step (#934).
create function private.require_event_manager_locked(p_event_id bigint)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_event public.events%rowtype;
begin
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end;
  select * into v_event from public.events where id = p_event_id for no key update;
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
  return v_event;
end;
$$;

comment on function private.require_event_manager_locked(bigint) is
  'R67 (#1239): the gate of the Presence commands that write, cancel_event''s step for step -- a live Member (42501 calendar_manage_forbidden), the Event FOR NO KEY UPDATE (PT404 event_not_found when unknown, below the caller''s level or not readable: private.can_read_event), the Profile FOR SHARE, private.can_manage_event asked, the roster rows it rests on held FOR SHARE, and asked again (42501 calendar_manage_forbidden). Returns the locked Event. Granted to nobody.';
revoke execute on function private.require_event_manager_locked(bigint) from public, anon, authenticated, service_role;

-- 4b. The points' shape, malformed for every caller (step 1).
create function private.require_presence_points(p_form_id bigint, p_difficulty integer, p_rating integer)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if (p_difficulty is null) <> (p_rating is null) then
    raise sqlstate 'PT400' using message = 'presence_points_incomplete';
  end if;
  if p_difficulty is not null and (p_difficulty < 1 or p_difficulty > 10) then
    raise sqlstate 'PT400' using message = 'invalid_difficulty';
  end if;
  if p_rating is not null and (p_rating < 1 or p_rating > 5) then
    raise sqlstate 'PT400' using message = 'invalid_rating';
  end if;
  if p_form_id is null and p_difficulty is not null then
    raise sqlstate 'PT400' using message = 'presence_form_required';
  end if;
end;
$$;

comment on function private.require_presence_points(bigint, integer, integer) is
  'R67 decision 20 (#1239): step 1 of every command that sets Presence points -- PT400 presence_points_incomplete (a Dificultate without a Nota or the reverse), invalid_difficulty (outside 1-10), invalid_rating (outside 1-5), presence_form_required (points without a Form). Granted to nobody.';
revoke execute on function private.require_presence_points(bigint, integer, integer) from public, anon, authenticated, service_role;

-- 4c. An instance Presence no longer carries: deleted while it has no
-- Response (nobody answers before giving the code), else closed and kept for
-- BC (decision 11).
create function private.release_presence_instance(p_instance_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.form_responses as response where response.instance_id = p_instance_id) then
    update public.form_instances
       set closed_at = now(),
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

create function private.release_event_presence_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.release_presence_instance(old.form_instance_id);
  return null;
end;
$$;

comment on function private.release_event_presence_form() is
  'R67 (#1239): event_presence_release_form (after delete) -- Presence removed, or gone with its Event, releases its instance (private.release_presence_instance). Granted to nobody.';
revoke execute on function private.release_event_presence_form() from public, anon, authenticated, service_role;

create trigger event_presence_release_form
after delete on public.event_presence
for each row execute function private.release_event_presence_form();

-- 4d. The effect, shared by set_event_presence and create_event.
create function private.apply_event_presence(
  p_event      public.events,
  p_actor      uuid,
  p_form_id    bigint,
  p_difficulty integer,
  p_rating     integer
)
returns public.event_presence
language plpgsql
security definer
set search_path = ''
as $$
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
  -- the caller as in Formulare -- a Group Role anywhere or BC+, at or above
  -- its Minimum Level, unarchived below BC -- and made for separate answers.
  -- A Form already placed stays, whatever has become of it since.
  if v_new_form then
    select * into v_form
      from public.forms as form
     where form.id = p_form_id
       for share;
    if not found
       or v_level < v_form.min_level
       or (v_level < 6 and (v_form.archived_at is not null
                            or not coalesce(private.holds_any_group_role(), false))) then
      raise sqlstate 'PT404' using message = 'form_not_found';
    end if;
    if v_form.archived_at is not null then
      raise sqlstate 'PT409' using message = 'form_archived';
    end if;
    if v_form.instance_mode <> 'separate' then
      raise sqlstate 'PT400' using message = 'single_form_not_allowed_for_event';
    end if;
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
$$;

comment on function private.apply_event_presence(public.events, uuid, bigint, integer, integer) is
  'R67 (#1239): the effect of setting an Event''s Presence, after the caller''s gate (set_event_presence''s, or create_event''s for the Event it just wrote). A full-state replace of the setup: p_form_id null removes Presence (PT409 event_presence_started once a code was given; 42501 presence_points_forbidden when it has points and the caller lacks private.can_award_in_group; its instance goes with it). After the first code the same setup is a no-op and any change is PT409 event_presence_started (#1240 changes the points). Otherwise: PT409 event_cancelled for a cancelled Event; a new Form held FOR SHARE and seen by the caller as in Formulare (PT404 form_not_found: below its Minimum Level, or below level 6 archived or without a Group Role anywhere), PT409 form_archived, PT400 single_form_not_allowed_for_event; a change of the points (added, changed or taken off) needs private.can_award_in_group on the Event''s Group (42501 presence_points_forbidden), and their setter becomes points_set_by. A new Form gets a new instance (the Event''s Group, its title cut to 240) and its old one is released (private.release_presence_instance); a new Presence gets form_open_until (private.presence_form_open_until) and its secret. Returns the row, or null when Presence was removed or absent. Granted to nobody.';
revoke execute on function private.apply_event_presence(public.events, uuid, bigint, integer, integer) from public, anon, authenticated, service_role;

-- 4e. set_event_presence -------------------------------------------------------
create function private.set_event_presence_impl(
  p_event_id   bigint,
  p_form_id    bigint,
  p_difficulty integer,
  p_rating     integer
)
returns public.event_presence
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  -- 1. Malformed for every caller.
  perform private.require_presence_points(p_form_id, p_difficulty, p_rating);
  -- 2. The Event's managers, the Event FOR NO KEY UPDATE.
  v_event := private.require_event_manager_locked(p_event_id);
  -- 3. The setup.
  return private.apply_event_presence(v_event, (select auth.uid()), p_form_id, p_difficulty, p_rating);
end;
$$;

comment on function private.set_event_presence_impl(bigint, bigint, integer, integer) is
  'R67 (#1239): body of public.set_event_presence -- private.require_presence_points, then private.require_event_manager_locked, then private.apply_event_presence.';

create function public.set_event_presence(
  p_event_id   bigint,
  p_form_id    bigint,
  p_difficulty integer default null,
  p_rating     integer default null
)
returns public.event_presence
language sql
security invoker
set search_path = ''
as $$
  select * from private.set_event_presence_impl(p_event_id, p_form_id, p_difficulty, p_rating);
$$;

comment on function public.set_event_presence(bigint, bigint, integer, integer) is
  'R67 decisions 15, 18 and 20 (#1239): an Event''s managers (private.can_manage_event) set its whole Presence setup -- the Form (one made for separate answers, which they see in Formulare) and, optionally, one Dificultate (1-10) and one Nota (1-5) for everyone. p_form_id null removes Presence. Until the first code is given everything changes freely (the Form''s new instance replaces the old one); afterwards only the same setup is accepted, as a no-op. Points changed, added or taken off need the right to add a completed Task in the Event''s Group (private.can_award_in_group), and their setter becomes points_set_by; a Cerere de aprobare keeps its setup until approve_event. PT400 presence_points_incomplete, invalid_difficulty, invalid_rating, presence_form_required, single_form_not_allowed_for_event; 42501 calendar_manage_forbidden, presence_points_forbidden; PT404 event_not_found, form_not_found; PT409 event_cancelled, form_archived, event_presence_started. Returns the row (all null once removed).';

revoke execute on function private.set_event_presence_impl(bigint, bigint, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function public.set_event_presence(bigint, bigint, integer, integer) from public, anon, authenticated, service_role;
grant execute on function private.set_event_presence_impl(bigint, bigint, integer, integer) to authenticated;
grant execute on function public.set_event_presence(bigint, bigint, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The Event's own commands.
-- ---------------------------------------------------------------------------

-- 5a. The Event's instance and Form window follow its edits. The instance
-- keeps the Event's title and Group while open (as an Announcement's does);
-- form_open_until follows its dates until something else moved it (#1240's
-- reopening).
create function private.sync_event_presence(p_old public.events, p_new public.events)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_new.title is distinct from p_old.title or p_new.group_id is distinct from p_old.group_id then
    update public.form_instances as instance
       set label = left(p_new.title, 240),
           group_id = p_new.group_id
      from public.event_presence as presence
     where presence.event_id = p_new.id
       and instance.id = presence.form_instance_id
       and instance.closed_at is null;
  end if;
  if p_new.starts_at is distinct from p_old.starts_at or p_new.ends_at is distinct from p_old.ends_at then
    update public.event_presence
       set form_open_until = private.presence_form_open_until(p_new.starts_at, p_new.ends_at)
     where event_id = p_new.id
       and form_open_until = private.presence_form_open_until(p_old.starts_at, p_old.ends_at);
  end if;
end;
$$;

comment on function private.sync_event_presence(public.events, public.events) is
  'R67 (#1239): called by update_event after its write -- the open Form Instance of the Event''s Presence takes the Event''s new title (cut to 240) and Group, and form_open_until follows new dates while it still holds the value the old dates gave. Granted to nobody.';
revoke execute on function private.sync_event_presence(public.events, public.events) from public, anon, authenticated, service_role;

-- 5b. create_event: an optional Presence in the same transaction. Rebuilt
-- from 20261124164911_double_text_limits.sql (create_event_impl) and
-- 20261023190000_all_day_events.sql (create_event), their latest definitions;
-- only the three p_presence_* arguments and the two marked blocks are new.
drop function public.create_event(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean);
drop function private.create_event_impl(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean);

create function private.create_event_impl(p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_location text DEFAULT NULL::text, p_capacity integer DEFAULT NULL::integer, p_description text DEFAULT NULL::text, p_min_level integer DEFAULT 0, p_campaign_id bigint DEFAULT NULL::bigint, p_announce boolean DEFAULT false, p_all_day boolean DEFAULT false, p_presence_form_id bigint DEFAULT NULL::bigint, p_presence_difficulty integer DEFAULT NULL::integer, p_presence_rating integer DEFAULT NULL::integer)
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
              -- The Termen is the Event's start. #1098 (R63): an all-day Event
              -- starts at a midnight and lasts its whole days, so its
              -- Announcement has no Termen (a timed start is never past here).
              case when not v_created.all_day then v_created.starts_at end,
              v_actor);
    perform set_config('osubb.announcement_event', '', true);
  else
    -- R39: without the Announcement, the Event tells its audience itself.
    perform private.notify_event_created(v_created, v_actor);
  end if;
  return v_created;
end;
$function$;

comment on function private.create_event_impl(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) is
  'Creates an Event on a Group, authorized by Group Role (ADR-0009 Wave 2, #370). Malformed input is judged first, for everyone, so a caller without organization claims learns what is wrong with the call: PT400 invalid_event_title / invalid_event_type / invalid_event_interval / invalid_all_day_bounds / invalid_event_capacity / invalid_event_min_level / event_group_required. #1098 (R63): p_all_day = true stores a Toată ziua Event, whose bounds must be Bucharest midnights with an end (exclusive, the midnight after its last day) -- anything else is PT400 invalid_all_day_bounds, the rule of events_all_day_bounds_ck -- and whose start is judged against today by its Bucharest day (PT400 starts_at_in_past only for a day before today). The Organization Group — since #582 the Group carrying groups.is_organization, not the row mirroring the legacy org pseudo-department — is open to any live Member holding any Group Role anywhere, which is how a Department''s leadership gets an organization-wide Event, or to level >= 6; every other Group goes through private.require_group_work_manager, so a Group Manager or Group Responsible on the path, an ancestor''s included, qualifies and an ordinary member does not. Every refusal is the single non-disclosing 42501 calendar_manage_forbidden, so a missing, archived or forbidden Group are indistinguishable. Minimum Level is then judged against the loaded rows: PT400 event_min_level_below_group (an Event may not be more open than its Group) and PT400 event_min_level_above_actor (nobody raises an Event above their own live level), the latter with Moderator exempt. An optional Campaign (#691, ADR-0008 amended 2026-09-23) must be owned by the Event''s Group or a Group above it and be active (events_validate_campaign); anything else is PT400 invalid_campaign, the string create_task uses for the same condition. #909: p_announce = true also publishes one Announcement in the same transaction (title, a Romanian date/time/place/description body from private.event_announcement_body, the Event''s Group, audience org for the Organization Group else local, min_level = the Event''s, deadline = starts_at -- none for an all-day Event, #1098 --, the caller as author, normal fan-out); it is judged before the Event is written by the announcements_create predicate private.can_publish_announcement (42501 announcement_publish_forbidden). Any refusal, including the Announcement''s own row guards, leaves no Event behind. Ruling R39 (2026-10-06): without p_announce the new Event notifies its audience once -- private.event_notification_recipients (the Group Audience that Notifications reach, minus BC and the Moderator per R32 save a BC member whose Group position reaches the Event''s Group per R42, read through private.can_read_event: Minimum Level and Private Groups), never the creator -- with kind event, title Eveniment nou: <title>, the date line and place of private.event_announcement_body as body, link /calendar?event=<id> and dedupe key event:<id>:created (subject event:<id>, R37), in one private.notify insert. With p_announce the Announcement''s fan-out is that notice, so no Event Notification is written: one notice per Member. Every creation spends the event_create daily cap (50 per Member in any 24 hours, private.require_daily_cap; PT409 rate_limited), judged after the gate and before the Event is written. Spec 2026-10-11: an OSUBB-wide Event by a writer below BC is written pending (private.stamp_approval), tells nobody and keeps p_announce as announce_on_approval for approve_event; the "Eveniment nou" notice lives in private.notify_event_created. #1145 (audit M6): the Group row is held FOR SHARE before anything else, so a concurrent archive_group (FOR UPDATE on its target, FOR NO KEY UPDATE on the subtree) serializes ahead of the insert while concurrent creators share the row; an archived Group then answers PT409 group_archived after authority (an unknown or unauthorized one stays 42501 calendar_manage_forbidden). #1239 (R67): p_presence_form_id adds Presence in the same transaction, with the optional p_presence_difficulty and p_presence_rating -- private.require_presence_points at step 1, then private.apply_event_presence after the insert with the creator as actor (set_event_presence''s rules and reasons); a refusal there leaves no Event behind.';

create function public.create_event(p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_location text DEFAULT NULL::text, p_capacity integer DEFAULT NULL::integer, p_description text DEFAULT NULL::text, p_min_level integer DEFAULT 0, p_campaign_id bigint DEFAULT NULL::bigint, p_announce boolean DEFAULT false, p_all_day boolean DEFAULT false, p_presence_form_id bigint DEFAULT NULL::bigint, p_presence_difficulty integer DEFAULT NULL::integer, p_presence_rating integer DEFAULT NULL::integer)
 RETURNS events
 LANGUAGE sql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
  select private.create_event_impl(p_title, p_type, p_group_id, p_starts_at, p_ends_at,
    p_location, p_capacity, p_description, p_min_level, p_campaign_id, p_announce, p_all_day,
    p_presence_form_id, p_presence_difficulty, p_presence_rating);
$function$;

comment on function public.create_event(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) is
  'Security-invoker wrapper over private.create_event_impl (#370; p_campaign_id #691; p_announce #909; p_all_day #1098; p_presence_form_id, p_presence_difficulty, p_presence_rating #1239). Replaces the grandfathered direct-definer command that gated on a flat level >= 4; no Tracker or Calendar authority reads level 4 any more.';

revoke execute on function private.create_event_impl(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function public.create_event(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) from public, anon, authenticated, service_role;
grant execute on function private.create_event_impl(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) to authenticated;
grant execute on function public.create_event(text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean, boolean, bigint, integer, integer) to authenticated;

-- 5c. approve_event: the Presence set up on a Cerere de aprobare is approved
-- with it, and the approver may set its points (decision 15). Rebuilt from
-- 20261023190000_all_day_events.sql, its latest definition; only the two
-- p_presence_* arguments and the marked blocks are new.
drop function public.approve_event(bigint);
drop function private.approve_event_impl(bigint);

create function private.approve_event_impl(p_id bigint, p_presence_difficulty integer default null, p_presence_rating integer default null)
 RETURNS events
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
  if p_presence_difficulty is not null then
    update public.event_presence
       set difficulty = p_presence_difficulty,
           rating = p_presence_rating,
           points_set_by = v_actor
     where event_id = p_id;
  else
    update public.event_presence
       set points_set_by = v_actor
     where event_id = p_id
       and difficulty is not null;
  end if;
  -- The Announcement the Event asked for, as the Event's author (the authorship
  -- stamp honours osubb.announcement_author), approved since BC inserts it,
  -- with its own fan-out -- and never "Anunț nou" to that author. Not once the
  -- Event has started: its Termen would be in the past (I1); the notice then.
  -- #1098 (R63): an all-day Event's Announcement has no Termen, so it is
  -- written while the Event lasts.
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
              -- #1098 (R63): the Termen is the start, except an all-day Event's.
              case when not v_row.all_day then v_row.starts_at end,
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

comment on function private.approve_event_impl(bigint, integer, integer) is
  'Body of public.approve_event (spec 2026-10-11): a BC member or the Moderator (private.approval_decider; held FOR SHARE after the row lock) publishes a pending Event -- approved, with the decider and the time -- then, if the Event asked for its Announcement (announce_on_approval) and has not started yet, writes that Announcement as the Event''s author (osubb.announcement_author; its own fan-out is the notice), else gives the "Eveniment nou" notice once (never to the author); the author is told. PT404 event_not_found; PT409 event_cancelled for a cancelled Event, whatever its status; PT409 event_not_pending. #1239 (R67 decision 15): the Event''s Presence is approved with it -- p_presence_difficulty and p_presence_rating (both or neither: private.require_presence_points at step 1) replace its points, which needs Presence on the Event (PT404 event_presence_not_found) and private.can_award_in_group (42501 presence_points_forbidden); either way the approver becomes points_set_by of any points that stand.';

create function public.approve_event(p_id bigint, p_presence_difficulty integer default null, p_presence_rating integer default null)
 RETURNS events
 LANGUAGE sql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$ select private.approve_event_impl(p_id, p_presence_difficulty, p_presence_rating); $function$;

comment on function public.approve_event(bigint, integer, integer) is
  'Publishes a pending OSUBB-wide Event (spec 2026-10-11): BC member or Moderator only (42501 approval_forbidden); PT404 event_not_found; PT409 not_pending. Its Announcement, if asked for at creation, is written now as the Event''s author; otherwise the audience gets "Eveniment nou" now. #1239: its Presence is approved with it; p_presence_difficulty and p_presence_rating set its points (PT400 presence_points_incomplete, invalid_difficulty, invalid_rating; PT404 event_presence_not_found; 42501 presence_points_forbidden), and the approver becomes points_set_by of any points that stand.';

revoke execute on function private.approve_event_impl(bigint, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function public.approve_event(bigint, integer, integer) from public, anon, authenticated, service_role;
grant execute on function private.approve_event_impl(bigint, integer, integer) to authenticated;
grant execute on function public.approve_event(bigint, integer, integer) to authenticated;

-- 5d. update_event: after the first code the Group and the Campaign are fixed
-- (the Tasks given name them); the instance and the Form window follow the
-- edit. Rebuilt from 20261124164911_double_text_limits.sql, its latest
-- definition; only the two marked blocks are new.
CREATE OR REPLACE FUNCTION private.update_event_impl(p_event_id bigint, p_title text, p_type text, p_group_id bigint, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_capacity integer, p_description text, p_min_level integer, p_campaign_id bigint, p_all_day boolean DEFAULT NULL::boolean)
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

-- 5e. cancel_event_effect: after the first code an Event is deleted, never
-- cancelled (decision 18) -- whoever cancels it, cancel_event or
-- archive_group. Rebuilt from 20261124164911_double_text_limits.sql, its
-- latest definition; only the marked block is new.
CREATE OR REPLACE FUNCTION private.cancel_event_effect(p_event_id bigint, p_reason text, p_actor uuid)
 RETURNS events
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_updated    public.events%rowtype;
  v_recipients uuid[];
  v_deciding   text;
begin
  -- #1239 (R67 decision 18): both callers hold the Event row, so no first
  -- code lands between this read and the write.
  if private.event_presence_started(p_event_id) then
    raise sqlstate 'PT409' using message = 'event_presence_started';
  end if;
  update public.events
     set cancelled_at = clock_timestamp(),
         cancel_reason = btrim(p_reason)
   where id = p_event_id
  returning * into v_updated;
  if not found then
    return null;
  end if;
  select array_agg(recipient) into v_recipients
    from private.event_notification_recipients(p_event_id) as recipient;
  perform private.notify(v_recipients, 'event', 'Eveniment anulat: ' || v_updated.title,
    v_updated.cancel_reason, null, 'event:' || p_event_id::text || ':cancelled', p_actor, '/calendar?event=' || p_event_id::text);
  -- #1150 (audit M8): the Event's own Announcement reads as cancelled --
  -- "Anulat: " before its title, the word the Calendar shows on the Event --
  -- a long title cut so the marked one still fits in 240 characters. A
  -- cancellation is the Event's state, never a content edit: stamp_approval
  -- skips cancelled_at, so it never sends the Event back to BC, and the mark
  -- passes the stamp the way the decision commands' writes do, so it does not
  -- send the Announcement back either. Its readers hear "Anunț actualizat" as
  -- from any edit (R53).
  v_deciding := current_setting('osubb.deciding_approval', true);
  perform set_config('osubb.deciding_approval', 'on', true);
  update public.announcements as announcement
     set title = case when char_length(announcement.title) <= 232
                      then 'Anulat: ' || announcement.title
                      else 'Anulat: ' || rtrim(left(announcement.title, 231)) || '…' end
   where announcement.event_id = p_event_id
     and announcement.title not like 'Anulat: %';
  perform set_config('osubb.deciding_approval', coalesce(v_deciding, ''), true);
  return v_updated;
end;
$function$;

-- The two rebuilt bodies keep their comments, each with one sentence added
-- (20260929200000_group_member_set.sql's way).
do $$
begin
  execute format('comment on function %s is %L',
    'private.update_event_impl(bigint, text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean)',
    obj_description('private.update_event_impl(bigint, text, text, bigint, timestamptz, timestamptz, text, integer, text, integer, bigint, boolean)'::regprocedure, 'pg_proc')
      || ' #1239 (R67 decision 18): once the Event''s first Presence Code was given, a change of its Group or Campaign is PT409 event_presence_started (judged after event_cancelled, under the Event''s lock); after the write private.sync_event_presence gives the open Presence instance the new title and Group and moves form_open_until with the dates.');
  execute format('comment on function %s is %L',
    'private.cancel_event_effect(bigint, text, uuid)',
    obj_description('private.cancel_event_effect(bigint, text, uuid)'::regprocedure, 'pg_proc')
      || ' #1239 (R67 decision 18): an Event whose first Presence Code was given is never cancelled, only deleted -- PT409 event_presence_started, before anything is written, for both callers (each holds the Event row).');
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. The code: showing it, giving it, stopping it.
-- ---------------------------------------------------------------------------

-- 6a. presence_code: the current number, for the Event's managers only.
create function private.presence_code_impl(p_event_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor    uuid;
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
  v_secret   bytea;
  v_step     bigint;
begin
  -- A read: no lock, the live state judged as it stands.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end;
  select * into v_event from public.events as event where event.id = p_event_id;
  if not found or not private.can_read_event(v_event.group_id, v_event.min_level, v_actor) then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  if not private.can_manage_event(p_event_id) then
    raise exception using errcode = '42501', message = 'calendar_manage_forbidden';
  end if;
  select * into v_presence from public.event_presence as presence where presence.event_id = p_event_id;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;
  if v_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;
  if v_event.approval_status <> 'approved' then
    raise sqlstate 'PT409' using message = 'event_not_approved';
  end if;
  if v_presence.stopped_at is not null then
    raise sqlstate 'PT409' using message = 'presence_stopped';
  end if;
  if not private.presence_code_window(v_event.starts_at, v_event.ends_at) @> now() then
    raise sqlstate 'PT409' using message = 'presence_not_open';
  end if;
  select secret.secret into v_secret
    from private.event_presence_secrets as secret
   where secret.event_id = p_event_id;
  v_step := floor(extract(epoch from now()) / 30)::bigint;
  return jsonb_build_object(
    'event_id', p_event_id,
    'code', private.presence_code_at(v_secret, p_event_id, v_step),
    'expires_at', to_timestamp((v_step + 1) * 30));
end;
$$;

comment on function private.presence_code_impl(bigint) is
  'R67 (#1239): body of public.presence_code.';

create function public.presence_code(p_event_id bigint)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.presence_code_impl(p_event_id);
$$;

comment on function public.presence_code(bigint) is
  'R67 decisions 16 and 17 (#1239): the Presence Code on show now, for the Event''s managers (private.can_manage_event) -- {event_id, code, expires_at}: six digits that change every 30 seconds (private.presence_code_at), and the instant they change. The page asks again at expires_at; the QR is /prezenta/<event>?cod=<code>. Shown from one hour before the Event''s start until two hours after its end (an Event with no end ends at midnight after the day it starts, an all-day one at midnight after its last day; Romania''s time). 42501 calendar_manage_forbidden (not a live Member, or not a manager); PT404 event_not_found (unknown or hidden), event_presence_not_found; PT409 event_cancelled, event_not_approved (a Cerere de aprobare), presence_stopped, presence_not_open. Only this number ever leaves the server; the secret never does.';

revoke execute on function private.presence_code_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.presence_code(bigint) from public, anon, authenticated, service_role;
grant execute on function private.presence_code_impl(bigint) to authenticated;
grant execute on function public.presence_code(bigint) to authenticated;

-- 6b. give_presence_code: a Member who reads the Event gives the code on show.
create function private.give_presence_code_impl(p_event_id bigint, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor    uuid;
  v_code     text := btrim(p_code);
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
  v_entry    public.event_presence_entries%rowtype;
  v_secret   bytea;
  v_step     bigint;
  v_misses   integer;
begin
  -- 1. Malformed for every caller: six digits, nothing else.
  if v_code is null or v_code !~ '^[0-9]{6}$' then
    raise sqlstate 'PT400' using message = 'invalid_presence_code';
  end if;

  -- 2. A live Member, the Event held FOR SHARE (a first code and an edit that
  --    started_at forbids serialize on it), read as events_read reads it. A
  --    hidden Event is a missing one.
  begin
    v_actor := private.require_active_member();
  exception when insufficient_privilege then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end;
  select * into v_event from public.events as event where event.id = p_event_id for share;
  if not found then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  perform 1 from public.profiles as profile
    where profile.id = v_actor and profile.status = 'activ' for share of profile;
  if not found
     or not private.can_read_event(v_event.group_id, v_event.min_level, v_actor)
     or (v_event.approval_status <> 'approved'
         and v_event.created_by is distinct from v_actor
         and coalesce(private.actor_level(v_actor), -1) < 6) then
    raise sqlstate 'PT404' using message = 'event_not_found';
  end if;
  select * into v_presence
    from public.event_presence as presence
   where presence.event_id = p_event_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;

  -- 3. Given once: a second call changes nothing and says so.
  select * into v_entry
    from public.event_presence_entries as entry
   where entry.event_id = p_event_id
     and entry.member_id = v_actor;
  if found then
    return to_jsonb(v_entry)
           || jsonb_build_object('form_instance_id', v_presence.form_instance_id,
                                 'form_open_until', v_presence.form_open_until,
                                 'already_present', true);
  end if;

  -- 4. When a code is taken: the code's window, extended by one step at its
  --    end so the last number shown is still accepted.
  if v_event.cancelled_at is not null then
    raise sqlstate 'PT409' using message = 'event_cancelled';
  end if;
  if v_event.approval_status <> 'approved' then
    raise sqlstate 'PT409' using message = 'event_not_approved';
  end if;
  if v_presence.stopped_at is not null then
    raise sqlstate 'PT409' using message = 'presence_stopped';
  end if;
  if not tstzrange(lower(private.presence_code_window(v_event.starts_at, v_event.ends_at)),
                   upper(private.presence_code_window(v_event.starts_at, v_event.ends_at)) + interval '30 seconds',
                   '[]') @> now() then
    raise sqlstate 'PT409' using message = 'presence_not_open';
  end if;

  -- 5. The wrong-code limit: ten in any hour, per Member and Event. One
  --    attempt at a time per Member and Event, so the count is exact.
  perform pg_advisory_xact_lock(hashtext('presence_code:' || p_event_id::text), hashtext(v_actor::text));
  select count(*) into v_misses
    from private.presence_code_misses as miss
   where miss.event_id = p_event_id
     and miss.member_id = v_actor
     and miss.missed_at > now() - interval '1 hour';
  if v_misses >= 10 then
    raise sqlstate 'PT409' using message = 'rate_limited',
      detail = 'presence_code: at most 10 wrong codes per Member and Event in any hour';
  end if;

  -- 6. The current number or the one before it.
  select secret.secret into v_secret
    from private.event_presence_secrets as secret
   where secret.event_id = p_event_id;
  v_step := floor(extract(epoch from now()) / 30)::bigint;
  if v_code is distinct from private.presence_code_at(v_secret, p_event_id, v_step)
     and v_code is distinct from private.presence_code_at(v_secret, p_event_id, v_step - 1) then
    -- A miss is kept, so it is not raised: the refusal reaches the client as
    -- a raised PT409 would (status 409, the same body), and the transaction
    -- commits the miss. Nothing of the code typed is kept.
    insert into private.presence_code_misses (event_id, member_id) values (p_event_id, v_actor);
    perform set_config('response.status', '409', true);
    return jsonb_build_object('code', 'PT409', 'message', 'presence_code_invalid',
                              'details', null, 'hint', null);
  end if;

  -- 7. Present: the entry, the first code's time, the misses forgotten.
  insert into public.event_presence_entries (event_id, member_id)
  values (p_event_id, v_actor)
  returning * into v_entry;
  if v_presence.started_at is null then
    update public.event_presence set started_at = v_entry.code_given_at where event_id = p_event_id;
  end if;
  delete from private.presence_code_misses as miss
   where miss.event_id = p_event_id
     and miss.member_id = v_actor;
  return to_jsonb(v_entry)
         || jsonb_build_object('form_instance_id', v_presence.form_instance_id,
                               'form_open_until', v_presence.form_open_until,
                               'already_present', false);
end;
$$;

comment on function private.give_presence_code_impl(bigint, text) is
  'R67 (#1239): body of public.give_presence_code.';

create function public.give_presence_code(p_event_id bigint, p_code text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.give_presence_code_impl(p_event_id, p_code);
$$;

comment on function public.give_presence_code(bigint, text) is
  'R67 decisions 16 and 17 (#1239): a live Member who reads the Event (events_read''s rule; a hidden Event is PT404 event_not_found) gives the Presence Code on show -- the current number or the one before it -- and is recorded present (event_presence_entries); the first code sets event_presence.started_at. Returns the entry with form_instance_id, form_open_until and already_present: a second call changes nothing and returns the same entry with already_present true, whatever code it carries. PT400 invalid_presence_code (not six digits); PT404 event_presence_not_found; PT409 event_cancelled, event_not_approved, presence_stopped, presence_not_open (outside the code''s window, one 30-second step of grace at its end). A wrong number answers HTTP 409 {code: PT409, message: presence_code_invalid} without raising, so the miss is kept in private.presence_code_misses (the Event, the Member, the time -- never the code typed; gone at the right code, with Presence, and within a minute of turning an hour old); after ten misses in an hour for one Member and Event every attempt is PT409 rate_limited. No RSVP is needed or changed.';

revoke execute on function private.give_presence_code_impl(bigint, text) from public, anon, authenticated, service_role;
revoke execute on function public.give_presence_code(bigint, text) from public, anon, authenticated, service_role;
grant execute on function private.give_presence_code_impl(bigint, text) to authenticated;
grant execute on function public.give_presence_code(bigint, text) to authenticated;

-- 6c. stop_event_presence: no more codes; those present keep their Form.
create function private.stop_event_presence_impl(p_event_id bigint)
returns public.event_presence
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_presence public.event_presence%rowtype;
begin
  perform private.require_event_manager_locked(p_event_id);
  select * into v_presence
    from public.event_presence as presence
   where presence.event_id = p_event_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'event_presence_not_found';
  end if;
  if v_presence.stopped_at is not null then
    raise sqlstate 'PT409' using message = 'presence_stopped';
  end if;
  update public.event_presence
     set stopped_at = now()
   where event_id = p_event_id
  returning * into v_presence;
  -- No code is taken any more, so no miss needs counting.
  delete from private.presence_code_misses as miss where miss.event_id = p_event_id;
  return v_presence;
end;
$$;

comment on function private.stop_event_presence_impl(bigint) is
  'R67 (#1239): body of public.stop_event_presence.';

create function public.stop_event_presence(p_event_id bigint)
returns public.event_presence
language sql
security invoker
set search_path = ''
as $$
  select * from private.stop_event_presence_impl(p_event_id);
$$;

comment on function public.stop_event_presence(bigint) is
  'R67 decision 18 (#1239): an Event''s managers stop its Presence Code early -- before or after the first code. No code is shown or taken afterwards (PT409 presence_stopped); the Members already present keep their entries and their Form window, and the Form stays fixed. 42501 calendar_manage_forbidden; PT404 event_not_found, event_presence_not_found; PT409 presence_stopped when already stopped. There is no undo in this version.';

revoke execute on function private.stop_event_presence_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.stop_event_presence(bigint) from public, anon, authenticated, service_role;
grant execute on function private.stop_event_presence_impl(bigint) to authenticated;
grant execute on function public.stop_event_presence(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. The Event's Form. Every body below is rebuilt from
-- 20261203011143_resources.sql (#1237), its latest definition, and changes
-- only in the blocks marked #1239.
-- ---------------------------------------------------------------------------

-- 7a. Answering an Event's instance: present, and within the Form's window.
create function private.require_presence_form_open(p_event_id bigint, p_instance_id bigint, p_actor uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_event    public.events%rowtype;
  v_presence public.event_presence%rowtype;
begin
  -- The Event the caller reads (events_read's rule), still carrying this
  -- instance; else it is no instance of theirs.
  select * into v_event from public.events as event where event.id = p_event_id;
  select * into v_presence from public.event_presence as presence where presence.event_id = p_event_id;
  if v_event.id is null
     or v_presence.form_instance_id is distinct from p_instance_id
     or not private.can_read_event(v_event.group_id, v_event.min_level, p_actor)
     or not (v_event.approval_status = 'approved'
             or v_event.created_by = p_actor
             or coalesce(private.actor_level(p_actor), -1) >= 6) then
    raise sqlstate 'PT404' using message = 'form_instance_not_found';
  end if;
  -- Decision 17: only a Member who gave the code answers.
  if not exists (select 1 from public.event_presence_entries as entry
                  where entry.event_id = p_event_id
                    and entry.member_id = p_actor) then
    raise sqlstate 'PT409' using message = 'presence_required';
  end if;
  -- Until the end of the day after the Event (form_open_until), and only
  -- while it stands approved.
  if now() > v_presence.form_open_until or v_event.approval_status <> 'approved' then
    raise sqlstate 'PT409' using message = 'form_closed';
  end if;
end;
$$;

comment on function private.require_presence_form_open(bigint, bigint, uuid) is
  'R67 decision 17 (#1239): send_form_response''s step 5 for an Event''s instance, under the Event''s lock -- PT404 form_instance_not_found unless the Event still carries this instance and the caller reads it (events_read''s rule); PT409 presence_required without the caller''s own Presence entry; PT409 form_closed after form_open_until or while the Event is not approved. Granted to nobody.';
revoke execute on function private.require_presence_form_open(bigint, bigint, uuid) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.send_form_response_impl(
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
  perform 1 from public.forms as form where form.id = v_instance.form_id for share;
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
  end if;

  return v_response;
end;
$$;

do $$
begin
  execute format('comment on function %s is %L',
    'private.send_form_response_impl(bigint, jsonb, text, bigint)',
    obj_description('private.send_form_response_impl(bigint, jsonb, text, bigint)'::regprocedure, 'pg_proc')
      || ' #1239 (R67 decision 17): a separate instance carried by an Event''s Presence takes no p_via (PT404 form_instance_not_found when given); step 4 holds the Event FOR SHARE before the Form; step 5 asks private.require_presence_form_open instead of the item''s rule -- PT404 form_instance_not_found unless the caller reads the Event and it still carries the instance, PT409 presence_required without their own Presence entry, PT409 form_closed after form_open_until or with answers stopped; the Response sets the entry''s form_sent_at.');
  execute format('comment on function %s is %L',
    'public.send_form_response(bigint, jsonb, text, bigint)',
    obj_description('public.send_form_response(bigint, jsonb, text, bigint)'::regprocedure, 'pg_proc')
      || ' #1239: an Event''s instance (Presence) takes no p_via and answers only a Member present at the Event (PT409 presence_required) until its form_open_until (PT409 form_closed); the Response sets their entry''s form_sent_at.');
end;
$$;

-- 7b. The managers' reader set learns the Event's open instance.
CREATE OR REPLACE FUNCTION private.form_instance_reader_ids()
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
     where instance.closed_at is null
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

comment on function private.form_instance_reader_ids() is
  'R67 decisions 4 and 6 (#1233, #1237, #1239): the open separate Form Instances whose item the caller manages -- an Announcement (private.can_manage_announcement''s rule), a Resource (private.can_manage_resource''s) or an Event''s Presence (private.can_manage_event''s rule: the Event read, then its creator or level >= 6 on the Organization Group, else can_manage_group_work) --, each decided once per Group (R54), whatever the Form''s Minimum Level. Empty for a caller without organization claims or an activ Profile. A closed instance, a single one and another Group''s are never in it. BC and the Moderator read every instance through their level, not through this set. Read by the policies through (select ...) as one InitPlan, and by the read bodies.';

-- 7c. The instances list names the Event as its item.
CREATE OR REPLACE FUNCTION private.form_instance_list_impl(p_group_id bigint, p_form_id bigint)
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
               where resource.form_instance_id = instance.id
              -- #1239
              union all
              select 'event'::text, presence.event_id
                from public.event_presence as presence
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
   order by instance.created_at desc, instance.id desc;
$$;

comment on function private.form_instance_list_impl(bigint, bigint) is
  'R67 (#1233, #1237, #1239): body of public.form_instance_list. Authority once per statement: live level >= 6 reads every instance, anyone else the managers'' set (private.form_instance_reader_ids). No row without organization claims and an activ Profile. item_kind is announcement, resource or event (#1239).';

do $$
begin
  execute format('comment on function %s is %L',
    'public.form_instance_list(bigint, bigint)',
    obj_description('public.form_instance_list(bigint, bigint)'::regprocedure, 'pg_proc')
      || ' #1239: an Event''s Presence instance is listed for the Event''s managers while open, with item_kind event and item_id the Event.');
end;
$$;

-- 7d. One instance: the Event is an item too.
CREATE OR REPLACE FUNCTION private.form_instance_view_impl(p_instance_id bigint)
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
  'R67 (#1233, #1237, #1239): body of public.form_instance_view. PT404 form_instance_not_found unless the caller is a live Member who reads its Responses (private.can_read_form_responses), sent one of them, or reads an Announcement, a Resource or an Event carrying it. #1239: an Event item (kind event) carries form_open_until and present (whether the caller gave its code), and takes the caller''s answers only once present, while the Form''s window lasts and the Event stands approved.';

do $$
begin
  execute format('comment on function %s is %L',
    'public.form_instance_view(bigint)',
    obj_description('public.form_instance_view(bigint)'::regprocedure, 'pg_proc')
      || ' #1239: after them, an Event carrying the instance through Presence is an item of kind event, with form_open_until and present (whether the caller gave its code); can_answer then needs that Presence and the Form''s window.');
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Member Deletion (R59) and the wrong-code record's purge.
-- ---------------------------------------------------------------------------
-- event_presence_entries.member_id and event_presence.points_set_by hold an
-- account (history), read from the catalog with no change here. A wrong-code
-- record is the account's own and goes with it. Rebuilt from
-- 20261110223641_adherence_message.sql, their latest definitions; only the
-- presence_code_misses rows are new.
create or replace function private.member_deletion_goes(p_member_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(goes.kind, goes.n) filter (where goes.n > 0), '{}'::jsonb)
    from (values
      ('adherence_message_reads',         (select count(*) from public.adherence_message_reads where member_id = p_member_id)),
      ('announcement_reads',              (select count(*) from public.announcement_reads where member_id = p_member_id)),
      ('deal_code_reveals',               (select count(*) from public.deal_code_reveals where member_id = p_member_id)),
      ('email_digests',                   (select count(*) from private.email_digests where member_id = p_member_id)),
      -- An ordinary membership only: a Group position is history.
      ('group_members',                   (select count(*) from public.group_members
                                            where member_id = p_member_id and group_role = 'member')),
      ('member_group_unselected',         (select count(*) from public.member_group_unselected where member_id = p_member_id)),
      ('member_imports',                  (select count(*) from public.member_imports where member_id = p_member_id)),
      ('notification_email_preferences',  (select count(*) from public.notification_email_preferences where member_id = p_member_id)),
      ('notification_push_preferences',   (select count(*) from public.notification_push_preferences where member_id = p_member_id)),
      ('notifications',                   (select count(*) from public.notifications where member_id = p_member_id)),
      -- #1239: wrong Presence Codes of the last hour, kept only for the limit.
      ('presence_code_misses',            (select count(*) from private.presence_code_misses where member_id = p_member_id)),
      ('privacy_notice_acknowledgements', (select count(*) from public.privacy_notice_acknowledgements where member_id = p_member_id)),
      ('push_tokens',                     (select count(*) from public.push_tokens where member_id = p_member_id)),
      -- The Role and Status History about the Member, an earlier deactivation
      -- included (R59 decision 2).
      ('role_history',                    (select count(*) from public.role_history where member_id = p_member_id))
    ) as goes(kind, n);
$$;

comment on function private.member_deletion_goes(uuid) is
  'R59 (#1087): the rows that go with a deleted account, counted by table, only the non-zero ones. These columns are the only foreign keys into profiles that private.member_deletion_holds does not count. R66 adds the Member''s answer to the Adherence Message (adherence_message_reads); #1239 the wrong Presence Codes of the last hour (private.presence_code_misses), never history.';

create or replace function private.member_deletion_holds(p_member_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_fk    record;
  v_n     bigint;
  v_holds jsonb := '{}'::jsonb;
begin
  for v_fk in
    select namespace.nspname as schema_name,
           relation.relname  as table_name,
           attribute.attname as column_name
      from pg_catalog.pg_constraint as fk
      join pg_catalog.pg_class as relation on relation.oid = fk.conrelid
      join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
      join pg_catalog.pg_attribute as attribute
        on attribute.attrelid = fk.conrelid and attribute.attnum = fk.conkey[1]
     where fk.contype = 'f'
       and fk.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
       -- Auth's own tables, and the key profiles.id -> auth.users itself, are
       -- the account. Any other column of profiles naming a Member counts.
       and namespace.nspname <> 'auth'
       and not (fk.conrelid = 'public.profiles'::regclass
                and fk.confrelid = 'auth.users'::regclass)
       and (namespace.nspname, relation.relname, attribute.attname) not in (
         ('public',  'adherence_message_reads',         'member_id'),
         ('public',  'announcement_reads',              'member_id'),
         ('public',  'deal_code_reveals',               'member_id'),
         ('private', 'email_digests',                   'member_id'),
         ('public',  'member_group_unselected',         'member_id'),
         ('public',  'member_imports',                  'member_id'),
         ('public',  'notification_email_preferences',  'member_id'),
         ('public',  'notification_push_preferences',   'member_id'),
         ('public',  'notifications',                   'member_id'),
         -- #1239
         ('private', 'presence_code_misses',            'member_id'),
         ('public',  'privacy_notice_acknowledgements', 'member_id'),
         ('public',  'push_tokens',                     'member_id'),
         ('public',  'role_history',                    'member_id'))
     order by 1, 2, 3
  loop
    if (v_fk.schema_name, v_fk.table_name, v_fk.column_name) = ('public', 'group_members', 'member_id') then
      -- A Group Manager or Group Responsible position holds the account; an
      -- ordinary membership goes with it.
      select count(*) into v_n
        from public.group_members
       where member_id = p_member_id and group_role <> 'member';
    elsif (v_fk.schema_name, v_fk.table_name) = ('public', 'profiles') then
      -- A column of profiles naming the Member on their own row goes with
      -- that row; naming them on someone else's holds the account.
      execute format('select count(*) from public.profiles where %I = $1 and id <> $1',
                     v_fk.column_name)
         into v_n
        using p_member_id;
    elsif (v_fk.schema_name, v_fk.table_name, v_fk.column_name) = ('public', 'role_history', 'changed_by') then
      -- A Role change the Member decided for someone else; a row about the
      -- Member themselves goes with them.
      select count(*) into v_n
        from public.role_history
       where changed_by = p_member_id and member_id <> p_member_id;
    else
      execute format('select count(*) from %I.%I where %I = $1',
                     v_fk.schema_name, v_fk.table_name, v_fk.column_name)
         into v_n
        using p_member_id;
    end if;
    if v_n > 0 then
      v_holds := v_holds || jsonb_build_object(
        case when v_fk.schema_name = 'public' then '' else v_fk.schema_name || '.' end
          || v_fk.table_name || '.' || v_fk.column_name,
        v_n);
    end if;
  end loop;
  return v_holds;
end;
$$;

comment on function private.member_deletion_holds(uuid) is
  'R59 (#1087): what holds an account, one key per referencing column ("tasks.created_by") with its count, only the non-zero ones. Read from the catalog: every foreign key into profiles or auth.users outside the auth schema counts, a SET NULL actor column and any other column of profiles included, except the login key profiles.id itself, the account''s own columns (private.member_deletion_goes, R66''s adherence_message_reads and #1239''s presence_code_misses among them), an ordinary Group membership, the Role History about the Member and a profiles column naming the Member on their own row. #1239: event_presence_entries.member_id (a Presence) and event_presence.points_set_by hold an account.';

-- The purge: a wrong code counts for one hour, and is kept no longer.
create function private.purge_presence_code_misses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_purged integer;
begin
  delete from private.presence_code_misses as miss
   where miss.missed_at <= now() - interval '1 hour';
  get diagnostics v_purged = row_count;
  return v_purged;
end;
$$;

comment on function private.purge_presence_code_misses() is
  'R67 (#1239): deletes every wrong-code record an hour old or older (private.presence_code_misses), the only thing the wrong-code limit keeps. Run every minute by the pg_cron job osubb-purge-presence-code-misses; returns how many went. Granted to nobody.';
revoke execute on function private.purge_presence_code_misses() from public, anon, authenticated, service_role;

select cron.schedule('osubb-purge-presence-code-misses', '* * * * *',
                     'select private.purge_presence_code_misses()');
