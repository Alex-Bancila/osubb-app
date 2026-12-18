# Release Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After each Release, a Member sees once, in one **Ce e nou** window, every Release Note they have not seen that their Role reaches, and can reread them under **Noutăți** in Profil.

**Architecture:** Notes are JSON files under `app/release-notes/`. A Vite plugin stamps each one from git (when it reached `main`, which Release carried it) into a virtual module. One server table, `release_note_reads`, keeps each Member's `seen_through` instant behind one command. The browser filters by the Member's Level and marks through the newest note in the build on any close.

**Tech Stack:** Supabase Postgres (migration, RLS, pgTAP), React 19 + TanStack Query, zod 4, Vite 8 plugin (Node `child_process`), vitest, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-16-release-notes-design.md` (ruling R73). Read it first; decision numbers below refer to it.

## Global Constraints

- Migration file is dated after `main`'s newest (`20261215115449`): `supabase/migrations/20261216120000_release_notes.sql`. Rebuild any `create or replace` body from its latest version on `main`.
- `docs/backend/conventions.md` binds the migration: command shape (public `security invoker` wrapper → `private.*_impl` `security definer`, `set search_path = ''`), error vocabulary, grants, the claimless sweep (house rule 12).
- Day-one instant: `'2026-12-04T17:22:22+02:00'` (commit time of `release/2026-12-07-5efb187`).
- Minimum Roles allowed in a note: `recrut`, `voluntar`, `activ`, `vot`, `bce`, `bc`, `moderator` (never `responsabil`), Levels 0, 1, 2, 3, 5, 6, 9.
- Fixed Romanian copy: window title **Ce e nou**; close button **Am înțeles**; link **Vezi**; Profil panel **Noutăți**, its row **Ce e nou în aplicație**; undated group **În curând**; empty list **Nicio noutate încă.** Group headings are the Release date via `formatDate` (`app/src/lib/format.ts`).
- Note limits: `title` 1–80, `body` 1–300 characters, both trimmed and plain; `link` matches `^/(?!/)`.
- Nobody reads another Member's `release_note_reads` row, not even BC (decision 11). The Privacy Notice does not change.
- One issue = one branch = one PR (house rule 7). Two PRs: **A** = Task 1 (server); **B** = Tasks 2–8, based on `main` after A merges. File both issues before starting (draft them for Alex's one go-ahead first, as for every GitHub-visible action).

## Review Focus

- **A second tab on an older build closes its window after the newer tab did.** Expect the record never to move back. Pinned by pgTAP `greatest` test (Task 1) and by Task 4's `markThrough` using the newest unseen note of the build in hand.
- **A note reworded after it shipped (file edited, same name).** Expect no re-show: `arrived` is the _add_ commit. Pinned in Task 3 (`parseAddLog` keeps the first add, ignores modifications).
- **The production build runs before its own tag exists.** Expect this Release's notes dated today, not **În curând**. Pinned in Task 3 (`assignReleases` with `currentReleaseDate`).
- **Saving "seen" fails (offline, expired session).** Expect the window to close anyway and come back at the next load, never trapping the Member. Pinned in Task 6.
- **A build without git history (local `vite build`, vitest, a shallow preview checkout).** Expect a fallback to the file name's date and no crash, except when `RELEASE_NOTES_REQUIRE_GIT=1`, where the build fails. Pinned in Task 3.

---

### Task 1: The server record (PR A)

**Files:**

- Create: `supabase/migrations/20261216120000_release_notes.sql`
- Create: `supabase/tests/release_note_reads.test.sql`
- Modify: `supabase/seed.sql` (give every demo Member a row at the day-one instant, `on conflict do nothing`, so local and staging demo sessions show the first notes as production Members will; `scripts/check-seed-rerunnable.sh` must stay green)
- Modify: `supabase/tests/live_changes.test.sql` (`pg_temp.excluded_tables()`: add `'release_note_reads'` with a `-- R73:` comment)
- Modify: `supabase/tests/member_deletion.test.sql`, `supabase/tests/grants_hardening.test.sql` (whichever rosters list every `public` table or every executable function; extend them)
- Modify: `app/src/lib/database.types.ts` (`npm run gen:types`)
- Modify: `app/src/screens/administrare/member-delete-text.ts` (+ its test): `if (n('release_note_reads')) items.push('noutățile văzute');`

**Interfaces:**

- Produces: table `public.release_note_reads (member_id uuid pk → profiles on delete cascade, seen_through timestamptz not null, updated_at timestamptz not null default now())`; command `public.mark_release_notes_seen(p_through timestamptz) returns timestamptz` (the stored value).

- [ ] **Step 1: Write the failing pgTAP suite** `release_note_reads.test.sql`. Assertions:
  - `has_table('public','release_note_reads')`, RLS enabled, no `broadcast_change` trigger.
  - Every profile existing before the test fixtures has a row at `'2026-12-04T17:22:22+02:00'` (decision 13); a Member created by the fixtures has none.
  - As an active Member: `select seen_through from release_note_reads` returns only their own row; `mark_release_notes_seen('2026-12-10T10:00Z')` returns it and creates the row; a second call with `'2026-12-08T10:00Z'` returns `'2026-12-10T10:00Z'` (never back).
  - `mark_release_notes_seen(null)` → `PT400 release_note_seen_through_required`; `now() + interval '2 days'` → `PT400 release_note_seen_in_future`; `now() + interval '23 hours'` succeeds.
  - Claimless session and a deactivated Member → `42501 release_note_seen_forbidden`; claimless `select` returns 0 rows.
  - A BC session reads 0 rows of another Member (decision 11).
  - `private.member_deletion_goes(member)` does not name `release_note_reads` (decision 11: no count, not BC); `private.member_deletion_holds(member)` has no `release_note_reads.member_id` key; `delete_member` removes the row.

- [ ] **Step 2: Run it and see it fail.** Run: `npx supabase db reset && npx supabase test db`. Expected: FAIL in `release_note_reads.test.sql` (table missing).

- [ ] **Step 3: Write the migration.** In order: the table (RLS on in the same statement block, `revoke all` then `grant select` to `authenticated, service_role`), one policy `release_note_reads_read` for select to authenticated using `(select public.auth_is_member()) and member_id = (select auth.uid())`, the day-one insert `insert … select id, '2026-12-04T17:22:22+02:00' from public.profiles on conflict do nothing`, then `private.mark_release_notes_seen_impl(p_through timestamptz)` (security definer: null check first; `private.require_active_member()` mapped to `42501 release_note_seen_forbidden`; future check against `now() + interval '1 day'`; upsert with `seen_through = greatest(release_note_reads.seen_through, excluded.seen_through)`, `updated_at = clock_timestamp()`; return the stored value) and its `public.mark_release_notes_seen` invoker wrapper, execute granted to `authenticated` only. Rebuild `private.member_deletion_holds` from `20261203011827_event_presence.sql`, adding the one `release_note_reads` line to its exclusion list and `R73` to its comment; `private.member_deletion_goes` stays as it is, so the preview never counts the record (decision 11). Comment every object with `R73:`.

- [ ] **Step 4: Run the gates.** Run: `npx supabase db reset && npx supabase test db`. Expected: all suites PASS (including conventions, claimless sweep and live changes). Then `cd app && npm run gen:types`, and confirm the diff only adds the table and the function.

- [ ] **Step 5: No Member Deletion label.** The preview never names the record, so `member-delete-text.ts` gains no line.

- [ ] **Step 6: Commit** (`feat: Release Note reads, one row per Member (R73)`) and open PR A with `Closes #<server issue>`.

