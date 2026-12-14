# Downloading a Form's Responses — design

Ruling R70, 2026-12-14. It adds to rulings R67 (`2026-11-16-forms-resources-presence-design.md`) and R69 (`2026-12-12-group-forms-design.md`) without changing who reads what: whoever reads a loc's Responses on Răspunsuri may now download them as an Excel file.

## The request

> "in google forms there is a feature that lets you export the data of the responses in a google sheet format, i want you to analyze the possibility of doing the same, worst case in any other table format, worst case an md with tables, but i want to do it in google sheet format if possible"

Why: Răspunsuri shows a Form's answers one loc at a time, in the app only. A Department that wants to sort the feedback of ten Events, filter a sign-up list or hand a chart to a meeting has to copy the answers by hand.

## What was weighed

- **A real Google Sheet** is possible from the browser. A one-off Google sign-in, made only when the button is pressed, grants the app the right to create files in the exporter's own Drive (`drive.file`). The app keeps no Google login. It needs a Google Cloud project with a sign-in client in OSUBB's Google Workspace, a change to the app's Content Security Policy (`connect-src`), and Google named in the Privacy Notice. **Deferred:** Alex has no access to the Workspace today (decision 2).
- **A live-linked Sheet**, as Google Forms keeps, would need the server to hold a Google login per Sheet and write to it on every answer. Answers would keep leaving the app after an archive or a Member Deletion. Refused (decision 1).
- **CSV** is weaker than .xlsx: Excel with Romanian settings expects `;` and splits a comma file wrongly, and a CSV has one table, no dates and no charts. **Markdown tables** open in neither Excel nor Sheets.
- **.xlsx** is Excel's format, and the format Google Sheets downloads by default. Drive opens an uploaded .xlsx in Sheets, with its tabs, dates, numbers and simple charts. It stays an Excel file there until **File → Save as Google Sheets**.

## Decisions (ruling R70)

1. **A one-time copy.** Each download writes the answers as they are at that moment. Nothing is sent afterwards, and an answer deleted later is never copied again.
2. **An Excel file (.xlsx), no Google Sheet for now.** A button that creates a Google Sheet in the exporter's Drive is a later step, once Alex has access to OSUBB's Google Workspace (Non-goals).
3. **Whoever reads a loc's Responses on Răspunsuri downloads them.** An item's managers download its loc. A Form's writers (its Group's Managers and Responsibles, and those above) download any loc of it, or the whole Form, as they read them (R69 decision 3). BC and the Moderator download every Form. Nobody gets a file with more than Răspunsuri shows them. A Member never downloads through their own Response.
4. **One loc, or the whole Form.** On Răspunsuri, Descarcă asks for this loc or every loc of the Form. The whole Form is offered only to those who read every loc of it: its writers, BC and the Moderator. It comes as one table with a **Loc** column naming each answer's item, so a filter shows one Event at a time and totals work across all of them.
5. **The person.** Each row carries what Răspunsuri shows: the name, the Role held when they answered, and when they sent it. A single set adds the Groups they belonged to then and the item they answered through. The email and the phone are added only when the downloader ticks **Include emailul și telefonul**. The box is off by default and shown only to those who already read Members' contact details (BC, BCE and the Moderator, `member_contacts`).
6. **One row per Response, one column per question, in the Form's order.** Each header is the question's current wording.
   - Răspuns scurt and Paragraf: the text.
   - O singură variantă: the chosen option's label.
   - Mai multe variante: the chosen labels in one cell, in the options' order, joined by `; `.
   - Scală 1–5: the grade as a number, so averages, sorting and charts work. The header is the question alone.
   - A question left unanswered: an empty cell.
