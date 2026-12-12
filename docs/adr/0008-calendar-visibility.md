# ADR-0008 — Calendar visibility, relevance, and management

- **Status:** Accepted
- **Date:** 2026-09-07
- **Amended:** 2026-09-18 — ADR-0009: an Event is owned by one Group; the `org`/`dept`/`team`/`project` scope and the per-scope management table are read through Group Roles; Minimum Level choices become 0, 3, 5, 6
- **Amended:** 2026-09-20 — ADR-0009 Wave 2 as built: `create_event` takes the owning Group, `update_event` and `cancel_event` join it, and the level-4 Calendar gate is gone (see the ADR-0009 header for the exact signatures)
- **Amended:** 2026-09-20 — the relevant audience of an Event is its Group's Group Audience (Automatic Membership resolved, every Group below included); archiving a Group cancels its future Events
- **Amended:** 2026-09-23 — past Events readable under the same Minimum Level rule; an Event may carry one Campaign; the month view and the Work Filter
- **Amended:** 2026-09-28 — Other OSUBB Events are labelled by their Group's name ("Alt eveniment OSUBB" retired); a deadline Event offers no RSVP
- **Amended:** 2026-09-29 — an Event's RSVPs are read by its managers (the people who may edit or cancel it), no longer by every BCE and above
- **Amended:** 2026-10-11 — an OSUBB-wide Event (one on the Organization Group) by a writer below BC is a **Cerere de aprobare**: pending until a BC member or the Moderator approve it from its own form or reject it with a reason; a pending or rejected Event reads only for its author, BC and the Moderator, takes no RSVP, and the "Eveniment nou" notice (R39) and its Announcement, if asked for, move to the approval; an author's later edit of a decided OSUBB-wide Event asks again. BC and the Moderator publish directly, as before (spec `docs/superpowers/specs/2026-10-11-org-wide-approval-design.md`, ruling R49)
- **Amended:** 2026-10-14 — #1061, #1062 (ruling R53): every content change of an Event notifies its audience and attendees, in one notice per edit; whoever never knew the Event hears that it is new; a Campaign alone notifies nobody; everyone going hears the day before
- **Amended:** 2026-10-14 — #1066 (ruling R57): an Event's Minimum Level may be any Role on the ladder (Voluntar and Voluntar Activ added); the Event's Announcement copies it
- **Amended:** 2026-10-23 — #1096 (ruling R61): every BCE, BC member and the Moderator reads every RSVP on every Event they can read; editing and cancelling stay with the Event's managers
- **Amended:** 2026-10-23 — #1098 (ruling R63): an Event may be **Toată ziua**, stored midnight to midnight in Bucharest; an Event over several days is one bar across them in the month grid and is listed once, under its first day, naming its last; no reader prints an all-day Event's time
- **Amended:** 2026-11-05 — #1150 (#1144, decision 2): an Event's own Announcement follows the Event — an edit moves its Group, Minimum Level and Termen and rewrites its untouched text, a cancellation marks it „Anulat: ”, a deletion deletes it
- **Amended:** 2026-12-04 — a timed Event that has started still takes no RSVP, but it is **under way** until it is over: at its end, or, with no end, at midnight after its day (the end its Presence Code reads, R67). While under way its card says „Evenimentul e în desfășurare.” („a început” with no end) instead of „a avut loc”, and Acasă's Urmează keeps it, marked „În desfășurare”
- **Amended:** 2026-12-12 — #1268 (ruling R68 part 2): every BCE member manages every Organization Group Event they can read, as BC does — edits, cancels, sets up its Presence, shows its code, sets its points and reads its separate Form's answers — and publishes one without a Cerere de aprobare; deleting another author's for good stays BC's and the Moderator's (`event_delete_forbidden`), and BC and the Moderator still receive no presence points. Spec `docs/superpowers/specs/2026-12-12-bce-child-group-powers-design.md`, points 10–12
- **Deciders:** Alex Băncilă + team
- **Supersedes:** —
- **Superseded by:** —
- **Related:** ADR-0001, ADR-0003, ADR-0007, `CONTEXT.md`

