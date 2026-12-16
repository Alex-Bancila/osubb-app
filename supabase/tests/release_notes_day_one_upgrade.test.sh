#!/usr/bin/env bash
# R73 (decision 13): replay the release_notes migration's day one (the
# statements between its "day one: begin" and "day one: end" markers) inside
# one rollback transaction. Every Member who exists gets a record at the
# 7 December 2026 Release; a Member who already has one keeps it; replaying
# it again changes nothing. A fresh `db reset` runs the migration before any
# Profile exists, so the pgTAP suite alone could not tell the insert apart
# from seed.sql's.
set -euo pipefail
migration=$(printf '%s\n' supabase/migrations/*_release_notes.sql)
db_container="${SUPABASE_DB_CONTAINER:-supabase_db_osubb-app}"

day_one() { sed -n '/^-- day one: begin$/,/^-- day one: end$/p' "$migration"; }
if ! day_one | grep -q '^insert into public\.release_note_reads '; then
  echo 'The day-one insert was not found in the migration' >&2; exit 1
fi
{
  cat <<'SQL'
begin;
-- A database as it stood before the migration: no record, except one this
-- harness plants to prove an existing record is kept.
delete from public.release_note_reads;
insert into public.release_note_reads (member_id, seen_through)
select id, '2026-12-15T10:00Z' from public.profiles order by id limit 1;
SQL
  day_one
  day_one
  cat <<'SQL'
do $check$
declare
  v_profiles bigint := (select count(*) from public.profiles);
  v_records  bigint := (select count(*) from public.release_note_reads);
  v_day_one  bigint := (select count(*) from public.release_note_reads
                         where seen_through = '2026-12-04T17:22:22+02:00'::timestamptz);
begin
  if v_profiles < 2 then
    raise exception 'the harness needs at least two Profiles (the demo seed), found %', v_profiles;
  end if;
  if v_records <> v_profiles then
    raise exception 'day one gave % records for % Profiles', v_records, v_profiles;
  end if;
  if v_day_one <> v_profiles - 1 then
    raise exception 'day one put % records at the 7 December Release, expected %', v_day_one, v_profiles - 1;
  end if;
  if not exists (select 1 from public.release_note_reads
                  where seen_through = '2026-12-15T10:00Z'::timestamptz) then
    raise exception 'day one moved an existing record';
  end if;
end $check$;
rollback;
SQL
} | docker exec -i "$db_container" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -q
echo "Release Notes day one: every Member gets a record at the 7 December 2026 Release, an existing record is kept, and a second run changes nothing."
