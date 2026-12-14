# Downloading a Form's Responses — issue drafts (ruling R70)

**Status: filed on 2026-12-14 on Alex's go-ahead ("Yes, file and build"), which also approved the Privacy Notice 1.8 text in the spec.** Issues 1, 2 and 3 are #1278, #1279 and #1280. The bodies below are the drafts as reviewed; the published issues carry the GitHub numbers. Spec: `docs/superpowers/specs/2026-12-14-form-responses-download-design.md`.

## How they were filed

- **No duplicate exists.** A search of `Alex-Bancila/osubb-app` on 2026-12-14 for xlsx, export, Descarcă and Google Sheets found none.
- **The spec reaches `main` through a docs-only PR** of branch `claude/form-responses-download-design`, which also carries the glossary.
- **Order of creation:** Issue 1, then 2, then 3, so Issue 2's `Blocked by` names a real number. No umbrella: three issues, released together.
- **Labels:** existing ones only.

## Order and blockers

| Issue | What                                                        | Blocked by |
| ----- | ----------------------------------------------------------- | ---------- |
| 1     | The server read `form_responses_export`                     | none       |
| 2     | Descarcă on Răspunsuri, the .xlsx writer and its three tabs | 1          |
| 3     | Privacy Notice 1.8: downloading Form answers                | none       |

Issues 1 and 3 can run side by side. Issue 3 must reach production in the same Release as Issue 2, never after.

---

## Issue 1 — Downloading a Form's Responses: the server read (R70)

**Labels:** `backend`, `database`, `rls`, `testing`, `page-administrare`

## Goal

One server read gives the app everything a Form's Responses file needs, for exactly the Responses the caller reads on Răspunsuri: one loc, or every loc of the Form for its writers, BC and the Moderator. Spec: `docs/superpowers/specs/2026-12-14-form-responses-download-design.md`, §A and decisions 3–4.

## Why

Răspunsuri reads a loc's answers one Response at a time (`form_answers` per Response), so a file of a whole Form built from those reads would cost hundreds of round trips. The read also has to hold the download to the same people who read the answers, so nobody gets a file with more than their page shows.

## What to build

