# Forms, Resurse and Presence — issue drafts (ruling R67)

**Status: filed on 2026-12-02 after Alex's go-ahead.** The umbrella is #1231 and Issues 1 to 11 are #1232 to #1242, in order. The bodies below are the drafts as reviewed, with this file's own numbering ("Issue N"); the published issues carry the GitHub numbers. Written after the fourteen open points of the spec and the UI direction were decided. Spec: `docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md`.

## How they were filed

- **No duplicate existed.** A search of `Alex-Bancila/osubb-app` on 2026-12-02 for Formulare, Resurse, Prezență and R67 found no issue, open or closed.
- **The spec reaches `main` through PR #1230,** a docs-only PR of branch `claude/feedback-resources-qr-attendance-55b0af`. Every issue cites the spec by path.
- **One new label was created:** `page-resurse`. Formulare uses `page-administrare`, Presence `page-calendar`.
- **Order of creation:** the umbrella, then Issues 1 to 11 in number order, so each `Blocked by` names real numbers.
- **Still Alex's to correct:** the four Romanian sentences a Member reads when present without points (Issue 11), and the text of Privacy Notice 1.6 (Issue 5).

## Order and blockers

| Issue | GitHub | What                                                      | Part        | Blocked by |
| ----- | ------ | --------------------------------------------------------- | ----------- | ---------- |
| 0     | #1231  | Umbrella                                                  | —           | —          |
| 1     | #1232  | Forms on the server: writing, the lock, wording history   | 1. Forms    | none       |
| 2     | #1233  | A Form on an Announcement: answering and reading (server) | 1. Forms    | 1          |
| 3     | #1234  | Formulare: the list and writing a Form (page)             | 1. Forms    | 1          |
| 4     | #1235  | Answering a Form and reading its answers (pages)          | 1. Forms    | 2, 3       |
| 5     | #1236  | Privacy Notice 1.6                                        | 1. Forms    | 2          |
| 6     | #1237  | Resurse on the server                                     | 2. Resurse  | 2          |
| 7     | #1238  | Resurse (page)                                            | 2. Resurse  | 4, 6       |
| 8     | #1239  | Presence on the server: setup and the Presence Code       | 3. Presence | 2          |
| 9     | #1240  | Presence on the server: the Form, the Task and the points | 3. Presence | 8          |
| 10    | #1241  | Presence for managers (pages)                             | 3. Presence | 4, 9       |
| 11    | #1242  | Presence for the Member (pages)                           | 3. Presence | 4, 9       |

Issues 2 and 3 can run side by side once 1 is merged; so can 6 and 8 once 2 is merged, and 10 and 11 once 9 is. Two backend issues never run at once on one machine's local stack without the second stack (ports +100).

---

## Issue 0

**Title:** R67: Forms, Resurse and Presence (umbrella)

**Labels:** `backend`, `frontend`, `shared`

### Goal

Track ruling R67 (2026-11-16, completed 2026-12-02) from its spec to `main`: in-app Forms written by BC and the Moderator, a Resurse page per Group, and Presence at Events through a changing code and a Form, paying a completed Task. Spec: `docs/superpowers/specs/2026-11-16-forms-resources-presence-design.md`.

### What to build

Three parts, in this order, each its own issues and PRs with tests:

1. **Forms:** Issues 1 to 5.
2. **Resurse:** Issues 6 and 7.
3. **Presence:** Issues 8 to 11.

### Why

Feedback and sign-ups run on Google Forms, which asks again for what the app already knows and keeps the answers outside it. Presence is recorded by hand, one completed Task per person. Links a Group wants its people to keep have no home but old Announcements.

### Implementation boundary

- The non-goals of the spec hold for every issue: no anonymous Forms, no second Response, no export, no comparison across a Form's locuri, no fixed or printed QR, no rename of `event_attendance`.
- The five prototype branches (`claude/r67-ui-*`) are pictures to follow and are never merged.

### Acceptance criteria

- Issues 1 to 11 are closed.
- `CLAUDE.md` carries one status paragraph for R67, and `CONTEXT.md` §Term → identifier has the final names.
- Privacy Notice 1.6 was Released with the first part that stores a Member's answers.

### Blocked by

None — it closes last.

---

## Issue 1

**Title:** Forms on the server: writing a Form, its lock and its wording history (R67, part 1)

**Labels:** `backend`, `database`, `rls`, `testing`

### Goal

BC and the Moderator write Forms, and the server keeps them: questions of five types, a kind fixed at creation, a Minimum Level, a lock at the first Response, and the earlier wording of anything reworded after it (spec §A; decisions 1, 5, 6, 9, 10, 11).

### What to build

