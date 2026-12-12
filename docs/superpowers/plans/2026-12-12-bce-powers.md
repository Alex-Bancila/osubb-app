# BCE powers (ruling R68) — plan and issue drafts

Spec: `docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md`. Two issues, two PRs, built in order in one worktree: Part 1 lands first, Part 2 branches from `main` after it.

## Part 1 — BCE runs the Groups below their own (spec points 1–9)

### Backend (one migration, dated after the newest on `main`)

1. `private.in_bce_reach(p_group_id, p_actor, p_include_self)` — predicate: live level ≥ 5 and a `manager`/`responsible` roster row on a Group of the target's `path` (the target itself only with `p_include_self`).
2. `private.require_bce_reach(p_group_id, p_include_self)` — the locking gate: active Member, Profile `for share`, level ≥ 5, the deciding roster rows `for share`, `42501 group_manage_forbidden` for every refusal. No grant back.
3. Each Group command keeps its current gate and falls back to the Reach only when it refuses (`exception when insufficient_privilege`), remembering whether the Reach admitted the caller:
   - `create_group_impl`: parent tier → `require_bce_reach(parent, include_self)`; the private-under-public refusal admits a Reach caller.
   - `update_group_impl`, `set_group_role_impl` (both tiers, root Groups excluded), `require_group_remover` (delete and both previews), `archive_group_impl`, `unarchive_group_impl` (status-free, as today).
4. Rank protection when the Reach admitted the caller: `set_group_role` refuses removing or demoting a `manager`/`responsible` whose live level ≥ 5 (`42501 group_leader_protected`); archive, delete and their previews refuse a subtree where someone other than the caller at level ≥ 5 holds a position (`PT409 group_has_senior_leaders`).
5. `public.set_group_private(p_group_id, p_is_private)` + `_impl`: level ≥ 6 or the Reach; `update_group_structure`'s privacy rules and cascade (private parent, Organization, Applications off and withdrawn, repeat until stable). `update_group_structure` is unchanged.
6. Grants per conventions §4; `tracker_grants.test.sql` pin; `docs/backend/conventions.md` §3 and §10; `app/src/lib/command-reasons.ts` for the two new reasons.

### Tests

New `supabase/tests/bce_child_group_powers.test.sql` (fixture prefix `68000000-`): a Department with a BC Manager, two BCE Responsibles, a Voluntar Responsible; a Child and a grandchild. One assertion per point and persona, the protections, the privacy switch both ways and its refusals, stale-token and claimless refusals. Mutation: revert the Reach level check and the target-rank check.

### Frontend

`app/src/queries/groups-admin.ts` permissions learn the Reach (viewer rank from `my_capabilities().see_leadership`, positions from the roster already loaded); the Create Group dialog offers "Grup privat" to a Reach viewer; the settings sheet gets the privacy switch with a confirmation; removal/demotion hidden for a holder at BCE rank or above; the two new reasons in Romanian.

## Part 2 — OSUBB-wide Events and Announcements (spec points 10–15)

### Backend (one migration)

- `private.stamp_approval`: the BC exemption reads level ≥ 5.
- `private.can_manage_event`, `create_event_impl`, `update_event_impl`: an Organization Event is managed by its creator or level ≥ 5; `delete_event` keeps creator or level ≥ 6 for an Organization Event.
- `private.can_manage_announcement`: Organization Group → creator or level ≥ 5; delete keeps creator or level ≥ 6; `guard_announcement_pin` reads level ≥ 5.
- Form answers: `form_instance_reader_ids`, `form_instance_view_impl`, `form_instance_list_impl`, `send_form_response_impl` (where it reads the reader rule): an Organization item's separate instance is read at level ≥ 5; single-instance stays level ≥ 6.
- Presence: `give_presence_code_impl`, `presence_points_outcomes`, `apply_event_presence` follow `can_manage_event`.
- Approval deciders (`approval_decider`, `approval_requests`, `request_approval` recipients) unchanged.

### Tests

New `supabase/tests/bce_osubb_wide_items.test.sql` (prefix `68100000-`), plus updates where existing suites assert the old BC-only rule.

### Frontend

`queries/event-edit.ts`, `event-creation.ts`, `event-presence.ts`, the announcement edit/pin/delete gates and the Form answers views read the new rule (`seeLeadership` is BCE and up).

---

## Issue draft A (filed as #1267)

**Title:** R68 part 1: BCE runs the Groups below their own

**Labels:** enhancement, backend, frontend, page-grupuri, page-administrare

**Body:**

## Goal

A BCE member who holds a Group Manager or Group Responsible position gets the Group Manager's structural powers in every Group **below** the one where they hold it (ruling R68, spec `docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md`, points 1–9).

## What to build

- Appoint Group Responsibles and Group Managers in Child Groups; remove or demote only holders below BCE rank.
- Create Child Groups under their own Group or below it, private under a public parent included.
- Edit the operational settings of, archive, unarchive and delete Child Groups, unless another member at BCE rank or above holds a position in that subtree.
- Switch a Child Group between private and public (`public.set_group_private`), with a confirmation in the page.
- The Group they hold the position on stays with its Group Managers and BC; structure (category, Cup, Automatic Membership, colour, short name, Organization marker) stays BC-only; no new Notifications.

## Why

BCE members run their Department's projects day to day but must ask the Vicepreședinte or BC for every Child Group, appointment and setting.

## Acceptance criteria

- [ ] Every point 1–9 behaves as the spec says for a BCE Group Responsible and a BCE Group Manager.
- [ ] A Group Responsible below BCE rank gains nothing.
- [ ] The rank protections refuse with their named reasons.
- [ ] Administrare → Grupuri shows each new control only to a viewer allowed to use it.

## Required tests

`supabase/tests/bce_child_group_powers.test.sql`, the grants pin, and the page tests for the permissions; a mutation of the Reach level check and of the target-rank check fails a named assertion.

## Blocked by

None — can start immediately.

## Issue draft B (filed as #1268)

**Title:** R68 part 2: BCE manages every OSUBB-wide Event and Announcement

**Labels:** enhancement, backend, frontend, page-calendar, page-anunturi

**Body:**

## Goal

Every BCE member publishes OSUBB-wide Events and Announcements without approval, and manages every one on the Organization Group (ruling R68, spec points 10–15).

## What to build

- R49's exemption from approval reads BCE and up; deciding approval requests stays BC's.
- Organization Group Events: create, edit, attach a Form, presence code and points, cancel; delete only their own.
- Organization Group Announcements: publish, edit, attach a Form, delete only their own; pin and unpin every OSUBB-wide Announcement they can edit.
- Read the separate-instance Form answers of every OSUBB-wide item; single-instance answers stay BC-only.
- An organisation-Audience Announcement on another Group stays that Group's to edit.

## Why

BCE organizes most OSUBB-wide activity, yet every edit sends a published item back to BC for approval and hides it until then.

## Acceptance criteria

- [ ] Points 10–15 behave as the spec says; below BCE nothing changes.
- [ ] A BC member's Event edited by a BCE member stays published.
- [ ] Single-instance Form answers stay BC-only.

## Required tests

`supabase/tests/bce_osubb_wide_items.test.sql` and the updated suites that asserted the BC-only rule; page tests for the edit, pin and answers gates.

## Blocked by

None — can start immediately (it touches no function part 1 changes; it is built second only because one worktree builds both).
