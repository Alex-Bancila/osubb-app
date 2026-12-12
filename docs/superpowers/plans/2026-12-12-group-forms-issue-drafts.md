# Group Forms — issue drafts (ruling R68)

**Status: filed on 2026-12-12 on Alex's go-ahead ("file them and start implementing"), which also approved the Privacy Notice 1.7 text.** Issues 1, 2 and 3 are #1269, #1270 and #1271. The bodies below are the drafts as reviewed; the published issues carry the GitHub numbers, and #1271 dropped `ready-for-human` once the text was approved. Spec: `docs/superpowers/specs/2026-12-12-group-forms-design.md`.

## How they were filed

- **No duplicate exists.** A search of `Alex-Bancila/osubb-app` on 2026-12-12 for Forms and Groups found only closed R67 work.
- **The spec reaches `main` through a docs-only PR** of branch `claude/group-forms-design`, which also carries the glossary, the R67 amendment notes and the CLAUDE.md status line.
- **Order of creation:** Issue 1, then 2, then 3, so Issue 2's `Blocked by` names a real number. No umbrella: three issues, released together.
- **Labels:** existing ones only.

## Order and blockers

| Issue | GitHub | What                                                     | Blocked by |
| ----- | ------ | -------------------------------------------------------- | ---------- |
| 1     | #1269  | Group Forms on the server                                | none       |
| 2     | #1270  | Group Forms in Formulare, the editor and the picker      | 1          |
| 3     | #1271  | Privacy Notice 1.7: a Group's leadership reads its Forms | none       |

Issues 1 and 3 can run side by side. Issue 3 must reach production in the same Release as Issue 1, never after.

---

## Issue 1 — Group Forms on the server: a Form belongs to a Group (R68)

**Labels:** `backend`, `database`, `rls`, `testing`, `page-administrare`

## Goal

A Form belongs to one Group, as a Resource does. Its Group's Managers and Responsibles, and those of the Groups above, write it and read all of its answers. BC and the Moderator keep every power over every Form. Spec: `docs/superpowers/specs/2026-12-12-group-forms-design.md`, §A and decisions 1–4, 6 and 8.

## Why

Under R67, only BC and the Moderator write Forms and read a single set's answers. A Department that wants its own sign-up or feedback Form has to ask BC for it.

## What to build

- **`forms.group_id`** `not null`, referencing `groups`, indexed. Every existing Form is first filled with the Organization Group (`groups.is_organization`).
- **The writer gate.** `private.require_form_writer(p_group_id)` checks `private.can_manage_group_work(p_group_id)` instead of live level ≥ 6. It still holds the Profile `for share`, and every refusal is still `42501 form_manage_forbidden`.
- **Commands:**
  - `create_form` takes the Group.
  - `update_form` changes the Group only while the kind may change, else `PT409 form_group_locked`. The caller must write in both Groups.
  - `duplicate_form` takes the copy's Group.
  - `archive_form`, `unarchive_form` and `delete_form` gate on the Form's own Group.
  - `delete_form_instance_responses` stays at level ≥ 6.
  - A `min_level` above the caller's own Level is refused.
- **`forms_read`:** a writer sees their Form whatever its `min_level`, archived included. Anyone else sees it under R67's rule when they may place it somewhere:
  - a Form of the Organization Group: anyone holding a Group Manager or Responsible position anywhere, or BC+;
  - any other Form: anyone holding such a position on its Group, on a Group below it or on a Group above it.

  It is decided per Group (R54).

- **Placing** on an Announcement, a Resource or an Event's Presence refuses a Form outside the item's reach with `PT409 form_outside_group`. A Form of the Organization Group is within every reach. Any other Form is within reach of its own Group and the Groups below it.
- **Moving.** `update_event` and `update_resource` refuse a new Group that would put a carried Form outside its reach, with `PT409 form_outside_group` and the Form's id and title in DETAIL.
- **Reading Responses.** Every `caller_level() >= 6` branch that reads Responses also lets in whoever writes in the Form's Group, decided once per Group:
  - a single set;
  - every loc;
  - closed locs;
  - an archived Form.

  These branches are in `form_instance_reader_ids` or a sibling set, `form_instance_list`, `form_states`, and the results and by-person reads. `form_states` (or the Forms read) gains `can_write`.

- **`delete_group`** re-points the subtree's Forms, before deleting anything, to the nearest ancestor of the subtree's root, or to the Organization Group for a top-level root. `group_delete_summary` and the preview count the Forms that move and name where they go.
- Regenerated types, with the repo's own CLI.

## Implementation boundary

- Server, the generated types, and the queries the app already calls. The app's screens are Issue 2.
- No change to who answers a loc, to the lock, to wording history, or to Presence beyond the placing check.
- Every migration is dated after `main`'s newest, and every `create or replace` body is rebuilt from `main`'s latest version.

## Acceptance criteria