> **Amended 2026-09-18 by ADR-0009.** Event Scope is the owning Group; organization-wide Events belong to the Organization Group. Read the Event management table as: a Group's Managers and Responsibles, and its ancestors', manage its Events; anyone holding a Group Role may create an Organization Group Event, which only its creator or BC/Moderator edits. `create_event`, `update_event`, and `cancel_event` enforce these Group rules; update and cancellation preserve the creator-only Organization Event rule with BC/Moderator override. "Responsible+" (level 4) is retired as a Minimum Level choice. Visibility, relevance, RSVP, capacity, and notification rules stand, with "the member's Departments, Teams, and Projects" read as "the member's Groups".

> **Amended 2026-09-20 — the enforced shape.** `events_min_level_ck` now admits only `{0, 3, 5, 6}`, and the rows that stood at 4 were moved **up** to 5, never down. An Event's Minimum Level may not fall below its Group's, and a creator may not set one above their own Level. No Calendar command reads a level-4 rank any more; `events` carries a read policy and no client write policy at all, so `create_event`, `update_event`, and `cancel_event` are the only ways in. Wave 3 removed the old scope enum and derived columns; `events.group_id` is the sole Origin.

## Context

The first Calendar implementation uses scope mainly as a visibility boundary and grants every level-4 coordinator the same write authority. OSUBB instead needs members to discover activities across the organization while preserving AG/leadership restrictions, making their own groups easier to scan, and limiting event management to the correct Origin managers.

This ADR defines the target Calendar behavior. Capacity remains informational; waitlists, QR attendance, and hard admission limits remain out of scope.

## Visibility

Every active OSUBB member, including a Recrut, may read every **future** Event whose Minimum Level they satisfy, regardless of Event scope. Future means `starts_at >= current instant`. Ordinary members do not receive past Events in this phase.

Minimum Level is selected from these organization concepts:

| Choice              | Required role level |
| ------------------- | ------------------: |
| Everyone            |                   0 |
| Voluntar+           |                   1 |
| Voluntar Activ+     |                   2 |
| AG / Voting Member+ |                   3 |
| BCE+                |                   5 |
| BC+                 |                   6 |

"Responsible+" (level 4) is retired as a Minimum Level choice — see the 2026-09-20 amendment above. Since ruling R57 (2026-10-14) `events_min_level_ck` admits `{0, 1, 2, 3, 5, 6}`: Voluntar+ and Voluntar Activ+ were added so that an organisation-wide Event can require at least the Voluntar Role.

An Event creator cannot choose a Minimum Level above their own organizational level. Moderator retains global override.

Scope identifies Event ownership and relevance, not ordinary-member secrecy:

- `org` — organization-wide;
- `dept` — one Department;
- `team` — one Department Team or Independent Team;
- `project` — one Project.

The schema enforces the valid foreign-key combination for each scope.

## Relevance ordering

The frontend presents two chronological groups:

1. **Primary:** organization Events and Events from the member's Departments, Teams, and Projects.
2. **Other OSUBB Events:** visible Events from scopes the member does not belong to, rendered in a visually neutral gray treatment.

Within each group, Events are ordered by their exact instant. Department-linked Events use the official Department color. Organization, Project, and Independent-Team Events use OSUBB red plus a textual scope label. Color is never the only cue.

When a member answers **Vin** to an Event in the second group, it moves into the primary group and receives its normal context treatment. Answering **Nu vin** moves it back. RSVP does not change authorization or membership.

## RSVP and capacity

An active member may answer `going` or `declined` for any Event they can read. The server derives the member from `auth.uid()`, revalidates visibility, and upserts only that member's Attendance row atomically. A member never writes `checked_in`.

Capacity is displayed as information. It does not block RSVP and does not create a waitlist.

## Event management

Event creation, editing, and cancellation use server commands with the actor derived from `auth.uid()`.

- **Organization Event:** any Responsible+ may create it; only its creator or BC/Moderator may edit or cancel it.
- **Department Event:** local BCE, BC, or Moderator.
- **Department-Team Event:** BCE from the parent Department, BC, or Moderator.
- **Independent-Team Event:** any active member of that Team.
- **Project Event:** Project lead or Project Responsible.
- **Global override:** BC or Moderator.