---

### Task 2: The note file format

**Files:**

- Create: `app/release-notes/README.md` (five lines: one file per change a Member would notice, name `<yyyy-mm-dd>-<slug>.json`, the fields, never rename a released file and reword in place, a fix only when Members ran into the bug)
- Create: `app/src/release-notes/note-schema.ts`
- Create: `app/src/release-notes/note-schema.test.ts`

**Interfaces:**

- Produces:
  - `export const MINIMUM_ROLE_LEVEL = { recrut: 0, voluntar: 1, activ: 2, vot: 3, bce: 5, bc: 6, moderator: 9 } as const`
  - `export type MinimumRole = keyof typeof MINIMUM_ROLE_LEVEL`
  - `export const releaseNoteFileSchema` (zod, `.strict()`): `{ title, body, minimumRole, link?, linkCapability? }`. `linkCapability` is a `Capability` name (`app/src/lib/capabilities.ts`): the reader shows **Vezi** only to a Member who has it (decision 9, for links into a route under `RequireCapability`).
  - `export type ReleaseNoteFile = z.infer<typeof releaseNoteFileSchema>`
  - `export const NOTE_FILE_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9-]+\.json$/`

- [ ] **Step 1: Write the failing tests:**
  - `accepts a full note` and `accepts a note without link`.
  - Rejects: `title` of 81 characters; empty `body` after trim; `minimumRole: 'responsabil'`; `link: 'https://x.ro'`; `link: '//evil'`; `linkCapability` without `link`; an unknown key.
  - `every file in app/release-notes parses`: `import.meta.glob('../../release-notes/*.json', { eager: true })`. Every key matches `NOTE_FILE_NAME`, and every value passes `releaseNoteFileSchema.parse`. It passes with zero files.
