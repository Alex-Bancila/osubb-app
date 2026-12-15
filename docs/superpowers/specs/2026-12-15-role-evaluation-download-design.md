# Downloading a Role Evaluation — design

Ruling R72, 2026-12-15. It adds to ruling R58 (`2026-10-18-portofoliu-interne-design.md`) and follows ruling R70 (`2026-12-14-form-responses-download-design.md`) without changing who reads what: BC and the Moderator may now download a finished Role Evaluation as an Excel file.

## The request

> "now i want the same thing, but for the role evaluations, for both adunarea generala and voluntar activ, in which you save all the data about the evaluation and all the people with their points"

Why: a Role Evaluation decides who is listed for Voluntar Activ and which voters BC reviews. Its record lives only on Portofoliu Interne, one sheet at a time. BC cannot keep it beside the AGO's papers, sort it, or show it in a meeting without copying it by hand.

## Decisions (ruling R72)

1. **Finished runs only.** **Descarcă** sits on each run in Istoricul evaluărilor, in both views (Voluntar Activ and Adunarea Generală). A Simulation is never recorded, so it is never downloaded: a file of one could pass for a result.
2. **BC and the Moderator only**, the people who see Portofoliu Interne. The Adunarea Generală's Group Managers and Responsibles keep their server read of rankings (#512) and get no button.
3. **A one-time copy,** as R70's: the run's record and ranking, and its Candidates and Signals as they stand at the moment of download. Nothing is sent afterwards.
4. **Five tabs:** Rezumat, Clasament, Candidați (Voluntar Activ only), Semnale and Grafice.
5. **An Adunarea Generală file lists the voters alone,** as the run's sheet does (R58, amended 2026-10-25): every Voluntar cu Drept de Vot the run evaluated, those under the Prag minim included, each with their place in the whole ranking (places may skip), and no Role column. Rezumat keeps the counts of everyone evaluated and ranked, so the line's base is stated.
6. **Totals only.** Each Member's total is the one the run ranked. No tab lists the Tasks behind it: Tracker membru shows them, and a Task reversed after the run would make such a list add up to another total.
7. **One chart:** how many of the Members the Clasament tab lists fall in each band of points, about ten bands of one round width. The band holding the line and the band holding the Prag minim say so in their labels. An Adunarea Generală file counts the voters alone (decision 5), so every bar can be checked against Clasament.
8. **Contacts on a tick.** The dialog has **Include emailul și telefonul**, off by default. Ticked, Clasament, Candidați and Semnale get Email and Telefon columns. BC and the Moderator already read contact details.
9. **Every run downloads, older ones flagged.** A run finished before #1146 (1 November 2026) kept no list of whom it judged, so its Clasament is recomputed with today's Roles and points, and Rezumat says so in the sheet's own words. A run recorded before R58 has no ranking at all: its file has Rezumat, Candidați and Semnale, and Clasament says no ranking was kept.
10. **Privacy Notice 1.9 ships in the same Release.** It says that BC and the Moderator may download a finished Role Evaluation, and that the bullet on downloaded copies covers it. Its text is below, approved by Alex on 2026-12-15. The dialog carries no reminder.

## Names

- **Descarcă** is the action on a run in Istoricul evaluărilor; the dialog's title is **Descarcă evaluarea**.
- The file's tabs are **Rezumat**, **Clasament**, **Candidați**, **Semnale** and **Grafice**.
- The box reads **Include emailul și telefonul**, as R70's.
- The file names the Promotion Threshold by its kind's name, **Prag de promovare** or **Prag Adunarea Generală**, and never says "linia" (#1291). It never says "prag" alone either, because the Prag minim is a threshold too.
- Clasament's result column reads **Atinge pragul de promovare** or **Sub pragul de promovare** (**pragul Adunării Generale** for the other kind), or **Sub pragul minim**: the words Semnale uses for the same fact.

## What exists (main at 6ad06c84)

