#!/usr/bin/env bash
# R71: replay the required_announcement_termen migration's move (the
# statements between its "move: begin" and "move: end" markers) inside one
# rollback transaction, over a database as it stood before: the column
# nullable, an Announcement and a Deal without a Termen, one with a Termen.
# Afterwards each row without a Termen has its publish moment + 7 days, the
# one with a Termen keeps it, and the column is not null with its default.
set -euo pipefail
migration=$(printf '%s\n' supabase/migrations/*_required_announcement_termen.sql)
db_container="${SUPABASE_DB_CONTAINER:-supabase_db_osubb-app}"

move() { sed -n '/^-- move: begin$/,/^-- move: end$/p' "$migration"; }
if ! move | grep -q '^   set deadline = published_at + interval '"'"'7 days'"'"'$'; then
  echo 'The move was not found in the migration' >&2; exit 1
fi
{
  cat <<'SQL'
begin;
-- Before the migration: no default, nullable, and no guard naming the rule.
alter table public.announcements alter column deadline drop default,
                                 alter column deadline drop not null;
alter table public.announcements disable trigger announcements_guard_settings;
insert into public.announcements (title, body, group_id, audience, published_at, deadline)
  select 'Fără termen R71', 'Corp.', grp.id, 'org', '2026-12-01 10:00+00', null
    from public.groups as grp where grp.is_organization;
insert into public.announcements (kind, title, body, group_id, audience, published_at, deadline)
  select 'deal', 'Deal fără termen R71', 'Corp.', grp.id, 'org', '2026-11-20 08:30+00', null
    from public.groups as grp where grp.is_organization;
insert into public.announcements (title, body, group_id, audience, published_at, deadline)
  select 'Cu termen R71', 'Corp.', grp.id, 'org', '2026-12-01 10:00+00', '2026-12-03 12:00+00'
    from public.groups as grp where grp.is_organization;
alter table public.announcements enable trigger announcements_guard_settings;
SQL
  move
  cat <<'SQL'
do $check$
declare
  v_column record;
begin
  if (select deadline from public.announcements where title = 'Fără termen R71')
     is distinct from '2026-12-08 10:00+00'::timestamptz then
    raise exception 'the Announcement without a Termen did not get its publish moment + 7 days';
  end if;
  if (select deadline from public.announcements where title = 'Deal fără termen R71')
     is distinct from '2026-11-27 08:30+00'::timestamptz then
    raise exception 'the Deal without a Termen did not get its publish moment + 7 days';
  end if;
  if (select deadline from public.announcements where title = 'Cu termen R71')
     is distinct from '2026-12-03 12:00+00'::timestamptz then
    raise exception 'a Termen the author set was changed';
  end if;
  if exists (select 1 from public.announcements where deadline is null) then
    raise exception 'a row was left without a Termen';
  end if;
  select attr.attnotnull, pg_get_expr(def.adbin, def.adrelid) as expr into v_column
    from pg_attribute as attr
    left join pg_attrdef as def on def.adrelid = attr.attrelid and def.adnum = attr.attnum
   where attr.attrelid = 'public.announcements'::regclass and attr.attname = 'deadline';
  if not v_column.attnotnull or v_column.expr is distinct from '(now() + ''7 days''::interval)' then
    raise exception 'the column is not required with a week''s default: %', row_to_json(v_column);
  end if;
end $check$;
rollback;
SQL
} | docker exec -i "$db_container" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -q
echo "Required Termen (R71): every Announcement and Deal without a Termen gets its publish moment + 7 days, a set Termen is kept, and the column is required with a week's default."