- [ ] **Step 2:** Run `cd app && npx vitest run src/release-notes/note-schema.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `note-schema.ts`. `linkCapability` is checked against the keys of the `Capabilities` type through a `z.enum` built from a `satisfies readonly Capability[]` list kept beside it.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): the Release Note file format (R73)`.

---

### Task 3: Stamping notes from git (the Vite plugin)

**Files:**

- Create: `app/src/release-notes/git-stamps.ts` (Node-only; imported by `vite.config.ts`, never by the app)
- Create: `app/src/release-notes/git-stamps.test.ts`
- Create: `app/src/release-notes/vite-plugin.ts`
- Create: `app/src/release-notes/virtual.d.ts` (`declare module 'virtual:release-notes' { export const releaseNotes: readonly ReleaseNote[]; }`)
- Create: `app/src/release-notes/types.ts`
- Modify: `app/vite.config.ts` (add `releaseNotesPlugin()` to `plugins`; vitest resolves the virtual module through the same plugin)

**Interfaces:**

- Consumes: `releaseNoteFileSchema`, `NOTE_FILE_NAME` (Task 2).
- Produces:
  - `types.ts`: `export type ReleaseNote = ReleaseNoteFile & { id: string /* file name without .json */; arrived: string /* ISO instant */; release: string | null /* yyyy-mm-dd */ }`
  - `git-stamps.ts`:
    - `parseAddLog(output: string): Map<string, { sha: string; arrived: string }>`. Input is `git log --first-parent --diff-filter=A --no-renames --format=@%H %cI --name-only -- app/release-notes`, newest first. It keeps each file's **oldest** add.
    - `assignReleases(adds: Map<string, {sha, arrived}>, releaseOf: (sha: string) => string | null, currentReleaseDate: string | null): Map<string, string | null>`. A note with no tag takes `currentReleaseDate`.
    - `readGitStamps(repoRoot: string, env: NodeJS.ProcessEnv): Map<string, { arrived: string; release: string | null }>`. It runs git with `execFileSync` and builds `releaseOf` from `git for-each-ref --sort=creatordate --format=%(refname:short) refs/tags/release/*` plus `git merge-base --is-ancestor`, taking the oldest tag containing the commit, by its `yyyy-mm-dd`. It returns an empty map when git fails, unless `env.RELEASE_NOTES_REQUIRE_GIT === '1'`, which throws `Release Notes need the git history (fetch-depth: 0)`. `currentReleaseDate` comes from `env.RELEASE_NOTES_RELEASE_DATE ?? null`.
  - `vite-plugin.ts`: `releaseNotesPlugin(): Plugin`. It serves `virtual:release-notes` as `export const releaseNotes = [...]`: every file parsed by the schema (a parse error fails the build with the file name), stamped. A file with no stamp falls back to `arrived = <date prefix>T00:00:00Z` and `release = null`. Order is `arrived` descending, then `id` descending. Files are watched in dev.
