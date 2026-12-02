# Forms, Resurse and Presence — design

- **Date:** 2026-11-16
- **Decided in:** the design session of 2026-11-16 (ruling R67), one question at a time.
- **Status:** the rules are decided. The pages are not: five UI directions are compared first (§UI directions). Nothing is built.
- **Amends:** ADR-0008 where an Event knows only who intends to come (RSVP); ruling R59's list of what gives a Member history (a Form Response, a Presence); ruling R43's list of pages that open on Grupuri preferate (Resurse); ruling R53's Reminders (one more); `CONTEXT.md` §Forms and Resources (new: **Form**, **Form Instance**, **Form Response**, **Resource**), §Calendar (**Presence**, **Presence Code**, **RSVP**), §Communication (**Announcement**, **Reminder**, **Grupuri preferate**), §Members and structure (**Minimum Level**) and §Access (**Member Deletion**).

## The request

> "It consists of 3 parts: a new way to point attendances at events, a resources page, a form in app that saves the responses and analyzes the closed responses […] BC will be able to see responses by person and by question as in google forms. The form will take by default the volunteers name […] Those forms will have a button like: post in resources or post in announcements […] Resources will be a new page like tasks, events and so on, it will appear in the 'more list' of the bottom bar […] The QR will be showed on the app by the Creator […] the volunteers will scan the code with their camera app and will have access to the form, after the form they will receive the points for their attendance, attendance that is created as a task for the event and will be copied for all the volunteers that scan the QR and submit the form."

Why: feedback and sign-ups run today on Google Forms, where every form asks again for the name, the department and the role the app already knows, and where the answers sit outside the app. Presence at an Event is recorded by hand: a manager adds a completed Task for each person afterwards. Links a Group wants its people to keep (guides, templates, folders) have no home other than old Announcements.

## Decisions (ruling R67)

Each point is an answer given in the session, in the order given. Where a later answer replaced an earlier one, only the later one is kept and the point says so.

