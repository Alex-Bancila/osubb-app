# Required Termen (R71) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** every Announcement and Deal carries a Termen; the ones without one today get their publish moment + 7 days.

**Architecture:** one migration (backfill, `not null` + default, guard reason, three Event writers rebuilt with an all-day Termen of `ends_at`); the two compose schemas and forms require the field; seed, glossary and status follow.

**Tech Stack:** Supabase Postgres + pgTAP; React + zod + vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-required-termen-design.md`

## Global Constraints

- Reason string `announcement_deadline_required`, SQLSTATE `23514`; Romanian copy "Alege termenul."
- Column default `now() + interval '7 days'`; backfill `published_at + interval '7 days'`.
- All-day Event Announcement Termen = `events.ends_at` (exclusive midnight after the last day).
- Bodies rebuilt from `main`'s latest: `create_event` (`20261203011827_event_presence.sql`), `approve_event_impl` (`20261203031559_event_presence_points.sql`), `sync_event_announcement` (`20261213001500_bce_osubb_wide_items.sql`), `guard_announcement_settings` (`20261124164911_double_text_limits.sql`).
- DB gates run on an isolated stack (another session shares `osubb-app`).

## Review Focus

- An edit of an old (backfilled, already expired) Announcement keeps its Termen: the update path must not judge `deadline_in_past`. Covered by the existing update-not-judged test.
- A pending OSUBB-wide all-day Event approved later gets `ends_at`, not null: pgTAP in `all_day_events.test.sql`.
- Editing a timed Event to all-day moves its Announcement's Termen to `ends_at`: pgTAP in `all_day_events.test.sql`.
- An edit form opened on an Announcement whose Termen has passed still saves when the Termen is untouched: existing edit-sheet behaviour, unchanged.
- A Deal sent with `deadline: null` is refused by the schema before the server: vitest in `deal.test.ts`.

---

### Task 1: Server

**Files:** Create `supabase/migrations/<ts>_required_announcement_termen.sql`; modify `supabase/tests/announcement_deadline.test.sql`, `supabase/tests/all_day_events.test.sql`, any suite asserting a null Termen; `supabase/seed.sql`.

- [ ] Write failing pgTAP: insert with `deadline => null` throws `23514 announcement_deadline_required`; update to null throws the same; insert leaving the column out stores `now() + 7 days`; `attnotnull` on `announcements.deadline`; all-day create / approve / edit → Announcement `deadline = ends_at`.
- [ ] Migration: backfill, `set default`, `set not null`, guard (`if new.deadline is null then raise ...` before the past check), three Event writers with `case when all_day then ends_at else starts_at end`, column comment.
- [ ] Seed: the two `null` Termene become `now() + interval '2 days'` and `now() - interval '1 day'`.
- [ ] Isolated stack: `db reset`, `test db` green; fix suites that assumed a null Termen.
- [ ] `gen:types` against the isolated stack; commit.

### Task 2: Frontend

**Files:** `app/src/lib/schemas/announcement.ts`, `deal.ts` (+ tests), `app/src/lib/command-reasons.ts` (+ test), `AnnouncementFields.tsx`, `DealFormSheet.tsx` (+ tests), `queries/*` types where `deadline: string | null` is a write type.

- [ ] Failing vitest: each schema maps `deadline: null` to `deadline: announcement_deadline_required`; `reasonCopy('announcement_deadline_required')` is "Alege termenul."; each form's label reads "Termen — ora României" and the picker is `required`.
- [ ] Implement; label drops "(opțional)", picker gets `required`.
- [ ] typecheck, lint, the touched vitest files; commit.

### Task 3: Docs and gates

- [ ] `CONTEXT.md` (Announcement, OSUBB Deal, R63 line), `CLAUDE.md` status line.
- [ ] `scripts/check-local-ci.sh` on the isolated stack, then full vitest alone; open PR `Closes` none (no issue) with the spec linked.