- A Group Manager, a Group Responsible, and a Manager of a Group above write a Group's Forms. A sibling Group's Manager, an ordinary member and a claimless caller are refused.
- Only BC and the Moderator write Forms of the Organization Group, and every Form present before the migration belongs to it.
- A Department's Form is placed on items of the Department and its Teams, and refused on a sibling's and on the Organization Group's items. An Organization Group Form is placed anywhere.
- An Event or Resource carrying a Department's Form cannot move outside the Department.
- A Form's writers read its single set, every loc (open and closed) and its archive. An item manager who does not write the Form reads only their own open loc. Only level ≥ 6 deletes Responses for good.
- Deleting a Team for good moves its Forms, with every Response, to its Department. Deleting a top-level Group moves them to the Organization Group.

## Required tests

- pgTAP in `supabase/tests/`, beside the R67 suites, covering every acceptance criterion. Also: the backfill, the `min_level` cap, the writer seeing their own Form above their Level, the Group change before and after the first placement, Duplică into a written Group, the claimless sweep, the grants roster and `conventions.test.sql`.
- Acceptance by mutation: revert each rule once (the gate, the reach, the move, each reading branch, the move in `delete_group`), and a named assertion fails.

## Blocked by

None — can start immediately.

---

## Issue 2 — Group Forms in Formulare, the editor and the picker (R68)

**Labels:** `frontend`, `page-administrare`

## Goal

A Group Manager or Responsible writes their Group's Forms in Administrare → Formulare. Every screen says who reads a Form's answers by its Group. Spec §B and decisions 5 and 7.

## Why

Issue 1 lets them write Forms. This issue gives them the page to do it in, and keeps the copy true: "doar BC" is only true for the Organization Group's Forms.

## What to build

- **Formulare (`FormulareTab.tsx`):**
  - **Creează** shows for anyone who writes in a Group.
  - Each card shows its Group.
  - The ⋯ actions follow the server's `can_write`.
  - The Group filter lists the Forms that belong to the chosen Group.
- **The editor (`FormEditorScreen.tsx`):**
  - A **Grup** field lists the Groups the writer writes in, preselected when there is only one. It locks with the kind and shows the same message.
  - **Duplică** asks for the copy's Group, prefilled with the original's when the copier writes there.
- **Copy.** The single-set kind reads **Un singur set de răspunsuri · doar conducerea grupului** on a Group's Form, and **· doar BC** on an Organization Group Form. The same split applies to:
  - the kind's description (`form-text.ts`);
  - the picker's note (`screens/forms/forms-text.ts`);
  - `FormArchiveDialog.tsx`;
  - Răspunsuri's notes (`FormResponsesScreen.tsx`).
- **The Form picker** (Event, Resource and Announcement forms) lists only Forms within the chosen Group's reach. Changing the item's Group clears a Form that no longer fits, with a note. The save names the Form when the server refuses with `form_outside_group`.
- **The Group delete dialog** names the Forms that move and the Group they move to.

## Implementation boundary

- Screens and their queries only. The server is Issue 1. The Privacy Notice is Issue 3.
- The app never works out who writes a Form; it reads `can_write` from the server.

## Acceptance criteria

- A Department's Coordonator creates a Form in their Department, places it on a Team's Event, and reads its answers in Răspunsuri. They do not see a sibling Department's Forms.
- BC sees every Form. The Organization Group is offered in the Grup field only to BC and the Moderator.
- After the first placement the Grup field is locked with the kind's message. Duplică puts the copy in a chosen Group.
- Formulare's filter on a Group lists that Group's Forms. A Form of another Group that is used there is not listed.
- No screen says "doar BC" about a Group's Form.

## Required tests

- Vitest for:
  - the Grup field and its lock;
  - Duplică's Group;
  - the filter and the card's Group;
  - the copy for both kinds of Group;
  - the picker's reach and its clearing on a Group change;
  - the `form_outside_group` message.
- A browser check on a phone and on a laptop, with screenshots in the PR, of Formulare and the editor for a Group Manager.

## Blocked by

- Issue 1

---

## Issue 3 — Privacy Notice 1.7: a Group's leadership reads its Forms (R68)

**Labels:** `backend`, `database`, `frontend`, `docs`, `ready-for-human`

## Goal

The Privacy Notice says that a Form's Group leadership reads all its answers, including after it is no longer used. Every Member acknowledges version 1.7. Spec §Privacy Notice 1.7 and decision 9.

## Why

Notice 1.6 says only BC and the Moderator see every Form answer and the answers of a Form no longer used. After Issue 1, a Group's leadership does too.

## What to build

- `docs/legal/politica-de-confidentialitate.md` (the source of truth) and `app/src/screens/privacy/PrivacyNoticeContent.tsx`, with the text in the spec, once Alex has approved it:
  - a new bullet in section 4;
  - the Forms bullet in section 6;
  - the version line and the header comment.
- A migration raising `org_settings.privacy_notice_version` to 1.7.

## Implementation boundary

- Text and version only. No change to who reads what: that is Issue 1.

## Acceptance criteria

- `/confidentialitate` shows version 1.7 with the approved text.
- A signed-in Member is asked to acknowledge 1.7 once.

## Required tests

- The existing Notice tests updated to 1.7: the version check and the text in both places.

## Blocked by

None — can start immediately. It ships in the same Release as Issue 1, never after.
