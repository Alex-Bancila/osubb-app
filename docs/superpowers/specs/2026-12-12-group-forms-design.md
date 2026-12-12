# Group Forms — design

Ruling R69, 2026-12-12. It amends ruling R67 (`2026-11-16-forms-resources-presence-design.md`): its decision 1, its first non-goal, and every power R67 keeps for BC and the Moderator over a Form, except deleting Responses for good.

## The request

> "i want any Group Manager or Responsabil to be able to create forms for their own group"

Why: under R67 only BC and the Moderator write Forms. A Department that wants a sign-up or a feedback Form for its own Event has to ask BC to write it, and BC alone reads a single set's answers. Resources already belong to a Group and are written by its leadership. Forms now follow the same rule.

## Decisions (ruling R69)

1. **A Form belongs to one Group, as a Resource does.** That Group's Group Managers and Group Responsibles write it, and so do those of the Groups above it. BC and the Moderator write every Form. A Form for the whole organization belongs to the Organization Group, where only BC and the Moderator write. Every existing Form moves to the Organization Group, so nothing changes for the Forms in use today.
2. **Where a Form may be placed.** A Form of the Organization Group may be placed on any Event, Resource or Announcement, as every Form may today. Any other Form may be placed only on items of its own Group and of the Groups below it. The Organization Group is a top-level Group like the Departments, not their parent, which is why it is named here. The Minimum Level still decides who sees a Form in Formulare and may place it (R67 decision 6). The exception is the Form's writers, who always see the Forms they write. A writer cannot set a Minimum Level above their own, as on an Event or a Resource.
3. **A Form's writers hold the powers R67 gave BC over it.** For their own Form they:
   - read its single set of answers;
   - read every loc of it, open or closed;
   - read its archive;
   - create, edit, Duplică, Arhivează, Scoate din arhivă, and Șterge while it has no Responses.

   Deleting a closed loc's Responses for good stays with BC and the Moderator, as deleting a Member does (R59). BC and the Moderator keep every power over every Form. An item's managers still read their own open loc whether or not they write the Form (R67 decision 6). A writer never reads another Group's Forms beyond the locuri of items they manage.

4. **A Form's Group may change until the Form is first placed or answered.** This is the same window as its kind. The caller must write in both Groups. After that, Duplică makes a copy in any Group the copier writes in, and the Form keeps its own answers. To retire it, its writers archive it.
5. **Copy.** On a Group's Form the single-set kind reads **Un singur set de răspunsuri · doar conducerea grupului**. A Form of the Organization Group keeps **· doar BC**. Every sentence that today says the answers are read only by BC and the Moderator says, on a Group's Form, that the Group's leadership reads them: the kind's description, the Form picker's note, Arhivează's confirmation and Răspunsuri's notes.
6. **Deleting a Group for good (R38) never deletes a Response.** The Forms of the Group and of every Group below it move to the nearest Group above the subtree that remains, each with all its Responses; for a top-level Group that is the Organization Group. The deleted items' locuri close, as they do when an item is deleted. Forms never block the delete, and its confirmation names how many Forms move and where.
7. **Formulare's Group filter lists the Forms that belong to the chosen Group.** Each card shows its Group. Where a Form is used stays on its card ("pus în 4 locuri") and in Răspunsuri. Răspunsuri's own filter keeps reading locuri by their item's Group, unchanged.
8. **An item cannot leave its Form's reach.** If an Event or a Resource carries a Form of another Group, it cannot move to a Group outside that Form's reach. The save is refused with a message naming the Form. The manager takes the Form off first, which closes its loc, or chooses a Group within the Form's reach. An Event whose Presence has started keeps its Form (R67 decision 18), so it cannot move out at all. An Announcement never changes Group, so the rule does not reach it.
9. **Privacy Notice 1.7 ships in the same Release.** Its text is below, approved by Alex on 2026-12-12. Every Member acknowledges it again at their next sign-in.

## Beside ruling R68 (BCE powers)

