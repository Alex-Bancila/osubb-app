# Downloading a Role Evaluation — issue drafts (ruling R72)

**Status: filed on 2026-12-15 on Alex's go-ahead ("Yes, file and build"), which also approved the Privacy Notice 1.9 text in the spec.** Issues 1 and 2 are #1286 and #1287. The bodies below are the drafts as reviewed; the published issues carry the GitHub numbers. Spec: `docs/superpowers/specs/2026-12-15-role-evaluation-download-design.md`.

## How they were filed

- **No duplicate exists.** A search of `Alex-Bancila/osubb-app` on 2026-12-15 for an evaluation download found no issue and no open PR.
- **The spec reaches `main` through a docs-only PR** of branch `claude/role-evaluation-download-design`, which also carries the glossary and the CLAUDE.md status line.
- **Order of creation:** Issue 1, then Issue 2. No umbrella: two issues, released together.
- **Labels:** existing ones only.

## Order and blockers

| Issue | What                                                            | Blocked by |
| ----- | --------------------------------------------------------------- | ---------- |
| 1     | Descarcă on Istoricul evaluărilor: the .xlsx with its five tabs | none       |
| 2     | Privacy Notice 1.9: downloading Role Evaluations                | none       |

The two can run side by side. Issue 2 must reach production in the same Release as Issue 1, never after.

---

## Issue 1 — Descarcă on Istoricul evaluărilor: a Role Evaluation as .xlsx (R72)

**Labels:** `frontend`, `page-administrare`

## Goal

BC and the Moderator download a finished Role Evaluation of either kind from Istoricul evaluărilor as an Excel file: the values it ran with, its ranking, its Promotion Candidates and Retention Signals with what was decided since, and a chart of how the points spread. Spec: `docs/superpowers/specs/2026-12-15-role-evaluation-download-design.md`, §App and decisions 1–9.

## Why

A Role Evaluation decides who is listed for Voluntar Activ and which voters BC reviews, and its record lives only on Portofoliu Interne, one sheet at a time. BC wants to keep it with the AGO's papers, sort it and show it outside the app, as R70 allows for Form answers.

## What to build

- **Descarcă on each run of Istoricul evaluărilor,** in both views. It opens **Descarcă evaluarea**:
  - **Include emailul și telefonul:** off by default; the contacts come from `member_contacts`, at most 200 ids a call.
  - **Descarcă:** stays busy until the file is saved; a failed read shows the usual error copy.
- **The reads,** when Descarcă is pressed: `role_evaluation_ranking(id)`; the run's `promotion_candidates` and `retention_signals` rows with every decision and state, not only the open ones; the names of everyone named (`run_by` and `decided_by` too); contacts when ticked. No server change.
- **The file** `Evaluare <Voluntar Activ | Adunarea Generală> – <run name> – <YYYY-MM-DD>.xlsx`, through the R70 writer (`app/src/lib/xlsx`).
- **Rezumat:** label and value rows:
  - Evaluare, Tip, De la, Până la;
  - Prag minim, Procent, Data limită de intrare (Voluntar Activ only);
  - Linia înainte (`—` when none), Linia calculată (`Nicio linie: nimeni nu a atins pragul minim.` when none);
  - for a run without a kept list (`members_recorded` false) that has a ranking, also `Linia recalculată azi`: the line today's recalculated ranking draws, which Clasament's results and the chart measure against;
  - Evaluați, Clasați, and for the Adunarea Generală, Voluntari cu Drept de Vot evaluați (`Voluntari cu Drept de Vot în clasamentul recalculat` for a run without a kept list);
  - Candidați (Voluntar Activ only), Semnale;
  - Rulată de, Rulată la, Descărcat la;
  - one closing note at most: for a run from before R58 (no ranking) `Evaluarea nu și-a păstrat clasamentul.`, with `—` for the values it never recorded; otherwise, for a run without a kept list (`members_recorded` false), `Clasamentul este recalculat cu rolurile și punctele de azi: evaluarea a fost rulată înainte ca lista ei să fie păstrată.`
- **Clasament:** the header frozen with a filter; rows by place, then those under the Prag minim by points, then by name.
  - Voluntar Activ: Loc, Membru, Rol atunci, Email/Telefon when ticked, Puncte, Rezultat (`Atinge linia`, `Sub linie`, `Sub prag minim`).
  - Adunarea Generală: the voters alone, as the run's sheet lists them: Loc in the whole ranking (places may skip), Membru, Email/Telefon when ticked, Puncte, Rezultat; no Role column.