The command derives a Team's Department rather than trusting a client-supplied Department. Project and Team managers must hold an active membership. Unsupported or inconsistent scope relationships are rejected.

Cancellation requires a nonblank reason and preserves Event and audit history. Deletion is not a public v1 operation.

## Important-change notifications

An edit is important when it changes date/time, location, scope, Minimum Level, or cancellation state. Important changes create targeted in-app notifications for the Event's relevant audience and current attendees. Text/description and capacity edits do not fan out. _(Amended 2026-10-14, ruling R53: every content change fans out, in one notice per edit — see the amendment below.)_

Members outside the Event Origin may discover it in the gray group, but that visibility alone never subscribes them to unsolicited notifications. An actor never receives an echo of their own action.

Member Web Push delivery is a later architecture decision. Calendar commands write the same deduplicated in-app notification model regardless of the future transport.

## Consequences

- Scope-specific RLS helpers and commands replace the legacy level-4 global write rule.
- The existing Event schema needs Minimum Level, Project support, cancellation state/reason, valid-scope constraints, and supporting indexes.
- Existing RSVP behavior must be revalidated because cross-scope visibility is broader than membership.
- The frontend must calculate relevance from authorized membership plus the current member's RSVP and must not hide gray Events through client-only filtering.
- The last Ionic Calendar components are removed only after the equivalent shadcn screen, forms, and tests are complete.

## Amendment (2026-09-20) — audience and archiving

**The relevant audience is the Group Audience.** "The Event's relevant audience" in §Important-change notifications, and "the member's Groups" in §Relevance ordering, mean the Event's Group's **Group Audience** as ADR-0009 (amended 2026-09-20) and `CONTEXT.md` define it: every active Member of that Group or of any Group below it, by roster row or by Automatic Membership. An organization-wide Event therefore reaches every active Member on an important change, and a Department Event reaches its Department Teams' members even when they are not on the Department's own roster. No fan-out joins the roster table directly; one server helper resolves the audience. Attendees who answered "Vin" remain part of the audience regardless of membership, as before.

**Archiving a Group cancels its future Events.** When a Group is archived (which ADR-0009 permits only once its work is finished), its future Events and those of every Group below it are cancelled by the same command with the archiving reason, preserving Event and audit history exactly as a manual cancellation does. Past Events stay readable as history.

## Amendment (2026-09-23) — history, Campaigns, and the month view

**Past Events are readable.** §Visibility's "future" restriction is lifted: every active Member reads every Event, past or future, whose Minimum Level they satisfy. Events carry nothing personal, and a month view without its own past days is not a calendar. Relevance, RSVP, and notification rules are unchanged; RSVP stays meaningful only on future Events.

**An Event may carry one Campaign.** `events.campaign_id` is nullable and, like a Task's, must name a Campaign owned by the Event's Group or by a Group above it on its path; `create_event` and `update_event` set it, and a Campaign change alone is not an important change. Campaigns remain labels: they earn points only through Tasks and never decide who may see or manage an Event.

**Month view and filter.** The Calendar offers a month grid beside the agenda. A day shows the Events the Member may read and the deadlines of the Member's own Tasks (Executor or pending Candidate), with a manager-only toggle adding the Tasks they manage. The Work Filter (`CONTEXT.md`) narrows both, with its date range on the Event start. Colours follow the Tracker's rule: the Member's own Groups in their colour, the Organization Group in OSUBB red, Other OSUBB Events grey (grilling of 2026-09-23). _Amended 2026-09-28 (Alex): Other OSUBB Events are labelled by their Group's name — the "Alt eveniment OSUBB" label is retired; grey stays, and the Group name is the non-colour cue._

## Amendment (2026-09-24) — Wave 3 cleanup

An Event belongs to one Group. Organization behavior comes from `groups.is_organization`, and Group Audience drives notification recipients. The attendance read threshold for other Members is level 5; self attendance still requires that the Event itself is visible.

## Amendment (2026-09-28) — Event labels and deadlines