7. **An Întrebări tab.** Each question in order: its type, whether it is required, its options (a scale's two end labels: what 1 and 5 mean), and every earlier wording with the date it changed. A reader of the file then knows what the people who answered first were asked.
8. **A Grafice tab.** Every closed question gets a count table and a chart beside it, counted at the moment of download.
   - A choice question: each option, how many chose it and the share, with a horizontal bar chart.
   - A scale: each grade 1 to 5, how many gave it, and the average, with a column chart.
   - Open text questions get none.

   The counts and shares are those of Răspunsuri › Rezumat; a whole-Form file counts every loc together. The charts are real Excel charts, not pictures, so they open as charts in Excel and in Google Sheets after an upload.

9. **Privacy Notice 1.8 ships in the same Release.** It says who may download answers and what happens to a copy. Its text is below, approved by Alex on 2026-12-14. The download dialog carries no reminder of its own. Every Member acknowledges the Notice again at their next sign-in.

## Names

- **Descarcă răspunsurile** is the action on Răspunsuri. The file is a copy of the Responses, never "an export to Google Sheets" while no such button exists.
- The file's tabs are **Răspunsuri**, **Întrebări** and **Grafice**.
- The choice in the dialog reads **Acest loc** / **Toate locurile formularului**.
- The box reads **Include emailul și telefonul**.

## What exists (main at 08b94203)

- **Răspunsuri** (`/administrare/formulare/raspunsuri`, `FormResponsesScreen.tsx`) reads one loc at a time, in three views: Rezumat, Întrebare and Persoană. Its loc list comes from `form_instance_list(group, form)`. `form_instance_view(instance)` gives the questions with their earlier wordings (`reworded`) and `can_read_responses`. `form_instance_results(instance)` gives the counts.
- **The Responses** are read by person from `form_responses` and, one Response at a time, from `form_answers`, under `form_responses_read` and its twin on `form_answers`. A whole loc in the browser is therefore one read per Response, and a whole Form is that again per loc.
- **Contacts** are read through `public.member_contacts(p_ids)`: every Profile at live level ≥ 5, at most 200 ids a call.
- **The app writes no file today.** Its dependencies include no spreadsheet or zip library. `CsvImportDialog.tsx` only reads a CSV.
- **The Content Security Policy** (`app/src/pwa/_headers.template`) allows `connect-src` to the app and Supabase only. A download built in the browser needs no change to it.

## Design

### A. Server

`public.form_responses_export(p_form_id bigint, p_instance_id bigint default null)` returns one jsonb with everything the file needs. With `p_instance_id` it covers that loc, which must belong to the Form. Without it, every loc of the Form, which is allowed only to the Form's writers, BC and the Moderator.

- **Gate:**
  - A loc requires what `form_instance_view` reports as `can_read_responses`. The caller's own Response never counts.
  - The whole Form requires writing the Form (`private.can_manage_group_work(forms.group_id)`) or live level ≥ 6.
  - A caller who may not is refused as `form_instance_view` refuses: `PT404 form_instance_not_found` for a loc and `PT404 form_not_found` for the Form. That way the refusal never tells someone a Form or loc exists.
  - The gate's predicate is the one the Răspunsuri reads already use, shared through one helper, not copied.
- **Contents:**
  - the Form: id, title, kind, Group, archived;
  - its questions in order: type, required, scale end labels, options in order, and every earlier wording with its date;
  - the locs included: id, label, Group, closed, and for a Presence loc its Event and whether the caller reads that Event's list of those present;
  - the Responses: id, loc, Member, `role_at`, `groups_at`, `via_label`, `sent_at`, and whether an Event took the Member off its list of those present (true or false only where the caller reads that list: live level ≥ 5 or the Event's managers, as `event_presence_entries_read`; null otherwise, never "not taken off");
  - each Response's answers: text, option ids, scale.

  Within that, it returns exactly the Responses the caller reads on Răspunsuri.

- **No contacts.** The app reads them through `member_contacts`, which keeps its own rule.
- `security definer` with `set search_path = ''`, `stable`, granted to `authenticated` only. Its comment names R70.

### B. App

- **Răspunsuri gets a Descarcă button** beside the loc. It is shown when `can_read_responses` holds and the loc has at least one Response. It opens a dialog:
  - **Ce descarci:** Acest loc / Toate locurile formularului. The second option is shown only to the Form's writers, BC and the Moderator, and the dialog then names how many locuri.
  - **Include emailul și telefonul:** off by default, shown only at live level ≥ 5.
  - **Descarcă** builds the file in the browser and saves it. The dialog stays open, with the button busy, until the file is saved. A refusal shows the usual command-reason copy.
- **The file name** is `<Form title> – <loc label or „toate locurile”> – <YYYY-MM-DD>.xlsx`, with characters a file name cannot hold replaced.
- **The Răspunsuri tab:**
  - The header row is frozen, with a filter on it and column widths set.
  - Columns in this order:
    - Trimis la: a date cell in Romania's time, format `dd.mm.yyyy hh:mm`;
    - Loc: whole-Form file only;
    - Membru: the name as Răspunsuri shows it;
    - Rol atunci;
    - for a single set, Grupuri atunci (names joined by `; `) and Prin (the item's label);
    - Email and Telefon, when ticked;
    - for an Event's Presence loc whose list of those present the viewer reads, Scos din prezență, reading „Da” for a Member taken off, as the page's badge says (the export says whom that is, decided by the Event's own read rule);
    - then one column per question (decision 6).
- **The Întrebări tab:** Nr., Întrebare, Tip (the app's Romanian type names), Obligatoriu (Da/Nu), Variante (labels joined by `; `, or `1 = …, 5 = …` for a scale) and Formulări anterioare (each earlier wording with the date it changed).
- **The Grafice tab:** one block per closed question, in the Form's order: the question as a title, its count table, and its chart anchored beside the table and drawn from its cells. Bars run in the options' order, and the scale from 1 to 5. The average sits under the scale's table.
- **The file is written by the app's own small .xlsx writer,** on a zip library (`fflate` or equal: permissive licence, maintained, no open advisory). No free library writes charts. The writer emits:
  - the workbook, the three sheets, shared strings and styles;
  - one drawing part for each sheet with charts, anchoring each of its charts, and one chart part per chart, with their relationships and content types (a worksheet holds one drawing part).

  The writer and the download live in a lazy chunk, kept out of the precache and cached at runtime, like the Formatted Text editor.

- **Phones** download the same file: iOS saves it through the share sheet, and Android saves it to Downloads.

### C. Tests (each with its part, same PR)

- **pgTAP** (`supabase/tests/form_responses_export.test.sql`):
  - for each reader kind (an item's manager, a Form's writer, BC, the Moderator, a BCE member on an OSUBB-wide Event's loc), the export returns exactly the Responses a plain select of `form_responses` returns for that caller on that loc;
  - an ordinary Member who answered is refused;
  - an item's manager asking for the whole Form is refused;
  - a writer gets a closed loc and an archived Form;
  - the answers, earlier wordings and option order come back as stored;
  - a loc of another Form is refused.

  Mutation check: dropping the gate fails the refusal assertions, and widening it to the caller's own Response fails the Member case.

- **Vitest:**
  - the row and column builder: each question type, an unanswered question, a single set's columns, the whole-Form Loc column, contacts only when ticked, Presence removal;
  - the Întrebări rows, with earlier wording;
  - the Grafice counts: for one loc they equal `form_instance_results`;
  - the writer's package: every part listed in `[Content_Types].xml` and every relationship resolving, read back with a zip reader;
  - the dialog: the whole-Form option and the contacts box shown only to whom decisions 4 and 5 name, the busy state, a refusal;
  - the file name.
- **By hand, before the PR is merged:** a downloaded file opens without a repair prompt in Excel or LibreOffice, and in Google Sheets after an upload to Drive. Its three tabs and charts are visible, with screenshots in the PR. Dates sort as dates and the scale averages.

## Delivery

Three issues, released together:

| Issue | What                                                        | Blocked by |
| ----- | ----------------------------------------------------------- | ---------- |
| 1     | The server read `form_responses_export`                     | none       |
| 2     | Descarcă on Răspunsuri, the .xlsx writer and its three tabs | 1          |
| 3     | Privacy Notice 1.8: downloading Form answers                | none       |

Issue 3 must reach production in the same Release as Issue 2, never after.

## Non-goals

- **A Google Sheet button.** Later, once Alex has access to OSUBB's Google Workspace. It would create the Sheet in the exporter's own Drive through a one-off Google sign-in when pressed (`drive.file`), keep no Google login, open `connect-src` to the Sheets API, and name Google in the Privacy Notice's processors (a new version). Whether it should accept only `@osubb.ro` accounts is decided then.
- **A live-linked Sheet** (decision 1).
- **CSV and Markdown.**
- **A reminder in the download dialog** (decision 9).
- **A record of who downloaded what.** Nothing is logged.
- **Charts per loc in a whole-Form file:** a filter on the Răspunsuri tab and a chart made in Excel or Sheets cover it.
- **Downloading from Formulare's cards.** Răspunsuri is the one place.

## Left to the builder

- The jsonb's exact shape, and whether the app pages it for a very large Form.
- The zip library, the chart XML's styling (one colour, labels on the bars), and the sheet styles.
- Truncating cells: Excel holds 32 767 characters per cell, more than any answer.
- Where the Descarcă button sits in Răspunsuri's header on a phone and on a laptop.

## Privacy Notice 1.8 (approved by Alex on 2026-12-14)

Section 4, "Cine vede datele tale în organizație", gets a new paragraph after the bullets about who sees Form answers:

> Cine vede răspunsurile la un formular le poate și descărca, într-un fișier Excel: numele celor care au răspuns, rolul lor de atunci, data și răspunsurile lor. BC, BCE și Moderatorul pot adăuga în fișier emailul și telefonul.

Section 6, "Cât păstrăm datele", adds a bullet after the one about Form answers:

> - **Fișierele cu răspunsuri descărcate:** sunt copii în afara aplicației, așa că ștergerea unui răspuns, a unui formular sau a contului tău nu ajunge la ele. Cine descarcă un astfel de fișier îl păstrează doar cât are nevoie de el, nu îl transmite în afara organizației și îl șterge apoi.

The version line:

> _Versiunea 1.8 — <data Release-ului>. Secțiunea „Cine vede datele tale” spune că răspunsurile la formulare pot fi descărcate într-un fișier, iar secțiunea „Cât păstrăm datele” spune ce se întâmplă cu aceste copii._