- **Candidați** (Voluntar Activ only): Membru, Email/Telefon when ticked, Puncte, Decizie (`În așteptare`, `Promovat`, `Respins`, `Înlocuit`), Decisă de, Decisă la, Motiv.
- **Semnale:** Membru, Rol la semnalare, Email/Telefon when ticked, Motiv (the page's three wordings), Puncte, Prag, Stare (`Deschis`, `Închis`), Închis la, and why it closed.
- **Grafice:** a table of bands (`Puncte`, `Membri`) over everyone Clasament lists, and a column chart drawn from it. The bands start at 0 and reach the highest of the listed points, the computed line and the Prag minim; their width is the smallest of 1, 2, 5 × 10ᵏ (k ≥ 0) that does so in at most ten bands, so it is 1 when all of them are 0. A band `sub 0` before them holds any figure below 0 (a reversal in a later period than the points it takes back). The label of the band holding the computed line adds `· linia {n}`, and the one holding the Prag minim adds `· prag minim`. No Grafice tab when Clasament is empty.
- **The chunk:** a lazy chunk like R70's download. The shared writer stays out of the precache and is cached at runtime; `sw-routes.ts` names the new chunk and `scripts/check-precache.mjs` still passes.

## Implementation boundary

App only: no migration, no new server function, no change to who reads what. No Simulation download and no button outside Portofoliu Interne.

## Acceptance criteria

- Descarcă appears on every run of both views, for BC and the Moderator, the page's only users.
- An Adunarea Generală file lists only the voters the run evaluated, each with their place in the whole ranking; its Rezumat gives the counts of everyone.
- A run finished before #1146 downloads with the recalculated note; a run from before R58 downloads with Rezumat, Candidați and Semnale and the no-ranking note.
- A downloaded file of each kind opens without a repair prompt in Excel or LibreOffice, and in Google Sheets after an upload to Drive, with its tabs and chart.
- It works on a phone: iOS share sheet, Android Downloads.

## Required tests

- **Vitest:**
  - the Rezumat rows of each kind, of a run that drew no line, of a run before #1146 and of one before R58;
  - the Clasament rows: order, result words, the Adunarea Generală voters alone with skipping places, a voter under the Prag minim, contacts only when ticked;
  - each Candidate decision and Signal state wording;
  - the bands: the width rule, the line's and the Prag minim's labels in one band and in two, no line, no Grafice tab for an empty Clasament;
  - the reads take the run's decided Candidates and closed Signals and nobody else's;
  - the dialog: the box off by default, busy, a failed read;
  - the file name.
- **PR screenshots** of a file of each kind, every tab.

## Blocked by

None — can start immediately.

---

## Issue 2 — Privacy Notice 1.9: downloading Role Evaluations (R72)

**Labels:** `backend`, `database`, `docs`, `frontend`

## Goal

The Privacy Notice says that BC and the Moderator may download a finished Role Evaluation into a file, and that such copies stay outside the app. Every Member acknowledges version 1.9 at their next sign-in. Spec: `docs/superpowers/specs/2026-12-15-role-evaluation-download-design.md`, decision 10 and "Privacy Notice 1.9", with the text Alex approved.

## Why

An evaluation file is a second kind of copy of Members' personal data outside the app: names, Roles, points, places, results and, on a tick, contacts. Notice 1.8 names only Form answers as downloadable.

## What to build

- `docs/legal/politica-de-confidentialitate.md` and `app/src/screens/privacy/PrivacyNoticeContent.tsx`:
  - the new paragraph in section 4;
  - the rewritten bullet on downloaded files in section 6;
  - the version line 1.9 with the Release date;
  - the header comment's approval note.
- A migration raising `org_settings.privacy_notice_version` to `1.9`, dated after the newest on `main`.

## Implementation boundary

Text and version only, per the version rule in the Notice's header comment. Nothing else changes.

## Acceptance criteria

- The page and the post-sign-in step show 1.9 with the approved text.
- A Member who acknowledged 1.8 is asked again.

## Required tests

- The privacy notice tests updated to 1.9.
- The pgTAP check of `privacy_notice_version` updated.

## Blocked by

None — can start immediately. It ships in the same Release as Issue 1, never after.