**Every Event is labelled by its Group's name** (Alex, 2026-09-28). An Event card names the Group that owns it — a Child Group with its parent ("Echipa Aplicație · Diverse"), the Organization Group as "OSUBB" — never a category noun. This applies to Other OSUBB Events too: the "Alt eveniment OSUBB" label (§Month view and filter, 2026-09-23) is retired. Their grey treatment stays, and the Group's name is the cue that does not depend on colour.

**A deadline Event offers no RSVP.** An Event of type `deadline` is a date to keep, not a gathering, so the Calendar shows no "Participi?" controls on it. §RSVP and capacity is otherwise unchanged; the server still accepts an RSVP on any visible future Event.

## Amendment (2026-09-29) — who reads the RSVPs

**An Event's RSVPs belong to its managers** (Alex, 2026-09-29, #934). The people who may edit or cancel an Event — BC and the Moderator; the Group Managers and Group Responsibles of its Group or of a Group above it while it is active; and, for an Organization Group Event, its creator — read every answer on it and see its counts and a "Cine participă" list in the Calendar. Every other Member reads only their own answer. This replaces the 2026-09-24 sentence "the attendance read threshold for other Members is level 5": no rank reads other Members' answers by itself. The rule is one server predicate, `private.can_manage_event`, which `update_event`, `cancel_event` and the attendance read policy all ask, so management and RSVP visibility cannot drift apart. A cancelled Event keeps its managers, who still read its preserved RSVP history.

> **Amended 2026-10-23 by ruling R61** (below): every BCE, BC member and the Moderator reads the RSVPs too, on every Event they can read. Management is unchanged.

## Amendment (2026-10-06) — a new Event notifies its audience

