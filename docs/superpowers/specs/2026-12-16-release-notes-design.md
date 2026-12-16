# Release Notes — design

- **Date:** 2026-12-16
- **Decided in:** the design session of 2026-12-16 (ruling R73), at Alex's request
- **Status:** design approved in the session; built (#1295 server, PR #1297; #1296 app, PR #1298); not Released.
- **Amends:** nothing. Adds `CONTEXT.md` §Access **Release Note** and §Term → identifier **Release Note → `app/release-notes/`, `release_note_reads`**. The Privacy Notice does not change (decision 11).

## The request

> "on every update, when the users update to receive a small note on the screen with what is new on the update, it should depend on the role of the user, if something applies only to bc/moderator, the volunteers should not see that, but if something applies to the managers of a group, it should be present in all volunteers update"

Why: a Release changes how Members work, and today they find out by accident. The **Actualizare disponibilă** prompt reloads them onto the new build and says nothing about what changed.

## Decisions (ruling R73)

Each point is an answer given in the session, in the order given.

1. **The notes live in the repository and ship inside the build.** Each change a Member would notice carries its own note, in the same PR, so a Release brings exactly the notes of the work it carries. Staging shows them first, which is where they are proofread. BC writes nothing in the app.
2. **"Seen" is recorded per Member, on the server.** One record per Member, the same on every device; clearing a browser or reinstalling never shows old notes again.
3. **A Member who missed several Releases gets one window with everything they missed.** It is grouped by Release date, newest first, holds only the notes their Role reaches, and one **Am înțeles** closes it.
4. **A Member new to the app sees nothing.** At their first sign-in their record is set, unseen, to the newest note in the build. A Member who already has a record (a reactivated alumnus, say) keeps their backlog.
5. **The audience is a Minimum Role (Rol minim), any of the seven Roles, read as "at or above".** The default is Recrut, meaning everyone. A change anyone may use through a Group position (Group Manager, Group Responsible) is written for everyone, since any Member may hold one. Examples: Portofoliu Interne work is **BC**; BCE Reach (R68) is **BCE**; something for voters is **Voluntar cu Drept de Vot**.
6. **A change of Role brings back no older note.** The record moves past every note in the build when the window closes, including the notes the Member's Role did not reach. A Voluntar who becomes BCE on 10 December does not get the BCE note of the 7 December Release. A note is news about a change, not a manual for a Role.
7. **The window is a dialog that closes any way, and comes last.** **Am înțeles**, the ×, Escape and a tap outside all close it, and each counts as seen. It opens only once the Privacy Acknowledgement and the Adherence Message are done, so only one window is open at a time.
8. **Profil keeps the notes under Noutăți.** It lists every note the Member's _current_ Role reaches, newest first, grouped by Release date. It is the safety net for a window closed by accident, and a Member opens it on purpose, so a promoted Member finds the older notes of their new Role there.
9. **A note is a title, one or two plain sentences and, optionally, an in-app link.** The link reads **Vezi**, points only to a path inside the app, and is hidden for a Member whose route would refuse them. Longer explanations belong in an Announcement.
10. **Each change a Member would notice carries its note, and the Release report lists them.** Every PR that changes what a Member sees or can do carries a note. A fix gets one only when Members ran into the bug. Refactors, tests and docs get none. The Release workflow's **Report what this Release changes** lists every note the Release brings, grouped by Minimum Role, so Alex reads them before approving the `production` gate; a note is reworded through a docs PR. No CI check guesses what is user-visible.
11. **The Privacy Notice does not change.** The record is a technical identifier of a note in the app's own code, not information about the person. Nobody reads it: no screen, no count, not BC.
12. **The term is Release Note** (Noutate, Noutăți). The window is titled **Ce e nou**, the Profil list is **Noutăți**, the audience is the **Rol minim**.
13. **Day one: every existing Member is set at the last Release, and the first Release brings notes.** The migration gives every Member who exists when it runs a record at the 7 December 2026 Release (`release/2026-12-07-5efb187`, commit time `2026-12-04T17:22:22+02:00`). The same work writes the notes for what that Release carries since then (R68 BCE Reach, R69 Group Forms, R70 the Responses download, R71 the required Termen, R72 the Role Evaluation download), so the first **Ce e nou** shows what the Release brings. Decision 4 is about Members who join afterwards.

## Names

- Glossary term: **Release Note** (Noutate). Copy never calls it an Announcement or a Notification: it has no Group, no Audience, no Fan-out and no bell entry.
- **Ce e nou**: the window. **Noutăți**: the Profil list. **Am înțeles**: closes the window. **Vezi**: a note's link.

## What exists (main at ff29308d)

| Piece                          | Today                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The update prompt              | `app/src/pwa/PwaUpdatePrompt.tsx` (mounted in `main.tsx`): **Actualizare disponibilă**, **Actualizează aplicația** reloads through `reloadToLatestVersion()`, **Mai târziu**.                                                                                                                                       |
| Must-answer windows            | `PrivacyGate` (`App.tsx`, full screen, once per Notice version) wraps the signed-in routes; `AdherenceMessageGate` (`AppShell.tsx`, a dialog over every page until **Am citit**).                                                                                                                                   |
| A per-Member read record       | `adherence_message_reads` (`20261110223641_adherence_message.sql`): `member_id uuid primary key references profiles on delete cascade`, own-row read policy, written only by a command.                                                                                                                             |
| A Member's rank in the browser | `useAuth()` claims `member_level` (`lib/auth.tsx`), cosmetic; Role ↔ Level labels in `lib/minimum-level.ts` (Recrut 0 … Moderator 9).                                                                                                                                                                               |
| Releases                       | `.github/workflows/release-production.yml`: job **Report what this Release changes** (reads git since the newest `release/*` tag), then **Release to production** behind the `production` Environment, which builds, deploys and writes the tag `release/<date>-<sha7>` last. Checkouts there use `fetch-depth: 0`. |
| Staging builds                 | `ci.yml` **Build with the staging variables** after a merge to `main`.                                                                                                                                                                                                                                              |
| Member Deletion (R59)          | `private.member_deletion_goes` / `private.member_deletion_holds`: a foreign key into `profiles` holds an account unless its column is on the account's own list.                                                                                                                                                    |
| Live changes (ADR-0011)        | `supabase/tests/live_changes.test.sql`: every public table broadcasts or is excluded by name in `pg_temp.excluded_tables()`.                                                                                                                                                                                        |
| Profil                         | `app/src/screens/profile/ProfileScreen.tsx` and its cards.                                                                                                                                                                                                                                                          |

## Design

### A. The notes in the repository

**One file per note**, `app/release-notes/<yyyy-mm-dd>-<slug>.json`, so parallel PRs never conflict:

```json
{
  "title": "Formulare în grupuri",
  "body": "Managerii și responsabilii pot crea formulare pentru membrii grupului din pagina grupului.",
  "minimumRole": "recrut",
  "link": "/grupuri"
}
```

- `title`: plain, 1–80 characters. `body`: plain, 1–300 characters (one or two sentences). Both Romanian, in `CONTEXT.md` vocabulary.
- `minimumRole`: one of the seven `roles.id` values; the browser maps it to a Level.
- `link`: optional, a path starting with `/` (never a scheme or `//`).
- A schema test (vitest) reads every file and refuses a bad one, so CI fails on a malformed note.

**The build stamps each note from git**, through a small Vite plugin exposing a virtual module:

- `arrived`: when the note reached `main`, the committer time of the first-parent commit on `main` that added the file (`git log --first-parent --diff-filter=A --format=%cI -- <file>`). This orders notes and is what "seen" compares against, so a PR that sat open for weeks is still new when it merges.
- `release`: the date of the oldest `release/*` tag that contains that commit, or none (staging, unreleased). Notes with no Release show undated at the top, under **În curând**, which only staging ever shows.
- Builds that lack history (a shallow checkout, a local `vite build` outside git) fall back to the file's date prefix for `arrived` and to no `release`; the staging and production builds must check out with tags (`fetch-depth: 0`), which the plugin asserts under `CI`.

**The notes are not secret.** Every note is in the bundle whatever its Minimum Role, as the screens of BC already are; the Minimum Role decides who is _shown_ a note, not who could read the JavaScript.

### B. The server

One table, `public.release_note_reads`:

| Column                                                                         | Meaning                                                                                                                                |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `member_id uuid primary key references public.profiles (id) on delete cascade` | The Member.                                                                                                                            |
| `seen_through timestamptz not null`                                            | The `arrived` of the newest note the Member has seen; seen means every note with `arrived <= seen_through`, whatever its Minimum Role. |
| `updated_at timestamptz not null default now()`                                |                                                                                                                                        |

- RLS on in the creating migration; one policy, the Member reads their own row (`auth_is_member()` and `member_id = auth.uid()`). No policy for anyone else: BC reads nothing (decision 11).
- One command, `public.mark_release_notes_seen(p_through timestamptz)`: `private.require_active_member()`, then upserts the caller's row with `greatest(existing, p_through)`, so an old build open in a second tab never moves the record back. It refuses a `p_through` later than `now() + interval '1 day'` (`PT400 release_note_seen_in_future`), so a bad clock cannot silence every future note. Returns the stored value.
- The migration inserts a row for every existing profile with `seen_through = '2026-12-04T17:22:22+02:00'` (decision 13), re-runnable (`on conflict do nothing`). `seed.sql` gives its demo Members the same row, re-runnably (`on conflict do nothing`), so local and staging demo sessions show the first notes.
- Excluded by name in `live_changes.test.sql` (nothing reads it live) and put on the account's own list in Member Deletion, so the record never holds an account. It goes with the account through the cascade, and the deletion preview does not count it (decision 11).
- pgTAP `release_note_reads.test.sql`: own row only; claimless denied; the record never moves back; the future refusal; deleting a Member takes the row; the Member Deletion and grants rosters.

### C. The window: Ce e nou

`ReleaseNotesGate`, mounted in `AppShell` after `AdherenceMessageGate`, opens only when the Privacy Acknowledgement is done and no Adherence Message is waiting.

1. Read the Member's `seen_through` (null when they have no row).
2. **No row:** call `mark_release_notes_seen(newest arrived in the build)` and show nothing (decision 4).
3. **A row:** the unseen notes are those with `arrived > seen_through`. Of those, the shown ones are the ones whose Minimum Role's Level is at or below the Member's `member_level`.
   - None shown: mark silently through the newest unseen note (decision 6), no window.
   - Some shown: open **Ce e nou**, grouped by Release date, newest first, each note with its title, its sentences and **Vezi** when the route would admit the Member. Any close (**Am înțeles**, ×, Escape, outside, or following **Vezi**) marks through the newest unseen note, including those not shown.
4. The read runs once per app load; a new build means a reload, which runs it again.

### D. Noutăți in Profil

A Profil card **Noutăți** opens the list of every note whose Minimum Role the Member's current Role reaches, grouped by Release date, newest first. It reads only the build and writes nothing.

### E. The Release report

The **Report** step adds a section **Release Notes**: the note files added since the newest `release/*` tag, grouped by Minimum Role, each with its title and sentences, or "No Release Notes in this Release."

### F. The first notes

Written in the same work, one file each, with their Minimum Role:

| Work                         | Minimum Role | Note, roughly                                                                                                                   |
| ---------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| R69 Group Forms              | Recrut       | Managers and Responsibles create Forms for their Group (link `/administrare/formulare`, hidden for a Member the route refuses). |
| R70 Responses download       | Recrut       | Whoever reads Răspunsuri can download them as Excel.                                                                            |
| R71 Termen                   | Recrut       | Every Announcement and Deal now has a Termen.                                                                                   |
| R68 BCE Reach                | BCE          | Groups below your own are yours to run; OSUBB-wide publishing needs no Cerere de aprobare.                                      |
| R72 Role Evaluation download | BC           | A finished run downloads from Istoricul evaluărilor.                                                                            |

Each note's final words are drafted in the PR and read by Alex in the Release report (decision 10). Fixes Released since 7 December that Members noticed get a note only if Alex names them.

### G. Writing notes

`docs/agents/onboarding.md` (or the PR template) gains one line: a PR that changes what a Member sees or can do adds a note under `app/release-notes/`; a fix only when Members ran into the bug.

## Tests

- vitest: the note schema over every file; the virtual module's ordering and its fallback; `ReleaseNotesGate`: no row marks silently, notes filtered by Level, one window grouped by date, every close marks through the newest unseen including hidden ones, waits for the Privacy and Adherence gates, **Vezi** hidden for a refused route; Profil **Noutăți** filters by the current Role.
- pgTAP as in §B; the conventions, grants and claimless sweeps pass unchanged.
- A browser check of the window on a phone and a laptop, light and dark.

## Out of scope

- Notes written by BC in the app (decision 1), Formatted Text in a note (decision 9), replaying notes on a Role change (decision 6), and any count of who saw what (decision 11).