- `public.form_responses_export(p_form_id bigint, p_instance_id bigint default null)` returning one jsonb:
  - the Form: id, title, kind, Group, archived;
  - its questions in order: type, required, scale end labels, options in order, every earlier wording with its date;
  - the locs included: id, label, Group, closed, and for a Presence loc its Event and whether the caller reads that Event's list of those present;
  - the Responses: id, loc, Member, `role_at`, `groups_at`, `via_label`, `sent_at`, whether an Event took the Member off its list of those present (true or false only where the caller reads that list: live level ≥ 5 or the Event's managers, as `event_presence_entries_read`; null otherwise, never "not taken off"), and their answers: text, option ids, scale.
- **Gate:**
  - **A loc** (`p_instance_id` given, belonging to the Form): the caller must be someone `form_instance_view` reports with `can_read_responses`. The caller's own Response never counts.
  - **The whole Form** (`p_instance_id` null): the caller must write the Form (`private.can_manage_group_work(forms.group_id)`) or be at live level ≥ 6.
  - **Refusals** match the existing reads: `PT404 form_instance_not_found` for a loc and `PT404 form_not_found` for the Form, so nothing reveals that a Form or loc exists.
  - The predicate is shared with the Răspunsuri reads through one helper, not copied.
- No contact details: the app reads them through `member_contacts`, which keeps its own rule.
- `security definer`, `set search_path = ''`, `stable`, execute granted to `authenticated` only, with a comment naming R70.

## Implementation boundary

Read only: no table, column or policy changes. The migration is dated after the newest on `main`.

## Acceptance criteria

- For an item's manager, a Form's writer, BC, the Moderator, and a BCE member reading an OSUBB-wide Event's loc (R68), a loc's export returns exactly the Responses a plain `select` of `form_responses` returns for that caller on that loc.
- An ordinary Member who answered the loc is refused.
- An item's manager asking for the whole Form is refused.
- A loc that does not belong to the given Form is refused.
- A Form's writer gets a closed loc and an archived Form's locs.
- Answers, earlier wordings, and question and option order come back as stored, a Mai multe variante answer included.
- On a Presence loc, who was taken off the Event's list is marked for those who read that list, and null for a Form's writer below the Event's Level.

## Required tests

- `supabase/tests/form_responses_export.test.sql`, covering every acceptance criterion.
- **Mutation:** dropping the gate fails the refusal assertions; letting the caller's own Response count fails the Member case.
- `conventions.test.sql` and the grants roster stay green.

## Blocked by

None — can start immediately.

---

## Issue 2 — Descarcă on Răspunsuri: an .xlsx with Răspunsuri, Întrebări and Grafice (R70)

**Labels:** `frontend`, `page-administrare`

## Goal

Whoever reads a loc's Responses on Răspunsuri downloads them as an Excel file: that loc, or the whole Form for those who read every loc of it. The file has three tabs: the answers, the questions with their earlier wordings, and a count table with a real Excel chart for every closed question. Spec: `docs/superpowers/specs/2026-12-14-form-responses-download-design.md`, §B and decisions 1–8.

## Why

Leadership wants to sort, filter and chart a Form's answers outside the app, as Google Forms allows. A Google Sheet button waits until Alex has access to OSUBB's Google Workspace. An .xlsx opens in Excel, and in Google Sheets after an upload to Drive.

## What to build

- **A Descarcă button on Răspunsuri,** shown when the loc's `can_read_responses` holds and it has at least one Response. It opens a dialog:
  - **Acest loc / Toate locurile formularului:** the second option only for the Form's writers, BC and the Moderator, naming how many locuri.
  - **Include emailul și telefonul:** off by default, shown only at live level ≥ 5. The contacts come from `member_contacts`, at most 200 ids a call.
  - **Descarcă:** stays busy until the file is saved; a refusal shows command-reason copy.
- **The file** `<Form title> – <loc label or „toate locurile”> – <YYYY-MM-DD>.xlsx`, from `form_responses_export`.
- **The Răspunsuri tab:**
  - The header row is frozen and has a filter.
  - Columns:
    - Trimis la: a date cell in Romania's time, `dd.mm.yyyy hh:mm`;
    - Loc: whole Form only;
    - Membru;
    - Rol atunci;
    - Grupuri atunci and Prin: single set only;
    - Email and Telefon: when ticked;
    - Scos din prezență: an Event's Presence loc only, whose list the viewer reads (from the export, never a separate read);
    - then one column per question, headed by its current wording.
  - Cells:
    - text answers as text;
    - O singură variantă: the label;
    - Mai multe variante: the labels in option order joined by `; `;
    - Scală 1–5: a number, with the header the question alone;
    - an unanswered question: empty.
- **The Întrebări tab:** Nr., Întrebare, Tip, Obligatoriu, Variante (`1 = …, 5 = …` for a scale) and Formulări anterioare (each with its date).
- **The Grafice tab:** per closed question, in order:
  - a title;
  - a count table: options with count and share, or grades 1–5 with count and the average under them;
  - a real Excel chart drawn from the table's cells: horizontal bars for options, columns for the scale.

  Counts and shares match Răspunsuri › Rezumat. A whole-Form file counts every loc together.

- **The app's own small .xlsx writer** on a zip library (`fflate` or equal: permissive licence, maintained, no open advisory), since no free library writes charts. It writes the workbook, the sheets, shared strings, styles, one drawing part per sheet with charts (a worksheet holds one) and one chart part per chart, with relationships and content types. Writer and download sit in a lazy chunk, out of the precache and cached at runtime, like the Formatted Text editor.

## Implementation boundary

No server change beyond Issue 1, and no Google sign-in or Google API. The Content Security Policy is unchanged.

## Acceptance criteria

- The whole-Form option and the contacts box appear only for the people decisions 4 and 5 name. Anyone else who reads the loc sees Descarcă without them.
- A downloaded file opens without a repair prompt in Excel or LibreOffice, and in Google Sheets after an upload to Drive. It shows the three tabs and the charts; dates sort as dates, and the scale column averages.
- For one loc, the Grafice counts equal `form_instance_results`.
- It works on a phone: iOS share sheet, Android Downloads.

## Required tests

- **Vitest:**
  - the row builder: each question type, an unanswered question, a single set's columns, the Loc column, contacts only when ticked, Presence removal;
  - the Întrebări rows, with earlier wording;
  - the Grafice counts against `form_instance_results` for a loc;
  - the writer's package: every part in `[Content_Types].xml` and every relationship resolving, read back with a zip reader;
  - the dialog: who sees what, busy, refusal;
  - the file name.
- **PR screenshots** of the file in Excel or LibreOffice and in Google Sheets, every tab.

## Blocked by

- #1278

---

## Issue 3 — Privacy Notice 1.8: downloading Form answers (R70)

**Labels:** `backend`, `database`, `docs`, `frontend`

## Goal

The Privacy Notice says that whoever reads a Form's answers may download them into a file, and what happens to such a copy. Every Member acknowledges version 1.8 at their next sign-in. Spec: `docs/superpowers/specs/2026-12-14-form-responses-download-design.md`, decision 9 and "Privacy Notice 1.8", with the text Alex approved.

## Why

A downloaded file is a copy of Members' named answers outside the app. Deleting a Response, a Form or an account no longer reaches it, which section 6 of Notice 1.7 does not say.

## What to build

- `docs/legal/politica-de-confidentialitate.md` and `app/src/screens/privacy/PrivacyNoticeContent.tsx`:
  - the new paragraph in section 4;
  - the new bullet in section 6;
  - the version line 1.8 with the Release date;
  - the header comment's approval note.
- A migration raising `org_settings.privacy_notice_version` to `1.8`, dated after the newest on `main`.

## Implementation boundary

Text and version only, per the version rule in the Notice's header comment. Nothing else changes.

## Acceptance criteria

- The page and the post-sign-in step show 1.8 with the approved text.
- A Member who acknowledged 1.7 is asked again.

## Required tests

- The privacy notice tests updated to 1.8.
- The pgTAP check of `privacy_notice_version` updated.

## Blocked by

None — can start immediately. It ships in the same Release as Issue 2, never after.