- **The seven tables of §A** in one migration, RLS enabled where created, each with `broadcast_change` or excluded by name: `forms`, `form_questions`, `form_question_options`, `form_wording_changes`, `form_instances`, `form_responses`, `form_answers`. The last three are created here so the lock has something to read; their commands come in Issue 2. `form_responses.via_resource_id` is the one column left out: Issue 6 adds it with the table it points at.
- **Commands:** `create_form`, `update_form` (the whole Form with its questions in one call), `duplicate_form`, `archive_form`, `unarchive_form`, `delete_form`.
  - Only live level ≥ 6 writes; every refusal is `42501 form_manage_forbidden`.
  - `instance_mode` (`separate` or `single`) is set at creation and never updated. A `single` Form gets its one `form_instances` row with it.
  - Before any Response exists, `update_form` changes anything else.
  - Once any instance has a Response, it accepts only wording: the same questions and options, in the same order, with the same types and `required`. Anything else is `PT409 form_locked`.
  - A question text, scale end label or option label changed after the lock is first kept in `form_wording_changes` with its date. A change of the Form's title or description keeps nothing, and neither does an edit made before the first Response. **Duplică** copies no wording history.
  - `delete_form` is `PT409 form_has_responses` once any Response exists and `PT409 form_in_use` while an item points at an instance.
- **Limits**, through the constraints kit: title 3–240, description ≤ 2000, question text ≤ 600, at most 50 questions, 2–20 options per choice question with labels ≤ 240, scale end labels ≤ 80.
- **Reads:** the Forms list and one Form with its questions and their earlier wordings. Seen by a live Member who holds a Group Manager or Responsible position anywhere, or is BC or the Moderator, and stands at or above the Form's `min_level`. An archived Form is listed only to level ≥ 6.
- **Member Deletion (R59):** `forms.created_by` and `form_instances.closed_by` hold an account.
- Generated types; the `CONTEXT.md` §Term → identifier rows for the names this settles.

### Why

Every other part of R67 places or answers a Form, so the Form and its lock come first. The lock is what lets every loc of a Form ask the same questions.

### Implementation boundary

- No placing on an item, no answering, no page (Issues 2 to 4). The tests insert Responses directly where the lock needs one.
- Every migration is dated after the newest on `main`.

### Acceptance criteria

- A BC member creates a Form with one question of each type; a Group Manager below level 6 is refused with `42501 form_manage_forbidden`.
- A Form with `min_level` above a Group Manager's Level is missing from that Manager's list and present in BC's.
- With one Response in place, changing a question's text succeeds and leaves one `form_wording_changes` row holding the old text; adding, removing, reordering or retyping a question, or changing `required`, is `PT409 form_locked`.
- The same text change before any Response leaves no `form_wording_changes` row.
- `delete_form` succeeds on a Form with no Responses and no item, and fails with the two named reasons otherwise. Archiving leaves instances and Responses untouched.
- A claimless caller reads none of the seven tables.

### Required tests

- `supabase/tests/forms.test.sql`: the write rule, the Minimum Level, every limit, the lock, the wording history, archive, delete.
- The claimless sweep in `rls_deny_by_default.test.sql`, `live_changes.test.sql`, `tracker_grants.test.sql`, `conventions.test.sql`, and the Member Deletion suite for the two actor columns.
- Mutation acceptance: reverting the lock fails a named assertion.

### Blocked by

None — can start immediately.

---

## Issue 2

**Title:** A Form on an Announcement: answering it and reading the answers, on the server (R67, part 1)

**Labels:** `backend`, `database`, `rls`, `testing`, `page-anunturi`

### Goal

A Form can be placed on an Announcement, Members answer it once, and its answers are read by exactly those the ruling names (spec §A; decisions 3, 4, 6, 7, 8, 11, 14, 22).

### What to build

- **Placing:** `announcements.form_instance_id`; `create_announcement` and `update_announcement` take an optional Form the caller sees (unarchived, at or below their Level).
  - A `separate` Form makes a new instance: `group_id` the Announcement's Group, `label` its title, refreshed while the Announcement lives.
  - A `single` Form points at its one instance.
  - Taking the Form off, or deleting the Announcement, closes a `separate` instance (`closed_at`, `closed_by`) and leaves a `single` one untouched.
  - An Announcement written for an Event never carries the Event's Form.
- **`send_form_response(instance, answers, via)`:**
  - Judges the answers against the Form: every required question answered, an option of that question, a scale of 1–5, short text ≤ 400, long text ≤ 4000.
  - Writes the Response and its answers in one transaction, with `role_at`.
  - For a `single` instance it also writes `groups_at` (the Groups the Member is a direct member of or holds a position on, none above them) and the item it came through (`via_announcement_id` with `via_label`; a Resource as `via` arrives in Issue 6). `via` must carry this instance and be an item the caller reads.
  - Refusals: a second send `PT409 form_already_answered`; a closed or stopped instance `PT409 form_closed`; an instance the caller cannot answer, or a wrong `via`, `PT404 form_instance_not_found`.
