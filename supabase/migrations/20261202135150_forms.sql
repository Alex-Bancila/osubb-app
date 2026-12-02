-- #1232: Forms on the server (R67, part 1) -- the seven Form tables, the six commands BC and the Moderator write Forms with, the lock at the first Response and the earlier wording of what is reworded after it.
--
-- Spec docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md
-- section A (decisions 1, 5, 6, 9, 10, 11). Only live level >= 6 writes a
-- Form. A Form belongs to no Group: it is seen in Formulare by whoever holds
-- a Group Manager or Responsible position anywhere, or is BC or the
-- Moderator, at or above its Minimum Level. Each use of a Form is a Form
-- Instance with its own Responses. The instance, Response and answer tables
-- are created here so the lock has something to read; placing a Form and
-- answering it come in #1233, with the read rules for those three tables
-- beyond BC's.
--
-- Sections:
--   1. The tables: limits, RLS, the live-change trigger, grants.
--   2. The lock and what holds a Form: form_has_responses, form_in_use.
--   3. The gate and the question list rule.
--   4. The commands: create, update, duplicate, archive, unarchive, delete.
--   5. BC's read of each Form's state.
--   6. delete_group refuses a Group whose subtree holds a Form Instance.
--
-- Lock protocol, binding on every later writer of these tables. A Form's row
-- is held FOR NO KEY UPDATE by update_form, archive_form and unarchive_form,
-- FOR UPDATE by delete_form, and FOR SHARE by anything that answers one of
-- its instances or places it on an item (#1233, #1237, #1239). FOR SHARE
-- conflicts with both writer modes, so no Response lands between
-- update_form's lock check and its write, and no placing lands between
-- delete_form's in-use check and its delete. FOR KEY SHARE would not do: it
-- does not conflict with FOR NO KEY UPDATE.

-- ---------------------------------------------------------------------------
-- 1. The tables.
-- ---------------------------------------------------------------------------

-- 1a. forms ------------------------------------------------------------------
create table public.forms (
  id            bigint generated always as identity primary key,
  title         text not null,
  description   text,
  instance_mode text not null,
  min_level     integer not null default 0,
  archived_at   timestamptz,
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint forms_title_length_ck check (char_length(title) between 3 and 240),
  constraint forms_description_length_ck
    check (description is null or char_length(description) between 1 and 2000),
  constraint forms_instance_mode_ck check (instance_mode in ('separate', 'single')),
  -- The Announcement ladder (R29b): BC writes Forms, so no Form sits above BC.
  constraint forms_min_level_ck check (min_level in (0, 1, 2, 3, 5, 6)),
  constraint forms_archived_at_ck check (archived_at is null or archived_at >= created_at),
  constraint forms_updated_at_ck check (updated_at >= created_at)
);

alter table public.forms enable row level security;

create trigger forms_set_updated_at
before update on public.forms
for each row execute function private.set_updated_at();

create trigger broadcast_change after insert or update or delete on public.forms
  for each statement execute function private.broadcast_change();

create index forms_created_by_idx on public.forms (created_by);

comment on table public.forms is
  'R67 (#1232): a Form (Formular) -- questions BC or the Moderator writes in Administrare -> Formulare and Members answer in the app, each Response under their own name. Belongs to no Group. Written only by public.create_form, update_form, duplicate_form, archive_form, unarchive_form and delete_form (live level >= 6). Read (forms_read) by a live Member who holds a Group Manager or Responsible position anywhere, or is BC or the Moderator, at or above min_level; an archived Form only by level >= 6. Locked at the first Response to any of its instances (private.form_has_responses): from then on only wording changes.';
comment on column public.forms.title is 'R67: the Form''s title, plain text, 3-240 characters as stored (trimmed).';
comment on column public.forms.description is 'R67: an optional plain description, at most 2000 characters; null for none.';
comment on column public.forms.instance_mode is
  'R67 decision 5: separate (Răspunsuri separate pe fiecare loc: every placement gets its own Form Instance) or single (Un singur set de răspunsuri · doar BC: one instance wherever it is placed, made with the Form, read only by BC and the Moderator). Set by create_form and never changed: update_form takes no kind.';
comment on column public.forms.min_level is
  'R67 decision 6: the Form''s Minimum Level -- the lowest live level that sees it in Formulare and may place it. Never limits who answers or who reads the answers of an item. On the Announcement ladder (0, 1, 2, 3, 5, 6).';
comment on column public.forms.archived_at is
  'R67 decision 11: when BC archived the Form -- gone from the pickers and from every list below level 6; its instances and Responses stay as they are. Null while active.';
comment on column public.forms.created_by is 'R67: the BC member or Moderator who created the Form. Holds the account (R59).';

-- 1b. form_questions ---------------------------------------------------------
create table public.form_questions (
  id              bigint generated always as identity primary key,
  form_id         bigint not null references public.forms (id) on delete cascade,
  position        integer not null,
  type            text not null,
  text            text not null,
  required        boolean not null default false,
  scale_min_label text,
  scale_max_label text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Deferrable so one UPDATE can reorder the questions: a deferrable unique
  -- constraint is checked at the end of the statement, never row by row.
  constraint form_questions_form_position_key
    unique (form_id, position) deferrable initially immediate,
  -- At most 50 questions per Form: positions run 1..50 and are unique.
  constraint form_questions_position_ck check (position between 1 and 50),
  constraint form_questions_type_ck
    check (type in ('short_text', 'long_text', 'single_choice', 'multiple_choice', 'scale')),
  constraint form_questions_text_length_ck check (char_length(text) between 1 and 600),
  constraint form_questions_scale_labels_ck
    check (type = 'scale' or (scale_min_label is null and scale_max_label is null)),
  constraint form_questions_scale_label_length_ck
    check ((scale_min_label is null or char_length(scale_min_label) between 1 and 80)
       and (scale_max_label is null or char_length(scale_max_label) between 1 and 80)),
  constraint form_questions_updated_at_ck check (updated_at >= created_at)
);

alter table public.form_questions enable row level security;

create trigger form_questions_set_updated_at
before update on public.form_questions
for each row execute function private.set_updated_at();

create trigger broadcast_change after insert or update or delete on public.form_questions
  for each statement execute function private.broadcast_change();

comment on table public.form_questions is
  'R67 decision 9: a Form''s questions, in order. Five types, each optionally required: short_text (Răspuns scurt), long_text (Paragraf), single_choice (O singură variantă), multiple_choice (Mai multe variante), scale (Scală 1–5). Written only by the Form commands; read through the Form (form_questions_read).';
comment on column public.form_questions.position is 'R67: 1-based place in the Form, unique per Form; at most 50 questions.';
comment on column public.form_questions.type is 'R67 decision 9: short_text, long_text, single_choice, multiple_choice or scale. Fixed once the Form is locked.';
comment on column public.form_questions.text is 'R67: the question, plain text, 1-600 characters. Reworded after the lock, its earlier text is kept in form_wording_changes.';
comment on column public.form_questions.required is 'R67 decision 9: Obligatoriu. Fixed once the Form is locked.';
comment on column public.form_questions.scale_min_label is 'R67: for a scale, the optional label under 1 (at most 80 characters); null on every other type.';
comment on column public.form_questions.scale_max_label is 'R67: for a scale, the optional label under 5 (at most 80 characters); null on every other type.';

-- 1c. form_question_options --------------------------------------------------
create table public.form_question_options (
  id          bigint generated always as identity primary key,
  question_id bigint not null references public.form_questions (id) on delete cascade,
  position    integer not null,
  label       text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint form_question_options_question_position_key
    unique (question_id, position) deferrable initially immediate,
  -- At most 20 options per question; the command asks for at least 2 on a
  -- choice question and none on any other.
  constraint form_question_options_position_ck check (position between 1 and 20),
  constraint form_question_options_label_length_ck check (char_length(label) between 1 and 240),
  constraint form_question_options_updated_at_ck check (updated_at >= created_at)
);

alter table public.form_question_options enable row level security;

create trigger form_question_options_set_updated_at
before update on public.form_question_options
for each row execute function private.set_updated_at();

create trigger broadcast_change after insert or update or delete on public.form_question_options
  for each statement execute function private.broadcast_change();

comment on table public.form_question_options is
  'R67 decision 9: the options of a single_choice or multiple_choice question, in order, 2-20 per question. Written only by the Form commands; read through the Form.';
comment on column public.form_question_options.label is 'R67: the option, plain text, 1-240 characters. Reworded after the lock, its earlier label is kept in form_wording_changes.';

-- 1d. form_wording_changes ---------------------------------------------------
create table public.form_wording_changes (
  id            bigint generated always as identity primary key,
  question_id   bigint references public.form_questions (id) on delete cascade,
  option_id     bigint references public.form_question_options (id) on delete cascade,
  field         text not null,
  previous_text text,
  changed_at    timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  constraint form_wording_changes_subject_ck check (num_nonnulls(question_id, option_id) = 1),
  -- field names the column that changed: a question's text or a scale's end
  -- label, or an option's label.
  constraint form_wording_changes_field_ck
    check ((question_id is not null and field in ('text', 'scale_min_label', 'scale_max_label'))
        or (option_id is not null and field = 'label')),
  -- A scale end label may have been empty before; a text or a label never.
  constraint form_wording_changes_previous_text_ck
    check (previous_text is not null or field in ('scale_min_label', 'scale_max_label')),
  constraint form_wording_changes_previous_text_length_ck
    check (previous_text is null or char_length(previous_text) between 1 and 600)
);

alter table public.form_wording_changes enable row level security;

create trigger broadcast_change after insert or update or delete on public.form_wording_changes
  for each statement execute function private.broadcast_change();

create index form_wording_changes_question_id_idx on public.form_wording_changes (question_id);
create index form_wording_changes_option_id_idx on public.form_wording_changes (option_id);

comment on table public.form_wording_changes is
  'R67 decision 10: the earlier wording of a question''s text, a scale''s end label or an option''s label, one row per change made by update_form after the Form locked (its first Response). An edit made before the first Response keeps nothing, nor does a change of the Form''s own title or description, and Duplică copies none. No actor column: only BC and the Moderator write Forms. Goes with its question or option. Read through the Form.';
comment on column public.form_wording_changes.field is 'R67: the column that changed -- text, scale_min_label or scale_max_label on a question; label on an option.';
comment on column public.form_wording_changes.previous_text is 'R67: the wording before this change; null only for a scale end label that was empty.';
comment on column public.form_wording_changes.changed_at is 'R67: when the wording changed (the row is written in the same statement as the change).';

-- 1e. form_instances ---------------------------------------------------------
create table public.form_instances (
  id                 bigint generated always as identity primary key,
  form_id            bigint not null references public.forms (id),
  group_id           bigint references public.groups (id),
  label              text,
  closed_at          timestamptz,
  closed_by          uuid references public.profiles (id),
  answers_stopped_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- A separate instance belongs to its item's Group and is named after the
  -- item; the one instance of a single Form has neither (it carries the
  -- Form's own title). Every item that carries a Form has a Group.
  constraint form_instances_label_ck check ((group_id is null) = (label is null)),
  constraint form_instances_label_length_ck check (label is null or char_length(label) between 1 and 240),
  constraint form_instances_closed_by_ck check (closed_by is null or closed_at is not null),
  constraint form_instances_closed_at_ck check (closed_at is null or closed_at >= created_at),
  constraint form_instances_answers_stopped_at_ck
    check (answers_stopped_at is null or answers_stopped_at >= created_at),
  constraint form_instances_updated_at_ck check (updated_at >= created_at)
);

alter table public.form_instances enable row level security;

create trigger form_instances_set_updated_at
before update on public.form_instances
for each row execute function private.set_updated_at();

create trigger broadcast_change after insert or update or delete on public.form_instances
  for each statement execute function private.broadcast_change();

create index form_instances_form_id_idx on public.form_instances (form_id);
create index form_instances_group_id_idx on public.form_instances (group_id);
create index form_instances_closed_by_idx on public.form_instances (closed_by);
-- One instance per single Form, whatever writes it.
create unique index form_instances_single_uidx on public.form_instances (form_id) where group_id is null;

comment on table public.form_instances is
  'R67 decision 4: a Form Instance (loc) -- one use of a Form, with Responses kept apart from every other instance. A single Form has exactly one, made with it (group_id and label null, form_instances_single_uidx); a separate Form gets one per item it is placed on (#1233, #1237, #1239). Read by level >= 6 here; #1233 adds the managers of its item.';
comment on column public.form_instances.group_id is 'R67: the Group of the item a separate instance sits on, when it was made; kept after closing. Null for a single instance.';
comment on column public.form_instances.label is 'R67: the name of the item a separate instance sits on, refreshed while the item lives and kept after; null for a single instance, shown under the Form''s own title.';
comment on column public.form_instances.closed_at is 'R67 decision 11: when its item was deleted or the Form taken off it; nobody answers a closed instance, and its Responses stay for BC and the Moderator.';
comment on column public.form_instances.closed_by is 'R67: who deleted the item or took the Form off it. Holds the account (R59).';
comment on column public.form_instances.answers_stopped_at is 'R67 decision 22: while set, the instance takes no new answers (its item''s managers stopped them); null while answers are taken.';

-- 1f. form_responses ---------------------------------------------------------
-- via_resource_id arrives with public.resources (#1237).
create table public.form_responses (
  id                  bigint generated always as identity primary key,
  instance_id         bigint not null references public.form_instances (id),
  member_id           uuid not null references public.profiles (id),
  role_at             public.member_role not null,
  groups_at           bigint[],
  via_announcement_id bigint references public.announcements (id) on delete set null,
  via_label           text,
  sent_at             timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  -- A Member answers an instance once (decision 3).
  constraint form_responses_instance_member_key unique (instance_id, member_id),
  constraint form_responses_via_label_length_ck
    check (via_label is null or char_length(via_label) between 1 and 240),
  constraint form_responses_via_ck check (via_announcement_id is null or via_label is not null)
);

alter table public.form_responses enable row level security;

create trigger broadcast_change after insert or update or delete on public.form_responses
  for each statement execute function private.broadcast_change();

create index form_responses_member_id_idx on public.form_responses (member_id);
create index form_responses_via_announcement_id_idx on public.form_responses (via_announcement_id);

comment on table public.form_responses is
  'R67 decisions 3 and 8: a Form Response -- one Member''s answers to one instance, sent once and final. Its first row on any instance locks the Form (private.form_has_responses). Written by send_form_response (#1233); read by level >= 6 here, #1233 adding the Member''s own and the managers of an open separate instance''s item. member_id holds the account (R59).';
comment on column public.form_responses.role_at is 'R67 decision 8: the Role the Member held when they sent it.';
comment on column public.form_responses.groups_at is 'R67 decision 8: for a single instance, the Groups the Member belonged to directly, or held a position on, when they sent it -- none above them; null for a separate instance.';
comment on column public.form_responses.via_announcement_id is 'R67 decision 7: for a single instance, the Announcement it was opened from; set null when that Announcement is deleted.';
comment on column public.form_responses.via_label is 'R67 decision 7: the title of the item it was opened from, when it was sent; kept after the item is deleted.';

-- 1g. form_answers -----------------------------------------------------------
create table public.form_answers (
  id          bigint generated always as identity primary key,
  response_id bigint not null references public.form_responses (id) on delete cascade,
  question_id bigint not null references public.form_questions (id),
  option_id   bigint references public.form_question_options (id),
  text        text,
  scale       integer,
  created_at  timestamptz not null default now(),
  constraint form_answers_value_ck check (num_nonnulls(text, option_id, scale) = 1),
  constraint form_answers_text_length_ck check (text is null or char_length(text) between 1 and 4000),
  constraint form_answers_scale_ck check (scale is null or scale between 1 and 5)
);

alter table public.form_answers enable row level security;

create trigger broadcast_change after insert or update or delete on public.form_answers
  for each statement execute function private.broadcast_change();

create index form_answers_response_id_idx on public.form_answers (response_id);
create index form_answers_question_id_idx on public.form_answers (question_id);
create index form_answers_option_id_idx on public.form_answers (option_id);
-- One text or scale answer per question; one row per chosen option.
create unique index form_answers_response_question_uidx
  on public.form_answers (response_id, question_id) where option_id is null;
create unique index form_answers_response_option_uidx
  on public.form_answers (response_id, option_id) where option_id is not null;

comment on table public.form_answers is
  'R67: one row per answered question of a Response, and one per chosen option of a multiple_choice question: a text (short_text at most 400, long_text at most 4000, judged by #1233''s command), an option, or a scale of 1-5. Written by send_form_response (#1233); read by level >= 6 here.';

-- 1h. Grants and read policies -----------------------------------------------
-- The commands are the only write path: no client role writes these tables.
revoke all on table public.forms, public.form_questions, public.form_question_options,
                    public.form_wording_changes, public.form_instances,
                    public.form_responses, public.form_answers
  from public, anon, authenticated, service_role;
grant select on table public.forms, public.form_questions, public.form_question_options,
                     public.form_wording_changes, public.form_instances,
                     public.form_responses, public.form_answers
  to authenticated, service_role;
-- Nor any id counter: only the definer bodies insert, as the owner, so no
-- client role may draw from or setval a Form sequence.
revoke all on sequence public.forms_id_seq, public.form_questions_id_seq,
                       public.form_question_options_id_seq, public.form_wording_changes_id_seq,
                       public.form_instances_id_seq, public.form_responses_id_seq,
                       public.form_answers_id_seq
  from public, anon, authenticated, service_role;

-- Each caller fact is read once per statement (an InitPlan), never per row.
create policy forms_read on public.forms
  for select to authenticated
  using ((select public.auth_is_member())
         and min_level <= (select private.caller_level())
         and ((select private.caller_level()) >= 6
              or (archived_at is null and (select private.holds_any_group_role()))));

comment on policy forms_read on public.forms is
  'R67 (#1232): a live Member with organization claims who holds a Group Manager or Responsible position anywhere (private.holds_any_group_role), or is BC or the Moderator (live level >= 6), at or above the Form''s min_level (live private.caller_level, -1 when not activ). An archived Form only for level >= 6.';

create policy form_questions_read on public.form_questions
  for select to authenticated
  using ((select public.auth_is_member())
         and exists (select 1 from public.forms as form where form.id = form_questions.form_id));

comment on policy form_questions_read on public.form_questions is
  'R67 (#1232): read with the Form (forms_read decides through the subquery).';

create policy form_question_options_read on public.form_question_options
  for select to authenticated
  using ((select public.auth_is_member())
         and exists (select 1 from public.form_questions as question
                      where question.id = form_question_options.question_id));

comment on policy form_question_options_read on public.form_question_options is
  'R67 (#1232): read with the question, so with the Form.';

create policy form_wording_changes_read on public.form_wording_changes
  for select to authenticated
  using ((select public.auth_is_member())
         and (exists (select 1 from public.form_questions as question
                       where question.id = form_wording_changes.question_id)
              or exists (select 1 from public.form_question_options as option
                          where option.id = form_wording_changes.option_id)));

comment on policy form_wording_changes_read on public.form_wording_changes is
  'R67 (#1232): read with the question or option it is about, so with the Form.';

create policy form_instances_read on public.form_instances
  for select to authenticated
  using ((select public.auth_is_member()) and (select private.caller_level()) >= 6);

comment on policy form_instances_read on public.form_instances is
  'R67 (#1232): BC and the Moderator read every instance (decision 4). #1233 adds the managers of an open separate instance''s item.';

create policy form_responses_read on public.form_responses
  for select to authenticated
  using ((select public.auth_is_member()) and (select private.caller_level()) >= 6);

comment on policy form_responses_read on public.form_responses is
  'R67 (#1232): BC and the Moderator read every Response. #1233 adds the Member''s own and the managers of an open separate instance''s item.';

create policy form_answers_read on public.form_answers
  for select to authenticated
  using ((select public.auth_is_member()) and (select private.caller_level()) >= 6);

comment on policy form_answers_read on public.form_answers is
  'R67 (#1232): BC and the Moderator read every answer. #1233 adds the rest of the Response read rule.';

-- ---------------------------------------------------------------------------
-- 2. The lock and what holds a Form.
-- ---------------------------------------------------------------------------
create function private.form_has_responses(p_form_id bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
      from public.form_instances as instance
      join public.form_responses as response on response.instance_id = instance.id
     where instance.form_id = p_form_id);
$$;

comment on function private.form_has_responses(bigint) is
  'R67 decision 10 (#1232): the lock -- whether any instance of the Form has a Response. While true, update_form accepts only wording and delete_form refuses (form_has_responses). Read live: a Form whose every Response was deleted (#1233''s delete of a closed instance''s Responses) is editable again. A writer reads it under the Form row lock of the protocol in the migration header. Called from security-definer commands; granted to nobody.';
revoke execute on function private.form_has_responses(bigint) from public, anon, authenticated, service_role;

create function private.form_in_use(p_form_id bigint)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_fk   record;
  v_used boolean;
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
       and fk.confrelid = 'public.form_instances'::regclass
       -- A Response is not an item: it is the lock's business.
       and fk.conrelid <> 'public.form_responses'::regclass
     order by 1, 2, 3
  loop
    execute format(
      'select exists (select 1 from %I.%I as item'
      ' join public.form_instances as instance on instance.id = item.%I'
      ' where instance.form_id = $1)',
      v_fk.schema_name, v_fk.table_name, v_fk.column_name)
       into v_used
      using p_form_id;
    if v_used then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

comment on function private.form_in_use(bigint) is
  'R67 decision 11 (#1232): whether an item still points at an instance of the Form, which keeps delete_form from deleting it (form_in_use). Read from the catalog: every foreign key into form_instances but a Response''s counts (announcements.form_instance_id from #1233, resources.form_instance_id from #1237, event_presence.form_instance_id from #1239), so a new item table needs no change here. A closed instance has no item pointing at it. Called from security-definer bodies; granted to nobody.';
revoke execute on function private.form_in_use(bigint) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The gate and the question list rule.
-- ---------------------------------------------------------------------------
create function private.require_form_writer()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_level integer;
begin
  if v_actor is null or not coalesce(public.auth_is_member(), false) then
    raise exception using errcode = '42501', message = 'form_manage_forbidden';
  end if;
  -- The Profile held for share, so a demotion or a deactivation waits for
  -- the write. No other command locks a Form, so holding the Profile before
  -- the Form cannot invert anyone's order.
  select role.level into v_level
    from public.profiles as profile
    join public.roles as role on role.id = profile.role
   where profile.id = v_actor
     and profile.status = 'activ'
     for share of profile;
  if coalesce(v_level, -1) < 6 then
    raise exception using errcode = '42501', message = 'form_manage_forbidden';
  end if;
  return v_actor;
end;
$$;

comment on function private.require_form_writer() is
  'R67 decision 1 (#1232): the gate of every Form command. Returns auth.uid() for a caller with organization claims whose Profile is activ at live level >= 6 (BC, the Moderator), holding that Profile FOR SHARE; anything else raises 42501 form_manage_forbidden. Granted to nobody.';
revoke execute on function private.require_form_writer() from public, anon, authenticated, service_role;

create function private.normalize_form_questions(p_questions jsonb, p_allow_ids boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_question     jsonb;
  v_option       jsonb;
  v_options      jsonb;
  v_out          jsonb := '[]'::jsonb;
  v_out_options  jsonb;
  v_type         text;
  v_text         text;
  v_min_label    text;
  v_max_label    text;
  v_label        text;
  v_labels       text[];
  v_required     boolean;
  v_id           bigint;
  v_question_ids bigint[] := '{}'::bigint[];
  v_option_ids   bigint[] := '{}'::bigint[];
begin
  if p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    raise sqlstate 'PT400' using message = 'invalid_questions';
  end if;
  if jsonb_array_length(p_questions) = 0 then
    raise sqlstate 'PT400' using message = 'questions_required';
  end if;
  if jsonb_array_length(p_questions) > 50 then
    raise sqlstate 'PT400' using message = 'too_many_questions';
  end if;

  for v_question in select value from jsonb_array_elements(p_questions) loop
    -- The shape: an object whose texts are strings, whose required is a
    -- boolean and whose id, when given, is a positive whole number.
    if jsonb_typeof(v_question) <> 'object'
       or jsonb_typeof(coalesce(v_question->'text', 'null')) not in ('string', 'null')
       or jsonb_typeof(coalesce(v_question->'scale_min_label', 'null')) not in ('string', 'null')
       or jsonb_typeof(coalesce(v_question->'scale_max_label', 'null')) not in ('string', 'null')
       or jsonb_typeof(coalesce(v_question->'required', 'null')) not in ('boolean', 'null')
       or jsonb_typeof(coalesce(v_question->'options', 'null')) not in ('array', 'null')
       or (jsonb_typeof(coalesce(v_question->'id', 'null')) <> 'null'
           and coalesce(v_question->>'id', '') !~ '^[1-9][0-9]{0,17}$') then
      raise sqlstate 'PT400' using message = 'invalid_questions';
    end if;

    v_id := (v_question->>'id')::bigint;
    if v_id is not null and (not coalesce(p_allow_ids, false) or v_id = any (v_question_ids)) then
      raise sqlstate 'PT400' using message = 'invalid_question_id';
    end if;
    if v_id is not null then
      v_question_ids := v_question_ids || v_id;
    end if;

    v_type := v_question->>'type';
    if v_type is null
       or v_type not in ('short_text', 'long_text', 'single_choice', 'multiple_choice', 'scale') then
      raise sqlstate 'PT400' using message = 'invalid_question_type';
    end if;

    -- Every text trimmed as it is stored; blank is none.
    v_text := nullif(regexp_replace(coalesce(v_question->>'text', ''),
                                    '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    if v_text is null then
      raise sqlstate 'PT400' using message = 'question_text_required';
    end if;
    perform private.require_text_length('question_text', v_text, null, 600);

    v_min_label := nullif(regexp_replace(coalesce(v_question->>'scale_min_label', ''),
                                         '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    v_max_label := nullif(regexp_replace(coalesce(v_question->>'scale_max_label', ''),
                                         '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    if v_type <> 'scale' and (v_min_label is not null or v_max_label is not null) then
      raise sqlstate 'PT400' using message = 'invalid_questions';
    end if;
    perform private.require_text_length('scale_label', v_min_label, null, 80);
    perform private.require_text_length('scale_label', v_max_label, null, 80);

    v_required := coalesce((v_question->>'required')::boolean, false);

    v_options := coalesce(nullif(v_question->'options', 'null'::jsonb), '[]'::jsonb);
    if v_type in ('single_choice', 'multiple_choice') then
      if jsonb_array_length(v_options) < 2 then
        raise sqlstate 'PT400' using message = 'too_few_options';
      end if;
      if jsonb_array_length(v_options) > 20 then
        raise sqlstate 'PT400' using message = 'too_many_options';
      end if;
    elsif jsonb_array_length(v_options) > 0 then
      raise sqlstate 'PT400' using message = 'invalid_questions';
    end if;

    v_out_options := '[]'::jsonb;
    v_labels := '{}'::text[];
    for v_option in select value from jsonb_array_elements(v_options) loop
      if jsonb_typeof(v_option) <> 'object'
         or jsonb_typeof(coalesce(v_option->'label', 'null')) not in ('string', 'null')
         or (jsonb_typeof(coalesce(v_option->'id', 'null')) <> 'null'
             and coalesce(v_option->>'id', '') !~ '^[1-9][0-9]{0,17}$') then
        raise sqlstate 'PT400' using message = 'invalid_questions';
      end if;
      v_id := (v_option->>'id')::bigint;
      if v_id is not null and (not coalesce(p_allow_ids, false) or v_id = any (v_option_ids)) then
        raise sqlstate 'PT400' using message = 'invalid_option_id';
      end if;
      if v_id is not null then
        v_option_ids := v_option_ids || v_id;
      end if;

      v_label := nullif(regexp_replace(coalesce(v_option->>'label', ''),
                                       '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
      if v_label is null then
        raise sqlstate 'PT400' using message = 'option_label_required';
      end if;
      perform private.require_text_length('option_label', v_label, null, 240);
      -- Two options read alike would be counted apart in the results.
      if lower(v_label) = any (v_labels) then
        raise sqlstate 'PT400' using message = 'duplicate_option_label';
      end if;
      v_labels := v_labels || lower(v_label);

      v_out_options := v_out_options || jsonb_build_array(jsonb_build_object('id', v_id, 'label', v_label));
    end loop;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id',              (v_question->>'id')::bigint,
      'type',            v_type,
      'text',            v_text,
      'required',        v_required,
      'scale_min_label', v_min_label,
      'scale_max_label', v_max_label,
      'options',         v_out_options));
  end loop;

  return v_out;
end;
$$;

comment on function private.normalize_form_questions(jsonb, boolean) is
  'R67 (#1232): step 1 of create_form and update_form -- judges a question list as malformed for every caller and returns it in one shape: [{id, type, text, required, scale_min_label, scale_max_label, options: [{id, label}]}], every text trimmed, a blank label null. PT400 invalid_questions (not an array of such objects, labels on a question that is not a scale, options on one that is not a choice), questions_required (none), too_many_questions (above 50), invalid_question_type, question_text_required, question_text_too_long (600), scale_label_too_long (80), too_few_options / too_many_options (2-20 on a choice question), option_label_required, option_label_too_long (240), duplicate_option_label (case-insensitive, within a question), invalid_question_id / invalid_option_id (an id where p_allow_ids is false, or one given twice). Whether an id belongs to the Form is judged under the lock (private.replace_form_questions). Granted to nobody.';
revoke execute on function private.normalize_form_questions(jsonb, boolean) from public, anon, authenticated, service_role;

create function private.form_questions_snapshot(p_form_id bigint, p_with_ids boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id',              case when p_with_ids then question.id end,
           'type',            question.type,
           'text',            question.text,
           'required',        question.required,
           'scale_min_label', question.scale_min_label,
           'scale_max_label', question.scale_max_label,
           'options',         coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id',    case when p_with_ids then option.id end,
                       'label', option.label)
                     order by option.position)
                from public.form_question_options as option
               where option.question_id = question.id), '[]'::jsonb))
         order by question.position), '[]'::jsonb)
    from public.form_questions as question
   where question.form_id = p_form_id;
$$;

comment on function private.form_questions_snapshot(bigint, boolean) is
  'R67 (#1232): a Form''s questions in private.normalize_form_questions'' shape, in order -- with their ids (update_form compares it with what it was sent) or without (duplicate_form writes it as new questions). Granted to nobody.';
revoke execute on function private.form_questions_snapshot(bigint, boolean) from public, anon, authenticated, service_role;

create function private.replace_form_questions(p_form_id bigint, p_questions jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_question    jsonb;
  v_position    integer;
  v_question_id bigint;
begin
  -- Every id must already be a question of this Form, and every option id an
  -- option of the question it is listed under.
  if exists (
    select 1
      from jsonb_array_elements(p_questions) as listed (value)
     where listed.value->>'id' is not null
       and not exists (select 1
                         from public.form_questions as question
                        where question.id = (listed.value->>'id')::bigint
                          and question.form_id = p_form_id)) then
    raise sqlstate 'PT400' using message = 'invalid_question_id';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_questions) as listed (value),
           jsonb_array_elements(listed.value->'options') as listed_option (value)
     where listed_option.value->>'id' is not null
       and not exists (select 1
                         from public.form_question_options as option
                        where option.id = (listed_option.value->>'id')::bigint
                          and option.question_id = (listed.value->>'id')::bigint)) then
    raise sqlstate 'PT400' using message = 'invalid_option_id';
  end if;

  -- 1. A question no longer listed goes, with its options and wording history.
  delete from public.form_questions as question
   where question.form_id = p_form_id
     and question.id not in (select (listed.value->>'id')::bigint
                               from jsonb_array_elements(p_questions) as listed (value)
                              where listed.value->>'id' is not null);

  -- 2. A kept question takes its place and content in one statement: the
  -- position key is checked at the statement's end, so a reorder passes.
  update public.form_questions as question
     set position        = listed.place,
         type            = listed.value->>'type',
         text            = listed.value->>'text',
         required        = (listed.value->>'required')::boolean,
         scale_min_label = listed.value->>'scale_min_label',
         scale_max_label = listed.value->>'scale_max_label'
    from jsonb_array_elements(p_questions) with ordinality as listed (value, place)
   where question.id = (listed.value->>'id')::bigint
     and question.form_id = p_form_id
     and (question.position, question.type, question.text, question.required,
          question.scale_min_label, question.scale_max_label)
         is distinct from
         (listed.place::integer, listed.value->>'type', listed.value->>'text',
          (listed.value->>'required')::boolean,
          listed.value->>'scale_min_label', listed.value->>'scale_max_label');

  -- 3. New questions, then every question's options the same three ways.
  for v_question, v_position in
    select listed.value, listed.place
      from jsonb_array_elements(p_questions) with ordinality as listed (value, place)
     order by listed.place
  loop
    v_question_id := (v_question->>'id')::bigint;
    if v_question_id is null then
      insert into public.form_questions
        (form_id, position, type, text, required, scale_min_label, scale_max_label)
      values
        (p_form_id, v_position, v_question->>'type', v_question->>'text',
         (v_question->>'required')::boolean,
         v_question->>'scale_min_label', v_question->>'scale_max_label')
      returning id into v_question_id;
    end if;

    delete from public.form_question_options as option
     where option.question_id = v_question_id
       and option.id not in (select (listed_option.value->>'id')::bigint
                               from jsonb_array_elements(v_question->'options') as listed_option (value)
                              where listed_option.value->>'id' is not null);

    update public.form_question_options as option
       set position = listed_option.place,
           label    = listed_option.value->>'label'
      from jsonb_array_elements(v_question->'options') with ordinality as listed_option (value, place)
     where option.id = (listed_option.value->>'id')::bigint
       and (option.position, option.label)
           is distinct from (listed_option.place::integer, listed_option.value->>'label');

    insert into public.form_question_options (question_id, position, label)
    select v_question_id, listed_option.place, listed_option.value->>'label'
      from jsonb_array_elements(v_question->'options') with ordinality as listed_option (value, place)
     where listed_option.value->>'id' is null
     order by listed_option.place;
  end loop;
end;
$$;

comment on function private.replace_form_questions(bigint, jsonb) is
  'R67 (#1232): writes an unlocked Form''s questions to match a list in private.normalize_form_questions'' shape, keeping the id of every question and option listed with one: what is not listed goes (its wording history with it), what is listed takes its place, type, text, Obligatoriu and labels, what has no id is added. PT400 invalid_question_id / invalid_option_id for an id that is not a question of this Form, or not an option of the question it is listed under. Used by create_form, duplicate_form and update_form before the lock. Granted to nobody.';
revoke execute on function private.replace_form_questions(bigint, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. The commands.
-- ---------------------------------------------------------------------------

-- 4a. create_form -------------------------------------------------------------
create function private.create_form_impl(
  p_title         text,
  p_description   text,
  p_instance_mode text,
  p_min_level     integer,
  p_questions     jsonb
)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor       uuid;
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

  -- 2. The gate.
  v_actor := private.require_form_writer();

  -- 3. Write: the Form, its questions and, for a single Form, its one instance.
  insert into public.forms (title, description, instance_mode, min_level, created_by)
  values (v_title, v_description, p_instance_mode, p_min_level, v_actor)
  returning * into v_form;

  perform private.replace_form_questions(v_form.id, v_questions);

  if p_instance_mode = 'single' then
    insert into public.form_instances (form_id) values (v_form.id);
  end if;

  return v_form;
end;
$$;

comment on function private.create_form_impl(text, text, text, integer, jsonb) is
  'R67 (#1232): body of public.create_form. Step 1: PT400 title_required, title_too_short / title_too_long (3-240), form_description_too_long (2000), invalid_form_instance_mode, invalid_form_min_level (0, 1, 2, 3, 5, 6), then private.normalize_form_questions (no ids). Step 2: private.require_form_writer (42501 form_manage_forbidden). Writes the Form with created_by = the caller, its questions, and the one instance of a single Form.';

create function public.create_form(
  p_title         text,
  p_description   text,
  p_instance_mode text,
  p_min_level     integer,
  p_questions     jsonb
)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.create_form_impl(p_title, p_description, p_instance_mode, p_min_level, p_questions);
$$;

comment on function public.create_form(text, text, text, integer, jsonb) is
  'R67 (#1232): BC or the Moderator creates a Form -- its title (plain, 3-240), an optional description (plain, at most 2000), its kind (p_instance_mode: separate or single, fixed for good), its Minimum Level (0, 1, 2, 3, 5 or 6) and its questions (1-50): a JSON array of {type, text, required, scale_min_label, scale_max_label, options: [{label}]} with type short_text, long_text, single_choice, multiple_choice or scale, text at most 600, 2-20 options of at most 240 on a choice question and none on any other, scale end labels (optional, at most 80) on a scale only. A single Form gets its one instance with it. 42501 form_manage_forbidden; PT400 title_required, title_too_short, title_too_long, form_description_too_long, invalid_form_instance_mode, invalid_form_min_level, invalid_questions, questions_required, too_many_questions, invalid_question_type, question_text_required, question_text_too_long, scale_label_too_long, too_few_options, too_many_options, option_label_required, option_label_too_long, duplicate_option_label, invalid_question_id, invalid_option_id. Returns the Form.';

revoke execute on function private.create_form_impl(text, text, text, integer, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.create_form(text, text, text, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.create_form_impl(text, text, text, integer, jsonb) to authenticated;
grant execute on function public.create_form(text, text, text, integer, jsonb) to authenticated;

-- 4b. update_form -------------------------------------------------------------
create function private.update_form_impl(
  p_form_id     bigint,
  p_title       text,
  p_description text,
  p_min_level   integer,
  p_questions   jsonb
)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title       text;
  v_description text;
  v_questions   jsonb;
  v_current     jsonb;
  v_form        public.forms%rowtype;
begin
  -- 1. Malformed for every caller.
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
  if p_min_level is null or p_min_level not in (0, 1, 2, 3, 5, 6) then
    raise sqlstate 'PT400' using message = 'invalid_form_min_level';
  end if;
  v_questions := private.normalize_form_questions(p_questions, true);

  -- 2. The gate.
  perform private.require_form_writer();

  -- 3. The Form, held against a concurrent answer (FOR SHARE, #1233) and
  -- every other writer.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;

  -- 4. Nothing changed: nothing is written.
  v_current := private.form_questions_snapshot(p_form_id, true);
  if v_form.title = v_title
     and v_form.description is not distinct from v_description
     and v_form.min_level = p_min_level
     and v_current = v_questions then
    return v_form;
  end if;

  -- 5. The questions.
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

  -- 6. The Form itself; its updated_at moves with any edit.
  update public.forms
     set title       = v_title,
         description = v_description,
         min_level   = p_min_level
   where id = p_form_id
  returning * into v_form;

  return v_form;
end;
$$;

comment on function private.update_form_impl(bigint, text, text, integer, jsonb) is
  'R67 (#1232): body of public.update_form. Step 1: PT400 invalid_form (null id), the title, description and Minimum Level reasons of create_form, then private.normalize_form_questions (ids allowed). Step 2: private.require_form_writer (42501 form_manage_forbidden). Step 3: the Form FOR NO KEY UPDATE; PT404 form_not_found. Nothing changed: returns the Form unwritten. Locked (private.form_has_responses): PT409 form_locked unless the Minimum Level is the same and the questions and their options are the same ids in the same order with the same type and required; every question text, scale end label and option label that changes is first kept in form_wording_changes. Unlocked: private.replace_form_questions (PT400 invalid_question_id / invalid_option_id), keeping nothing. Then the title, description and Minimum Level (the last unchanged once locked).';

create function public.update_form(
  p_form_id     bigint,
  p_title       text,
  p_description text,
  p_min_level   integer,
  p_questions   jsonb
)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.update_form_impl(p_form_id, p_title, p_description, p_min_level, p_questions);
$$;

comment on function public.update_form(bigint, text, text, integer, jsonb) is
  'R67 (#1232): BC or the Moderator saves a whole Form -- title, description, Minimum Level and its questions, in create_form''s shape, each kept question and option carrying its id (a question or option without one is new; one not listed goes). The kind is never changed. Before the Form''s first Response anything may change and no earlier wording is kept. From the first Response on only wording: the same Minimum Level and the same questions and options in the same order, with the same types and Obligatoriu, else PT409 form_locked; a question''s text, a scale''s end label or an option''s label changed then is kept in form_wording_changes with its date. The title and the description change at any time and keep nothing. 42501 form_manage_forbidden; PT400 invalid_form and create_form''s reasons; PT404 form_not_found; PT409 form_locked. Returns the Form.';

revoke execute on function private.update_form_impl(bigint, text, text, integer, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.update_form(bigint, text, text, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.update_form_impl(bigint, text, text, integer, jsonb) to authenticated;
grant execute on function public.update_form(bigint, text, text, integer, jsonb) to authenticated;

-- 4c. duplicate_form ----------------------------------------------------------
create function private.duplicate_form_impl(p_form_id bigint)
returns public.forms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor  uuid;
  v_source public.forms%rowtype;
  v_form   public.forms%rowtype;
begin
  -- 1. Malformed for every caller.
  if p_form_id is null then
    raise sqlstate 'PT400' using message = 'invalid_form';
  end if;

  -- 2. The gate.
  v_actor := private.require_form_writer();

  -- 3. The source, held for share: its questions are read whole, never
  -- halfway through an update_form.
  select * into v_source
    from public.forms as form
   where form.id = p_form_id
     for share;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;

  -- 4. Write: a new Form with the same questions and no wording history.
  insert into public.forms (title, description, instance_mode, min_level, created_by)
  values (v_source.title, v_source.description, v_source.instance_mode, v_source.min_level, v_actor)
  returning * into v_form;

  perform private.replace_form_questions(v_form.id, private.form_questions_snapshot(p_form_id, false));

  if v_form.instance_mode = 'single' then
    insert into public.form_instances (form_id) values (v_form.id);
  end if;

  return v_form;
end;
$$;

comment on function private.duplicate_form_impl(bigint) is
  'R67 (#1232): body of public.duplicate_form. PT400 invalid_form; 42501 form_manage_forbidden; the source FOR SHARE; PT404 form_not_found. Writes a new, active Form with the source''s title, description, kind, Minimum Level, questions and options, created_by = the caller, no wording history, and for a single Form its own instance.';

create function public.duplicate_form(p_form_id bigint)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.duplicate_form_impl(p_form_id);
$$;

comment on function public.duplicate_form(bigint) is
  'R67 decision 10 (#1232): Duplică -- BC or the Moderator copies a Form, archived or locked ones included, into a new unlocked Form with the same title, description, kind, Minimum Level and questions, to ask something different. Copies no instance, Response or earlier wording; a single copy gets its own instance. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found. Returns the new Form.';

revoke execute on function private.duplicate_form_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.duplicate_form(bigint) from public, anon, authenticated, service_role;
grant execute on function private.duplicate_form_impl(bigint) to authenticated;
grant execute on function public.duplicate_form(bigint) to authenticated;

-- 4d. archive_form / unarchive_form ------------------------------------------
create function private.archive_form_impl(p_form_id bigint)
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
  perform private.require_form_writer();
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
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
  'R67 (#1232): body of public.archive_form. PT400 invalid_form; 42501 form_manage_forbidden; the Form FOR NO KEY UPDATE; PT404 form_not_found; PT409 form_archived. Sets archived_at and writes nothing else.';

create function public.archive_form(p_form_id bigint)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.archive_form_impl(p_form_id);
$$;

comment on function public.archive_form(bigint) is
  'R67 decision 11 (#1232): Arhivează -- BC or the Moderator takes a Form out of the pickers and out of every list below level 6. Its instances, placements and Responses stay as they are. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found; PT409 form_archived. Returns the Form.';

revoke execute on function private.archive_form_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.archive_form(bigint) from public, anon, authenticated, service_role;
grant execute on function private.archive_form_impl(bigint) to authenticated;
grant execute on function public.archive_form(bigint) to authenticated;

create function private.unarchive_form_impl(p_form_id bigint)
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
  perform private.require_form_writer();
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  if v_form.archived_at is null then
    raise sqlstate 'PT409' using message = 'form_not_archived';
  end if;
  update public.forms set archived_at = null where id = p_form_id
  returning * into v_form;
  return v_form;
end;
$$;

comment on function private.unarchive_form_impl(bigint) is
  'R67 (#1232): body of public.unarchive_form. PT400 invalid_form; 42501 form_manage_forbidden; the Form FOR NO KEY UPDATE; PT404 form_not_found; PT409 form_not_archived. Clears archived_at.';

create function public.unarchive_form(p_form_id bigint)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.unarchive_form_impl(p_form_id);
$$;

comment on function public.unarchive_form(bigint) is
  'R67 (#1232): BC or the Moderator brings an archived Form back to the pickers. 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found; PT409 form_not_archived. Returns the Form.';

revoke execute on function private.unarchive_form_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.unarchive_form(bigint) from public, anon, authenticated, service_role;
grant execute on function private.unarchive_form_impl(bigint) to authenticated;
grant execute on function public.unarchive_form(bigint) to authenticated;

-- 4e. delete_form -------------------------------------------------------------
create function private.delete_form_impl(p_form_id bigint)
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
  perform private.require_form_writer();
  -- FOR UPDATE: the row itself is deleted, and an answer or a placing in
  -- flight (FOR SHARE) is waited for and then seen.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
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
  'R67 (#1232): body of public.delete_form. PT400 invalid_form; 42501 form_manage_forbidden; the Form FOR UPDATE; PT404 form_not_found; PT409 form_has_responses (private.form_has_responses), then form_in_use (private.form_in_use). Deletes its instances and the Form; questions, options and wording history cascade.';

create function public.delete_form(p_form_id bigint)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.delete_form_impl(p_form_id);
$$;

comment on function public.delete_form(bigint) is
  'R67 decision 11 (#1232): Șterge -- BC or the Moderator deletes a Form for good, with its questions and its instances. Only a Form nobody has answered (else PT409 form_has_responses; a Member who sent a Response has history, R59) and that no item carries (else PT409 form_in_use: take it off first). 42501 form_manage_forbidden; PT400 invalid_form; PT404 form_not_found. Returns the deleted Form.';

revoke execute on function private.delete_form_impl(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.delete_form(bigint) from public, anon, authenticated, service_role;
grant execute on function private.delete_form_impl(bigint) to authenticated;
grant execute on function public.delete_form(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. BC's read of each Form's state.
-- ---------------------------------------------------------------------------
create function private.form_states_impl()
returns table (form_id bigint, locked boolean, in_use boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select form.id, private.form_has_responses(form.id), private.form_in_use(form.id)
    from public.forms as form
   where (select public.auth_is_member())
     and (select private.caller_level()) >= 6
   order by form.id;
$$;

comment on function private.form_states_impl() is
  'R67 (#1232): body of public.form_states. Rows only for organization claims and live level >= 6.';

create function public.form_states()
returns table (form_id bigint, locked boolean, in_use boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.form_states_impl();
$$;

comment on function public.form_states()  is
  'R67 (#1232): for BC and the Moderator, one row per Form: locked (it has a Response, so update_form takes only wording and delete_form refuses) and in_use (an item carries one of its instances, so delete_form refuses). No row for anyone else: below BC nothing tells a Form''s use across its instances (decision 4).';

revoke execute on function private.form_states_impl() from public, anon, authenticated, service_role;
revoke execute on function public.form_states() from public, anon, authenticated, service_role;
grant execute on function private.form_states_impl() to authenticated;
grant execute on function public.form_states() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. delete_group and the Form Instances of a subtree.
-- ---------------------------------------------------------------------------
-- form_instances.group_id names the Group of the item an instance was placed
-- on and is kept after the instance closes, so a Group holding one cannot go:
-- without this its delete passes the empty check and then fails the foreign
-- key (23503). Both bodies are rebuilt from their latest definitions
-- (group_delete_summary: 20261031212054_protected_groups_never_archived.sql;
-- delete_group_impl: 20261101110406_delete_group_naming_lock.sql); only the
-- form_instances count and the check that reads it are new. #1233, which
-- places the first Group-bound instances, may decide to remove them instead.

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
    -- #1129: one definition of the protected set, shared with archive_group.
    'protected',         private.is_protected_group(p_group_id));
$function$;

comment on function private.group_delete_summary(bigint) is
  '#1017: what a Group''s subtree holds, for group_delete_preview and delete_group. Counts Child Groups (subgroups, the Group itself excluded), distinct roster Members, Tasks, Tasks still holding Task Points, the net points and the Members holding them, Events, Announcements, Campaigns, Applications (every status), Completed-work Requests not yet turned into a Task and Form Instances placed on its items, closed ones included (#1232); protected is private.is_protected_group (#1129): true when the subtree contains the Organization Group, an Automatic-Membership Group, or the Group named by org_settings board_group_id or adunarea_generala_group_id. Granted to nobody.';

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
    or (v_summary ->> 'requests')::integer > 0)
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
  '#1017 (ruling R38): body of public.delete_group. PT400 invalid_delete_mode unless p_mode is everything or empty (before any gate). Then the two naming settings (board_group_id, adunarea_generala_group_id) FOR SHARE, so a Group named board or AG while the delete runs is protected or the naming waits (#1176). Locks the Group FOR NO KEY UPDATE (42501 group_manage_forbidden if unknown), then private.require_group_remover (archive_group''s authority), then every Group below it FOR NO KEY UPDATE in id order. PT409 group_protected when the subtree holds the Organization Group, an Automatic-Membership Group or the Group named by org_settings board_group_id / adunarea_generala_group_id. PT409 group_has_form_instances (the summary in DETAIL), in either mode, when the subtree holds a Form Instance (#1232): its Responses outlive their item. Mode empty: PT409 group_not_empty (the summary in DETAIL) when the subtree holds a Child Group, Task, Event, Announcement, Campaign, Application or Completed-work Request -- roster rows do not count and go with the Group, and nothing but the Group rows is deleted, so content added after the check fails the delete (23503). Mode everything: 42501 task_evaluate_forbidden unless the caller may evaluate every Task that still holds points (reopen_task''s rule; below level 6 that excludes archived Groups); the subtree''s Tasks locked in id order and removed through private.delete_tasks_effect (every award reversed first), then its Completed-work Requests, Events (RSVPs cascade), Announcements (reads cascade), Campaigns, the Notifications about each of them, and the Groups (roster rows and Applications cascade); one system Notification per Member whose points were reversed. Returns private.group_delete_summary as it stood, plus mode and points_reversed (the net change).';