- [ ] **Step 1: Write the failing tests** in `git-stamps.test.ts` with literal git output:
  - `parseAddLog keeps the first add of a file re-added later`: two `@` blocks name `a.json`, and the oldest sha and instant win.
  - `parseAddLog ignores files outside the directory` and `parseAddLog on empty output is empty`.
  - `assignReleases dates a tagged note by its tag and an untagged one by currentReleaseDate`: `releaseOf` maps `s1 → '2026-12-07'` and `s2 → null`, with `currentReleaseDate '2026-12-20'`, giving `{a: '2026-12-07', b: '2026-12-20'}`. With `currentReleaseDate null`, `b` is `null`.
  - `readGitStamps returns an empty map outside a repository` (`repoRoot` a temp dir, env `{}`), and `throws outside a repository when RELEASE_NOTES_REQUIRE_GIT=1`.
- [ ] **Step 2:** Run `cd app && npx vitest run src/release-notes/git-stamps.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `types.ts`, `git-stamps.ts`, `vite-plugin.ts` and `virtual.d.ts`, and wire the plugin in `vite.config.ts`.
- [ ] **Step 4:** Run the test again, then `cd app && npm run typecheck && npm run build`. Expected: PASS, and the build succeeds with zero notes.
- [ ] **Step 5: Commit** `feat(app): stamp Release Notes from git (R73)`.

---

### Task 4: Choosing what a Member sees

**Files:**

- Create: `app/src/release-notes/select.ts`
- Create: `app/src/release-notes/select.test.ts`

**Interfaces:**

- Consumes: `ReleaseNote`, `MINIMUM_ROLE_LEVEL`.
- Produces:
  - `reaches(note: ReleaseNote, memberLevel: number): boolean`
  - `unseen(notes: readonly ReleaseNote[], seenThrough: string): ReleaseNote[]` (`arrived > seenThrough`, compared as instants)
  - `markThrough(notes: readonly ReleaseNote[]): string | null` (the newest `arrived`, or null)
  - `type ReleaseGroup = { release: string | null; notes: ReleaseNote[] }` and `groupByRelease(notes: readonly ReleaseNote[]): ReleaseGroup[]` (`null` first, then dates descending, keeping note order)
  - `type GateDecision = { kind: 'wait' } | { kind: 'none' } | { kind: 'silent'; through: string } | { kind: 'show'; groups: ReleaseGroup[]; through: string }`
  - `decide(notes, seenThrough: string | null | undefined, memberLevel: number): GateDecision`. `undefined` means not loaded, giving `wait`. `null` (no row, a newcomer) gives `silent` through `markThrough(notes)`, or `none` with no notes (decision 4). With a row: unseen empty gives `none`; unseen with none reaching the Member gives `silent` through `markThrough(unseen)` (decision 6); otherwise `show` with the reaching ones grouped and `through = markThrough(unseen)`, hidden notes included.
- [ ] **Step 1: Write the failing tests:** one per `decide` branch. Key cases:
  - A Voluntar (1) with unseen `bc` and `recrut` notes gets `show` with only the `recrut` note, and `through` = the newest of **both**.
  - A Moderator (9) sees a `bc` note.
  - The exact `seenThrough === arrived` is not unseen.
  - `groupByRelease` orders `[null, '2026-12-20', '2026-12-07']`.
- [ ] **Step 2:** Run `cd app && npx vitest run src/release-notes/select.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `select.ts`.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): decide which Release Notes a Member sees (R73)`.

---

### Task 5: Reading and writing the record

**Files:**

- Create: `app/src/queries/release-notes.ts`
- Create: `app/src/queries/release-notes.test.ts`
- Modify: `app/src/queries/keys.ts` (add `releaseNotes: { all: ['releaseNotes'], seen: (memberId) => ['releaseNotes', 'seen', { memberId }] }`)

**Interfaces:**

- Produces:
  - `fetchSeenThrough(memberId: string): Promise<string | null>` (`release_note_reads` `seen_through` `.eq('member_id', memberId).maybeSingle()`, null when there's no row)
  - `useSeenThrough()`, a `useQuery` keyed by `keys.releaseNotes.seen(memberId)`, `skipToken` without a session, `staleTime: Infinity` (read once per load, decision C.4)
  - `useMarkReleaseNotesSeen()`, a `useMutation((through: string) => rpc('mark_release_notes_seen', { p_through: through }))` that writes the returned value into the query cache on success
- [ ] **Step 1: Write the failing tests** in the style of `adherence-message.test.ts` (mocked `supabase`):
  - `fetchSeenThrough returns null without a row` and `returns the instant`.
  - `the mutation sends p_through and caches the returned value`.
  - `a failed mark throws a CommandError`.
- [ ] **Step 2:** Run `cd app && npx vitest run src/queries/release-notes.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `release-notes.ts` and the keys.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): read and mark Release Notes seen (R73)`.

---

### Task 6: The Ce e nou window

**Files:**

- Create: `app/src/components/release-notes/ReleaseNotesList.tsx` (+ test): renders `ReleaseGroup[]`. Each group has a heading (`formatDate(release)` or **În curând**), then per note the title, the body and **Vezi** (a router `Link` to `note.link`, shown only when `link` is set and, if `linkCapability` is set, `useCapabilities(row => row[linkCapability] === true)` is true). It takes `onFollow?: () => void`.
- Create: `app/src/components/release-notes/ReleaseNotesDialog.tsx`: the `ui/dialog`, titled **Ce e nou**, scrolls its body, with the footer button **Am înțeles**. `onOpenChange(false)` from ×, Escape or outside calls `onClose`.
- Create: `app/src/components/shell/ReleaseNotesGate.tsx` (+ `ReleaseNotesGate.test.tsx`)
- Modify: `app/src/components/shell/AppShell.tsx`: render `<ReleaseNotesGate />` right after `<AdherenceMessageGate />`, with an `R73:` comment.

**Interfaces:**

- Consumes: `releaseNotes` (`virtual:release-notes`), `decide`, `useSeenThrough`, `useMarkReleaseNotesSeen`, `useAuth().claims.member_level` (exact accessor as in `lib/auth.tsx`), `useMyAdherenceMessage`.
- Produces: `ReleaseNotesGate()`, and `ReleaseNotesList({ groups, onFollow? })` reused in Task 7.

Gate rule: render nothing while `useMyAdherenceMessage()` is pending or its data is unanswered (decision 7; the Privacy Notice is already done inside the shell). Otherwise use `decide(...)`:

- `silent`: mark once in an effect.
- `show`: open the dialog. Any close or **Vezi** calls `mark(through)` and closes the dialog in local state at once, whether or not the mark succeeds.

- [ ] **Step 1: Write the failing tests** (mock `virtual:release-notes` with `vi.mock`, plus the two queries):
  - `a newcomer is marked silently and sees no window`.
  - `a Voluntar sees only notes their Role reaches, grouped by Release date`.
  - `Am înțeles marks through the newest unseen note, hidden ones included`.
  - `Escape and a tap outside mark too`.
  - `Vezi marks, navigates and closes`.
  - `Vezi is hidden without the note's capability`.
  - `nothing opens while the Adherence Message waits`, then the window opens once it is answered.
  - `a failed mark still closes the window`.
