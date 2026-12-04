-- #1231: a Form's kind changes until the Form is placed or answered, and BC reads where each Form is placed.
--
-- R67 follow-ups from the product owner's hands-on pass (2026-12-04), two
-- changes to section A of
-- docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md:
--
--   1. Decision 5 fixed the kind at creation, so a copy made with Duplică
--      kept its source's kind for good. The kind now changes through
--      update_form (a trailing p_instance_mode; null leaves it as it is)
--      while the Form is "never placed": no Response on any of its instances
--      (private.form_has_responses) and no item carrying any of them
--      (private.form_in_use). A fresh Form and a copy both qualify. Otherwise
--      PT409 form_kind_locked.
--   2. form_states names the items carrying each Form (places), so Formulare
--      says where a Form is placed rather than in how many locuri.
--
-- Both pairs are dropped and recreated (a new parameter, a new column), each
-- rebuilt from main's latest definition in 20261202135150_forms.sql; only the
-- kind and places are new. Installed clients calling update_form with five
-- arguments reach the same function: the sixth defaults to null.

-- ---------------------------------------------------------------------------
-- 1. update_form takes the kind.
-- ---------------------------------------------------------------------------
drop function public.update_form(bigint, text, text, integer, jsonb);
drop function private.update_form_impl(bigint, text, text, integer, jsonb);