**Creating an Event is a notified change** (Alex, 2026-10-06, ruling R39: "see why the events don't send a notification anymore"). §Important-change notifications fanned out only on edits, so a new Event reached nobody unless its creator ticked "Anunță și în Anunțuri" (#909) and its Announcement's fan-out spoke for it. `create_event` now writes one Notification, "Eveniment nou: <titlu>", with the Event's date, time and place in Romania's time zone, linked to the Event, to exactly the recipients of an important change — the Group Audience that Notifications reach (no BC member or Moderator through membership, ruling R32), filtered by the Event visibility rule (Minimum Level, Private Groups) — and never to its creator. When the Announcement is published with the Event, its fan-out reaches the same Members and is the one notice: no separate Event Notification is written. The Notification is of the Event kind, so the Member's "Evenimente" push preference applies to it as to every other Event notice. Like every other write that notifies other people, creating an Event is capped per Member: at most 50 in any 24 hours.

## Amendment (2026-10-14) — every content change notifies (ruling R53)

Alex (2026-10-14) chose that every content change of an Announcement, an Event or a Task notifies the people the original notice reached, and that a label alone notifies nobody. For Events this replaces §Important-change notifications:

- **What notifies.** Any change to the title, description, type, schedule, location, capacity, Group or Minimum Level. A change of the Campaign alone notifies nobody: it is a label (ADR-0007).
- **One notice per edit.** "Eveniment actualizat: _titlu_", naming what changed and spelling out a new schedule, place, Group or Minimum Level, keyed `event:<id>:changed`, so an unread notice about an earlier edit is refreshed instead of doubled.
- **New or changed, per Member.** Whoever already knows the Event — holds a notice about it, or answered it — hears that it changed. Whoever does not, such as a moved Event's new Group, hears "Eveniment nou" with its schedule. This also makes BC's approval of an edit that needed approval say that the Event changed, not that it is new.
- **Who.** Unchanged: the Event's relevant audience and its current attendees (`private.event_notification_recipients`), plus the old Group's audience on a move, never the actor.
- **The day before (#1062).** Everyone going to an approved, uncancelled Event hears "Mâine: _titlu_" with its start and place at 09:00 Bucharest time the day before it starts. The Announcement an Event writes for itself records it (`announcements.event_id`, with `from_event` kept after the Event is deleted) and gets no Termen reminder, so the Event's whole audience is not reminded of it; whoever was told through that Announcement counts as knowing the Event.

## Amendment (2026-10-23) — every BCE reads the RSVPs (ruling R61)

**Every BCE, BC member and the Moderator reads every answer on every Event they can read** (Alex, 2026-10-23, ruling R61, #1096): BCE need to see who comes to OSUBB activities across Groups. They see the Event's counts and its **Cine participă** list in the Calendar whether or not they manage it. This reverses, for reading only, the 2026-09-29 sentence "no rank reads other Members' answers by itself": the rank BCE and above (live level ≥ 5) does again. Reading grants nothing else. Editing and cancelling an Event stay with its managers, so `private.can_manage_event` is unchanged and `update_event` and `cancel_event` still refuse a BCE who does not manage the Event. The attendance read policy asks the manager rule or the live rank, each only on an Event the reader can read (Minimum Level, Private Groups, approval), so a BCE reads nothing on an Event hidden from them. Below BCE, a Member who manages nothing still reads only their own answer.

## Amendment (2026-10-23) — all-day and several-day Events (ruling R63)

OSUBB runs weekend trips, festivals and campaigns that last days; an Event used to show on its start day only, always with times (#1098).

- **Toată ziua.** An Event may be all-day (`events.all_day`). It is stored from 00:00 Bucharest on its first day to 00:00 Bucharest after its last day: the end is exclusive and always present, so a one-day all-day Event lasts that day (23 or 25 hours across a DST change). `events_all_day_bounds_ck` holds the shape; `create_event` and `update_event` take `p_all_day` and refuse anything else with `PT400 invalid_all_day_bounds`. An all-day Event may be created on its own day: its start is judged by its Bucharest day, not by the instant.
- **The form.** A **Toată ziua** box. Ticked, the pickers choose the first and the last day, the last one included. It ticks itself once when the author picks an end on another Bucharest day than the start; an end at 00:00 closes the day before, so an evening until midnight stays one day. Once the author ticks or unticks it, it never changes by itself again, and unticking it gives back the times the dates carried — an Event over several days may keep exact times.
- **The month grid.** An Event over several days — all-day, or timed and ending on a later Bucharest day — is one bar from its first to its last day, broken at the week rows and clamped to the days the grid shows, with its title at the start of each row. Overlapping bars stack in lanes, above the day's own chips, within the same three lines and "+N". Choosing a day lists every Event that touches it, and a day's count says so.
- **The day list.** The agenda lists it once, under its first day; its time line names its last day ("Toată ziua · până duminică, 26 oct.") or, for a timed Event, both ends with their days. An all-day Event shows no time anywhere: cards, Acasă **Urmează**, a Group's page, the Notifications ("toată ziua" and its days), the day-before reminder and the Announcement written for it.
- **Reads and RSVP.** The Calendar's window reads every Event that overlaps it, so a weekend that began the month before is on this month's grid; a Group's page lists its Events still to come or still going the same way. An all-day or several-day Event takes RSVPs, and stays on Acasă, until it ends; a timed one-day Event, as before, until it starts.
- **Its Announcement.** A timed Event's Announcement keeps the Event's start as its Termen. An all-day Event's has none (controller's ruling, 2026-10-23): its start is a midnight and it lasts its whole days, so a Termen would read "00:00" and expire while the Event is under way. At approval it is written while the Event lasts, a timed Event's only before it starts.

**An Event's Announcement follows the Event** (Alex, 2026-11-05, #1144 decision 2, #1150). The Announcement `create_event(p_announce)` or `approve_event` writes for an Event (`announcements.event_id`) says what the Event now says:

- **An edit.** `update_event` moves its Group, Audience (organisation-wide on the Organization Group, local elsewhere), Minimum Level and Termen with the Event, so an Event raised to a higher Minimum Level or moved into a Private Group stops being readable through its Announcement. Its text and title are rewritten through the same builder (`private.event_announcement_body`) only while they are still the ones the Event wrote, so words its author changed are never overwritten. The edit goes through the Announcement's own rules: its readers hear "Anunț actualizat" as from any edit (R53), and an organisation-wide Announcement rewritten by a writer below BC waits for BC, as its Event does.
- **A cancellation.** Its title reads „Anulat: _titlu_”, the Calendar's word for a cancelled Event. The mark is the Event's state, not an edit to approve, so it never sends the Announcement back to BC.
- **A deletion.** `delete_event` deletes it with its Notifications; its reads go with it.