1. **Only BC and the Moderator write Forms.** Whoever creates an Event, a Resource or an Announcement, BC included, only picks a Form from a list; no Form is written from those forms.
2. **The thing is a Form (Formular); the page is Formulare.** Not "Formulare de feedback": a Form also serves a sign-up or a survey, and Feedback is already the reviewer's note on a returned Task.
3. **A Member answers once, and a sent Response is final.** It is never changed or sent again.
4. **Each use of a Form is a Form Instance with its own Responses**, kept apart from every other instance, so Resurse Umane and Imagine & PR use one Form without reading each other's answers. The app names an instance after the item it sits on. A Group manager sees only the instances they read: no total, average or count across the Form's other instances and no other item's name; only BC and the Moderator see a Form's instances side by side (confirmed 2026-12-02). A comparison for managers would be its own decision, with a minimum number of answers before anything is shown.
5. **Formulare is its own page in Administrare, and the Form's author fixes its kind once.** A Form is made either for _separate instances_ (every placement gets its own) or as a _single instance_ (one set of answers wherever it is placed). The kind never changes. In the app's copy the two are **Răspunsuri separate pe fiecare loc** and **Un singur set de răspunsuri · doar BC** (decided 2026-12-02). This replaced two earlier answers: Formulare as a view of Portofoliu Interne, and choosing an existing instance at each placement. An Event takes only a Form made for separate instances.
6. **A Form belongs to no Group. Its Minimum Level decides who may pick it:** the lowest Level that sees the Form in Formulare and may place it. It never limits who answers; that follows the item. Nor who reads the answers: should BC or a higher manager place a Form above a Group manager's Level on an item that manager manages, which is not expected but has its reason when it happens, the manager opens it and reads its Responses like any other of theirs, and still cannot place that Form (confirmed 2026-12-02).
7. **Only BC and the Moderator read a single-instance Form's Responses**, since they may arrive through items of several Groups. The placing form says so.
8. **A Response records, without asking, who answered, their Role at that moment and when.** A Response to a single-instance Form also records the Groups they belonged to then. Nothing else is copied; the name opens the Member Card.
9. **Five question types**, each optionally required: Răspuns scurt, Paragraf (open, read one by one), O singură variantă, Mai multe variante, Scală 1–5 (closed, counted). No "Altceva" option, dates, files, grids, pages or conditional questions in this version.
10. **Questions lock at the first Response to any instance.** After that only wording changes (the title, the description, a question's or an option's text). A question or option reworded after its first answer carries a mark in the results, which opens its earlier wording and the date it changed (decided 2026-12-02). **Duplică** makes a new Form with the same questions to ask something different.
11. **Answers outlive the item.** Deleting the item, or taking the Form off it, closes a separate instance: nobody answers it any more and its Responses stay in Formulare for BC and the Moderator alone, who may delete them for good. A Form can be archived (gone from the pickers, instances and Responses untouched); only a Form with no Responses is deleted for good; a Member who sent a Response has history (R59).
12. **A Group's Managers and Responsibles write its Resources**, for the Group and the Groups below it; BC and the Moderator everywhere. **Every BCE member reads every Resource** of a Group they can see (a Private Group they are not in excepted; a Minimum Level above theirs still applies), and Resurse opens on Grupuri preferate for BCE, BC and the Moderator.
13. **Below BCE a Resource is read by the members of its Group and of the Groups below it**, at or above its Minimum Level. No audience setting, never a Cerere de aprobare; a Resource for everyone sits on the Organization Group, where only BC and the Moderator write (confirmed 2026-12-02).
14. **Adding a Resource notifies nobody.** A Resource is a title, an optional short plain description and exactly one thing to open: an external address or a Form. "Postează în Resurse" and "Postează în Anunțuri" on a Form open the normal create form with the Form already chosen; nothing is posted until that form is saved. Everyone who may place the Form sees both buttons (confirmed 2026-12-02), and what they open keeps that item's own rules: an Announcement started this way is posted, approved and read as any other, a Cerere de aprobare on the Organization Group included, and the Resource form offers a manager only the Groups they write in.
15. **Presence points are set in advance, the same for everyone:** one Dificultate and one Nota. Each Member who sends the Form receives a completed Task of the Event's Group at once. Only those who may add a completed Task in that Group set the points; on an Event that is a Cerere de aprobare they are approved with it. Whoever could not receive such a Task from the person who set the points is recorded as present without points, and is told which rule applied (decided 2026-12-02).
16. **The code changes.** Managers show a QR with a short number beneath it, both replaced every few moments; a Member scans the QR or opens the Event in the app and types the number.
17. **The Form stays open until the end of the day after the Event.** Giving the code marks the Member present, and that Presence stands whether or not the Form is ever sent: the count of those who came is what the managers need. The Form is expected but never required; points arrive only when it is sent (confirmed 2026-12-02). One Reminder goes at 09:00 on that last day to those who have not sent it. The code can be shown from one hour before the Event's start until two hours after its end, never for a cancelled Event or one still awaiting approval. An Event with no end counts as ending at midnight after the day it starts, and an all-day Event at midnight after its last day, Romania's time, so their code stops at 02:00: the rule the Form's own window uses (decided 2026-12-02).
18. **After the first code the Form is fixed; the points change for everyone.** The Form is neither swapped nor taken off, though managers may stop Presence early. Whoever may set the points may change them later, with a reason and after a confirmation that names how many Members move from the old points to the new; every Task already given is corrected. Deleting the Event afterwards takes nothing back.
19. **The term is Presence (Prezență), not Attendance.** The code already calls the RSVP list `event_attendance`. Who was present is read by those who read the Event's RSVPs (R61); the answers stay with the Event's managers, BC and the Moderator. A Member sees their own Presence, its points and their own Response.
20. **Points are optional.** Presence without them records who came and collects the answers; nobody receives a Task. Points can be added or taken off later through the step of decision 18.
21. **Managers can open the Form again** when many Members were marked present and did not send it: everyone in that state gets until the end of the next day and one Notification. It can be repeated and never brings the code back. **Scoate din prezență** on any row of the list takes one Member off, whatever their state: their Task and its points go with it where there is one, their Response stays (confirmed 2026-12-02). They cannot give the code again at that Event.
22. **Smaller points, proposed on 2026-11-16 and not objected to:** the Privacy Notice becomes 1.6; no export of Responses in this version; whoever manages a Resource or an Announcement can close its Form to new answers and open it again; delivery in three parts (§Delivery).

## Names