- **The run** is a `role_evaluations` row: name, kind, period, who ran it and when, the Prag minim, Procent and Data limită it used, the line in force before (`threshold_used`) and the line it computed (`threshold_computed`), the evaluated and ranked counts, and `members_recorded`. Every live active Member reads it; the page reads it through `useRoleEvaluations`.
- **The ranking** comes from `role_evaluation_ranking(id)`: for a run since #1146, the kept `role_evaluation_members` rows (Role at the run, points, place, below the line); for an older run, a recomputation over today's Roles and ledger; for a run from before R58, nothing. BC and the Moderator read every row. The page narrows an Adunarea Generală sheet to `vot` itself (`RankingSheet.tsx`).
- **Candidates** are `promotion_candidates` rows with `role_evaluation_id`, with `decision` (null, promoted, rejected, superseded), `decided_at`, `decided_by` and BC's `reason`. BC and the Moderator read every row; the page reads only the undecided ones.
- **Signals** are `retention_signals` rows with `role_evaluation_id`, `role_at_listing`, `reason`, `task_points`, `threshold_used`, `closed_at` and `closed_as`. BC and the Moderator read every row; the page reads only the open ones.
- **Contacts** come from `public.member_contacts(p_ids)`, as R70's download reads them.
- **The .xlsx writer** is `app/src/lib/xlsx` (R70), with column and bar charts, kept with the Forms download in a lazy chunk out of the precache and cached at runtime (`sw-routes.ts`).

So the file needs **no server change**: every part is read today by BC and the Moderator.

## Design

### App

- **Descarcă** on each run of Istoricul evaluărilor opens a dialog with the contacts box and **Descarcă**. The dialog stays open, the button busy, until the file is saved. A refusal or a failed read shows the usual error copy.
- **The reads**, made when Descarcă is pressed: the run (already on the page), `role_evaluation_ranking(id)`, the run's Candidates and Signals with every decision and state (new queries beside the page's open-only ones), the names of everyone named, `run_by` and `decided_by` included, and contacts when ticked.
- **The file name** is `Evaluare <Voluntar Activ | Adunarea Generală> – <run name> – <YYYY-MM-DD>.xlsx`, with characters a file name cannot hold replaced, as R70's.
- **Rezumat:** two columns, label and value:
  - Evaluare (name), Tip, De la, Până la;
  - Prag minim, Procent, Data limită de intrare (Voluntar Activ only);
  - `<prag> înainte` (`—` when none) and `<prag> calculat` (`Niciunul: nimeni nu a atins pragul minim.` when none), where `<prag>` is Prag de promovare or Prag Adunarea Generală;
  - for a run from before #1146 that has a ranking, `<prag> recalculat azi` beside `<prag> calculat`: `role_evaluation_ranking` recomputes that run's ranking and its threshold from today's ledger, and Clasament's results and the chart measure against that threshold, which may differ from the one the run recorded;
  - Evaluați, Clasați, and for an Adunarea Generală run, Voluntari cu Drept de Vot evaluați; for a run from before #1146 the voters are counted in today's recalculated ranking and the row says so (`Voluntari cu Drept de Vot în clasamentul recalculat`), since the run kept no list of its own;
  - Candidați (Voluntar Activ only), Semnale;
  - Rulată de, Rulată la, Descărcat la;
  - one closing note for an older run: `Evaluarea nu și-a păstrat clasamentul.` for a run from before R58, which has no ranking; otherwise, for a run from before #1146, `Clasamentul este recalculat cu rolurile și punctele de azi: evaluarea a fost rulată înainte ca lista ei să fie păstrată.` (decision 9).
  - A run from before R58 carries no Prag minim, Procent or counts: those rows read `—`.
- **Clasament:** the header row frozen, a filter on it, column widths set. Rows by place, then those under the Prag minim by points, then by name.
  - Voluntar Activ: Loc, Membru, Rol atunci, Email and Telefon when ticked, Puncte, Rezultat.
  - Adunarea Generală: Loc (in the whole ranking), Membru, Email and Telefon when ticked, Puncte, Rezultat; voters alone (decision 5).
  - Loc is empty for a Member under the Prag minim; Rezultat then reads `Sub pragul minim`.