create function private.update_form_impl(
  p_form_id       bigint,
  p_title         text,
  p_description   text,
  p_min_level     integer,
  p_questions     jsonb,
  p_instance_mode text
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
  v_mode        text;
  v_form        public.forms%rowtype;
begin
  -- 1. Malformed for every caller. A null kind is no change.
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

  -- 2. The gate.
  perform private.require_form_writer();

  -- 3. The Form, held against a concurrent answer (FOR SHARE, #1233) and
  -- every other writer. It is also what serializes a change of kind with a
  -- placing: private.place_announcement_form, private.place_resource_form and
  -- private.apply_event_presence each hold the Form FOR SHARE before they
  -- read its kind, and FOR SHARE conflicts with this FOR NO KEY UPDATE. A
  -- placing that came first makes this wait and then see its item
  -- (form_kind_locked below); a change of kind that came first makes the
  -- placing wait, and its locking read returns the row as committed, with
  -- the new kind, so no placing lands on an instance of the old kind. FOR NO
  -- KEY UPDATE, not FOR UPDATE: a new instance's foreign key takes FOR KEY
  -- SHARE on this row, which it lets through.
  select * into v_form
    from public.forms as form
   where form.id = p_form_id
     for no key update;
  if not found then
    raise sqlstate 'PT404' using message = 'form_not_found';
  end if;
  v_mode := coalesce(p_instance_mode, v_form.instance_mode);

  -- 4. Nothing changed: nothing is written.
  v_current := private.form_questions_snapshot(p_form_id, true);
  if v_form.title = v_title
     and v_form.description is not distinct from v_description
     and v_form.min_level = p_min_level
     and v_form.instance_mode = v_mode
     and v_current = v_questions then
    return v_form;
  end if;

  -- 5. The kind, only while the Form has never been placed: no Response on
  -- any instance and no item carrying one, both read under the lock above.
  -- Its instances are then all unused -- a single Form's one instance, or the
  -- closed separate ones an item left behind -- so they go, as delete_form
  -- deletes them, and a single Form gets its one instance, as create_form
  -- makes it.
  if v_mode <> v_form.instance_mode then
    if private.form_has_responses(p_form_id) or private.form_in_use(p_form_id) then
      raise sqlstate 'PT409' using message = 'form_kind_locked';
    end if;
    delete from public.form_instances where form_id = p_form_id;
    if v_mode = 'single' then
      insert into public.form_instances (form_id) values (p_form_id);
    end if;
  end if;

  -- 6. The questions.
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

  -- 7. The Form itself; its updated_at moves with any edit.
  update public.forms
     set title         = v_title,
         description   = v_description,
         min_level     = p_min_level,
         instance_mode = v_mode
   where id = p_form_id
  returning * into v_form;

  return v_form;
end;
$$;

comment on function private.update_form_impl(bigint, text, text, integer, jsonb, text) is
  'R67 (#1232, #1231): body of public.update_form. Step 1: PT400 invalid_form (null id), the title, description and Minimum Level reasons of create_form, invalid_form_instance_mode (a kind other than separate, single or null), then private.normalize_form_questions (ids allowed). Step 2: private.require_form_writer (42501 form_manage_forbidden). Step 3: the Form FOR NO KEY UPDATE, which also serializes a change of kind with a placing (every placing holds the Form FOR SHARE); PT404 form_not_found. Nothing changed (the kind included; null is the stored kind): returns the Form unwritten. A new kind: PT409 form_kind_locked while the Form has a Response (private.form_has_responses) or an item carries one of its instances (private.form_in_use); else its unused instances are deleted and a single Form gets its one instance. Locked (private.form_has_responses): PT409 form_locked unless the Minimum Level is the same and the questions and their options are the same ids in the same order with the same type and required; every question text, scale end label and option label that changes is first kept in form_wording_changes. Unlocked: private.replace_form_questions (PT400 invalid_question_id / invalid_option_id), keeping nothing. Then the title, description, Minimum Level (the last unchanged once locked) and kind.';

create function public.update_form(
  p_form_id       bigint,
  p_title         text,
  p_description   text,
  p_min_level     integer,
  p_questions     jsonb,
  p_instance_mode text default null
)
returns public.forms
language sql
security invoker
set search_path = ''
as $$
  select * from private.update_form_impl(p_form_id, p_title, p_description, p_min_level, p_questions, p_instance_mode);
$$;

comment on function public.update_form(bigint, text, text, integer, jsonb, text) is
  'R67 (#1232, #1231): BC or the Moderator saves a whole Form -- title, description, Minimum Level, its questions in create_form''s shape (each kept question and option carrying its id; a question or option without one is new; one not listed goes) and, optionally, its kind (p_instance_mode: separate or single; null or left out keeps it). The kind changes only while the Form has never been placed: no Response and no item carrying one of its instances, else PT409 form_kind_locked; a Form made single gets its one instance, and its unused instances go. Before the Form''s first Response anything else may change and no earlier wording is kept. From the first Response on only wording: the same Minimum Level and the same questions and options in the same order, with the same types and Obligatoriu, else PT409 form_locked; a question''s text, a scale''s end label or an option''s label changed then is kept in form_wording_changes with its date. The title and the description change at any time and keep nothing. 42501 form_manage_forbidden; PT400 invalid_form, invalid_form_instance_mode and create_form''s reasons; PT404 form_not_found; PT409 form_kind_locked, form_locked. Returns the Form.';

revoke execute on function private.update_form_impl(bigint, text, text, integer, jsonb, text) from public, anon, authenticated, service_role;
revoke execute on function public.update_form(bigint, text, text, integer, jsonb, text) from public, anon, authenticated, service_role;
grant execute on function private.update_form_impl(bigint, text, text, integer, jsonb, text) to authenticated;
grant execute on function public.update_form(bigint, text, text, integer, jsonb, text) to authenticated;

comment on column public.forms.instance_mode is
  'R67 decision 5: separate (Răspunsuri separate pe fiecare loc: every placement gets its own Form Instance) or single (Un singur set de răspunsuri · doar BC: one instance wherever it is placed, read only by BC and the Moderator). Set by create_form; changed by update_form only while the Form has never been placed -- no Response and no item carrying one of its instances (#1231) --, else PT409 form_kind_locked.';

-- ---------------------------------------------------------------------------
-- 2. form_states names where each Form is placed.
-- ---------------------------------------------------------------------------
drop function public.form_states();
drop function private.form_states_impl();

create function private.form_states_impl()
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
     and (select private.caller_level()) >= 6
   order by form.id;
$$;

comment on function private.form_states_impl() is
  'R67 (#1232, #1231): body of public.form_states. Rows only for organization claims and live level >= 6. places is read once for every Form: the Announcements, Resources and Events'' Presence pointing at one of its instances.';

create function public.form_states()
returns table (form_id bigint, locked boolean, in_use boolean, places jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.form_states_impl();
$$;

comment on function public.form_states() is
  'R67 (#1232, #1231): for BC and the Moderator, one row per Form: locked (it has a Response, so update_form takes only wording and delete_form refuses), in_use (an item carries one of its instances, so delete_form refuses; with locked, the kind no longer changes) and places, the items carrying it now, newest first -- a JSON array of {kind: announcement, resource or event; id; title; group_id}, empty when nothing does. A closed instance has no item and is in none. No row for anyone else: below BC nothing tells a Form''s use across its instances (decision 4).';

revoke execute on function private.form_states_impl() from public, anon, authenticated, service_role;
revoke execute on function public.form_states() from public, anon, authenticated, service_role;
grant execute on function private.form_states_impl() to authenticated;
grant execute on function public.form_states() to authenticated;