- **Form** (Formular), **Form Instance** (in copy a _loc_, plural _locuri_, as in "pus în 4 locuri", decided 2026-12-02; never "instanță"; one instance is shown by its item's name), **Form Response** (Răspuns), **Resource** (Resursă, page **Resurse**), **Presence** (Prezență), **Presence Code** (Cod de prezență).
- The two kinds of Form are described in copy by what happens to the answers; the labels are chosen with the UI direction. In code: `separate` and `single`.
- `attendance` stays the code's name for RSVPs (`event_attendance`, `useEventAttendance`, `AttendanceList`) and is used for nothing new. Every new identifier says `presence`.
- An Announcement's old `form_label` / `form_url` pair is an Attached Link to an external form, not a Form; new columns say `form_instance`.

## What exists (main at 338a31e3)

| Piece                 | Today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Event authority       | `private.can_manage_event(event)`: an Organization Group Event by its creator and BC/Moderator, every other through `private.can_manage_group_work` (BC/Moderator everywhere, a Group Manager or Responsible on its path). `private.can_read_event`: Minimum Level and `private.can_see_group`.                                                                                                                                                                                                     |
| Event columns         | `events`: `starts_at`, `ends_at` (nullable), `all_day`, `group_id`, `min_level`, `campaign_id`, `approval_status`, `cancelled_at`, and `has_qr boolean` — never read or written since `20260822221235_events_attendance.sql`.                                                                                                                                                                                                                                                                       |
| RSVPs                 | `public.event_attendance`, policy `event_attendance_read` (own row, the Event's managers, live level ≥ 5 — R61, `20261023160000_bce_read_attendance.sql`).                                                                                                                                                                                                                                                                                                                                          |
| Completed Tasks       | `public.create_completed_tasks` over `private.create_completed_task_impl` (`20261020213926_formatted_text.sql`): reads the actor from `auth.uid()`, gates through `private.require_completed_work_group` and `private.is_work_decider`, counts toward `private.require_daily_cap('task_create')` (100 in 24 hours), requires an evaluation note, opens the Assignment via `completed_task` (no "Task nou") and writes points only through `private.evaluate_task` ("Task evaluat" to the Executor). |
| Taking points back    | `public.reopen_task(task, reason)` (the Evaluation is kept and marked reversed) and `public.delete_task(task, with_points)` (reverses every award through the ledger's reversal path, then deletes).                                                                                                                                                                                                                                                                                                |
| Announcements         | `announcements`: `group_id`, `audience`, `min_level`, `links` (up to ten Attached Links since #1228), `deadline` (Termen), `approval_status`, `event_id` / `from_event`, the legacy `form_label` / `form_url`. Compose rule `private.can_publish_announcement`; read rule `private.can_read_announcement`.                                                                                                                                                                                          |
| Group readers         | `private.group_audience(group)` (the members of a Group and of every Group below it), `private.can_see_group`, `private.meets_group_min_level`, `private.caller_level()`.                                                                                                                                                                                                                                                                                                                           |
| Grupuri preferate     | `private.group_muted_for(group, member)`; in the page `components/preferred-groups/PreferredGroupsChip.tsx` on Taskuri, Calendar, Anunțuri and Clasament.                                                                                                                                                                                                                                                                                                                                           |
| Reminders             | `private.send_reminders(now)`, hourly job `osubb-reminders`, acting in the 09:00 hour of Europe/Bucharest (`20261014160759_reminders.sql`).                                                                                                                                                                                                                                                                                                                                                         |
| Navigation            | `components/shell/navItems.ts`: `NAV_ITEMS`, `TAB_ORDER` (Acasă, Taskuri, Calendar, Anunțuri) and `navFor`, where a drawer of one page is no drawer, so a volunteer's fifth place is Grupuri.                                                                                                                                                                                                                                                                                                       |
| Administrare          | `screens/administrare/administrare-tabs.ts`: `ADMINISTRARE_TABS`, each opened by any one of its capabilities (`my_capabilities()`); `managesAnyGroup` is "holds a Group Manager or Responsible position anywhere, or is BC+".                                                                                                                                                                                                                                                                       |
| Sign-in               | Emailed link through `/auth/confirm` and `/auth/callback?next=…`, which returns to the page asked for.                                                                                                                                                                                                                                                                                                                                                                                              |
| Member Deletion (R59) | `private.member_deletion_holds` / `private.member_deletion_goes`; the browser names each kind in `screens/administrare/member-delete-text.ts`.                                                                                                                                                                                                                                                                                                                                                      |
| Privacy Notice        | `org_settings` key `privacy_notice_version` (1.5 since `20261112064417_privacy_notice_1_5.sql`), text in `screens/privacy/PrivacyNoticeContent.tsx`.                                                                                                                                                                                                                                                                                                                                                |
| QR                    | No QR library in `app/package.json`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Design

Table, function and reason names below are proposals in the repository's conventions (`docs/backend/conventions.md`); the rules are fixed, the names are the builder's to adjust.

### A. Forms

**Tables** (RLS enabled where created; each carries `broadcast_change` or is excluded by name in `live_changes.test.sql`):

| Table                   | Holds                                                                                                                                                                                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `forms`                 | `title` (plain, 3–240), `description` (plain, ≤ 2000, optional), `instance_mode` (`separate` \| `single`, never updated), `min_level`, `archived_at`, `created_by`, timestamps.                                                                                                                                  |
| `form_questions`        | `form_id`, `position`, `type` (`short_text`, `long_text`, `single_choice`, `multiple_choice`, `scale`), `text` (≤ 600), `required`, and for a scale the two end labels (≤ 80 each). At most 50 per Form.                                                                                                         |
| `form_question_options` | `question_id`, `position`, `label` (≤ 240). 2–20 per choice question.                                                                                                                                                                                                                                            |
| `form_wording_changes`  | One row per rewording made after the Form locked: `question_id` or `option_id` (one of the two), `field` (the question's text, a scale's end label, the option's label), `previous_text`, `changed_at`. No actor column: only BC and the Moderator write Forms. Gone with its question; **Duplică** copies none. |
| `form_instances`        | `form_id`, `group_id` (the item's Group when made, kept after closing; null for a single instance), `label` (the item's name, refreshed while the item lives, kept after), `closed_at`, `closed_by`, `answers_stopped_at` (decision 22). One row per `single` Form, made with the Form.                          |
| `form_responses`        | `instance_id`, `member_id`, `role_at`, `groups_at` (single instances only), `sent_at`; unique on (`instance_id`, `member_id`).                                                                                                                                                                                   |
| `form_answers`          | One row per answered question, and per chosen option for Mai multe variante: `response_id`, `question_id`, then one of `text` (short ≤ 400, long ≤ 4000), `option_id`, `scale` (1–5).                                                                                                                            |

An item points at its instance: `announcements.form_instance_id`, `resources.form_instance_id`, `event_presence.form_instance_id` (§C). A `separate` instance is pointed at by exactly one item, ever; a `single` one by any number of Resources and Announcements and by no Event.

**Who does what**

- **Writes a Form:** live level ≥ 6 (BC, the Moderator). Every refusal `42501 form_manage_forbidden`.
- **Sees a Form in Formulare and may place it:** holds a Group Role anywhere or is BC+, and stands at or above the Form's `min_level`; placing also needs the right to create or edit that item. An archived Form is offered to nobody.
- **Answers an instance:** a live Member who can read an item it sits on (`can_read_event`, `can_read_announcement`, the Resource read rule of §B), while the instance is open and answers are not stopped. An Event's instance also needs a Presence entry of their own and an open Form window (§C).
- **Reads an instance's Responses:** BC and the Moderator always. For an open `separate` instance also the managers of its item (whoever may edit that Event, Resource or Announcement today), whatever the Form's `min_level` (decision 6). Nobody else; never the managers once the instance is closed.
- **Reads their own Response:** every Member, read-only.

**Commands**

- `create_form`, `update_form` (the whole Form with its questions in one call), `duplicate_form`, `archive_form` / `unarchive_form`, `delete_form`.
  - Before any Response exists, `update_form` changes anything except `instance_mode`.
  - Once any instance of the Form has a Response, it accepts only wording: the same questions and options, in the same order, with the same types and `required`. Anything else is `PT409 form_locked`. Each question text, scale end label or option label it changes then is first kept in `form_wording_changes` (decision 10); a change of the Form's own title or description keeps nothing, and neither does any edit made before the first Response.
  - `delete_form` is `PT409 form_has_responses` once any Response exists, and `PT409 form_in_use` while an item still points at an instance of it.
- `send_form_response(instance, answers)`: judges the answers against the Form (every required question answered, an option of that question, a scale of 1–5, the text limits), writes the Response with `role_at` (and `groups_at` for a single instance) and its answers in one transaction. A second send is `PT409 form_already_answered`; a closed or stopped instance `PT409 form_closed`; an instance the caller cannot answer `PT404 form_instance_not_found` (one reason whether it is unknown or hidden).
- `stop_form_answers` / `resume_form_answers` (the item's managers, BC, the Moderator) for an instance on a Resource or an Announcement.
- `delete_form_instance_responses` (level ≥ 6): a closed instance only; removes its Responses and answers for good, and the instance row with them.

**Placing on an Announcement.** `create_announcement` / `update_announcement` gain an optional Form. A `separate` Form makes a new instance named after the Announcement; a `single` Form points at its one instance. Taking the Form off, or deleting the Announcement, closes a `separate` instance and leaves a `single` one untouched. An Announcement written for an Event never carries the Event's Form. An Announcement that is a Cerere de aprobare is answerable only once approved, as it is only then read.

**Reads for the page.** The Forms list, a Form with its questions, the instances the caller may read (every one of them, each with its Form's title and questions even where the Form's `min_level` keeps the Form itself out of the caller's Forms list; with the Group filter working through `form_instances.group_id` for a `separate` instance and, for a `single` one, through the Groups of the Resources and Announcements that carry it now (decided 2026-12-02; its answers are always shown whole, never cut by the filter), so a Form nobody has used, or a `single` one placed nowhere, appears only with no Group chosen), the counts per closed question for one instance, the Responses by person, and the Member's own Response. Counts are computed in the database, per instance; no read ever asks an authority helper once per Response (R54's rule): authority is decided once per instance. No read gives anyone below BC a figure summed or averaged over instances, or the names of instances they cannot read (decision 4); the view of one Form across its instances is BC's and the Moderator's.

### B. Resurse

**Table** `resources`: `group_id`, `title` (plain, 3–240), `description` (plain, ≤ 600, optional), `url` (http(s), ≤ 4096) or `form_instance_id` — exactly one of the two — `min_level` (never below the Group's), `created_by`, timestamps.

- **Writes** (`create_resource`, `update_resource`, `delete_resource`): `private.can_manage_group_work(group)` — BC and the Moderator everywhere, a Group Manager or Responsible on the Group's path. The Organization Group has no such position below BC, which is decision 13's "only BC and the Moderator write there"; the builder confirms it with a test rather than a special case. Every refusal `42501 resource_manage_forbidden`. A `min_level` above the caller's own is refused, as on an Event.
- **Reads** (policy `resources_read`): a live Member who can see the Group (`private.can_see_group`), stands at or above `min_level`, and is in the Group's audience (`private.group_audience`), or holds a Manager or Responsible position on its path, or has live level ≥ 5.
- **No Notification, no Fan-out, no approval state.**
- **A Form on a Resource** follows §A's placing rules; deleting the Resource or swapping its Form for an address closes a `separate` instance.
- **Grupuri preferate:** Resurse joins the pages that open without unpreferred Groups for level ≥ 5, behind the same chip. Nothing about what they may read changes.
- **Navigation:** one more entry in `NAV_ITEMS`, `/resurse`, with no capability. `navFor` then gives every Member a drawer of at least two pages (Grupuri, Resurse), so the phone bar's fifth place becomes Mai mult for everyone, with no change to `navFor` itself.

### C. Presence

**Tables**

| Table                    | Holds                                                                                                                                                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event_presence`         | One row per Event that records Presence: `event_id`, `form_instance_id`, `difficulty` and `rating` (both null for no points), `points_set_by`, `started_at` (the first code given), `stopped_at`, `form_open_until`.                                                                               |
| `event_presence_entries` | One row per Member who gave the code: `event_id`, `member_id`, `code_given_at`, `form_sent_at`, `task_id` (null without points, or for a Member who cannot receive them), `no_points_reason` (set when the Form is sent and no Task is given), `removed_at` and `removed_by` (null while present). |
| a secret per Event       | In `private`, read by no client role: what the changing code is derived from.                                                                                                                                                                                                                      |

`events.has_qr` is dropped: Presence is the row in `event_presence`.

**Adding Presence** (`set_event_presence`, also reachable from `create_event` / `update_event`'s form): the caller manages the Event; the Form is unarchived, made for separate instances and at or below the caller's Level; a new instance is made for the Event. Points are optional; setting them needs `private.can_award_in_group` on the Event's Group, and the caller becomes `points_set_by`. On an Event that is a Cerere de aprobare the whole setup waits with it; `approve_event` may change the points, and the approver becomes `points_set_by`. Until the first code is given, the Form and the points change freely and Presence can be removed (its instance, having no Responses, goes with it).

**The Presence Code**

- A six-digit number that changes every 30 seconds, derived on the server from the Event's secret and the time. The QR carries the address `/prezenta/<event>?cod=<number>`.
- `presence_code(event)` gives a manager the current number and when it expires; the manager's screen asks again at each change. Refused outside the window of decision 17 (`PT409 presence_not_open`), for a cancelled or unapproved Event, and once Presence is stopped.
- `give_presence_code(event, code)`: the caller can read the Event; the code is the current one or the one before it (a scan takes a moment). It writes the caller's entry and sets `started_at` on the first. A second call by the same Member changes nothing. A wrong code is `PT409 presence_code_invalid`; after ten wrong codes for one Event in an hour, `PT409 rate_limited`.
- Signed out, the camera's address leads through sign-in and back (`next`); by then the number is stale, and the page asks for the one on screen. Inside the installed app the Member opens the Event and types the number.

**Sending the Form.** `send_form_response` on an Event's instance requires the caller's entry and `now ≤ form_open_until`. `form_open_until` starts as the end of the day after the Event's last day, Romania's time (an Event with no end counts as ending on the day it starts). In the same transaction as the Response:

- `form_sent_at` is set;
- if points are set and `points_set_by` passes `private.is_work_decider` for this Member (and the Member is not BC or the Moderator), a completed Task is written through the core of `create_completed_task` **with `points_set_by` as its actor**, not the caller: Group = the Event's, Campaign = the Event's, title `Prezență: <the Event's title>` (cut to the 240-character Task title, as the "Anulat: " prefix is), the evaluation note written by the app, deadline now. It does not count toward anybody's `task_create` cap. `task_id` is kept on the entry;
- otherwise the Member is present without points, and the result carries the reason: one of four fixed values, the first that applies, kept on the entry as `no_points_reason` and shown to the Member and on their row of the managers' list (decided 2026-12-02). The app holds one sentence for each, after „Prezența ta este înregistrată.”:

  | `no_points_reason` | When                                                                                                                                       | The Member reads                                                      |
  | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
  | `no_points_set`    | The Event's Presence has no Dificultate and Nota.                                                                                          | „Evenimentul nu acordă puncte.”                                       |
  | `set_by_you`       | The Member is `points_set_by`.                                                                                                             | „Nu primești puncte pentru că tu ai stabilit punctajul.”              |
  | `bc_or_moderator`  | The Member is BC or the Moderator.                                                                                                         | „Membrii BC și Moderatorul nu primesc puncte de prezență.”            |
  | `not_awardable`    | `points_set_by` does not pass `private.is_work_decider` for the Member (a Responsible's points and the Group's Managers and Responsibles). | „Cine a stabilit punctajul nu îți poate acorda puncte în acest grup.” |

  The wording is a draft for Alex to correct. The Presence setup tells whoever sets the points, before saving, that they will receive none themselves.

Points are still computed and written only by `private.evaluate_task`.

**Changing the points** (`set_event_presence_points(event, difficulty, rating, reason)`, decision 18 and 20): the caller may award in the Event's Group and becomes `points_set_by`; a reason is required. A preview read gives the confirmation its numbers (how many Members, the old and the new points). Then, for every entry whose Form is sent, in one transaction:

- points changed: the Task's Evaluation is reversed and a new one written on the same Task, as `reopen_task` reverses one, without returning the Task to work;
- points added: the Task is written as above;
- points taken off: the Task is deleted with its points, as `delete_task(…, true)` does;
- who can and cannot receive points is judged again against the new `points_set_by`, and each entry's `no_points_reason` is written again with it.

Each affected Member gets one Notification carrying the reason. Entries whose Form is not yet sent simply receive the new values when they send it.

**Opening the Form again** (`reopen_presence_form(event)`, the Event's managers): allowed once `form_open_until` has passed and at least one entry has no `form_sent_at`; sets `form_open_until` to the end of the next day and notifies each such Member once.

**Stopping** (`stop_event_presence`): no more codes; Members already marked present keep their Form window.

**The Reminder:** `private.send_reminders` gains one branch — at 09:00 on the day `form_open_until` falls, every Member with an entry and no `form_sent_at`, for the first window only (a reopening sends its own Notification).

**Removing one Member's Presence** (`remove_event_presence(event, member)`, decision 21; the Event's managers, BC, the Moderator): one command for every state of the entry, after a confirmation that names the Member and, where there are any, the points they lose. In one transaction it sets `removed_at` and `removed_by` on the entry and, where `task_id` is set, deletes that Task with its points through `private.delete_tasks_effect`, as `delete_task(…, true)` does, then clears `task_id`. The Member gets one Notification naming the Event, in place of the delete's own. The Response stays, as answers outlive their item, and the by-person view marks it _scos din prezență_. A removed entry counts nowhere: not in the count of those present, the Reminder, a reopening or a change of points; `send_form_response` treats it as no entry, and `give_presence_code` refuses the Member at that Event with `PT409 presence_removed`. There is no undo in this version; a Member removed by mistake receives a completed Task by hand. Deleting that Task from the Tracker marks the entry removed in the same way, so the list and the points never disagree.

**Who reads what:** `event_presence` by whoever reads the Event; the entries by the Member (own row), the Event's managers and live level ≥ 5 (the `event_attendance_read` rule); the Responses as §A.

**Editing the Event after the first code:** its Form is fixed (decision 18); its Group and Campaign no longer change (the Tasks already given name them); it is not cancelled, only deleted, and deleting it closes the instance (its Responses stay for BC), removes `event_presence` and its entries, and leaves every Task and its points in place.

### D. Pages every direction must contain

1. **Administrare → Formulare** (`/administrare/formulare`, opened by `managesAnyGroup` or `manageRoles`): the Forms the viewer may place, with the Group filter, each with **Postează în Resurse** and **Postează în Anunțuri** (decision 14); for BC and the Moderator also **Creează**, edit, **Duplică**, **Arhivează**, **Șterge**.
2. **Writing a Form:** title, description, the kind (chosen once), the Minimum Level, the questions with their five types, **Obligatoriu**, reordering; and the locked state, where only wording can be typed.
3. **Răspunsuri:** reached from Formulare and, for an item's managers, from a **Răspunsuri** link on the Event, Resource or Announcement itself; choose an instance among every loc the viewer reads, one of a Form above their Level included (closed ones marked, a single instance under the Form's own title); **by question** (count and percentage per option, count per number and the average for a scale, the texts listed for open questions, and a mark on any question or option reworded after its first answer, opening the earlier wording and its date) and **by person** (name, Role then, sent when, the Groups for a single instance, each answer); BC's delete of a closed instance's Responses.
4. **Answering:** the Member's page for one instance, their name shown as already known; the sent state, where they reread their answers.
5. **Placing:** the Form picker in the Event, Resource and Announcement forms, with the note that a single instance's answers go to BC.
6. **Resurse** (`/resurse`) on phone and laptop: the viewer's Resources by Group, search, the Grupuri preferate chip for level ≥ 5, and add, edit, delete for those who manage.
7. **Presence for managers:** adding it to an Event (Form, optional Dificultate and Nota), the Presence Code screen, the list of those present in three states (Form sent with points, Form sent without points, code given only) with **Scoate din prezență** on every row and those removed listed apart, **Redeschide formularul**, stopping, changing the points with its confirmation.
8. **Presence for the Member:** scanning or typing the code, the Form, the result (points, or present without points and why), and the reminder state when the Form is still owed.

### E. Member Deletion, live changes, Notifications

- **R59:** `form_responses.member_id` and `event_presence_entries.member_id` hold an account (history), as do the actor columns (`forms.created_by`, `resources.created_by`, `form_instances.closed_by`, `event_presence.points_set_by`, `event_presence_entries.removed_by`). `member-delete-text.ts` names the new kinds.
- **Live changes (ADR-0011):** every new domain table carries `broadcast_change`. A manager's list of those present and a Form's counts move as answers arrive.
- **Notifications:** the existing "Task evaluat" for a Presence Task; one for changed points; one for a reopened Form; one for a Member taken off the list. Nothing for a new Form, a new Resource or a new Response.

### F. Tests (with each part, same PR)

- **pgTAP, Forms:** deny-by-default and the claimless sweep on every table; only level ≥ 6 writes; the Minimum Level hides a Form from a lower Level and refuses its placing; every answer validation; one Response per Member per instance; the lock (wording passes and keeps the earlier text with its date, an edit before the first Response keeps none, every structural change refused); archive, delete with and without Responses; a `separate` instance per placement and one shared `single` instance; the Group filter finding a `single` instance under each Group whose item carries it and under none once it is taken off; closing on delete and on taking the Form off; a manager's Announcement with a Form on the Organization Group waiting as a Cerere de aprobare like any other, its Form answerable only once approved; who reads Responses before and after closing; a manager below the Form's Minimum Level reading the Responses of their own item while the Form stays out of their list and refuses their placing; `role_at` and `groups_at`; R59 holds; the grants roster and `conventions.test.sql`.
- **pgTAP, Resurse:** the write rule per Group Role and for the Organization Group; the read rule for a member, a member of a Group below, a non-member, BCE on a visible and on a Private Group, each Minimum Level; no Notification written.
- **pgTAP, Presence:** the code window, for an Event with an end, with none and all-day; a current, a previous and a stale code; the wrong-code limit; an entry without a Form has no Task; the Task's Group, Campaign, title, actor and points; the excluded Members present without points, each of the four reasons returned and kept, the first that applies winning, and rewritten by a change of points; no points set; the deadline and the reopening; the Reminder's hour and recipients; changing, adding and removing points for everyone with the ledger showing the reversal; removing one Member in each of the three states (the Task and points taken back, the Response kept, the code refused afterwards, the count, the Reminder, a reopening and a change of points all skipping them) and the Tracker's delete of a Presence Task marking its entry removed; the Form fixed after the first code; deleting the Event leaves Tasks and points; a 150-Member Event passing the `task_create` cap.
- **Vitest:** each page of §D in the chosen direction; the phone bar showing Mai mult for a volunteer; Formulare's tab opening for a Group manager and not for a volunteer.
- **Mutation acceptance**, as on earlier waves: reverting a single rule (the lock, the code check, the actor of the Task) must fail a named assertion.

## Delivery

Three parts, in this order, each its own issues and PRs with tests; issue drafts go to a file for review before anything is filed.

1. **Forms**: §A, Formulare, answering, the Form on an Announcement, the Privacy Notice.
2. **Resurse**: §B, the page, the navigation entry, the Form on a Resource, "Postează în Resurse".
3. **Presence**: §C and its pages; drops `events.has_qr`.

Every migration is dated after the newest on `main` when it is written.

## UI directions

The pages are chosen from five directions, each built as throwaway pages inside the app with made-up data and no database, in its own session and branch, never merged. Each covers the eight pages of §D on a phone and on a laptop.

| Direction             | The idea                                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Familiar           | Built like Google Forms: one long page of question cards; answers under Rezumat · Întrebare · Persoană; Resurse listed under Group headings; the Presence Code on a page of its own.                              |
| 2. One step at a time | Phone-first: one question per screen when writing and when answering; Resurse as one searchable list with Group chips; Presence on a sheet over the Event.                                                        |
| 3. Workbench          | Laptop-first, two panes: the Form beside a live preview; answers as a table of people by questions; Resurse beside the Group tree.                                                                                |
| 4. On the item        | Everything sits where the Form is placed: an Event gets Prezență and Răspunsuri tabs; Formulare is a slim library that links back to the items.                                                                   |
| 5. Compare first      | Formulare opens on results: one Form across all its Events side by side (BC and the Moderator only, decision 4), then one Event, then one person; a Presence Code screen made for a projector, with a live count. |

## Non-goals

- No Form written by anyone below BC, and none written from the Event, Resource or Announcement form.
- No anonymous Forms, no editing or withdrawing a sent Response, no second Response.
- No export of Responses, no charts beyond counts, percentages and a scale's average, no comparison of answers across Forms, and none across a Form's instances for anyone below BC.
- No question types beyond the five; no pages, conditions, files or dates.
- No Notification for a new Resource; no categories, pinning or ordering rules for Resources beyond what the chosen direction shows.
- No printed or fixed QR; no location check; no Presence set up on an Event without choosing a Form (a Member who never sends it is still present).
- No rename of `event_attendance`.
- An RSVP is not changed by Presence, and Presence does not need one.

## Left to the builder

- Table, column, function, reason and route names; the storage shape of answers; query keys and component layout.
- How the changing code is derived and compared, and the QR library (loaded only on the manager's code screen).
- The exact limits of §A where the constraints kit already has a nearer value. Every limit above is already at the doubled scale of #1228 (2026-11-24): titles 240, notes 2000, addresses 4096.
- Romanian copy beyond the names fixed here, in the app's existing voice.
- The rows of `CONTEXT.md` §Term → identifier, once the names are final.

## Privacy Notice

Named answers and a record of who was at an Event are new personal data. **Version 1.6** lists them in section 2 (a Form's answers with the Role held then and, for some Forms, the Groups; Presence at Events) and says in section 4 who reads them: BC and the Moderator; the managers of the item a Form sits on; for the list of those present also every BCE member. It also says that BC can delete the answers of a Form that is no longer in use. It ships with part 1 and names Presence at once if parts 1 and 3 reach the same Release, so that every Member is asked once; otherwise Presence brings its own version.