- [ ] **Step 2:** Run `cd app && npx vitest run src/components/shell/ReleaseNotesGate.test.tsx src/components/release-notes`. Expected: FAIL.
- [ ] **Step 3:** Implement the three components and mount the gate.
- [ ] **Step 4:** Run them again, plus `src/components/shell/AppShell.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): the Ce e nou window (R73)`.

---

### Task 7: Noutăți in Profil

**Files:**

- Modify: `app/src/screens/profile/ProfileScreen.tsx`: in the `preferinte` tab, before **Confidențialitate**, add `<Panel title="Noutăți" flush>` with one `ListRow` **Ce e nou în aplicație** that opens a `ui/sheet` holding `ReleaseNotesList` of `groupByRelease(releaseNotes.filter(n => reaches(n, level)))`, or **Nicio noutate încă.** when empty.
- Modify: `app/src/screens/profile/ProfileScreen.test.tsx`

**Interfaces:** Consumes `ReleaseNotesList`, `groupByRelease`, `reaches`, `releaseNotes`. Writes nothing (decision 8).

- [ ] **Step 1: Write the failing tests:**
  - `Noutăți lists the notes the current Role reaches`: a BC session sees the `bc` note, a Voluntar doesn't.
  - `Noutăți reads the build and writes nothing`: no `mark_release_notes_seen` call.
  - `Noutăți with no notes says Nicio noutate încă.`