R68 was decided the same day in another session (`2026-12-12-bce-child-group-powers-design.md`, #1267, #1268; not on `main` when this was written). The two rulings fit together, with one reading to keep:

- R68 point 12 says a single set's answers stay BC's and the Moderator's "wherever it is placed". Under R69 that holds for a Form of the Organization Group. A Group's single set is read by that Group's writers (decision 3), wherever in its reach it is placed, including on an Announcement with the organisation Audience.
- R68 point 12 lets every BCE member read a separate loc on an OSUBB-wide Event. That adds readers to a loc and takes none away, so it stands beside decision 3.
- R68 Part 1 lets a BCE leader delete a Group in their Reach for good. Decision 6 applies to any deleter: the Group's Forms move up with their Responses.
- Both rulings change `private.delete_group_impl`. Whichever merges second rebuilds that body from `main`'s latest version (`CLAUDE.md`).

## Names

- **Form**, **Form Instance (loc)**, **Group Manager**, **Group Responsible**, **Organization Group**: unchanged terms in `CONTEXT.md`, whose Form and Form Instance entries carry R69.
- A Form's **writers**: whoever writes in its Group. In code that is `private.can_manage_group_work(forms.group_id)`. It is not a new glossary term.
- In copy, a Group's leadership is **conducerea grupului**. The Privacy Notice says **coordonatorii grupului**, as its section 4 already does.

## What exists (main at 86312cc3)

- `forms` has no Group. `private.require_form_writer()` lets live level ≥ 6 through and refuses everyone else with `42501 form_manage_forbidden`.
- The `forms_read` policy: a holder of any Group Role, or BC+, at or above `min_level`. An archived Form is seen only at level ≥ 6.
- `private.form_instance_reader_ids()` gives an item's managers their own open separate loc, without archived Forms. Every other read of Responses goes through a `caller_level() >= 6` branch:
  - a single set;
  - every loc of a Form;
  - closed locs;
  - an archived Form.

  These branches are in `form_instance_list`, the results and by-person reads, and `form_states`.

- Placing: `private.place_announcement_form` and `private.place_resource_form`, and `set_event_presence` for an Event. None of them looks at a Group.
- `update_event` and `update_resource` take `p_group_id`; `update_announcement` does not.
- `delete_group` (R38, `20261005022559_delete_for_good.sql`) knows nothing of Forms.
- In the app:
  - Formulare is `screens/administrare/formulare/FormulareTab.tsx`. Its Group filter reaches Forms through their locuri.
  - The editor is `FormEditorScreen.tsx`.
  - The kind's label and description are in `form-text.ts`.
  - The picker's note is in `screens/forms/forms-text.ts`.
  - "doar BC și Moderatorul" also appears in `FormArchiveDialog.tsx`, `FormResponsesScreen.tsx` and `PrivacyNoticeContent.tsx`.

## Design

### A. Server

- **`forms.group_id`** `bigint not null references public.groups (id)`, indexed. The migration first fills every existing Form with the Organization Group (`groups.is_organization`), then sets the column `not null`. It has no cascade: `delete_group` moves Forms before it deletes their Group (decision 6).
- **The writer gate.** `private.require_form_writer(p_group_id)` replaces the level check with `private.can_manage_group_work(p_group_id)`. That covers BC and the Moderator everywhere, and a Group Manager or Responsible on the Group's path. For the Organization Group, as for Resources, a test confirms it rather than a special case. The gate still holds the Profile `for share`. Every refusal stays `42501 form_manage_forbidden`.
- **The Form commands:**
  - `create_form` takes `p_group_id`.
  - `update_form` takes `p_group_id`. It may change the Group only while the kind may change; otherwise it raises `PT409 form_group_locked`. The caller writes in both Groups.
  - `duplicate_form` takes the copy's Group, which the caller must write in.
  - `archive_form`, `unarchive_form` and `delete_form` gate on the Form's own Group.
  - `delete_form_instance_responses` stays at live level ≥ 6.
  - A `min_level` above the caller's own Level is refused with `PT400 form_min_level_above_caller`. The builder keeps the name the Event and Resource commands already use for this, if one exists.
- **`forms_read`:** a live Member who writes in the Form's Group sees it, archived or not, whatever its `min_level`. Anyone else sees it under R67's rule, at or above `min_level` and not archived, when they may place it somewhere:
  - for a Form of the Organization Group, anyone holding a Group Role anywhere, or BC+;
  - for any other Form, anyone holding a Group Manager or Responsible position on the Form's Group, on a Group below it or on a Group above it, or BC+.

  It is decided per Group, never per Form row (R54).

- **Placing:**
  - `place_announcement_form`, `place_resource_form` and `set_event_presence`, with their create and update paths, refuse a Form outside the item's reach with `PT409 form_outside_group`. The Form is outside the reach when it is not of the Organization Group and its Group is neither the item's Group nor a Group above it.
  - `update_event` and `update_resource` refuse to move an item whose loc's Form would fall outside the new Group's reach, with the same error. DETAIL carries the Form's id and title, and the app names the Form.
- **Reading Responses.** Every `caller_level() >= 6` branch listed above becomes "writes in the Form's Group", with level ≥ 6 still covering every Form:
  - in `private.form_instance_reader_ids`, or a sibling set it unions;
  - in `form_instance_list`, `form_states`, and the results and by-person reads.

  Authority is decided once per Group of a Form, never once per instance or per Response (R54). The item managers' rule is unchanged.

- **`delete_group`.** Before the Groups are deleted, every Form whose Group is in the subtree is re-pointed to the nearest ancestor of the subtree's root, or to the Organization Group when the root is top-level. `group_delete_summary` and `group_delete_preview` count those Forms and name the Group they move to. Mode "empty" ignores Forms, since a Form is not content of the Group's own.
- **Archiving a Group** changes nothing about its Forms. Who writes them follows `can_manage_group_work` on an archived Group, exactly as Resources do.
- Live changes: `forms` already carries `broadcast_change`. The types are regenerated with the repo's own CLI.

### B. App

- **Formulare:**
  - **Creează** shows for anyone who writes in at least one Group: `managesAnyGroup`, or `manageRoles` for BC and the Moderator.
  - Each card shows its Group.
  - The ⋯ actions show per Form from a server field (`can_write` on the Forms read). The app never works out authority itself.
  - The Group filter lists the Forms of the chosen Group (decision 7).
- **The editor:**
  - A **Grup** field lists the Groups the writer writes in. It is preselected when there is only one. The Organization Group is listed for BC and the Moderator.
  - The field locks with the kind and shows the same message.
  - **Duplică** asks for the copy's Group, prefilled with the original's when the copier writes there.
- **Copy (decision 5):** the kind's label and description, the picker's note, Arhivează's dialog and Răspunsuri's notes read from the Form's Group. The Organization Group says "doar BC și Moderatorul"; any other Group says "conducerea grupului".
- **The Form picker** in the Event, Resource and Announcement forms lists only Forms within the chosen Group's reach. Changing the item's Group in the form clears a Form that no longer fits, with a note. The server still decides.
- **The Group delete dialog** names the Forms that move and where to.
- **Privacy Notice 1.7:**
  - `docs/legal/politica-de-confidentialitate.md` and `PrivacyNoticeContent.tsx` change together;
  - a migration raises `privacy_notice_version` to 1.7.

### C. Tests (each with its part, same PR)

- **pgTAP:**
  - Writing:
    - a Group Manager, a Group Responsible and a Manager above the Group write its Forms;
    - a sibling Group's Manager, an ordinary member and a claimless caller are refused;
    - only BC and the Moderator write in the Organization Group;
    - a `min_level` above the caller's is refused;
    - writers see their own Forms above their Level and archived.
  - Placing:
    - inside the reach and on a Group below it;
    - refused on a sibling and on the Organization Group's own items for a Department's Form;
    - an Organization Group Form placed anywhere.
  - Moving: an Event or Resource moved out of its Form's reach is refused, and moved within it is allowed.
  - The Form's Group:
    - it changes before the first placement and is refused after it;
    - both Groups must be written by the caller;
    - Duplică goes into a Group the copier writes in.
  - Reading:
    - a writer reads the single set, every loc (open and closed) and the archive;
    - an item manager who does not write the Form reads only their own open loc;
    - a sibling Group's Manager reads nothing;
    - deleting Responses for good stays at level ≥ 6.
  - `delete_group`: Forms with Responses move to the nearest surviving ancestor, and a top-level Group's go to the Organization Group, with no Response lost. The preview counts them.
  - The backfill, the claimless sweep, the grants roster and `conventions.test.sql`.
- **Vitest:**
  - the editor's Grup field and its lock;
  - Duplică's Group;
  - the Formulare filter and the card's Group;
  - the copy for both kinds of Group;
  - the picker's reach and the clearing on a Group change;
  - the Notice 1.7 text.
- **Acceptance by mutation:** revert each rule once, and a named assertion fails.

## Delivery

Three issues, released together:

1. **Server** (§A): no blockers.
2. **Formulare, the editor and the picker** (§B without the Notice): blocked by 1.
3. **Privacy Notice 1.7**: no blockers. It must reach production in the same Release as 1, never after.

## Non-goals

- No Form written from an Event, a Resource or an Announcement (unchanged).
- No reading across Groups. A writer reads their own Forms and the locuri of items they manage, nothing of a sibling Group's.
- No permanent deletion of Responses below BC.
- No change of a Form's Group after its first placement or answer.
- No Notification for a new Form, and no change to who answers a loc.
- No Group-less Forms: every Form has a Group.

## Left to the builder

- The exact error names, kept in the vocabulary of `docs/backend/conventions.md`.
- Whether placing and moving share one helper for "is this Form within that Group's reach".
- How `can_write` reaches the Forms list (a column on `form_states`, or a read of its own).

**As built in #1269:**

- **Error names.**
  - The Minimum Level cap is `PT400 form_min_level_above_actor`, the name Resources already use (`resource_min_level_above_actor`). The Moderator is exempt.
  - The cap applies when the Minimum Level changes. A level BC set above a writer's own stays while the writer leaves it alone.
  - Creating a Form in an archived Group, moving one there or copying one there is refused with `PT409 group_archived`, as for a Resource.
- **One reach helper.** `private.require_form_reach` serves placing and moving. Moving is guarded by three `before update of group_id` triggers (`events_guard_form_reach`, `resources_guard_form_reach`, `announcements_guard_form_reach`), so every path that moves an item is covered, the Announcement an Event command moves included.
- **`can_write`.** `form_states` returns a row for exactly the Forms the caller writes, so a row is the sign. No new column.
- **Duplică.** A copy of a Form whose Minimum Level is above the copier's own gets the highest level on the ladder at or below the copier's level, rather than a refusal.
- **Changing a Form's Group** deletes its unused instances, as a change of kind does. It is allowed only before the first placement, so those instances hold no Response.
- **Deleting a Group.** `private.move_group_forms` also moves the closed locuri that the subtree's items left behind, whatever their Form's Group, to the same heir. Their `group_id` must name a Group that still exists.
- **Signatures.** `create_form`, `update_form` and `duplicate_form` take the Group last, defaulting to null, so installed apps keep working until #1270:
  - null on `create_form` is the Organization Group;
  - null on `update_form` and `duplicate_form` is the Form's own Group.

## Privacy Notice 1.7 (approved by Alex on 2026-12-12)

Section 4, "Cine vede datele tale în organizație", gets a new bullet after the one about item managers:

> - **Coordonatorii grupului căruia îi aparține un formular**, și cei ai grupurilor de deasupra lui, văd toate răspunsurile la acel formular, inclusiv după ce nu mai este folosit sau după ce a fost arhivat.

Section 6, "Cât păstrăm datele", changes the Forms bullet to:

> - **Răspunsurile la formulare:** rămân și după ce formularul nu mai este folosit (de exemplu după ștergerea anunțului pe care se afla); de atunci, în afară de tine, le văd doar coordonatorii grupului căruia îi aparține formularul, BC și Moderatorul. Doar BC și Moderatorul le pot șterge definitiv. Un răspuns trimis nu se mai poate modifica.

The version line:

> _Versiunea 1.7 — <data>. Secțiunea „Cine vede datele tale” adaugă coordonatorii grupului căruia îi aparține un formular, iar secțiunea „Cât păstrăm datele” spune cine vede răspunsurile după ce formularul nu mai este folosit._