- **Who answers:** a live Member who can read an item the instance sits on, while it is open and answers are not stopped. A Form on an Announcement that is a Cerere de aprobare is answerable only once approved.
- **`stop_form_answers` / `resume_form_answers`:** the item's managers, BC, the Moderator.
- **`delete_form_instance_responses`:** level ≥ 6, a closed instance only; removes its Responses, answers and the instance row for good.
- **Who reads Responses:** BC and the Moderator always. For an open `separate` instance also the managers of its item, whatever the Form's `min_level`. Nobody else, and never the managers once the instance is closed. Every Member reads their own Response.
- **Reads for the pages:**
  - The instances the caller may read, each with its Form's title and questions even where `min_level` keeps the Form out of their Forms list.
  - The Group filter: through `form_instances.group_id` for a `separate` instance, and for a `single` one through the Groups of the items that carry it now.
  - For one instance: counts per closed question (computed in the database), the Responses by person, and for a `single` instance the count of answers per item and per Group.
  - The Member's own Response.
  - Authority is decided once per instance, never once per Response (R54's rule). No read gives anyone below level 6 a figure across instances or the name of an instance they cannot read.
- **Member Deletion (R59):** `form_responses.member_id` gives a Member history.

### Why

Answering needs an item to stand on, and the Announcement is the item that exists today. The read rule is the heart of the ruling: one Form serves several Groups without either reading the other's answers.

### Implementation boundary

- No Resource and no Event yet (Issues 6 and 8). No page (Issue 4).
- No export and no comparison across instances.

### Acceptance criteria

- The same `separate` Form on two Announcements of two Groups gives two instances; each Group's manager reads only their own, and gets no count from the other.
- A `single` Form on two Announcements gives one set of answers that only level ≥ 6 reads; each Response names the Announcement it came through, and still does by title after that Announcement is deleted.
- A Member in a Department and a Project who answers a `single` Form has both in `groups_at` and no Group above them.
- A second `send_form_response` by the same Member is `PT409 form_already_answered`.
- A manager below the Form's `min_level` reads the Responses on their own Announcement, and placing that Form themselves is refused.
- A manager's Announcement with a Form on the Organization Group is `pending` like any other, and its Form refuses answers until it is approved.
- Deleting the Announcement closes its `separate` instance: its former manager reads nothing, level ≥ 6 still reads it and may delete its Responses for good.
- With a Group chosen, a `single` instance is listed under each Group whose item carries it, and under none once it is taken off.

### Required tests

- `supabase/tests/form_responses.test.sql`: every answer validation, once and final, `role_at`, `groups_at`, `via`, stop and resume.
- `supabase/tests/form_instances.test.sql`: one instance per placement, the shared single instance, closing, who reads before and after closing, the Minimum Level case, the Group filter, deleting a closed instance's Responses.
- `supabase/tests/forms_announcements.test.sql`: placing through both Announcement commands, the Cerere de aprobare case, the Event's Announcement carrying none.
- The sweeps of Issue 1 again for the new functions; the Member Deletion suite for `form_responses.member_id`.
- Mutation acceptance: reverting the read rule of a `separate` instance fails a named assertion.

### Blocked by

- Issue 1

---

## Issue 3

**Title:** Administrare → Formulare: the list and writing a Form (R67, part 1)

**Labels:** `frontend`, `page-administrare`

### Goal

BC and the Moderator write Forms in the app, in a page built like Google Forms, and Group managers see the Forms they may place (spec §D pages 1 and 2; Direction 1, `docs/design/r67/1-familiar/` on branch `claude/r67-ui-1-familiar-5a4e07`).

### What to build

- **The tab:** one more entry in `ADMINISTRARE_TABS`, `/administrare/formulare`, opened by `managesAnyGroup` or `manageRoles`.
- **The list:** the Forms the viewer may place, each showing its kind and, for BC and the Moderator, **Creează**, edit, **Duplică**, **Arhivează** and **Șterge**. An archived Form is shown only to them, marked.
- **Writing a Form**, on one page of question cards:
  - Title, description, the Minimum Level.
  - The kind, chosen once and shown read-only afterwards: **Răspunsuri separate pe fiecare loc** or **Un singur set de răspunsuri · doar BC**.
  - The five types: Răspuns scurt, Paragraf, O singură variantă, Mai multe variante, Scală 1–5; **Obligatoriu** on each.
  - Reordering: dragging on a laptop, **Mai sus** / **Mai jos** on a phone.
  - A warning before leaving with unsaved changes.
  - The locked state: only wording can be typed, and the page says why and offers **Duplică**.
- Server refusals shown in the app's words: `form_locked`, `form_has_responses`, `form_in_use`, and the limits.

### Why

Forms replace Google Forms, which BC already knows; Direction 1 was the one prototype where nothing had to be learned.

### Implementation boundary

- No answering, no Răspunsuri, no Group filter and no **Postează** buttons here (Issues 4 and 7).
- The prototype is the picture, not the code: the page is built against the commands of Issue 1.

### Acceptance criteria

- A BC member writes a Form with one question of each type on a phone and on a laptop, reorders it both ways and saves it.
- A Group Manager opens Formulare, sees the Forms at or below their Level, and has no **Creează**, edit or delete.
- A volunteer with no Group Role has no Formulare tab.
- A locked Form opens with types, order and **Obligatoriu** fixed and its texts editable.
- Leaving the editor with unsaved changes asks first.

### Required tests

- Vitest for the tab's opening rule, the list for BC and for a Group Manager, the editor (each type, both ways of reordering, the unsaved warning) and the locked state.

### Blocked by

- Issue 1

---

## Issue 4

**Title:** Answering a Form and reading its answers: Announcement, answer page, Răspunsuri (R67, part 1)

**Labels:** `frontend`, `page-administrare`, `page-anunturi`

### Goal

A Form is placed on an Announcement from the app, Members answer it on one page, and its answers are read under Rezumat · Întrebare · Persoană (spec §D pages 3, 4 and 5; Direction 1, with the **Răspunsuri** link on the item from Direction 4).

### What to build

- **Placing:** the Form picker in the Announcement form, with the note that a single set of answers goes to BC; **Postează în Anunțuri** on each Form in Formulare, for everyone who may place it, opening the normal create form with the Form chosen.
- **The Group filter on Formulare**, as on the app's other pages.
- **On the Announcement:** the Form to answer; for its managers a **Răspunsuri** link and the control that stops and resumes answers.
- **The answer page** for one loc: "Răspunzi ca …" with the Member's name, the questions on one page, the checks of the server shown per question, and the notice that a sent Response is final. A half-answered Form is kept on that device until it is sent or closes. Afterwards the sent state, where the Member rereads their answers.
- **Răspunsuri**, reached from Formulare and from the item's link:
  - The picker among every loc the viewer reads, closed ones marked, a single set under the Form's own title. A loc of a Form above the viewer's Level is listed too.
  - By question: count and percentage per option; count per number and the average for a scale; open answers 20 at a time with a search; a mark on any question or option reworded after its first answer, opening the earlier wording and its date.
  - By person: the name (opening the Member Card), the Role then, when it was sent, each answer; for a single set also the Groups then and the item it came through.
  - For a single set: the count of answers per item and per Group, with the note that a Member in several Groups counts in each.
  - For BC and the Moderator: deleting a closed loc's Responses, after a confirmation.
- Counts move as answers arrive (live changes).

### Why

This is the part volunteers meet: a Form that already knows who they are, and answers that stay in the app.

### Implementation boundary

- No side-by-side view of one Form across its locuri; BC moves between them with the picker.
- No export.
- Resources and Events get their pickers and links in Issues 7 and 10.

### Acceptance criteria

- A Group Manager posts an Announcement with a Form from **Postează în Anunțuri**; a member of that Group answers it on a phone and cannot answer again.
- A Member who closes the page halfway finds their answers again on that device, and not on another.
- The manager reads the answers from the Announcement's **Răspunsuri** link; a manager of another Group using the same Form sees nothing of them, in the picker or in any number.
- A question reworded after its first answer shows the mark and, opened, the earlier wording and date.
- With 45 open answers, the list shows 20 with a search that finds one of the others.
- Stopping answers on the Announcement closes the Form to Members and resuming opens it.

### Required tests

- Vitest for the picker and its note, the answer page (validation, the device draft, the sent state, the closed state), Răspunsuri by question and by person for both kinds, the reworded mark, the list of 20 with search, and the absence of other Groups' locuri for a manager.

### Blocked by

- Issue 2
- Issue 3

---

## Issue 5

**Title:** Privacy Notice 1.6: a Form's answers and Presence at Events (R67)

**Labels:** `backend`, `database`, `frontend`, `docs`, `ready-for-human`

### Goal

The Privacy Notice names the new personal data before any Member's answers are stored (spec §Privacy Notice; decision 22).

### What to build

- Version 1.6 of the text in `docs/legal/politica-de-confidentialitate.md` (the source of truth) and in `app/src/screens/privacy/PrivacyNoticeContent.tsx`, and in the same PR a migration raising `privacy_notice_version` to 1.6:
  - Section 2: a Form's answers, with the Role held then and, for some Forms, the Groups and the Resource or Announcement the Form was opened from; Presence at Events.
  - Section 4: who reads them. BC and the Moderator; the managers of the item a Form sits on; for the list of those present also every BCE member.
  - That BC can delete the answers of a Form that is no longer in use.

### Why

Named answers and a record of who was at an Event are new personal data. A new version makes every Member acknowledge it at their next sign-in.

### Implementation boundary

- Text only; no rule changes.
- If parts 1 and 3 reach the same Release, this version names Presence at once so every Member is asked once. Otherwise Presence brings its own version with Issue 9.

### Acceptance criteria

- Alex approved the Romanian text in the PR.
- A Member who acknowledged 1.5 is asked again at their next sign-in and not after that.
- It reaches production in the same Release as Issue 2, never after it.

### Required tests

- The existing Privacy Notice suites, moved to 1.6: `supabase/tests/privacy_notice_acknowledgements.test.sql`, `supabase/tests/org_settings.test.sql`, `app/src/screens/privacy/privacy-notice.test.tsx`, `app/src/components/shell/PrivacyGate.test.tsx`.

### Blocked by

- Issue 2

---

## Issue 6

**Title:** Resurse on the server: a Group's Resources, their readers, a Form on a Resource (R67, part 2)

**Labels:** `backend`, `database`, `rls`, `testing`, `page-resurse`

### Goal

A Group keeps Resources for its people: a title, an optional description and one thing to open, an address or a Form (spec §B; decisions 12, 13, 14).

### What to build

- **Table `resources`:** `group_id`, `title` (3–240), `description` (≤ 600, optional), `url` (http(s), ≤ 4096) or `form_instance_id`, exactly one of the two, `min_level` (never below the Group's), `created_by`, timestamps. RLS in the creating migration; `broadcast_change`.
- **Writes** (`create_resource`, `update_resource`, `delete_resource`): `private.can_manage_group_work(group)`. Every refusal `42501 resource_manage_forbidden`. A `min_level` above the caller's own is refused, as on an Event.
- **Reads** (policy `resources_read`): a live Member who can see the Group, stands at or above `min_level`, and is in the Group's audience, or holds a Manager or Responsible position on its path, or has live level ≥ 5.
- **The read for the page** decides authority per Group, never per Resource (R54's rule), and leaves out unpreferred Groups for level ≥ 5 when asked (Grupuri preferate).
- **A Form on a Resource**, by the placing rules of Issue 2: a `separate` Form makes a new instance, a `single` one points at its own; deleting the Resource, or swapping its Form for an address, closes a `separate` instance. `form_responses` gains `via_resource_id`, and `send_form_response` accepts a Resource as `via`. The Resource's managers stop and resume its answers.
- No Notification, no Fan-out, no approval state.
- **Member Deletion (R59):** `resources.created_by` holds an account.

### Why

Guides, templates and folders a Group wants its people to keep have no home today but old Announcements.

### Implementation boundary

- A Resource is never a Cerere de aprobare. On the Organization Group only BC and the Moderator write, which follows from `can_manage_group_work` and is confirmed by a test, not by a special case.
- No categories, pinning or ordering rules.

### Acceptance criteria

- A Group Responsible adds a Resource to their Group and to a Group below it, and is refused on a sibling Group and on the Organization Group.
- A member of the Group reads it; a member of a Group below reads it; a Member outside does not; a Member below its `min_level` does not.
- A BCE member reads the Resources of every Group they can see, and none of a Private Group they are not in.
- Adding a Resource writes no Notification.
- A `single` Form on a Resource and on an Announcement gathers one set of answers, each Response naming which of the two it came through.
- Deleting a Resource that carries a `separate` Form closes its instance and keeps its Responses for level ≥ 6.

### Required tests

- `supabase/tests/resources.test.sql`: the write rule per Group Role and for the Organization Group; the read rule for each reader above and each Minimum Level; no Notification; the Form on a Resource; Grupuri preferate.
- The sweeps (`rls_deny_by_default`, `live_changes`, `tracker_grants`, `conventions`) and the Member Deletion suite.

### Blocked by

- Issue 2

---

## Issue 7

**Title:** Resurse: the page, the navigation entry and Postează în Resurse (R67, part 2)

**Labels:** `frontend`, `page-resurse`, `page-administrare`

### Goal

Every Member finds their Groups' Resources on one page, and those who manage a Group keep them there (spec §B navigation and §D pages 5 and 6; Direction 1).

### What to build

- **Navigation:** one more entry in `NAV_ITEMS`, `/resurse`, with no capability. Every Member then has a drawer of at least two pages, so the phone bar's fifth place becomes **Mai mult** for everyone, with no change to `navFor`.
- **The page**, on phone and laptop: the viewer's Resources under Group headings, a search, the Grupuri preferate chip for level ≥ 5.
- **A Resource** opens its address in a new tab, or its Form's answer page.
- **For those who manage:** add, edit and delete; the Group picker offers only the Groups they write in; the Minimum Level; the choice between an address and a Form, with the note that a single set of answers goes to BC.
- **On Formulare:** **Postează în Resurse** on each Form, for everyone who may place it.
- **On a Resource with a Form**, for its managers: the **Răspunsuri** link and the control that stops and resumes answers.

### Why

Resurse is where a Form that should stay available lives, and the first page many volunteers reach from **Mai mult**.

### Implementation boundary

- No Notification and no badge for a new Resource.
- No categories, pinning or manual ordering.

### Acceptance criteria

- A volunteer's phone bar shows **Mai mult**, which opens Grupuri and Resurse.
- A Group Manager adds a Resource with an address and one with a Form; a member of the Group opens both.
- **Postează în Resurse** opens the Resource form with the Form chosen and offers a Group Manager only the Groups they write in, never the Organization Group.
- A BCE member sees Resurse open on their Grupuri preferate and the rest behind the chip.

### Required tests

- Vitest for the page for a volunteer, a Group Manager and a BCE member; the search; the form's two kinds of content; the phone bar showing **Mai mult** for a volunteer.

### Blocked by

- Issue 4
- Issue 6

---

## Issue 8

**Title:** Presence on the server: adding it to an Event, the Presence Code, giving the code (R67, part 3)

**Labels:** `backend`, `database`, `rls`, `testing`, `page-calendar`

### Goal

An Event's managers add Presence to it and show a code that changes every 30 seconds; a Member who gives the code on show is recorded as present (spec §C; decisions 15, 16, 17, 19, 20).

### What to build

- **Tables:** `event_presence`, `event_presence_entries` and the per-Event secret in `private`, as §C. `events.has_qr` is dropped.
- **Adding Presence** (`set_event_presence`, also from the Event form's commands):
  - The caller manages the Event; the Form is unarchived, made for separate answers and at or below the caller's Level; a new instance is made for the Event.
  - Points are optional: one Dificultate and one Nota. Setting them needs `private.can_award_in_group` on the Event's Group, and the caller becomes `points_set_by`.
  - On an Event that is a Cerere de aprobare the setup waits with it; `approve_event` may change the points, and the approver becomes `points_set_by`.
  - Until the first code is given, the Form and the points change freely and Presence can be removed.
- **The Presence Code:**
  - A six-digit number derived on the server from the Event's secret and the time. The QR carries `/prezenta/<event>?cod=<number>`.
  - `presence_code(event)` gives a manager the current number and when it expires.
  - It can be shown from one hour before the Event's start until two hours after its end. An Event with no end counts as ending at midnight after the day it starts, an all-day Event at midnight after its last day, Romania's time. Outside that: `PT409 presence_not_open`. Never for a cancelled or unapproved Event, nor once Presence is stopped.
- **`give_presence_code(event, code)`:** the caller can read the Event; the code is the current one or the one before it. It writes the caller's entry and sets `started_at` on the first. That entry is the Member's Presence, whether or not the Form follows. A second call changes nothing. A wrong code is `PT409 presence_code_invalid`; after ten wrong codes for one Event in an hour, `PT409 rate_limited`.
- **The Form's window:** `send_form_response` on an Event's instance requires the caller's own entry and `now ≤ form_open_until`, which starts as the end of the day after the Event's last day, and sets `form_sent_at`. Nobody answers an Event's Form without having given the code. No Task is written yet (Issue 9).
- **`stop_event_presence`:** no more codes; Members already present keep their Form window.
- **After the first code:** the Event's Form is fixed; its Group and Campaign no longer change; it is not cancelled, only deleted. Deleting it closes the instance (its Responses stay for level ≥ 6) and removes `event_presence` and its entries.
- **Who reads:** `event_presence` by whoever reads the Event; the entries by the Member (own row), the Event's managers and live level ≥ 5, the rule of `event_attendance_read`.
- **Member Deletion (R59):** `event_presence_entries.member_id` gives a Member history; `event_presence.points_set_by` holds an account.

### Why

The count of who came is what managers need from an Event, and a code that changes every 30 seconds is worth nothing in a photograph sent to someone elsewhere.

### Implementation boundary

- No Task and no points yet (Issue 9): here an entry records that the code was given and whether the Form was sent. The Dificultate and Nota are stored and pay nothing until Issue 9.
- Every new identifier says `presence`; `event_attendance` keeps meaning the RSVP list and is not renamed. An RSVP is not changed by Presence, and Presence does not need one.
- How the code is derived and compared is the builder's choice; it never leaves the server except as the current number shown to a manager.

### Acceptance criteria

- A Group Responsible adds Presence with a Form and no points; adding a Form made for a single set is refused.
- The current code and the one before it are accepted; an older one is `PT409 presence_code_invalid`.
- `presence_code` is refused 61 minutes before the start and 121 minutes after the end. For an Event at 18:00 with no end it is given at 01:59 the next day and refused at 02:01. An all-day Event follows the same rule from its last day.
- A Member who cannot read the Event cannot give its code.
- A Member who reads the Event but has not given the code cannot send its Form; one who has can, until the end of the day after the Event.
- After the first code, changing the Event's Form or Group, or cancelling it, is refused; stopping Presence is allowed.
- A BCE member reads the list of those present on an Event they can read; a volunteer reads only their own entry.

### Required tests

- `supabase/tests/event_presence.test.sql`: the setup rules, the Cerere de aprobare case, the code window for an Event with an end, with none and all-day, the three codes, the wrong-code limit, stopping, the Event's edits after the first code, deleting the Event, who reads.
- The sweeps and the Member Deletion suite.
- Mutation acceptance: reverting the code check fails a named assertion.

### Blocked by

- Issue 2

---

## Issue 9

**Title:** Presence on the server: the Form, the completed Task and the points (R67, part 3)

**Labels:** `backend`, `database`, `testing`, `page-calendar`, `page-taskuri`

### Goal

A Member who was present and sends the Event's Form receives a completed Task with the points set in advance, and the managers can change those points, open the Form again and take a Member off the list (spec §C; decisions 15, 17, 18, 20, 21).

### What to build

- **Sending the Form:** in the same transaction as the Response of Issue 8:
  - With points set and `points_set_by` passing `private.is_work_decider` for this Member, who is not BC or the Moderator: a completed Task through the core of `create_completed_task`, **with `points_set_by` as its actor**. Group and Campaign the Event's, title `Prezență: <the Event's title>` cut to 240, the evaluation note written by the app. It counts toward nobody's `task_create` cap. `task_id` is kept on the entry.
  - Otherwise the Member is present without points, and the result carries the first that applies of `no_points_set`, `set_by_you`, `bc_or_moderator`, `not_awardable`, kept on the entry as `no_points_reason`.
- **Changing the points** (`set_event_presence_points(event, difficulty, rating, reason, reopen_form)`): the caller may award in the Event's Group and becomes `points_set_by`; a reason is required.
  - A preview read: how many Members, the old and the new points, and how many still owe the Form after its window closed.
  - For every entry whose Form is sent: a changed Task has its Evaluation reversed and a new one written on the same Task; a missing Task is written; a Task whose points are taken off is deleted with them. Who can receive points is judged again, and `no_points_reason` rewritten.
  - Each affected Member gets one Notification with the reason.
  - With `reopen_form`, the same transaction opens the Form again as below.
- **Opening the Form again** (`reopen_presence_form(event)`, the Event's managers): once `form_open_until` has passed and an entry still has no `form_sent_at`; one more day, and one Notification to each such Member. It can be repeated and never brings the code back.
- **The Reminder:** one more branch of `private.send_reminders`, at 09:00 on the day `form_open_until` falls, to every Member with an entry and no `form_sent_at`, for the first window only.
- **Taking a Member off** (`remove_event_presence(event, member)`, the Event's managers, BC, the Moderator): sets `removed_at` and `removed_by`; deletes the Member's Task with its points where there is one; one Notification naming the Event. The Response stays. A removed entry counts nowhere, `send_form_response` treats it as none, and `give_presence_code` refuses that Member at that Event with `PT409 presence_removed`. Deleting a Presence Task from the Tracker marks its entry removed in the same way.
- Points are still computed and written only by `private.evaluate_task`.
- **Member Deletion (R59):** `event_presence_entries.removed_by` holds an account.

### Why

Presence is recorded today by adding a completed Task by hand for each person. This writes the same Task, under the same rules of who may award whom, at the moment the Member sends the Form.

### Implementation boundary

- No second writer of Task Points: every award and reversal goes through `private.evaluate_task` and the ledger's reversal path.
- No undo of a removal in this version.
- The four Romanian sentences are the app's (Issue 11); the server returns only the reason.

### Acceptance criteria

- A volunteer gives the code and sends the Form: they hold a completed Task of the Event's Group and Campaign with the set points, whose actor is whoever set them.
- A volunteer who gives the code and never sends the Form stays in the list of those present with no Task.
- The Member who set the points, a BC member, and a Group Manager at an Event whose points a Group Responsible set are each present without points, each with their own reason; a BC member who set the points reads `set_by_you`.
- At an Event with 150 Members present, every one receives a Task and nobody's `task_create` cap is touched.
- Changing the points moves every Task already given, shows the reversal in the ledger and notifies each Member once.
- A change made after the Form closed leaves those who owe the Form as they were without `reopen_form`, and with it gives them one more day and one Notification.
- The Reminder goes at 09:00 on the last day, only to Members who owe the Form, and not again after a reopening.
- Taking a Member off works in each of the three states; where they had a Task its points are reversed; their Response stays; they cannot give the code again; the count, the Reminder, a reopening and a change of points all skip them.
- Deleting the Event leaves every Task and its points in place.

### Required tests

- `supabase/tests/event_presence_points.test.sql`: the Task's Group, Campaign, title, actor and points; the four reasons and their order; no points set; the 150-Member Event.
- `supabase/tests/event_presence_changes.test.sql`: changing, adding and removing points with the ledger; `reopen_form`; the reopening; the Reminder's hour and recipients; removal in each state and through the Tracker's delete; deleting the Event.
- The Tracker's own suites, still green, and `tracker_grants.test.sql` for the new functions.
- Mutation acceptance: reverting the Task's actor to the caller fails a named assertion.

### Blocked by

- Issue 8

---

## Issue 10

**Title:** Presence for managers: setup, the Presence Code screen, the list of those present (R67, part 3)

**Labels:** `frontend`, `page-calendar`

### Goal

An Event's managers add Presence, show the code to the room and follow who came (spec §D page 7; the code screen of Direction 5, the links on the Event of Direction 4).

### What to build

- **In the Event form:** Presence with its Form picker (only Forms made for separate answers) and the optional Dificultate and Nota, with the notice to whoever sets the points that they will receive none themselves.
- **On the Event,** for its managers: **Prezență** and **Răspunsuri** links.
- **The Presence Code screen,** made to be read from the back of a room: the QR, the six-digit number beneath it, the time left, a live count of those present. It keeps the device awake while it shows. The QR library loads only here.
- **The list of those present,** in three states: Form sent with points, Form sent without points (with the reason), code given only. Those removed are listed apart.
- **In Răspunsuri by person:** the Response of a Member taken off the list is marked _scos din prezență_.
- **Actions:** **Scoate din prezență** on every row, with a confirmation naming the Member and the points they lose; **Redeschide formularul**; stopping Presence; changing the points with a reason and a confirmation that names how many Members move from the old points to the new and, once the Form has closed, offers **Redeschide formularul pentru cei N**, unticked.

### Why

The managers' side is where an Event's Presence is run: one screen to show, one list to trust.

### Implementation boundary

- No printed or fixed QR and no location check.
- The Event stays a card with sheets; the links open pages, and no new Event page with tabs is built.

### Acceptance criteria

- A Group Responsible adds Presence to an Event, opens the code screen on a laptop and sees the number change every 30 seconds while the count rises as Members give the code.
- Outside the code's window the screen says when it opens or that it has closed.
- The list shows each Member in the right state, and the reason beside each one present without points.
- **Scoate din prezență** moves the Member to those removed and lowers the count.
- Changing the points after the Form closed shows the tick box with the right number; ticked, the list shows the Form open again.
- A BCE member who does not manage the Event sees the list and none of the actions.

### Required tests

- Vitest for the setup in the Event form, the code screen (refresh, count, closed states), the list in its three states and those removed, each action and its confirmation, and the read-only view for BCE.

### Blocked by

- Issue 4
- Issue 9

---

## Issue 11

**Title:** Presence for the Member: the code, the Form and the result (R67, part 3)

**Labels:** `frontend`, `page-calendar`

### Goal

A Member proves they are in the room by scanning the QR or typing the number, answers the Event's Form and sees what they received (spec §D page 8).

### What to build

- **`/prezenta/<event>?cod=<number>`,** the address the QR carries: signed in, it gives the code at once. Signed out, it leads through sign-in and back; the number is stale by then, so the page asks for the one on screen.
- **On the Event:** typing the six-digit number, for a Member inside the installed app.
- **After the code:** "Prezența ta este înregistrată.", then the Event's Form on the answer page of Issue 4.
- **The result:** the points received, or present without points with the sentence for the reason:
  - `no_points_set`: „Evenimentul nu acordă puncte.”
  - `set_by_you`: „Nu primești puncte pentru că tu ai stabilit punctajul.”
  - `bc_or_moderator`: „Membrii BC și Moderatorul nu primesc puncte de prezență.”
  - `not_awardable`: „Cine a stabilit punctajul nu îți poate acorda puncte în acest grup.”
- **While the Form is owed:** the Event shows it, with the day it closes; after that, that it has closed.
- **The Member's own Presence** on the Event: present, the points, their Response to reread.
- Refusals in the app's words: a wrong or old code, too many tries, Presence not open, the Member taken off the list.

### Why

For a volunteer the whole of Presence is this walk: code, Form, points.

### Implementation boundary

- The four sentences above are drafts for Alex to correct before merge.
- The app opens no camera of its own: the phone's camera reads the QR.

### Acceptance criteria

- A signed-in Member who scans the QR is recorded as present and lands on the Form.
- A signed-out Member who scans it signs in, is asked for the number on screen, and is recorded once they type it.
- A Member who typed a wrong number reads that it is wrong, and after ten tries that they must wait.
- After sending the Form the Member sees their points, or the sentence for their reason.
- A Member who gave the code and left finds the Form on the Event until the day it closes.

### Required tests

- Vitest for the address signed in and signed out, typing the code, each refusal, the result with points and with each of the four reasons, and the owed, closed and done states on the Event.

### Blocked by

- Issue 4
- Issue 9

---

## Where each decision lands

| Decision of the spec                                 | Issues       |
| ---------------------------------------------------- | ------------ |
| 1. Only BC and the Moderator write Forms             | 1, 3         |
| 2. Form, Formulare                                   | 3            |
| 3. Once, and final                                   | 2, 4         |
| 4. One instance per use; managers read only theirs   | 2, 4         |
| 5. The kind fixed at creation; the two labels        | 1, 3, 8      |
| 6. The Minimum Level decides who picks               | 1, 2, 4      |
| 7. A single set is read by BC; its item and Groups   | 2, 4         |
| 8. What a Response records                           | 2            |
| 9. Five question types                               | 1, 3         |
| 10. The lock; reworded questions marked              | 1, 3, 4      |
| 11. Answers outlive the item; archive; delete        | 1, 2, 4      |
| 12. Who writes Resources; BCE reads all              | 6, 7         |
| 13. Who reads a Resource; never a Cerere de aprobare | 6, 7         |
| 14. No Notification; the two Postează buttons        | 4, 6, 7      |
| 15. Points set in advance; present without points    | 8, 9, 10, 11 |
| 16. The changing code                                | 8, 10, 11    |
| 17. Presence by the code; the Form's window          | 8, 9, 11     |
| 18. The Form fixed; points change for everyone       | 8, 9, 10     |
| 19. Presence, not attendance; who reads              | 8, 10        |
| 20. Points are optional                              | 8, 9         |
| 21. Opening the Form again; Scoate din prezență      | 9, 10        |
| 22. Privacy Notice 1.6; stopping answers             | 2, 4, 5, 6   |