- [ ] **Step 2:** Run `cd app && npx vitest run src/screens/profile/ProfileScreen.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): Noutăți in Profil (R73)`.

---

### Task 8: Builds, the Release report, the first notes, docs

**Files:**

- Modify: `.github/workflows/ci.yml`. In the two jobs that run **Build with the staging variables**, give their checkout `fetch-depth: 0` and the build step `env: RELEASE_NOTES_REQUIRE_GIT: '1'`.
- Modify: `.github/workflows/release-production.yml`:
  - A step before the build captures the Release date once (`date -u +%F` into a step output). **Build with the production variables** gets `RELEASE_NOTES_REQUIRE_GIT: '1'` and `RELEASE_NOTES_RELEASE_DATE` from that output, and **Tag the Release** names the tag from the same output instead of computing the date again, so a Release that crosses midnight UTC still dates its notes with its tag's day.
  - The **Report** step gets a `### Release Notes` section, placed before `### Before you approve`. It lists the files from `git diff --name-only --diff-filter=A "$last..HEAD" -- 'app/release-notes/*.json'`, grouped by `minimumRole` (read with `node -e` or `jq`), one bullet per note `**title** — body`, or `No Release Notes in this Release.`
- Modify: `.github/PULL_REQUEST_TEMPLATE.md`. Add under checks: `- [ ] A Release Note under app/release-notes/ if Members will notice this change (R73)`.
- Modify: `docs/ops/release.md`. Add one paragraph: read the Release Notes section of the report before approving, and reword a note through a docs PR.
- Create the five first notes (spec §F), each `2026-12-16-<slug>.json`. For example, `group-forms` (`recrut`, link `/administrare/formulare`, `linkCapability` = the capability that route requires in `App.tsx`), `form-responses-download` (`recrut`), `announcement-termen` (`recrut`), `bce-reach` (`bce`) and `role-evaluation-download` (`bc`). Words follow the spec §F rows, in Romanian, with glossary terms.
- Modify: `CLAUDE.md`. Change the R73 status line from "designed, not built" to built, naming both PRs.

- [ ] **Step 1:** Run `cd app && npx vitest run src/release-notes/note-schema.test.ts`. Expected: PASS with the five notes (the file-level test from Task 2 covers them).
- [ ] **Step 2: Check the report script locally.** Run the new section's commands in a shell with `last=release/2026-12-07-5efb187`. Expected: the five notes, grouped `recrut` / `bce` / `bc`.
- [ ] **Step 3: Run the full local gate.** Run `scripts/check-local-ci.sh`. Never run vitest at the same time as `db reset`. Expected: green.
- [ ] **Step 4: Check it in the browser.** Use the see-it recipe: a lane dev server, a Voluntar and a BC session, phone and laptop, light and dark. The seeded demo Members start at the day-one instant (Task 1), so a fresh `db reset` shows the window; nothing is changed by hand. Expected: the Voluntar sees 3 notes, BCE 4, BC 5. Closing the window and reloading shows nothing. Profil's Noutăți lists them. Attach screenshots to PR B.
- [ ] **Step 5: Commit** `feat: Release Notes in builds and the Release report, the first notes (R73)` and open PR B with `Closes #<app issue>`.

## Self-review notes

- Spec coverage: decisions 1 and 10 → Tasks 2, 3, 8. Decision 2 → Task 1. Decisions 3, 6, 7 → Tasks 4, 6. Decision 4 → Task 4 (`null` → `silent`). Decision 5 → Tasks 2, 4. Decision 8 → Task 7. Decision 9 → Tasks 2, 6. Decision 11 → Task 1 (BC reads nothing). Decision 12 → the fixed copy. Decision 13 → Tasks 1, 8. Spec §E → Task 8. §F/§G → Tasks 2, 8.
- Two additions to the spec: the demo seed gives its Members a day-one row (the spec now says so; staging and local sessions show the first notes), and `linkCapability`. It is how "**Vezi** hidden for a Member whose route would refuse them" is decided without parsing `App.tsx`'s routes.