- **Candidați** (Voluntar Activ only): Membru, Email and Telefon when ticked, Puncte, Decizie (`În așteptare`, `Promovat`, `Respins`, `Înlocuit`), Decisă de, Decisă la, Motiv (BC's reason for a rejection). By points, then name.
- **Semnale:** Membru, Rol la semnalare, Email and Telefon when ticked, Motiv (the page's three wordings), Puncte, Prag (the figure the holder fell under), Stare (`Deschis` or `Închis`), Închis la, and why it closed (the role changed, the next run replaced it, or the fact reversed). By points, then name.
- **Grafice:** a two-column table, Puncte (the band, e.g. `40–49`) and Membri, and a column chart beside it drawn from those cells. The bands start at 0 and reach the highest of the listed points, the computed line and the Prag minim, so both marked bands exist even when every Member listed is below them (an Adunarea Generală file lists the voters alone); the width is the smallest of 1, 2, 5 × 10ᵏ (k ≥ 0) that does so in at most ten bands, 1 when all of them are 0. Task Points in a period fall below 0 when a reversal lands in a later period than the points it takes back; one band before 0, `sub 0`, holds every such figure, so the bands always add up to everyone listed. A band's label adds `· prag de promovare {n}` (or `· prag Adunarea Generală {n}`) when it holds the computed threshold and `· prag minim` when it holds the Prag minim. A run with an empty Clasament has no Grafice tab.
- **Phones** download the same file, as R70's.
- **The chunk:** the evaluation download is a lazy chunk, like R70's. The writer it shares with R70's download stays out of the precache and is cached at runtime; the service worker's runtime list names the new chunk too, and `scripts/check-precache.mjs` still passes.

### Tests (vitest, same PR)

- The Rezumat rows of each kind, of a run that drew no line, of a run from before #1146 and of one from before R58.
- The Clasament rows: the order, the result words, an Adunarea Generală file listing the voters alone with places that skip, a voter under the Prag minim, contacts only when ticked.
- The Candidați decisions and the Semnale states, each wording.
- The bands: the width rule, the line's and the Prag minim's labels (the same band, different bands), no line, no Grafice tab for an empty Clasament.
- The reads: decided Candidates and closed Signals of the run are read, those of other runs are not.
- The dialog: the box off by default, the busy state, a failed read.
- The file name.
- **By hand, before the PR is merged:** a downloaded file of each kind opens without a repair prompt in Excel or LibreOffice and in Google Sheets after an upload to Drive, with screenshots in the PR.

## Delivery

Two issues, released together:

| Issue | What                                                            | Blocked by |
| ----- | --------------------------------------------------------------- | ---------- |
| 1     | Descarcă on Istoricul evaluărilor: the .xlsx with its five tabs | none       |
| 2     | Privacy Notice 1.9: downloading Role Evaluations                | none       |

Issue 2 must reach production in the same Release as Issue 1, never after. If R70 and R72 reach production in one Release, Members acknowledge 1.9 once.

## Non-goals

- **A Simulation's file** (decision 1).
- **A button for the Adunarea Generală's leadership** (decision 2).
- **The Tasks behind each total** (decision 6).
- **Every Member below BCE in an Adunarea Generală file** (decision 5).
- **A Google Sheet button**, as R70's non-goal.
- **A record of who downloaded what.** Nothing is logged.
- **A file of several runs at once.**

## Left to the builder

- Where Descarcă sits on a history row on a phone and on a laptop.
- The sheet styles and the chart's styling, matching R70's file.
- Whether the run's Candidates and Signals are read by two selects or one, as long as no server change is needed.

## Privacy Notice 1.9 (approved by Alex on 2026-12-15)

Section 4, "Cine vede datele tale în organizație", gets a new paragraph after the one about downloading Form answers:

> BC și Moderatorul pot descărca, tot într-un fișier Excel, o evaluare de rol încheiată: valorile cu care a fost rulată, clasamentul, cu numele, rolul de atunci, punctele și locul fiecăruia, și candidații la promovare și semnalele de retenție, cu deciziile luate de atunci. Fișierul unei evaluări pentru Adunarea Generală îi cuprinde doar pe Voluntarii cu Drept de Vot. BC și Moderatorul pot adăuga în fișier emailul și telefonul.

Section 6, "Cât păstrăm datele", rewrites the bullet on downloaded files:

> - **Fișierele descărcate (răspunsuri la formulare și evaluări de rol):** sunt copii făcute în clipa descărcării, în afara aplicației, așa că nimic din ce se schimbă după aceea nu ajunge la ele, nici ștergerea unui răspuns, a unui formular sau a contului tău. Cine descarcă un astfel de fișier îl păstrează doar cât are nevoie de el, nu îl transmite în afara organizației și îl șterge apoi.

The version line:

> _Versiunea 1.9 — <data Release-ului>. Secțiunea „Cine vede datele tale” spune că BC și Moderatorul pot descărca evaluările de rol într-un fișier, iar secțiunea „Cât păstrăm datele” spune că și aceste copii rămân în afara aplicației._
